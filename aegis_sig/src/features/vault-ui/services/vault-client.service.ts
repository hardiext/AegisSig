import {
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import type { SolanaNetwork } from "@/types/common.types";
import {
  DEFAULT_AEGISSIG_PROGRAM_ID,
  deriveClientVaultPdas,
  getClientSolanaConnection,
} from "@/features/scanner/services/vault-execution.service";
import type {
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

function toBufferCompat(bytes: Uint8Array): Buffer {
  return typeof Buffer !== "undefined"
    ? Buffer.from(bytes)
    : (bytes as unknown as Buffer);
}

export async function fetchOnChainVaultState(
  authorityAddress: string,
  network: SolanaNetwork,
): Promise<{ vault: OnChainVaultData; recentTxs: VaultRecentTx[] }> {
  const connection = getClientSolanaConnection(network);
  const pdas = deriveClientVaultPdas(authorityAddress, DEFAULT_AEGISSIG_PROGRAM_ID);

  const [vaultInfo, riskConfigInfo, custodyBalance, signatures] =
    await Promise.all([
      connection.getAccountInfo(pdas.vault, "confirmed"),
      connection.getAccountInfo(pdas.riskConfig, "confirmed"),
      connection.getBalance(pdas.custody, "confirmed"),
      connection.getSignaturesForAddress(pdas.vault, { limit: 8 }).catch(() => []),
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

  if (!vaultInfo || vaultInfo.data.length < 82) {
    return {
      vault: {
        initialized: false,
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

  const vaultBytes = new Uint8Array(vaultInfo.data);
  const vaultView = new DataView(
    vaultBytes.buffer,
    vaultBytes.byteOffset,
    vaultBytes.byteLength,
  );

  const spendLimitLamports = vaultView.getBigUint64(41, true);
  const spentInWindowLamports = vaultView.getBigUint64(49, true);
  const windowStartedAt = Number(vaultView.getBigInt64(57, true));
  const windowSeconds = Number(vaultView.getBigInt64(65, true));
  const nextNonce = vaultView.getBigUint64(73, true);

  let maxRiskScore = 30;
  let authorizedVerifier = "";

  if (riskConfigInfo && riskConfigInfo.data.length >= 74) {
    const cfgBytes = new Uint8Array(riskConfigInfo.data);
    authorizedVerifier = new PublicKey(cfgBytes.slice(40, 72)).toBase58();
    maxRiskScore = cfgBytes[72];
  }

  return {
    vault: {
      initialized: true,
      network,
      programId: pdas.programId.toBase58(),
      authorityAddress,
      vaultAddress: pdas.vault.toBase58(),
      custodyAddress: pdas.custody.toBase58(),
      riskConfigAddress: pdas.riskConfig.toBase58(),
      riskAssessmentAddress: pdas.riskAssessment.toBase58(),
      custodyBalanceLamports: String(custodyBalance),
      spendLimitLamports: spendLimitLamports.toString(),
      spentInWindowLamports: spentInWindowLamports.toString(),
      windowStartedAt,
      windowSeconds,
      nextNonce: nextNonce.toString(),
      maxRiskScore,
      authorizedVerifier,
    },
    recentTxs,
  };
}

export function buildInitializeVaultTransaction(params: {
  authorityAddress: string;
  spendLimitLamports: bigint;
  windowSeconds: number;
  authorizedVerifierAddress: string;
  recentBlockhash: string;
}): Transaction {
  const authority = new PublicKey(params.authorityAddress);
  const verifier = new PublicKey(params.authorizedVerifierAddress);
  const pdas = deriveClientVaultPdas(
    params.authorityAddress,
    DEFAULT_AEGISSIG_PROGRAM_ID,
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
}): Transaction {
  const authority = new PublicKey(params.authorityAddress);
  const pdas = deriveClientVaultPdas(
    params.authorityAddress,
    DEFAULT_AEGISSIG_PROGRAM_ID,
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
}): Transaction {
  const authority = new PublicKey(params.authorityAddress);
  const verifier = new PublicKey(params.authorizedVerifierAddress);
  const pdas = deriveClientVaultPdas(
    params.authorityAddress,
    DEFAULT_AEGISSIG_PROGRAM_ID,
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
}): Transaction {
  const authority = new PublicKey(params.authorityAddress);
  const pdas = deriveClientVaultPdas(
    params.authorityAddress,
    DEFAULT_AEGISSIG_PROGRAM_ID,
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
