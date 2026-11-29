import { PublicKey } from "@solana/web3.js";

export const DEFAULT_AEGISSIG_PROGRAM_ID =
  "14RMNyr6wBa49gM2Vtw4vC3kRFuTxSKCE2ph923VkpuF";

export const VAULT_STATE_MIN_SIZE = 82;
export const RISK_CONFIG_MIN_SIZE = 74;

/**
 * Exact 8-byte Anchor account discriminators from `src/lib/solana/idl/aegissig_guardrail.json`.
 */
export const VAULT_STATE_DISCRIMINATOR = Uint8Array.from([
  228, 196, 82, 165, 98, 210, 235, 152,
]);

export const RISK_CONFIG_DISCRIMINATOR = Uint8Array.from([
  201, 119, 245, 244, 40, 27, 0, 31,
]);

const TEXT_ENCODER = new TextEncoder();
const VAULT_SEED = TEXT_ENCODER.encode("vault");
const VAULT_SOL_SEED = TEXT_ENCODER.encode("vault_sol");
const RISK_CONFIG_SEED = TEXT_ENCODER.encode("risk_config");
const RISK_ASSESSMENT_SEED = TEXT_ENCODER.encode("risk_assessment");

export type VaultValidationStatus =
  | "ready"
  | "not_initialized"
  | "validation_failed"
  | "check_failed";

export interface DecodedVaultState {
  authority: string;
  custodyBump: number;
  spendLimitLamports: string;
  spentInWindowLamports: string;
  windowStartedAt: number;
  windowSeconds: number;
  nextNonce: string;
  bump: number;
}

export interface DecodedRiskConfig {
  vault: string;
  authorizedVerifier: string;
  maxRiskScore: number;
  bump: number;
}

export interface VaultValidationResult {
  status: VaultValidationStatus;
  programId: string;
  authorityAddress: string | null;
  vaultAddress: string;
  custodyAddress: string | null;
  riskConfigAddress: string | null;
  riskAssessmentAddress: string | null;
  vaultState: DecodedVaultState | null;
  riskConfig: DecodedRiskConfig | null;
  reason: string | null;
}

export interface AccountInfoLike {
  owner: PublicKey;
  data: Uint8Array;
}

export interface VaultRpcReader {
  getAccountInfo(
    publicKey: PublicKey,
    commitment?: "processed" | "confirmed" | "finalized",
  ): Promise<AccountInfoLike | null>;
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function deriveGuardrailPdas(
  authorityAddress: string,
  programIdAddress = DEFAULT_AEGISSIG_PROGRAM_ID,
): {
  programId: PublicKey;
  authority: PublicKey;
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
    authority,
    vault,
    custody,
    riskConfig,
    riskAssessment,
  };
}

export function deriveSubPdasFromVault(
  vaultAddress: string,
  programIdAddress = DEFAULT_AEGISSIG_PROGRAM_ID,
): {
  programId: PublicKey;
  vault: PublicKey;
  custody: PublicKey;
  riskConfig: PublicKey;
  riskAssessment: PublicKey;
} {
  const programId = new PublicKey(programIdAddress);
  const vault = new PublicKey(vaultAddress);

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

export function decodeVaultStateAccount(data: Uint8Array): DecodedVaultState {
  if (data.length < VAULT_STATE_MIN_SIZE) {
    throw new Error(
      `Invalid VaultState account data length: expected at least ${VAULT_STATE_MIN_SIZE} bytes, got ${data.length}.`,
    );
  }

  const bytes = new Uint8Array(data);
  const discriminator = bytes.slice(0, 8);
  if (!bytesEqual(discriminator, VAULT_STATE_DISCRIMINATOR)) {
    throw new Error(
      "Invalid VaultState account discriminator: account is not an AegisSig VaultState.",
    );
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const authority = new PublicKey(bytes.slice(8, 40)).toBase58();
  const custodyBump = bytes[40];
  const spendLimitLamports = view.getBigUint64(41, true).toString();
  const spentInWindowLamports = view.getBigUint64(49, true).toString();
  const windowStartedAt = Number(view.getBigInt64(57, true));
  const windowSeconds = Number(view.getBigInt64(65, true));
  const nextNonce = view.getBigUint64(73, true).toString();
  const bump = bytes[81];

  return {
    authority,
    custodyBump,
    spendLimitLamports,
    spentInWindowLamports,
    windowStartedAt,
    windowSeconds,
    nextNonce,
    bump,
  };
}

export function decodeRiskConfigAccount(data: Uint8Array): DecodedRiskConfig {
  if (data.length < RISK_CONFIG_MIN_SIZE) {
    throw new Error(
      `Invalid RiskConfig account data length: expected at least ${RISK_CONFIG_MIN_SIZE} bytes, got ${data.length}.`,
    );
  }

  const bytes = new Uint8Array(data);
  const discriminator = bytes.slice(0, 8);
  if (!bytesEqual(discriminator, RISK_CONFIG_DISCRIMINATOR)) {
    throw new Error(
      "Invalid RiskConfig account discriminator: account is not an AegisSig RiskConfig.",
    );
  }

  const vault = new PublicKey(bytes.slice(8, 40)).toBase58();
  const authorizedVerifier = new PublicKey(bytes.slice(40, 72)).toBase58();
  const maxRiskScore = bytes[72];
  const bump = bytes[73];

  return {
    vault,
    authorizedVerifier,
    maxRiskScore,
    bump,
  };
}

export function validateVaultAccountPair(params: {
  programId?: string;
  expectedAuthority?: string | null;
  requestedVaultAddress?: string | null;
  vaultAccountInfo: AccountInfoLike | null;
  riskConfigAccountInfo?: AccountInfoLike | null;
}): VaultValidationResult {
  const programIdStr = (params.programId ?? DEFAULT_AEGISSIG_PROGRAM_ID).trim();
  const programPubkey = new PublicKey(programIdStr);

  const expectedAuthority = params.expectedAuthority?.trim() || null;
  const requestedVault = params.requestedVaultAddress?.trim() || null;

  let derivedVaultAddress: string;
  let custodyAddress: string | null = null;
  let riskConfigAddress: string | null = null;
  let riskAssessmentAddress: string | null = null;

  if (expectedAuthority) {
    const pdas = deriveGuardrailPdas(expectedAuthority, programIdStr);
    derivedVaultAddress = pdas.vault.toBase58();
    custodyAddress = pdas.custody.toBase58();
    riskConfigAddress = pdas.riskConfig.toBase58();
    riskAssessmentAddress = pdas.riskAssessment.toBase58();

    if (requestedVault && requestedVault !== derivedVaultAddress) {
      return {
        status: "validation_failed",
        programId: programIdStr,
        authorityAddress: expectedAuthority,
        vaultAddress: requestedVault,
        custodyAddress,
        riskConfigAddress,
        riskAssessmentAddress,
        vaultState: null,
        riskConfig: null,
        reason: `Vault PDA mismatch: expected ${derivedVaultAddress} for authority ${expectedAuthority}, received ${requestedVault}.`,
      };
    }
  } else if (requestedVault) {
    const subPdas = deriveSubPdasFromVault(requestedVault, programIdStr);
    derivedVaultAddress = subPdas.vault.toBase58();
    custodyAddress = subPdas.custody.toBase58();
    riskConfigAddress = subPdas.riskConfig.toBase58();
    riskAssessmentAddress = subPdas.riskAssessment.toBase58();
  } else {
    return {
      status: "validation_failed",
      programId: programIdStr,
      authorityAddress: null,
      vaultAddress: "",
      custodyAddress: null,
      riskConfigAddress: null,
      riskAssessmentAddress: null,
      vaultState: null,
      riskConfig: null,
      reason: "Either authorityAddress or vaultAddress must be provided.",
    };
  }

  if (!params.vaultAccountInfo) {
    return {
      status: "not_initialized",
      programId: programIdStr,
      authorityAddress: expectedAuthority,
      vaultAddress: derivedVaultAddress,
      custodyAddress,
      riskConfigAddress,
      riskAssessmentAddress,
      vaultState: null,
      riskConfig: null,
      reason: `Vault PDA ${derivedVaultAddress} is not initialized on-chain.`,
    };
  }

  if (!params.vaultAccountInfo.owner.equals(programPubkey)) {
    return {
      status: "validation_failed",
      programId: programIdStr,
      authorityAddress: expectedAuthority,
      vaultAddress: derivedVaultAddress,
      custodyAddress,
      riskConfigAddress,
      riskAssessmentAddress,
      vaultState: null,
      riskConfig: null,
      reason: `Vault account owner mismatch: expected ${programIdStr}, got ${params.vaultAccountInfo.owner.toBase58()}.`,
    };
  }

  let vaultState: DecodedVaultState;
  try {
    vaultState = decodeVaultStateAccount(params.vaultAccountInfo.data);
  } catch (err) {
    return {
      status: "validation_failed",
      programId: programIdStr,
      authorityAddress: expectedAuthority,
      vaultAddress: derivedVaultAddress,
      custodyAddress,
      riskConfigAddress,
      riskAssessmentAddress,
      vaultState: null,
      riskConfig: null,
      reason:
        err instanceof Error ? err.message : "Failed to decode VaultState.",
    };
  }

  if (expectedAuthority && vaultState.authority !== expectedAuthority) {
    return {
      status: "validation_failed",
      programId: programIdStr,
      authorityAddress: expectedAuthority,
      vaultAddress: derivedVaultAddress,
      custodyAddress,
      riskConfigAddress,
      riskAssessmentAddress,
      vaultState,
      riskConfig: null,
      reason: `VaultState authority mismatch: expected ${expectedAuthority}, on-chain authority is ${vaultState.authority}.`,
    };
  }

  // Verify the vault PDA matches [b"vault", decoded.authority] under programId
  const canonicalFromDecoded = deriveGuardrailPdas(
    vaultState.authority,
    programIdStr,
  );
  if (canonicalFromDecoded.vault.toBase58() !== derivedVaultAddress) {
    return {
      status: "validation_failed",
      programId: programIdStr,
      authorityAddress: expectedAuthority ?? vaultState.authority,
      vaultAddress: derivedVaultAddress,
      custodyAddress,
      riskConfigAddress,
      riskAssessmentAddress,
      vaultState,
      riskConfig: null,
      reason: `Vault PDA ${derivedVaultAddress} does not match canonical PDA ${canonicalFromDecoded.vault.toBase58()} for authority ${vaultState.authority}.`,
    };
  }

  let riskConfig: DecodedRiskConfig | null = null;
  if (params.riskConfigAccountInfo !== undefined) {
    if (!params.riskConfigAccountInfo) {
      return {
        status: "validation_failed",
        programId: programIdStr,
        authorityAddress: expectedAuthority ?? vaultState.authority,
        vaultAddress: derivedVaultAddress,
        custodyAddress,
        riskConfigAddress,
        riskAssessmentAddress,
        vaultState,
        riskConfig: null,
        reason: `RiskConfig PDA ${riskConfigAddress} is missing for initialized Vault ${derivedVaultAddress}.`,
      };
    }
    if (!params.riskConfigAccountInfo.owner.equals(programPubkey)) {
      return {
        status: "validation_failed",
        programId: programIdStr,
        authorityAddress: expectedAuthority ?? vaultState.authority,
        vaultAddress: derivedVaultAddress,
        custodyAddress,
        riskConfigAddress,
        riskAssessmentAddress,
        vaultState,
        riskConfig: null,
        reason: `RiskConfig owner mismatch: expected ${programIdStr}, got ${params.riskConfigAccountInfo.owner.toBase58()}.`,
      };
    }
    try {
      riskConfig = decodeRiskConfigAccount(params.riskConfigAccountInfo.data);
    } catch (err) {
      return {
        status: "validation_failed",
        programId: programIdStr,
        authorityAddress: expectedAuthority ?? vaultState.authority,
        vaultAddress: derivedVaultAddress,
        custodyAddress,
        riskConfigAddress,
        riskAssessmentAddress,
        vaultState,
        riskConfig: null,
        reason:
          err instanceof Error ? err.message : "Failed to decode RiskConfig.",
      };
    }
    if (riskConfig.vault !== derivedVaultAddress) {
      return {
        status: "validation_failed",
        programId: programIdStr,
        authorityAddress: expectedAuthority ?? vaultState.authority,
        vaultAddress: derivedVaultAddress,
        custodyAddress,
        riskConfigAddress,
        riskAssessmentAddress,
        vaultState,
        riskConfig,
        reason: `RiskConfig vault mismatch: expected ${derivedVaultAddress}, got ${riskConfig.vault}.`,
      };
    }
  }

  return {
    status: "ready",
    programId: programIdStr,
    authorityAddress: expectedAuthority ?? vaultState.authority,
    vaultAddress: derivedVaultAddress,
    custodyAddress,
    riskConfigAddress,
    riskAssessmentAddress,
    vaultState,
    riskConfig,
    reason: null,
  };
}

export async function checkOnChainVaultStatus(params: {
  connection: VaultRpcReader;
  programId?: string;
  authorityAddress?: string | null;
  vaultAddress?: string | null;
  includeRiskConfig?: boolean;
}): Promise<VaultValidationResult> {
  const programIdStr = (params.programId ?? DEFAULT_AEGISSIG_PROGRAM_ID).trim();
  const expectedAuthority = params.authorityAddress?.trim() || null;
  const requestedVault = params.vaultAddress?.trim() || null;

  let targetVaultPubkey: PublicKey;
  let riskConfigPubkey: PublicKey | null = null;
  let custodyAddress: string | null = null;
  let riskAssessmentAddress: string | null = null;

  try {
    if (expectedAuthority) {
      const pdas = deriveGuardrailPdas(expectedAuthority, programIdStr);
      if (requestedVault && requestedVault !== pdas.vault.toBase58()) {
        return validateVaultAccountPair({
          programId: programIdStr,
          expectedAuthority,
          requestedVaultAddress: requestedVault,
          vaultAccountInfo: null,
        });
      }
      targetVaultPubkey = pdas.vault;
      riskConfigPubkey = pdas.riskConfig;
      custodyAddress = pdas.custody.toBase58();
      riskAssessmentAddress = pdas.riskAssessment.toBase58();
    } else if (requestedVault) {
      const subPdas = deriveSubPdasFromVault(requestedVault, programIdStr);
      targetVaultPubkey = subPdas.vault;
      riskConfigPubkey = subPdas.riskConfig;
      custodyAddress = subPdas.custody.toBase58();
      riskAssessmentAddress = subPdas.riskAssessment.toBase58();
    } else {
      return validateVaultAccountPair({
        programId: programIdStr,
        expectedAuthority: null,
        requestedVaultAddress: null,
        vaultAccountInfo: null,
      });
    }
  } catch (err) {
    return {
      status: "validation_failed",
      programId: programIdStr,
      authorityAddress: expectedAuthority,
      vaultAddress: requestedVault ?? "",
      custodyAddress: null,
      riskConfigAddress: null,
      riskAssessmentAddress: null,
      vaultState: null,
      riskConfig: null,
      reason:
        err instanceof Error
          ? err.message
          : "Invalid Vault or Authority public key.",
    };
  }

  try {
    const [vaultAccountInfo, riskConfigAccountInfo] = await Promise.all([
      params.connection.getAccountInfo(targetVaultPubkey, "confirmed"),
      params.includeRiskConfig && riskConfigPubkey
        ? params.connection.getAccountInfo(riskConfigPubkey, "confirmed")
        : Promise.resolve(undefined),
    ]);

    return validateVaultAccountPair({
      programId: programIdStr,
      expectedAuthority,
      requestedVaultAddress: targetVaultPubkey.toBase58(),
      vaultAccountInfo,
      riskConfigAccountInfo,
    });
  } catch (err) {
    return {
      status: "check_failed",
      programId: programIdStr,
      authorityAddress: expectedAuthority,
      vaultAddress: targetVaultPubkey.toBase58(),
      custodyAddress,
      riskConfigAddress: riskConfigPubkey ? riskConfigPubkey.toBase58() : null,
      riskAssessmentAddress,
      vaultState: null,
      riskConfig: null,
      reason:
        err instanceof Error
          ? `RPC check failed: ${err.message}`
          : "RPC check failed while reading Vault account.",
    };
  }
}
