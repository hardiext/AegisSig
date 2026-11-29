import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Keypair, PublicKey, Transaction } from "@solana/web3.js";
import {
  checkOnChainVaultStatus,
  DEFAULT_AEGISSIG_PROGRAM_ID,
  deriveGuardrailPdas,
  RISK_CONFIG_DISCRIMINATOR,
  RISK_CONFIG_MIN_SIZE,
  VAULT_STATE_DISCRIMINATOR,
  VAULT_STATE_MIN_SIZE,
  validateVaultAccountPair,
} from "@/lib/solana/vault-validation";
import { ensureVaultInitialized } from "@/features/vault-ui/services/vault-client.service";
import { handleSignAssessment } from "@/features/scanner/services/sign-assessment.service";
import { fetchVaultNextNonce } from "@/lib/solana/verifier";
import type { VaultRpcReader } from "@/lib/solana/vault-validation";

function buildMockVaultStateBytes(params: {
  authority: PublicKey;
  custodyBump?: number;
  spendLimitLamports?: bigint;
  spentInWindowLamports?: bigint;
  windowStartedAt?: bigint;
  windowSeconds?: bigint;
  nextNonce?: bigint;
  bump?: number;
}): Uint8Array {
  const buf = new Uint8Array(VAULT_STATE_MIN_SIZE);
  buf.set(VAULT_STATE_DISCRIMINATOR, 0);
  buf.set(params.authority.toBytes(), 8);
  buf[40] = params.custodyBump ?? 254;
  const view = new DataView(buf.buffer);
  view.setBigUint64(41, params.spendLimitLamports ?? BigInt(5_000_000_000), true);
  view.setBigUint64(49, params.spentInWindowLamports ?? BigInt(0), true);
  view.setBigInt64(57, params.windowStartedAt ?? BigInt(1_700_000_000), true);
  view.setBigInt64(65, params.windowSeconds ?? BigInt(86400), true);
  view.setBigUint64(73, params.nextNonce ?? BigInt(0), true);
  buf[81] = params.bump ?? 253;
  return buf;
}

function buildMockRiskConfigBytes(params: {
  vault: PublicKey;
  authorizedVerifier: PublicKey;
  maxRiskScore?: number;
  bump?: number;
}): Uint8Array {
  const buf = new Uint8Array(RISK_CONFIG_MIN_SIZE);
  buf.set(RISK_CONFIG_DISCRIMINATOR, 0);
  buf.set(params.vault.toBytes(), 8);
  buf.set(params.authorizedVerifier.toBytes(), 40);
  buf[72] = params.maxRiskScore ?? 30;
  buf[73] = params.bump ?? 252;
  return buf;
}

describe("Automatic Vault Initialization & Fail-Closed Validation", () => {
  const programId = new PublicKey(DEFAULT_AEGISSIG_PROGRAM_ID);

  it("derives exact Anchor Vault, Custody, RiskConfig, and RiskAssessment PDAs", () => {
    const authority = Keypair.generate().publicKey;
    const pdas = deriveGuardrailPdas(authority.toBase58(), DEFAULT_AEGISSIG_PROGRAM_ID);

    const [expectedVault] = PublicKey.findProgramAddressSync(
      [Buffer.from("vault"), authority.toBytes()],
      programId,
    );
    const [expectedCustody] = PublicKey.findProgramAddressSync(
      [Buffer.from("vault_sol"), expectedVault.toBytes()],
      programId,
    );
    const [expectedRiskConfig] = PublicKey.findProgramAddressSync(
      [Buffer.from("risk_config"), expectedVault.toBytes()],
      programId,
    );
    const [expectedRiskAssessment] = PublicKey.findProgramAddressSync(
      [Buffer.from("risk_assessment"), expectedVault.toBytes()],
      programId,
    );

    assert.equal(pdas.vault.toBase58(), expectedVault.toBase58());
    assert.equal(pdas.custody.toBase58(), expectedCustody.toBase58());
    assert.equal(pdas.riskConfig.toBase58(), expectedRiskConfig.toBase58());
    assert.equal(pdas.riskAssessment.toBase58(), expectedRiskAssessment.toBase58());

    const otherAuthority = Keypair.generate().publicKey;
    const otherPdas = deriveGuardrailPdas(
      otherAuthority.toBase58(),
      DEFAULT_AEGISSIG_PROGRAM_ID,
    );
    assert.notEqual(pdas.vault.toBase58(), otherPdas.vault.toBase58());
  });

  it("distinguishes ready, not_initialized, validation_failed, and check_failed", async () => {
    const authority = Keypair.generate().publicKey;
    const otherAuthority = Keypair.generate().publicKey;
    const verifier = Keypair.generate().publicKey;
    const pdas = deriveGuardrailPdas(authority.toBase58());

    // 1. Valid ready state
    const validResult = validateVaultAccountPair({
      programId: DEFAULT_AEGISSIG_PROGRAM_ID,
      expectedAuthority: authority.toBase58(),
      requestedVaultAddress: pdas.vault.toBase58(),
      vaultAccountInfo: {
        owner: programId,
        data: buildMockVaultStateBytes({ authority, nextNonce: BigInt(7) }),
      },
      riskConfigAccountInfo: {
        owner: programId,
        data: buildMockRiskConfigBytes({
          vault: pdas.vault,
          authorizedVerifier: verifier,
          maxRiskScore: 35,
        }),
      },
    });
    assert.equal(validResult.status, "ready");
    assert.equal(validResult.vaultState?.nextNonce, "7");
    assert.equal(validResult.riskConfig?.maxRiskScore, 35);

    // 2. Missing account -> not_initialized
    const missingResult = validateVaultAccountPair({
      programId: DEFAULT_AEGISSIG_PROGRAM_ID,
      expectedAuthority: authority.toBase58(),
      requestedVaultAddress: pdas.vault.toBase58(),
      vaultAccountInfo: null,
    });
    assert.equal(missingResult.status, "not_initialized");

    // 3. Wrong owner -> validation_failed
    const wrongOwnerResult = validateVaultAccountPair({
      programId: DEFAULT_AEGISSIG_PROGRAM_ID,
      expectedAuthority: authority.toBase58(),
      requestedVaultAddress: pdas.vault.toBase58(),
      vaultAccountInfo: {
        owner: Keypair.generate().publicKey,
        data: buildMockVaultStateBytes({ authority }),
      },
    });
    assert.equal(wrongOwnerResult.status, "validation_failed");

    // 4. Invalid discriminator / corrupt data -> validation_failed
    const corruptData = new Uint8Array(VAULT_STATE_MIN_SIZE);
    const corruptResult = validateVaultAccountPair({
      programId: DEFAULT_AEGISSIG_PROGRAM_ID,
      expectedAuthority: authority.toBase58(),
      requestedVaultAddress: pdas.vault.toBase58(),
      vaultAccountInfo: {
        owner: programId,
        data: corruptData,
      },
    });
    assert.equal(corruptResult.status, "validation_failed");

    // 5. Authority mismatch -> validation_failed
    const authorityMismatchResult = validateVaultAccountPair({
      programId: DEFAULT_AEGISSIG_PROGRAM_ID,
      expectedAuthority: authority.toBase58(),
      requestedVaultAddress: pdas.vault.toBase58(),
      vaultAccountInfo: {
        owner: programId,
        data: buildMockVaultStateBytes({ authority: otherAuthority }),
      },
    });
    assert.equal(authorityMismatchResult.status, "validation_failed");

    // 6. RPC failure -> check_failed (never not_initialized)
    const rpcFailureReader: VaultRpcReader = {
      async getAccountInfo() {
        throw new Error("429 Too Many Requests");
      },
    };
    const rpcFailResult = await checkOnChainVaultStatus({
      connection: rpcFailureReader,
      programId: DEFAULT_AEGISSIG_PROGRAM_ID,
      authorityAddress: authority.toBase58(),
    });
    assert.equal(rpcFailResult.status, "check_failed");
  });

  it("initializes missing vault, requires post-confirm re-fetch, and deduplicates concurrent calls", async () => {
    const authority = Keypair.generate();
    const verifier = Keypair.generate().publicKey;
    const pdas = deriveGuardrailPdas(authority.publicKey.toBase58());

    let onChainInitialized = false;
    let signCount = 0;
    let sendCount = 0;

    const mockConnection = {
      async getAccountInfo(pubkey: PublicKey) {
        if (!onChainInitialized) return null;
        if (pubkey.equals(pdas.vault)) {
          return {
            owner: programId,
            data: buildMockVaultStateBytes({ authority: authority.publicKey }),
          } as never;
        }
        if (pubkey.equals(pdas.riskConfig)) {
          return {
            owner: programId,
            data: buildMockRiskConfigBytes({
              vault: pdas.vault,
              authorizedVerifier: verifier,
            }),
          } as never;
        }
        return null;
      },
      async getLatestBlockhash() {
        return {
          blockhash: "11111111111111111111111111111111",
          lastValidBlockHeight: 100,
        };
      },
      async sendRawTransaction() {
        sendCount += 1;
        return "5MockInitSignature111111111111111111111111111111";
      },
      async confirmTransaction() {
        // Vault becomes visible on-chain after confirmation
        onChainInitialized = true;
        return { value: { err: null }, context: { slot: 1 } };
      },
    };

    const signTransaction = async (tx: Transaction) => {
      signCount += 1;
      tx.partialSign(authority);
      return tx;
    };

    // Concurrent calls should coalesce into a single initialization tx
    const [res1, res2] = await Promise.all([
      ensureVaultInitialized({
        authorityAddress: authority.publicKey.toBase58(),
        network: "devnet",
        spendLimitLamports: BigInt(5_000_000_000),
        windowSeconds: 86400,
        authorizedVerifierAddress: verifier.toBase58(),
        signTransaction,
        connection: mockConnection as never,
      }),
      ensureVaultInitialized({
        authorityAddress: authority.publicKey.toBase58(),
        network: "devnet",
        spendLimitLamports: BigInt(5_000_000_000),
        windowSeconds: 86400,
        authorizedVerifierAddress: verifier.toBase58(),
        signTransaction,
        connection: mockConnection as never,
      }),
    ]);

    assert.equal(signCount, 1);
    assert.equal(sendCount, 1);
    assert.equal(res1.status, "ready");
    assert.equal(res2.status, "ready");

    // Subsequent call sees already initialized and does not re-sign
    const res3 = await ensureVaultInitialized({
      authorityAddress: authority.publicKey.toBase58(),
      network: "devnet",
      spendLimitLamports: BigInt(5_000_000_000),
      windowSeconds: 86400,
      authorizedVerifierAddress: verifier.toBase58(),
      signTransaction,
      connection: mockConnection as never,
    });
    assert.equal(res3.alreadyInitialized, true);
    assert.equal(signCount, 1);
  });

  it("blocks ready transition if post-confirmation re-fetch still sees uninitialized vault", async () => {
    const authority = Keypair.generate();
    const verifier = Keypair.generate().publicKey;

    const staleConnection = {
      async getAccountInfo() {
        return null;
      },
      async getLatestBlockhash() {
        return {
          blockhash: "11111111111111111111111111111111",
          lastValidBlockHeight: 100,
        };
      },
      async sendRawTransaction() {
        return "5MockStaleSignature11111111111111111111111111111";
      },
      async confirmTransaction() {
        return { value: { err: null }, context: { slot: 1 } };
      },
    };

    await assert.rejects(
      () =>
        ensureVaultInitialized({
          authorityAddress: authority.publicKey.toBase58(),
          network: "devnet",
          spendLimitLamports: BigInt(5_000_000_000),
          windowSeconds: 86400,
          authorizedVerifierAddress: verifier.toBase58(),
          signTransaction: async (tx) => {
            tx.partialSign(authority);
            return tx;
          },
          connection: staleConnection as never,
        }),
      /not initialized/i,
    );
  });

  it("enforces fail-closed Vault validation in Oracle signing handler", async () => {
    const authority = Keypair.generate().publicKey;
    const otherAuthority = Keypair.generate().publicKey;
    const recipient = Keypair.generate().publicKey;
    const verifier = Keypair.generate().publicKey;
    const pdas = deriveGuardrailPdas(authority.toBase58());

    let pipelineCalls = 0;
    const mockPipeline = (async () => {
      pipelineCalls += 1;
      return {
        evaluation: {
          assessment: {
            id: "scan-1",
            walletAddress: recipient.toBase58(),
            network: "devnet" as const,
            score: 12,
            level: "low" as const,
            confidence: 95,
            findings: [],
            timestamp: new Date().toISOString(),
            dataSource: "live" as const,
          },
          factorBreakdown: {
            T: { status: "available" as const, score: 0, weight: 0.35, weightedScore: 0, findingsCount: 0, reason: "ok" },
            G: { status: "available" as const, score: 10, weight: 0.25, weightedScore: 2.5, findingsCount: 0, reason: "ok" },
            B: { status: "available" as const, score: 10, weight: 0.2, weightedScore: 2, findingsCount: 0, reason: "ok" },
            A: { status: "available" as const, score: 0, weight: 0.1, weightedScore: 0, findingsCount: 0, reason: "ok" },
            W: { status: "available" as const, score: 0, weight: 0.1, weightedScore: 0, findingsCount: 0, reason: "ok" },
          },
          criticalEscalationApplied: false,
        },
      };
    }) as never;

    const mockSigner = (() => ({
      signature: Buffer.alloc(64, 1),
      signatureBase58: "MockSigBase58",
      signatureBase64: "MockSigBase64",
      signatureHex: "01".repeat(64),
      verifierPublicKey: verifier,
      verifierPublicKeyBase58: verifier.toBase58(),
    })) as never;

    // 1. Uninitialized vault -> 409 and pipeline NOT called
    const uninitOutcome = await handleSignAssessment(
      {
        network: "devnet",
        authorityAddress: authority.toBase58(),
        vaultAddress: pdas.vault.toBase58(),
        recipientAddress: recipient.toBase58(),
        amountLamports: BigInt(10_000_000),
      },
      {
        getConnection: () => ({ async getAccountInfo() { return null; } }),
        runRiskPipeline: mockPipeline,
        signCanonicalMessage: mockSigner,
      },
    );
    assert.equal(uninitOutcome.ok, false);
    assert.equal(uninitOutcome.status, 409);
    assert.equal(pipelineCalls, 0);

    // 2. Authority mismatch -> 403 and pipeline NOT called
    const mismatchOutcome = await handleSignAssessment(
      {
        network: "devnet",
        authorityAddress: otherAuthority.toBase58(),
        vaultAddress: pdas.vault.toBase58(),
        recipientAddress: recipient.toBase58(),
        amountLamports: BigInt(10_000_000),
      },
      {
        getConnection: () => ({
          async getAccountInfo() {
            return {
              owner: programId,
              data: buildMockVaultStateBytes({ authority }),
            };
          },
        }),
        runRiskPipeline: mockPipeline,
        signCanonicalMessage: mockSigner,
      },
    );
    assert.equal(mismatchOutcome.ok, false);
    assert.equal(mismatchOutcome.status, 403);
    assert.equal(pipelineCalls, 0);

    // 3. RPC failure -> 503 and pipeline NOT called
    const rpcFailOutcome = await handleSignAssessment(
      {
        network: "devnet",
        authorityAddress: authority.toBase58(),
        vaultAddress: pdas.vault.toBase58(),
        recipientAddress: recipient.toBase58(),
        amountLamports: BigInt(10_000_000),
      },
      {
        getConnection: () => ({
          async getAccountInfo() {
            throw new Error("RPC timeout");
          },
        }),
        runRiskPipeline: mockPipeline,
        signCanonicalMessage: mockSigner,
      },
    );
    assert.equal(rpcFailOutcome.ok, false);
    assert.equal(rpcFailOutcome.status, 503);
    assert.equal(pipelineCalls, 0);

    // 4. Valid initialized vault -> 200 and pipeline called
    const validOutcome = await handleSignAssessment(
      {
        network: "devnet",
        authorityAddress: authority.toBase58(),
        vaultAddress: pdas.vault.toBase58(),
        recipientAddress: recipient.toBase58(),
        amountLamports: BigInt(10_000_000),
      },
      {
        getConnection: () => ({
          async getAccountInfo(pubkey: PublicKey) {
            if (pubkey.equals(pdas.vault)) {
              return {
                owner: programId,
                data: buildMockVaultStateBytes({
                  authority,
                  nextNonce: BigInt(4),
                }),
              };
            }
            if (pubkey.equals(pdas.riskConfig)) {
              return {
                owner: programId,
                data: buildMockRiskConfigBytes({
                  vault: pdas.vault,
                  authorizedVerifier: verifier,
                }),
              };
            }
            return null;
          },
        }),
        runRiskPipeline: mockPipeline,
        signCanonicalMessage: mockSigner,
      },
    );
    assert.equal(validOutcome.ok, true);
    assert.equal(validOutcome.status, 200);
    if (validOutcome.ok) {
      assert.equal(validOutcome.data.signedAssessment.nonce, "4");
      assert.equal(
        validOutcome.data.signedAssessment.vault,
        pdas.vault.toBase58(),
      );
    }
    assert.equal(pipelineCalls, 1);
  });

  it("validates stored VaultState authority and canonical PDA in fetchVaultNextNonce", async () => {
    const authority = Keypair.generate().publicKey;
    const otherAuthority = Keypair.generate().publicKey;
    const pdas = deriveGuardrailPdas(authority.toBase58());

    // Valid VaultState with expectedAuthority -> returns nextNonce
    const nonce = await fetchVaultNextNonce({
      connection: {
        async getAccountInfo() {
          return {
            owner: programId,
            data: buildMockVaultStateBytes({
              authority,
              nextNonce: BigInt(11),
            }),
          } as never;
        },
      },
      vault: pdas.vault,
      programId,
      expectedAuthority: authority,
    });
    assert.equal(nonce, BigInt(11));

    // Stored authority mismatch -> rejects
    await assert.rejects(
      () =>
        fetchVaultNextNonce({
          connection: {
            async getAccountInfo() {
              return {
                owner: programId,
                data: buildMockVaultStateBytes({ authority }),
              } as never;
            },
          },
          vault: pdas.vault,
          programId,
          expectedAuthority: otherAuthority,
        }),
      /authority mismatch/i,
    );

    // Canonical PDA mismatch (VaultState says otherAuthority, but vault is pdas.vault) -> rejects
    await assert.rejects(
      () =>
        fetchVaultNextNonce({
          connection: {
            async getAccountInfo() {
              return {
                owner: programId,
                data: buildMockVaultStateBytes({ authority: otherAuthority }),
              } as never;
            },
          },
          vault: pdas.vault,
          programId,
        }),
      /does not match canonical PDA/i,
    );
  });
});
