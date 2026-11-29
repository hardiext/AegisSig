import {
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  type Connection,
} from "@solana/web3.js";
import type { SolanaNetwork } from "@/types/common.types";
import {
  checkOnChainVaultStatus,
  DEFAULT_AEGISSIG_PROGRAM_ID,
  deriveGuardrailPdas,
  type VaultValidationStatus,
} from "@/lib/solana/vault-validation";
import {
  getClientSolanaConnection,
  getExplorerTxUrl,
} from "@/features/scanner/services/vault-execution.service";
import type {
  EnsureVaultInitializedResult,
  OnChainVaultData,
  VaultRecentTx,
} from "@/features/vault-ui/types/vault-ui.types";

const DEPOSIT_DISC = Uint8Array.from([242, 35, 198, 137, 82, 225, 242, 182]);
const INITIALIZE_VAULT_DISC = Uint8Array.from([
  48, 191, 163, 44, 71, 129, 63, 164,
]);
const UPDATE_RISK_CONFIG_DISC = Uint8Array.from([
  163, 37, 159, 76, 228, 223, 170, 167,
]);
const UPDATE_SPEND_LIMIT_DISC = Uint8Array.from([
  131, 196, 230, 33, 32, 33, 197, 250,
]);

const inFlightInitializations = new Map<
  string,
  Promise<EnsureVaultInitializedResult>
>();

function toBufferCompat(bytes: Uint8Array): Buffer {
  return typeof Buffer !== "undefined"
    ? Buffer.from(bytes)
    : (bytes as unknown as Buffer);
}

export async function fetchOnChainVaultState(
  authorityAddress: string,
  network: SolanaNetwork,
  programId = DEFAULT_AEGISSIG_PROGRAM_ID,
  connectionOverride?: Connection,
): Promise<{
  status: VaultValidationStatus;
  reason: string | null;
  vault: OnChainVaultData;
  recentTxs: VaultRecentTx[];
}> {
  const connection = connectionOverride ?? getClientSolanaConnection(network);
  const pdas = deriveGuardrailPdas(authorityAddress, programId);

  const [validation, custodyBalance, signatures] = await Promise.all([
    checkOnChainVaultStatus({
      connection,
      programId,
      authorityAddress,
      includeRiskConfig: true,
    }),
    connection.getBalance(pdas.custody, "confirmed").catch(() => 0),
    connection
      .getSignaturesForAddress(pdas.vault, { limit: 8 })
      .catch(() => []),
  ]);

  const recentTxs: VaultRecentTx[] = signatures.map((s) => ({
    signature: s.signature,
    slot: s.slot,
    status: s.err ? "failed" : "confirmed",
    blockTime:
      typeof s.blockTime === "number"
        ? new Date(s.blockTime * 1000).toISOString()
        : null,
  }));

  if (validation.status !== "ready" || !validation.vaultState) {
    return {
      status: validation.status,
      reason: validation.reason,
      vault: {
        initialized: false,
        validationStatus: validation.status,
        validationReason: validation.reason,
        network,
        programId: pdas.programId.toBase58(),
        authorityAddress,
        vaultAddress: pdas.vault.toBase58(),
        custodyAddress: pdas.custody.toBase58(),
        riskConfigAddress: pdas.riskConfig.toBase58(),
        riskAssessmentAddress: pdas.riskAssessment.toBase58(),
        custodyBalanceLamports: String(custodyBalance),
        spendLimitLamports: "0",
        spentInWindowLamports: "0",
        windowStartedAt: 0,
        windowSeconds: 86400,
        nextNonce: "0",
        maxRiskScore: 30,
        authorizedVerifier: "",
      },
      recentTxs,
    };
  }

  return {
    status: "ready",
    reason: null,
    vault: {
      initialized: true,
      validationStatus: "ready",
      validationReason: null,
      network,
      programId: pdas.programId.toBase58(),
      authorityAddress,
      vaultAddress: pdas.vault.toBase58(),
      custodyAddress: pdas.custody.toBase58(),
      riskConfigAddress: pdas.riskConfig.toBase58(),
      riskAssessmentAddress: pdas.riskAssessment.toBase58(),
      custodyBalanceLamports: String(custodyBalance),
      spendLimitLamports: validation.vaultState.spendLimitLamports,
      spentInWindowLamports: validation.vaultState.spentInWindowLamports,
      windowStartedAt: validation.vaultState.windowStartedAt,
      windowSeconds: validation.vaultState.windowSeconds,
      nextNonce: validation.vaultState.nextNonce,
      maxRiskScore: validation.riskConfig?.maxRiskScore ?? 30,
      authorizedVerifier: validation.riskConfig?.authorizedVerifier ?? "",
    },
    recentTxs,
  };
}

export interface InitializeVaultConnectionLike {
  getAccountInfo: Connection["getAccountInfo"];
  getLatestBlockhash: Connection["getLatestBlockhash"];
  sendRawTransaction: Connection["sendRawTransaction"];
  confirmTransaction: Connection["confirmTransaction"];
}

export async function ensureVaultInitialized(params: {
  authorityAddress: string;
  network: SolanaNetwork;
  spendLimitLamports: bigint;
  windowSeconds: number;
  authorizedVerifierAddress: string;
  signTransaction: (tx: Transaction) => Promise<Transaction>;
  programId?: string;
  connection?: InitializeVaultConnectionLike;
  onStatusChange?: (
    phase: "checking" | "building" | "awaiting_signature" | "pending" | "verifying",
  ) => void;
}): Promise<EnsureVaultInitializedResult> {
  const programId = (params.programId ?? DEFAULT_AEGISSIG_PROGRAM_ID).trim();
  const dedupeKey = `${params.network}:${programId}:${params.authorityAddress.trim()}`;

  const existing = inFlightInitializations.get(dedupeKey);
  if (existing) {
    return existing;
  }

  const run = (async (): Promise<EnsureVaultInitializedResult> => {
    const connection: InitializeVaultConnectionLike =
      params.connection ?? getClientSolanaConnection(params.network);
    const pdas = deriveGuardrailPdas(params.authorityAddress, programId);
    const vaultAddress = pdas.vault.toBase58();

    params.onStatusChange?.("checking");
    const preCheck = await checkOnChainVaultStatus({
      connection,
      programId,
      authorityAddress: params.authorityAddress,
      includeRiskConfig: true,
    });

    if (preCheck.status === "ready") {
      return {
        status: "ready",
        alreadyInitialized: true,
        signature: null,
        explorerUrl: null,
        vaultAddress,
        reason: null,
      };
    }

    if (preCheck.status === "check_failed") {
      throw new Error(
        preCheck.reason ||
          `Unable to verify Vault PDA ${vaultAddress} on ${params.network} due to RPC failure.`,
      );
    }

    if (preCheck.status === "validation_failed") {
      throw new Error(
        preCheck.reason ||
          `Vault PDA ${vaultAddress} failed on-chain validation.`,
      );
    }

    params.onStatusChange?.("building");
    const latest = await connection.getLatestBlockhash("confirmed");
    const tx = buildInitializeVaultTransaction({
      authorityAddress: params.authorityAddress,
      spendLimitLamports: params.spendLimitLamports,
      windowSeconds: params.windowSeconds,
      authorizedVerifierAddress: params.authorizedVerifierAddress,
      recentBlockhash: latest.blockhash,
      programId,
    });

    params.onStatusChange?.("awaiting_signature");
    const signed = await params.signTransaction(tx);

    params.onStatusChange?.("pending");
    let sig: string;
    try {
      sig = await connection.sendRawTransaction(signed.serialize(), {
        skipPreflight: false,
        preflightCommitment: "confirmed",
      });
    } catch (sendErr) {
      // Handle race condition where Vault was initialized concurrently between pre-check and send.
      const raceCheck = await checkOnChainVaultStatus({
        connection,
        programId,
        authorityAddress: params.authorityAddress,
        includeRiskConfig: true,
      });
      if (raceCheck.status === "ready") {
        return {
          status: "ready",
          alreadyInitialized: true,
          signature: null,
          explorerUrl: null,
          vaultAddress,
          reason: null,
        };
      }
      throw sendErr;
    }

    const conf = await connection.confirmTransaction(
      {
        signature: sig,
        blockhash: latest.blockhash,
        lastValidBlockHeight: latest.lastValidBlockHeight,
      },
      "confirmed",
    );

    if (conf.value.err) {
      throw new Error(
        `Initialize Vault transaction failed on-chain: ${JSON.stringify(conf.value.err)}`,
      );
    }

    // Mandatory post-confirmation re-fetch & validation before reporting ready.
    params.onStatusChange?.("verifying");
    const postCheck = await checkOnChainVaultStatus({
      connection,
      programId,
      authorityAddress: params.authorityAddress,
      includeRiskConfig: true,
    });

    if (postCheck.status !== "ready") {
      throw new Error(
        postCheck.reason ||
          `Vault initialization transaction ${sig} confirmed, but post-confirmation Vault validation returned "${postCheck.status}".`,
      );
    }

    return {
      status: "ready",
      alreadyInitialized: false,
      signature: sig,
      explorerUrl: getExplorerTxUrl(sig, params.network),
      vaultAddress,
      reason: null,
    };
  })();

  inFlightInitializations.set(dedupeKey, run);
  try {
    return await run;
  } finally {
    inFlightInitializations.delete(dedupeKey);
  }
}

export function buildInitializeVaultTransaction(params: {
  authorityAddress: string;
  spendLimitLamports: bigint;
  windowSeconds: number;
  authorizedVerifierAddress: string;
  recentBlockhash: string;
  programId?: string;
}): Transaction {
  const authority = new PublicKey(params.authorityAddress);
  const verifier = new PublicKey(params.authorizedVerifierAddress);
  const pdas = deriveGuardrailPdas(
    params.authorityAddress,
    params.programId ?? DEFAULT_AEGISSIG_PROGRAM_ID,
  );

  const data = new Uint8Array(8 + 8 + 8 + 32);
  data.set(INITIALIZE_VAULT_DISC, 0);
  const view = new DataView(data.buffer);
  view.setBigUint64(8, params.spendLimitLamports, true);
  view.setBigInt64(16, BigInt(Math.trunc(params.windowSeconds)), true);
  data.set(verifier.toBytes(), 24);

  const ix = new TransactionInstruction({
    programId: pdas.programId,
    keys: [
      { pubkey: authority, isSigner: true, isWritable: true },
      { pubkey: pdas.vault, isSigner: false, isWritable: true },
      { pubkey: pdas.riskConfig, isSigner: false, isWritable: true },
      { pubkey: pdas.riskAssessment, isSigner: false, isWritable: true },
      { pubkey: pdas.custody, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: toBufferCompat(data),
  });

  return new Transaction({
    feePayer: authority,
    recentBlockhash: params.recentBlockhash,
  }).add(ix);
}

export function buildDepositTransaction(params: {
  authorityAddress: string;
  amountLamports: bigint;
  recentBlockhash: string;
  programId?: string;
}): Transaction {
  const authority = new PublicKey(params.authorityAddress);
  const pdas = deriveGuardrailPdas(
    params.authorityAddress,
    params.programId ?? DEFAULT_AEGISSIG_PROGRAM_ID,
  );

  const data = new Uint8Array(8 + 8);
  data.set(DEPOSIT_DISC, 0);
  const view = new DataView(data.buffer);
  view.setBigUint64(8, params.amountLamports, true);

  const ix = new TransactionInstruction({
    programId: pdas.programId,
    keys: [
      { pubkey: authority, isSigner: true, isWritable: true },
      { pubkey: pdas.vault, isSigner: false, isWritable: false },
      { pubkey: pdas.custody, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: toBufferCompat(data),
  });

  return new Transaction({
    feePayer: authority,
    recentBlockhash: params.recentBlockhash,
  }).add(ix);
}

export function buildUpdateRiskConfigTransaction(params: {
  authorityAddress: string;
  authorizedVerifierAddress: string;
  maxRiskScore: number;
  recentBlockhash: string;
  programId?: string;
}): Transaction {
  const authority = new PublicKey(params.authorityAddress);
  const verifier = new PublicKey(params.authorizedVerifierAddress);
  const pdas = deriveGuardrailPdas(
    params.authorityAddress,
    params.programId ?? DEFAULT_AEGISSIG_PROGRAM_ID,
  );

  const data = new Uint8Array(8 + 32 + 1);
  data.set(UPDATE_RISK_CONFIG_DISC, 0);
  data.set(verifier.toBytes(), 8);
  data[40] = Math.max(0, Math.min(100, Math.trunc(params.maxRiskScore)));

  const ix = new TransactionInstruction({
    programId: pdas.programId,
    keys: [
      { pubkey: authority, isSigner: true, isWritable: false },
      { pubkey: pdas.vault, isSigner: false, isWritable: false },
      { pubkey: pdas.riskConfig, isSigner: false, isWritable: true },
    ],
    data: toBufferCompat(data),
  });

  return new Transaction({
    feePayer: authority,
    recentBlockhash: params.recentBlockhash,
  }).add(ix);
}

export function buildUpdateSpendLimitTransaction(params: {
  authorityAddress: string;
  newSpendLimitLamports: bigint;
  recentBlockhash: string;
  programId?: string;
}): Transaction {
  const authority = new PublicKey(params.authorityAddress);
  const pdas = deriveGuardrailPdas(
    params.authorityAddress,
    params.programId ?? DEFAULT_AEGISSIG_PROGRAM_ID,
  );

  const data = new Uint8Array(8 + 8);
  data.set(UPDATE_SPEND_LIMIT_DISC, 0);
  const view = new DataView(data.buffer);
  view.setBigUint64(8, params.newSpendLimitLamports, true);

  const ix = new TransactionInstruction({
    programId: pdas.programId,
    keys: [
      { pubkey: authority, isSigner: true, isWritable: false },
      { pubkey: pdas.vault, isSigner: false, isWritable: true },
    ],
    data: toBufferCompat(data),
  });

  return new Transaction({
    feePayer: authority,
    recentBlockhash: params.recentBlockhash,
  }).add(ix);
}
