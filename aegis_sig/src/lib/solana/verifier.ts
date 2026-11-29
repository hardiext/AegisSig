import crypto from "node:crypto";
import bs58 from "bs58";
import {
  Connection,
  Ed25519Program,
  Keypair,
  PublicKey,
  SYSVAR_INSTRUCTIONS_PUBKEY,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  decodeVaultStateAccount,
  deriveGuardrailPdas,
} from "./vault-validation.ts";

export const CANONICAL_RISK_MESSAGE_LEN = 137;
export const ED25519_INSTRUCTION_LEN = 249;
export const MAX_ASSESSMENT_TTL_SECONDS = 300;
export const DEFAULT_ASSESSMENT_TTL_SECONDS = 180;
export const DEFAULT_AEGISSIG_PROGRAM_ID =
  "14RMNyr6wBa49gM2Vtw4vC3kRFuTxSKCE2ph923VkpuF";

const RISK_MESSAGE_DOMAIN_PREFIX = Buffer.from("AEGISSIG_RISK_V1", "ascii");
const ED25519_PKCS8_PREFIX = Buffer.from(
  "302e020100300506032b657004220420",
  "hex",
);
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

/**
 * Matches ED25519_HEADER in aegissig_guardrail/src/instructions/ed25519.rs:
 * - num_signatures = 1 (u16 LE: [1, 0])
 * - signature_offset = 16, ix_index = u16::MAX ([16, 0, 255, 255])
 * - public_key_offset = 80, ix_index = u16::MAX ([80, 0, 255, 255])
 * - message_offset = 112, message_size = 137, ix_index = u16::MAX ([112, 0, 137, 0, 255, 255])
 */
export const ED25519_CANONICAL_HEADER = Uint8Array.from([
  1, 0,
  16, 0, 255, 255,
  80, 0, 255, 255,
  112, 0,
  137, 0,
  255, 255,
]);

const VAULT_NEXT_NONCE_OFFSET = 73; // 8 (disc) + 32 (authority) + 1 + 8 + 8 + 8 + 8
const VAULT_MIN_ACCOUNT_SIZE = 82;
const MAX_U64 = BigInt("18446744073709551615");
const MIN_I64 = BigInt("-9223372036854775808");
const MAX_I64 = BigInt("9223372036854775807");

export interface CanonicalRiskMessageParams {
  programId: PublicKey;
  vault: PublicKey;
  recipient: PublicKey;
  /** Unsigned integer lamports (u64). */
  amountLamports: bigint;
  /** Integer risk score in [0, 100] (u8). */
  riskScore: number;
  /** Unsigned integer nonce matching VaultState.next_nonce (u64). */
  nonce: bigint;
  /** Unix timestamp in seconds (i64). */
  validUntil: bigint | number;
}

export interface SignedRiskAssessmentOutput {
  signature: Buffer;
  signatureBase58: string;
  signatureBase64: string;
  signatureHex: string;
  verifierPublicKey: PublicKey;
  verifierPublicKeyBase58: string;
}

function assertServerOnly(context: string): void {
  if (typeof window !== "undefined") {
    throw new Error(`${context} may only be executed on the server.`);
  }
}

export function getAegissigProgramId(override?: string): PublicKey {
  const candidate =
    override?.trim() ||
    process.env.AEGISSIG_PROGRAM_ID?.trim() ||
    DEFAULT_AEGISSIG_PROGRAM_ID;

  const trimmed = candidate.trim();
  const publicKey = new PublicKey(trimmed);
  if (publicKey.toBase58() !== trimmed) {
    throw new Error("Non-canonical AEGISSIG_PROGRAM_ID public key encoding.");
  }
  return publicKey;
}

function parseSecretKeyBytes(rawSecret: string): Uint8Array {
  const trimmed = rawSecret.trim();

  if (trimmed.startsWith("[")) {
    const parsed: unknown = JSON.parse(trimmed);
    if (!Array.isArray(parsed) || parsed.length !== 64) {
      throw new Error(
        "RISK_VERIFIER_PRIVATE_KEY JSON array must contain exactly 64 byte integers.",
      );
    }
    const bytes = Uint8Array.from(
      parsed.map((val) => {
        if (typeof val !== "number" || !Number.isInteger(val) || val < 0 || val > 255) {
          throw new Error("RISK_VERIFIER_PRIVATE_KEY JSON array contains invalid byte value.");
        }
        return val;
      }),
    );
    return bytes;
  }

  try {
    const decoded = bs58.decode(trimmed);
    if (decoded.length === 64) {
      return decoded;
    }
  } catch {
    // Fallback to base64
  }

  const base64Bytes = Buffer.from(trimmed, "base64");
  if (base64Bytes.length === 64) {
    return new Uint8Array(base64Bytes);
  }

  throw new Error(
    "RISK_VERIFIER_PRIVATE_KEY must be a 64-byte secret key encoded as Base58, Base64, or JSON byte array.",
  );
}

/**
 * Loads the server-only Ed25519 Oracle verifier Keypair from RISK_VERIFIER_PRIVATE_KEY.
 */
export function loadVerifierKeypair(): Keypair {
  assertServerOnly("loadVerifierKeypair");

  const rawSecret = process.env.RISK_VERIFIER_PRIVATE_KEY?.trim();
  if (!rawSecret) {
    throw new Error(
      "Missing RISK_VERIFIER_PRIVATE_KEY environment variable on server.",
    );
  }

  const secretKey = parseSecretKeyBytes(rawSecret);
  const keypair = Keypair.fromSecretKey(secretKey);

  const expectedPubkey = process.env.RISK_VERIFIER_PUBLIC_KEY?.trim();
  if (expectedPubkey && expectedPubkey !== keypair.publicKey.toBase58()) {
    throw new Error(
      "RISK_VERIFIER_PUBLIC_KEY does not match the public key derived from RISK_VERIFIER_PRIVATE_KEY.",
    );
  }

  return keypair;
}

export function exportVerifierPublicKey(keypair?: Keypair): {
  publicKey: PublicKey;
  base58: string;
  rawBytes: Uint8Array;
  hex: string;
} {
  const resolved = keypair ?? loadVerifierKeypair();
  const rawBytes = resolved.publicKey.toBytes();

  return {
    publicKey: resolved.publicKey,
    base58: resolved.publicKey.toBase58(),
    rawBytes,
    hex: Buffer.from(rawBytes).toString("hex"),
  };
}

/**
 * Builds the exact 137-byte canonical message expected by Rust's
 * `build_risk_message` in `instructions/ed25519.rs`.
 */
export function buildCanonicalRiskMessage(
  params: CanonicalRiskMessageParams,
): Buffer {
  const validUntilBigInt =
    typeof params.validUntil === "bigint"
      ? params.validUntil
      : BigInt(Math.trunc(params.validUntil));

  if (params.amountLamports <= BigInt(0) || params.amountLamports > MAX_U64) {
    throw new Error("amountLamports must be a positive unsigned 64-bit integer.");
  }

  if (
    !Number.isInteger(params.riskScore) ||
    params.riskScore < 0 ||
    params.riskScore > 100
  ) {
    throw new Error("riskScore must be an integer between 0 and 100.");
  }

  if (params.nonce < BigInt(0) || params.nonce > MAX_U64) {
    throw new Error("nonce must be an unsigned 64-bit integer.");
  }

  if (validUntilBigInt < MIN_I64 || validUntilBigInt > MAX_I64) {
    throw new Error("validUntil must fit within a signed 64-bit integer.");
  }

  const message = Buffer.alloc(CANONICAL_RISK_MESSAGE_LEN);

  RISK_MESSAGE_DOMAIN_PREFIX.copy(message, 0);
  Buffer.from(params.programId.toBytes()).copy(message, 16);
  Buffer.from(params.vault.toBytes()).copy(message, 48);
  Buffer.from(params.recipient.toBytes()).copy(message, 80);
  message.writeBigUInt64LE(params.amountLamports, 112);
  message.writeUInt8(params.riskScore, 120);
  message.writeBigUInt64LE(params.nonce, 121);
  message.writeBigInt64LE(validUntilBigInt, 129);

  return message;
}

/**
 * Signs a 137-byte canonical risk message using Ed25519.
 */
export function signRiskAssessment(
  canonicalMessage: Uint8Array,
  overrideKeypair?: Keypair,
): SignedRiskAssessmentOutput {
  if (!overrideKeypair) {
    assertServerOnly("signRiskAssessment");
  }

  if (canonicalMessage.length !== CANONICAL_RISK_MESSAGE_LEN) {
    throw new Error(
      `Canonical message must be exactly ${CANONICAL_RISK_MESSAGE_LEN} bytes.`,
    );
  }

  const keypair = overrideKeypair ?? loadVerifierKeypair();
  const seed = Buffer.from(keypair.secretKey.subarray(0, 32));
  const pkcs8Key = Buffer.concat([ED25519_PKCS8_PREFIX, seed]);
  const privateKeyObj = crypto.createPrivateKey({
    key: pkcs8Key,
    format: "der",
    type: "pkcs8",
  });

  const signature = crypto.sign(null, Buffer.from(canonicalMessage), privateKeyObj);

  if (signature.length !== 64) {
    throw new Error("Ed25519 signing failed to produce a 64-byte signature.");
  }

  return {
    signature,
    signatureBase58: bs58.encode(signature),
    signatureBase64: signature.toString("base64"),
    signatureHex: signature.toString("hex"),
    verifierPublicKey: keypair.publicKey,
    verifierPublicKeyBase58: keypair.publicKey.toBase58(),
  };
}

/**
 * Verifies an Ed25519 signature against a canonical 137-byte risk message.
 */
export function verifyRiskAssessmentSignature(params: {
  canonicalMessage: Uint8Array;
  signature: Uint8Array;
  verifierPublicKey: PublicKey;
}): boolean {
  if (
    params.canonicalMessage.length !== CANONICAL_RISK_MESSAGE_LEN ||
    params.signature.length !== 64
  ) {
    return false;
  }

  try {
    const spkiKey = Buffer.concat([
      ED25519_SPKI_PREFIX,
      Buffer.from(params.verifierPublicKey.toBytes()),
    ]);
    const publicKeyObj = crypto.createPublicKey({
      key: spkiKey,
      format: "der",
      type: "spki",
    });

    return crypto.verify(
      null,
      Buffer.from(params.canonicalMessage),
      publicKeyObj,
      Buffer.from(params.signature),
    );
  } catch {
    return false;
  }
}

/**
 * Builds the 249-byte Ed25519 precompile TransactionInstruction matching
 * `ED25519_HEADER` in Rust `ed25519.rs`.
 *
 * NOTE: `@solana/web3.js` `Ed25519Program.createInstructionWithPublicKey` places
 * pubkey at offset 16 and signature at offset 48, which is incompatible with
 * AegisSig's Rust `ED25519_HEADER` (signature at offset 16, pubkey at offset 80).
 * Constructing the 249-byte instruction data directly ensures 100% compatibility
 * with `verify_ed25519_instruction` on-chain.
 */
export function buildEd25519VerifyInstruction(params: {
  signature: Uint8Array;
  verifierPublicKey: PublicKey;
  canonicalMessage: Uint8Array;
}): TransactionInstruction {
  if (params.signature.length !== 64) {
    throw new Error("Ed25519 signature must be exactly 64 bytes.");
  }

  if (params.canonicalMessage.length !== CANONICAL_RISK_MESSAGE_LEN) {
    throw new Error(
      `Canonical message must be exactly ${CANONICAL_RISK_MESSAGE_LEN} bytes.`,
    );
  }

  const data = Buffer.alloc(ED25519_INSTRUCTION_LEN);
  Buffer.from(ED25519_CANONICAL_HEADER).copy(data, 0);
  Buffer.from(params.signature).copy(data, 16);
  Buffer.from(params.verifierPublicKey.toBytes()).copy(data, 80);
  Buffer.from(params.canonicalMessage).copy(data, 112);

  return new TransactionInstruction({
    programId: Ed25519Program.programId,
    keys: [],
    data,
  });
}

export function deriveVaultPdas(params: {
  programId: PublicKey;
  vault: PublicKey;
}): {
  riskConfig: PublicKey;
  riskAssessment: PublicKey;
} {
  const [riskConfig] = PublicKey.findProgramAddressSync(
    [Buffer.from("risk_config"), params.vault.toBytes()],
    params.programId,
  );
  const [riskAssessment] = PublicKey.findProgramAddressSync(
    [Buffer.from("risk_assessment"), params.vault.toBytes()],
    params.programId,
  );

  return { riskConfig, riskAssessment };
}

/**
 * Builds the Anchor `verify_risk_score` instruction to place immediately after
 * the Ed25519 instruction in the same Solana transaction.
 */
export function buildVerifyRiskScoreInstruction(params: {
  programId: PublicKey;
  vault: PublicKey;
  recipient: PublicKey;
  amountLamports: bigint;
  riskScore: number;
  validUntil: bigint | number;
  riskConfig?: PublicKey;
  riskAssessment?: PublicKey;
}): TransactionInstruction {
  const pdas = deriveVaultPdas({
    programId: params.programId,
    vault: params.vault,
  });
  const riskConfig = params.riskConfig ?? pdas.riskConfig;
  const riskAssessment = params.riskAssessment ?? pdas.riskAssessment;

  const discriminator = crypto
    .createHash("sha256")
    .update("global:verify_risk_score")
    .digest()
    .subarray(0, 8);

  const validUntilBigInt =
    typeof params.validUntil === "bigint"
      ? params.validUntil
      : BigInt(Math.trunc(params.validUntil));

  const data = Buffer.alloc(8 + 32 + 8 + 1 + 8);
  discriminator.copy(data, 0);
  Buffer.from(params.recipient.toBytes()).copy(data, 8);
  data.writeBigUInt64LE(params.amountLamports, 40);
  data.writeUInt8(params.riskScore, 48);
  data.writeBigInt64LE(validUntilBigInt, 49);

  return new TransactionInstruction({
    programId: params.programId,
    keys: [
      { pubkey: params.vault, isSigner: false, isWritable: true },
      { pubkey: riskConfig, isSigner: false, isWritable: false },
      { pubkey: riskAssessment, isSigner: false, isWritable: true },
      { pubkey: SYSVAR_INSTRUCTIONS_PUBKEY, isSigner: false, isWritable: false },
    ],
    data,
  });
}

/**
 * Reads `VaultState.next_nonce` directly from the on-chain VaultState account
 * after validating account ownership, discriminator, stored authority, and canonical PDA.
 */
export async function fetchVaultNextNonce(params: {
  connection: Pick<Connection, "getAccountInfo">;
  vault: PublicKey;
  programId?: PublicKey;
  expectedAuthority?: PublicKey;
}): Promise<bigint> {
  const accountInfo = await params.connection.getAccountInfo(
    params.vault,
    "confirmed",
  );

  if (!accountInfo) {
    throw new Error(
      `VaultState account ${params.vault.toBase58()} was not found on-chain.`,
    );
  }

  if (params.programId && !accountInfo.owner.equals(params.programId)) {
    throw new Error(
      `VaultState account ${params.vault.toBase58()} is not owned by program ${params.programId.toBase58()}.`,
    );
  }

  if (accountInfo.data.length < VAULT_MIN_ACCOUNT_SIZE) {
    throw new Error(
      `VaultState account data is too short (${accountInfo.data.length} bytes).`,
    );
  }

  const decoded = decodeVaultStateAccount(accountInfo.data);

  if (
    params.expectedAuthority &&
    decoded.authority !== params.expectedAuthority.toBase58()
  ) {
    throw new Error(
      `VaultState authority mismatch: expected ${params.expectedAuthority.toBase58()}, on-chain authority is ${decoded.authority}.`,
    );
  }

  const programIdForPda =
    params.programId ?? new PublicKey(DEFAULT_AEGISSIG_PROGRAM_ID);
  const expectedPda = deriveGuardrailPdas(
    decoded.authority,
    programIdForPda.toBase58(),
  ).vault;

  if (!expectedPda.equals(params.vault)) {
    throw new Error(
      `Vault PDA ${params.vault.toBase58()} does not match canonical PDA ${expectedPda.toBase58()} for authority ${decoded.authority}.`,
    );
  }

  return Buffer.from(accountInfo.data).readBigUInt64LE(VAULT_NEXT_NONCE_OFFSET);
}
