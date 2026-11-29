import {
  Connection,
  Ed25519Program,
  PublicKey,
  SYSVAR_INSTRUCTIONS_PUBKEY,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import type { SolanaNetwork } from "@/types/common.types";
import type { SignedAssessmentBundle } from "@/features/scanner/types/scanner.types";

export const DEFAULT_AEGISSIG_PROGRAM_ID =
  "14RMNyr6wBa49gM2Vtw4vC3kRFuTxSKCE2ph923VkpuF";

/**
 * 8-byte Anchor discriminator for `global:execute_guarded_transaction`
 * from `src/lib/solana/idl/aegissig_guardrail.json`.
 */
const EXECUTE_GUARDED_TX_DISCRIMINATOR = Uint8Array.from([
  9, 193, 19, 102, 118, 52, 251, 55,
]);

const TEXT_ENCODER = new TextEncoder();
const VAULT_SEED = TEXT_ENCODER.encode("vault");
const VAULT_SOL_SEED = TEXT_ENCODER.encode("vault_sol");
const RISK_CONFIG_SEED = TEXT_ENCODER.encode("risk_config");
const RISK_ASSESSMENT_SEED = TEXT_ENCODER.encode("risk_assessment");

function toBufferCompat(bytes: Uint8Array): Buffer {
  return typeof Buffer !== "undefined"
    ? Buffer.from(bytes)
    : (bytes as unknown as Buffer);
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const cleaned = base64.replace(/\s+/g, "");
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function getClientRpcUrl(network: SolanaNetwork): string {
  const publicNetwork = process.env.NEXT_PUBLIC_SOLANA_NETWORK?.trim();
  const publicRpcUrl = process.env.NEXT_PUBLIC_SOLANA_RPC_URL?.trim();

  if (publicRpcUrl && (!publicNetwork || publicNetwork === network)) {
    return publicRpcUrl;
  }

  return network === "mainnet-beta"
    ? "https://api.mainnet-beta.solana.com"
    : "https://api.devnet.solana.com";
}

export function getClientSolanaConnection(network: SolanaNetwork): Connection {
  return new Connection(getClientRpcUrl(network), "confirmed");
}

export function deriveClientVaultPdas(
  authorityAddress: string,
  programIdAddress = DEFAULT_AEGISSIG_PROGRAM_ID,
): {
  programId: PublicKey;
  vault: PublicKey;
  custody: PublicKey;
  riskConfig: PublicKey;
  riskAssessment: PublicKey;
} {
  const programId = new PublicKey(programIdAddress);
  const authority = new PublicKey(authorityAddress);

  const [vault] = PublicKey.findProgramAddressSync(
    [VAULT_SEED, authority.toBytes()],
    programId,
  );
  const [custody] = PublicKey.findProgramAddressSync(
    [VAULT_SOL_SEED, vault.toBytes()],
    programId,
  );
  const [riskConfig] = PublicKey.findProgramAddressSync(
    [RISK_CONFIG_SEED, vault.toBytes()],
    programId,
  );
  const [riskAssessment] = PublicKey.findProgramAddressSync(
    [RISK_ASSESSMENT_SEED, vault.toBytes()],
    programId,
  );

  return {
    programId,
    vault,
    custody,
    riskConfig,
    riskAssessment,
  };
}

export function buildExecuteGuardedTransactionInstruction(params: {
  programId: PublicKey;
  authority: PublicKey;
  vault: PublicKey;
  riskConfig: PublicKey;
  riskAssessment: PublicKey;
  custody: PublicKey;
  recipient: PublicKey;
  amountLamports: bigint;
}): TransactionInstruction {
  const data = new Uint8Array(8 + 32 + 8);
  data.set(EXECUTE_GUARDED_TX_DISCRIMINATOR, 0);
  data.set(params.recipient.toBytes(), 8);
  const view = new DataView(data.buffer);
  view.setBigUint64(40, params.amountLamports, true);

  return new TransactionInstruction({
    programId: params.programId,
    keys: [
      { pubkey: params.authority, isSigner: true, isWritable: false },
      { pubkey: params.vault, isSigner: false, isWritable: true },
      { pubkey: params.riskConfig, isSigner: false, isWritable: false },
      { pubkey: params.riskAssessment, isSigner: false, isWritable: true },
      { pubkey: params.custody, isSigner: false, isWritable: true },
      { pubkey: params.recipient, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: toBufferCompat(data),
  });
}

/**
 * Builds the atomic 3-instruction Guarded Execution transaction:
 * 0. Ed25519SigVerify111111111111111111111111111
 * 1. verify_risk_score
 * 2. execute_guarded_transaction
 */
export function buildGuardedVaultTransaction(params: {
  authorityAddress: string;
  signedAssessment: SignedAssessmentBundle;
  recentBlockhash: string;
}): Transaction {
  const { authorityAddress, signedAssessment, recentBlockhash } = params;

  const programId = new PublicKey(signedAssessment.programId);
  const authority = new PublicKey(authorityAddress);
  const derivedPdas = deriveClientVaultPdas(
    authority.toBase58(),
    programId.toBase58(),
  );

  const vault = new PublicKey(signedAssessment.vault);
  if (!vault.equals(derivedPdas.vault)) {
    throw new Error(
      `Vault PDA mismatch: Signed assessment targets vault ${vault.toBase58()}, ` +
        `but connected wallet ${authority.toBase58()} derives vault ${derivedPdas.vault.toBase58()} ` +
        `under program ${programId.toBase58()}. ExecuteGuardedTransaction requires the Vault PDA ` +
        `derived from [b"vault", authority].`,
    );
  }

  const riskConfig = new PublicKey(signedAssessment.riskConfigPda);
  const riskAssessment = new PublicKey(signedAssessment.riskAssessmentPda);
  const recipient = new PublicKey(signedAssessment.recipient);
  const amountLamports = BigInt(signedAssessment.amountLamports);

  const custody = derivedPdas.custody;

  const ed25519Ix = new TransactionInstruction({
    programId: Ed25519Program.programId,
    keys: [],
    data: toBufferCompat(
      base64ToUint8Array(signedAssessment.ed25519InstructionDataBase64),
    ),
  });

  const verifyRiskScoreIx = new TransactionInstruction({
    programId,
    keys: [
      { pubkey: vault, isSigner: false, isWritable: true },
      { pubkey: riskConfig, isSigner: false, isWritable: false },
      { pubkey: riskAssessment, isSigner: false, isWritable: true },
      { pubkey: SYSVAR_INSTRUCTIONS_PUBKEY, isSigner: false, isWritable: false },
    ],
    data: toBufferCompat(
      base64ToUint8Array(signedAssessment.verifyRiskScoreInstructionDataBase64),
    ),
  });

  const executeGuardedIx = buildExecuteGuardedTransactionInstruction({
    programId,
    authority,
    vault,
    riskConfig,
    riskAssessment,
    custody,
    recipient,
    amountLamports,
  });

  // Ensure authority is marked as signer on instruction 2
  executeGuardedIx.keys[0].isSigner = true;

  const transaction = new Transaction({
    feePayer: authority,
    recentBlockhash,
  });

  transaction.add(ed25519Ix, verifyRiskScoreIx, executeGuardedIx);
  return transaction;
}

/**
 * Builds an unsigned base64-serialized SOL transfer transaction for Stage 1
 * pre-sign simulation testing.
 */
export async function buildSampleTransferTransactionBase64(params: {
  fromAddress: string;
  toAddress: string;
  lamports: number;
  network: SolanaNetwork;
}): Promise<string> {
  const connection = getClientSolanaConnection(params.network);
  const fromPubkey = new PublicKey(params.fromAddress.trim());
  const toPubkey = new PublicKey(params.toAddress.trim());
  const { blockhash } = await connection.getLatestBlockhash("confirmed");

  const tx = new Transaction({
    feePayer: fromPubkey,
    recentBlockhash: blockhash,
  }).add(
    SystemProgram.transfer({
      fromPubkey,
      toPubkey,
      lamports: params.lamports,
    }),
  );

  const serialized = tx.serialize({
    requireAllSignatures: false,
    verifySignatures: false,
  });

  return uint8ArrayToBase64(serialized);
}

export function getExplorerTxUrl(
  signature: string,
  network: SolanaNetwork,
): string {
  const cluster = network === "mainnet-beta" ? "" : `?cluster=${network}`;
  return `https://explorer.solana.com/tx/${encodeURIComponent(signature)}${cluster}`;
}

export function parseSolToLamports(solAmount: string): bigint | null {
  const trimmed = solAmount.trim();
  if (!/^\d+(?:\.\d{1,9})?$/.test(trimmed)) {
    return null;
  }

  const [wholePart, fracPart = ""] = trimmed.split(".");
  const paddedFrac = fracPart.padEnd(9, "0");
  const lamports = BigInt(wholePart) * BigInt(1_000_000_000) + BigInt(paddedFrac);
  return lamports > BigInt(0) ? lamports : null;
}

export function formatLamportsToSol(lamports: string | bigint): string {
  const value = typeof lamports === "bigint" ? lamports : BigInt(lamports);
  const whole = value / BigInt(1_000_000_000);
  const frac = value % BigInt(1_000_000_000);
  if (frac === BigInt(0)) {
    return whole.toString();
  }
  return `${whole.toString()}.${frac.toString().padStart(9, "0").replace(/0+$/, "")}`;
}
