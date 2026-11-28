import bs58 from "bs58";
import {
  AddressLookupTableAccount,
  PublicKey,
  SystemInstruction,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
  type AccountInfo,
  type ParsedAccountData,
  type ParsedInstruction,
  type PartiallyDecodedInstruction,
  type SimulatedTransactionAccountInfo,
} from "@solana/web3.js";
import {
  ACCOUNT_SIZE,
  AuthorityType,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  decodeApproveCheckedInstruction,
  decodeApproveInstruction,
  decodeCloseAccountInstruction,
  decodeSetAuthorityInstruction,
  decodeTransferCheckedInstruction,
  decodeTransferInstruction,
  unpackAccount,
  type Account as UnpackedTokenAccount,
} from "@solana/spl-token";
import type { RiskLevel, SolanaNetwork } from "@/types/common.types";
import type {
  ActiveTokenDelegation,
  SimulatedInstructionSignal,
  SolBalanceDelta,
  TokenBalanceDelta,
  TokenDelegationCheckResult,
  TransactionSimulationResult,
} from "@/features/scanner/types/scanner.types";
import {
  formatLamportsToSolString,
  getSolanaConnection,
  parseSolanaPublicKey,
} from "./connection";

/** Solana packet MTU ceiling for raw serialized transactions. */
const MAX_SERIALIZED_TX_BYTES = 1232;
/** Max accounts accepted by a single getMultipleAccountsInfo RPC call. */
const MAX_SIMULATION_ACCOUNT_FETCH = 100;
/** Unlimited or near-unlimited SPL allowance threshold (2^63 - 1). */
const UNLIMITED_ALLOWANCE_THRESHOLD = BigInt("9223372036854775807");
/** 1 SOL in integer lamports for high-value native transfer alerts. */
const HIGH_VALUE_SOL_TRANSFER_LAMPORTS = BigInt(1_000_000_000);

const BASE64_REGEX =
  /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

function isTokenProgram(programId: PublicKey): boolean {
  return (
    programId.equals(TOKEN_PROGRAM_ID) ||
    programId.equals(TOKEN_2022_PROGRAM_ID)
  );
}

function decodeTransactionFromBase64(serializedBase64: string): {
  versionedTx: VersionedTransaction;
  transactionVersion: "legacy" | "v0";
} {
  const normalized = serializedBase64.replace(/\s+/g, "");
  if (!normalized || !BASE64_REGEX.test(normalized)) {
    throw new Error("Invalid base64 transaction payload.");
  }

  const rawBytes = Buffer.from(normalized, "base64");
  if (rawBytes.length === 0 || rawBytes.length > MAX_SERIALIZED_TX_BYTES) {
    throw new Error(
      `Serialized transaction byte length (${rawBytes.length}) must be between 1 and ${MAX_SERIALIZED_TX_BYTES} bytes.`,
    );
  }

  try {
    const versionedTx = VersionedTransaction.deserialize(rawBytes);
    const transactionVersion =
      versionedTx.version === "legacy" ? "legacy" : "v0";
    return { versionedTx, transactionVersion };
  } catch {
    const legacyTx = Transaction.from(rawBytes);
    const message = legacyTx.compileMessage();
    return {
      versionedTx: new VersionedTransaction(message),
      transactionVersion: "legacy",
    };
  }
}

async function resolveLookupTables(
  versionedTx: VersionedTransaction,
  network: SolanaNetwork,
): Promise<AddressLookupTableAccount[]> {
  const message = versionedTx.message;
  if (!("addressTableLookups" in message) || message.addressTableLookups.length === 0) {
    return [];
  }

  const connection = getSolanaConnection(network);
  const lookupPromises = message.addressTableLookups.map(async (lookup) => {
    const res = await connection.getAddressLookupTable(lookup.accountKey);
    return res.value;
  });

  const resolved = await Promise.all(lookupPromises);
  return resolved.filter(
    (account): account is AddressLookupTableAccount => account !== null,
  );
}

function tryUnpackTokenAccount(
  address: PublicKey,
  info: AccountInfo<Buffer> | null,
): UnpackedTokenAccount | null {
  if (!info || info.data.length < ACCOUNT_SIZE) {
    return null;
  }

  if (!isTokenProgram(info.owner)) {
    return null;
  }

  try {
    return unpackAccount(address, info, info.owner);
  } catch {
    return null;
  }
}

function tryUnpackSimulatedTokenAccount(
  address: PublicKey,
  simAccount: SimulatedTransactionAccountInfo | null | undefined,
): UnpackedTokenAccount | null {
  if (!simAccount || !Array.isArray(simAccount.data) || !simAccount.data[0]) {
    return null;
  }

  let ownerProgram: PublicKey;
  try {
    ownerProgram = new PublicKey(simAccount.owner);
  } catch {
    return null;
  }

  if (!isTokenProgram(ownerProgram)) {
    return null;
  }

  const buffer = Buffer.from(simAccount.data[0], "base64");
  if (buffer.length < ACCOUNT_SIZE) {
    return null;
  }

  const accountInfo: AccountInfo<Buffer> = {
    executable: simAccount.executable,
    owner: ownerProgram,
    lamports: simAccount.lamports,
    data: buffer,
    rentEpoch: simAccount.rentEpoch,
  };

  try {
    return unpackAccount(address, accountInfo, ownerProgram);
  } catch {
    return null;
  }
}

function formatAuthorityTypeName(authorityType: AuthorityType): string {
  switch (authorityType) {
    case AuthorityType.MintTokens:
      return "MintTokens";
    case AuthorityType.FreezeAccount:
      return "FreezeAccount";
    case AuthorityType.AccountOwner:
      return "AccountOwner";
    case AuthorityType.CloseAccount:
      return "CloseAccount";
    case AuthorityType.PermanentDelegate:
      return "PermanentDelegate";
    default:
      return `AuthorityType(${String(authorityType)})`;
  }
}

function inspectTokenInstruction(
  instruction: TransactionInstruction,
  instructionIndex: number,
  isInnerInstruction: boolean,
  targetWallet?: string,
): SimulatedInstructionSignal | null {
  const programId = instruction.programId;
  const programIdStr = programId.toBase58();

  try {
    const decoded = decodeSetAuthorityInstruction(instruction, programId);
    const authorityTypeName = formatAuthorityTypeName(decoded.data.authorityType);
    const newAuth = decoded.data.newAuthority?.toBase58() ?? null;
    const currentAuth = decoded.keys.currentAuthority.pubkey.toBase58();
    const accountAddr = decoded.keys.account.pubkey.toBase58();
    const isCriticalAuthorityTransfer =
      decoded.data.authorityType === AuthorityType.AccountOwner ||
      decoded.data.authorityType === AuthorityType.CloseAccount ||
      decoded.data.authorityType === AuthorityType.PermanentDelegate;

    const severity: RiskLevel = isCriticalAuthorityTransfer ? "critical" : "high";

    return {
      instructionIndex,
      isInnerInstruction,
      programId: programIdStr,
      kind: "spl_set_authority",
      severity,
      summary: `SPL SetAuthority (${authorityTypeName}) on token account ${accountAddr} from ${currentAuth} to ${newAuth ?? "None (revoked)"}.`,
      accountsInvolved: [accountAddr, currentAuth, ...(newAuth ? [newAuth] : [])],
      authorityTarget: accountAddr,
      destinationAddress: newAuth ?? undefined,
    };
  } catch {
    // Not SetAuthority
  }

  try {
    const decoded = decodeApproveCheckedInstruction(instruction, programId);
    const amountRaw = decoded.data.amount;
    const accountAddr = decoded.keys.account.pubkey.toBase58();
    const mintAddr = decoded.keys.mint.pubkey.toBase58();
    const delegateAddr = decoded.keys.delegate.pubkey.toBase58();
    const ownerAddr = decoded.keys.owner.pubkey.toBase58();
    const isUnlimited = amountRaw >= UNLIMITED_ALLOWANCE_THRESHOLD;
    const isThirdPartyDelegate = targetWallet
      ? delegateAddr !== targetWallet && delegateAddr !== ownerAddr
      : delegateAddr !== ownerAddr;
    const severity: RiskLevel = isUnlimited
      ? "critical"
      : isThirdPartyDelegate
        ? "high"
        : "medium";

    return {
      instructionIndex,
      isInnerInstruction,
      programId: programIdStr,
      kind: "spl_approve_checked",
      severity,
      summary: isUnlimited
        ? `Unlimited/near-max SPL ApproveChecked (${amountRaw.toString()} raw units) granted to delegate ${delegateAddr} on ${accountAddr}.`
        : `SPL ApproveChecked (${amountRaw.toString()} raw units, decimals ${decoded.data.decimals}) granted to delegate ${delegateAddr}.`,
      accountsInvolved: [accountAddr, mintAddr, delegateAddr, ownerAddr],
      delegateAddress: delegateAddr,
      mintAddress: mintAddr,
      rawAmount: amountRaw.toString(),
      isUnlimitedAllowance: isUnlimited,
    };
  } catch {
    // Not ApproveChecked
  }

  try {
    const decoded = decodeApproveInstruction(instruction, programId);
    const amountRaw = decoded.data.amount;
    const accountAddr = decoded.keys.account.pubkey.toBase58();
    const delegateAddr = decoded.keys.delegate.pubkey.toBase58();
    const ownerAddr = decoded.keys.owner.pubkey.toBase58();
    const isUnlimited = amountRaw >= UNLIMITED_ALLOWANCE_THRESHOLD;
    const isThirdPartyDelegate = targetWallet
      ? delegateAddr !== targetWallet && delegateAddr !== ownerAddr
      : delegateAddr !== ownerAddr;
    const severity: RiskLevel = isUnlimited
      ? "critical"
      : isThirdPartyDelegate
        ? "high"
        : "medium";

    return {
      instructionIndex,
      isInnerInstruction,
      programId: programIdStr,
      kind: "spl_approve",
      severity,
      summary: isUnlimited
        ? `Unlimited/near-max SPL Approve (${amountRaw.toString()} raw base units) granted to delegate ${delegateAddr} on ${accountAddr}.`
        : `SPL Approve (${amountRaw.toString()} raw base units) granted to delegate ${delegateAddr}.`,
      accountsInvolved: [accountAddr, delegateAddr, ownerAddr],
      delegateAddress: delegateAddr,
      rawAmount: amountRaw.toString(),
      isUnlimitedAllowance: isUnlimited,
    };
  } catch {
    // Not Approve
  }

  try {
    const decoded = decodeCloseAccountInstruction(instruction, programId);
    const accountAddr = decoded.keys.account.pubkey.toBase58();
    const destinationAddr = decoded.keys.destination.pubkey.toBase58();
    const authorityAddr = decoded.keys.authority.pubkey.toBase58();
    const externalDestination = destinationAddr !== authorityAddr;

    return {
      instructionIndex,
      isInnerInstruction,
      programId: programIdStr,
      kind: "spl_close_account",
      severity: externalDestination ? "high" : "low",
      summary: `SPL CloseAccount on ${accountAddr} sending rent lamports to ${destinationAddr}.`,
      accountsInvolved: [accountAddr, destinationAddr, authorityAddr],
      destinationAddress: destinationAddr,
    };
  } catch {
    // Not CloseAccount
  }

  try {
    const decoded = decodeTransferCheckedInstruction(instruction, programId);
    const amountRaw = decoded.data.amount;
    const sourceAddr = decoded.keys.source.pubkey.toBase58();
    const mintAddr = decoded.keys.mint.pubkey.toBase58();
    const destinationAddr = decoded.keys.destination.pubkey.toBase58();
    const ownerAddr = decoded.keys.owner.pubkey.toBase58();

    return {
      instructionIndex,
      isInnerInstruction,
      programId: programIdStr,
      kind: "spl_transfer_checked",
      severity: "low",
      summary: `SPL TransferChecked of ${amountRaw.toString()} raw base units (decimals ${decoded.data.decimals}) from ${sourceAddr} to ${destinationAddr}.`,
      accountsInvolved: [sourceAddr, mintAddr, destinationAddr, ownerAddr],
      destinationAddress: destinationAddr,
      mintAddress: mintAddr,
      rawAmount: amountRaw.toString(),
    };
  } catch {
    // Not TransferChecked
  }

  try {
    const decoded = decodeTransferInstruction(instruction, programId);
    const amountRaw = decoded.data.amount;
    const sourceAddr = decoded.keys.source.pubkey.toBase58();
    const destinationAddr = decoded.keys.destination.pubkey.toBase58();
    const ownerAddr = decoded.keys.owner.pubkey.toBase58();

    return {
      instructionIndex,
      isInnerInstruction,
      programId: programIdStr,
      kind: "spl_transfer",
      severity: "low",
      summary: `SPL Transfer of ${amountRaw.toString()} raw base units from ${sourceAddr} to ${destinationAddr}.`,
      accountsInvolved: [sourceAddr, destinationAddr, ownerAddr],
      destinationAddress: destinationAddr,
      rawAmount: amountRaw.toString(),
    };
  } catch {
    // Not Transfer
  }

  return null;
}

function inspectSystemInstruction(
  instruction: TransactionInstruction,
  instructionIndex: number,
  isInnerInstruction: boolean,
  targetWallet?: string,
): SimulatedInstructionSignal | null {
  try {
    const ixType = SystemInstruction.decodeInstructionType(instruction);

    if (ixType === "Assign" || ixType === "AssignWithSeed") {
      const decoded =
        ixType === "Assign"
          ? SystemInstruction.decodeAssign(instruction)
          : SystemInstruction.decodeAssignWithSeed(instruction);
      const accountAddr = decoded.accountPubkey.toBase58();
      const newOwnerAddr = decoded.programId.toBase58();

      return {
        instructionIndex,
        isInnerInstruction,
        programId: SystemProgram.programId.toBase58(),
        kind: "system_assign",
        severity: "critical",
        summary: `System ${ixType} reassigns account ${accountAddr} ownership to program ${newOwnerAddr}.`,
        accountsInvolved: [accountAddr, newOwnerAddr],
        authorityTarget: accountAddr,
        destinationAddress: newOwnerAddr,
      };
    }

    if (ixType === "Transfer" || ixType === "TransferWithSeed") {
      const decoded =
        ixType === "Transfer"
          ? SystemInstruction.decodeTransfer(instruction)
          : SystemInstruction.decodeTransferWithSeed(instruction);
      const lamports = BigInt(decoded.lamports);
      const fromAddr = decoded.fromPubkey.toBase58();
      const toAddr = decoded.toPubkey.toBase58();
      const isOutgoingFromTarget = targetWallet ? fromAddr === targetWallet : true;
      const severity: RiskLevel =
        isOutgoingFromTarget && lamports >= HIGH_VALUE_SOL_TRANSFER_LAMPORTS
          ? "medium"
          : "low";

      return {
        instructionIndex,
        isInnerInstruction,
        programId: SystemProgram.programId.toBase58(),
        kind: "system_transfer",
        severity,
        summary: `System ${ixType} of ${lamports.toString()} lamports (${formatLamportsToSolString(lamports)} SOL) from ${fromAddr} to ${toAddr}.`,
        accountsInvolved: [fromAddr, toAddr],
        destinationAddress: toAddr,
        rawAmount: lamports.toString(),
      };
    }
  } catch {
    return null;
  }

  return null;
}

function inspectTransactionInstruction(
  instruction: TransactionInstruction,
  instructionIndex: number,
  isInnerInstruction: boolean,
  targetWallet?: string,
): SimulatedInstructionSignal | null {
  if (isTokenProgram(instruction.programId)) {
    return inspectTokenInstruction(
      instruction,
      instructionIndex,
      isInnerInstruction,
      targetWallet,
    );
  }

  if (instruction.programId.equals(SystemProgram.programId)) {
    return inspectSystemInstruction(
      instruction,
      instructionIndex,
      isInnerInstruction,
      targetWallet,
    );
  }

  return null;
}

function inspectParsedInnerInstruction(
  innerIx: ParsedInstruction,
  instructionIndex: number,
  targetWallet?: string,
): SimulatedInstructionSignal | null {
  const programIdStr =
    typeof innerIx.programId === "string"
      ? innerIx.programId
      : innerIx.programId.toBase58();
  const parsed = innerIx.parsed as
    | { type?: unknown; info?: Record<string, unknown> }
    | undefined;

  if (!parsed || typeof parsed.type !== "string" || !parsed.info) {
    return null;
  }

  const info = parsed.info;
  if (parsed.type === "setAuthority") {
    const accountAddr = typeof info.account === "string" ? info.account : "unknown";
    const newAuthority =
      typeof info.newAuthority === "string" ? info.newAuthority : undefined;
    const authorityType =
      typeof info.authorityType === "string" ? info.authorityType : "Unknown";
    const isCritical =
      authorityType === "accountOwner" ||
      authorityType === "closeAccount" ||
      authorityType === "permanentDelegate";

    return {
      instructionIndex,
      isInnerInstruction: true,
      programId: programIdStr,
      kind: "spl_set_authority",
      severity: isCritical ? "critical" : "high",
      summary: `Inner CPI SPL SetAuthority (${authorityType}) on ${accountAddr} to ${newAuthority ?? "None"}.`,
      accountsInvolved: [accountAddr, ...(newAuthority ? [newAuthority] : [])],
      authorityTarget: accountAddr,
      destinationAddress: newAuthority,
    };
  }

  if (parsed.type === "approve" || parsed.type === "approveChecked") {
    const delegateAddr =
      typeof info.delegate === "string" ? info.delegate : "unknown";
    const sourceAddr = typeof info.source === "string" ? info.source : "unknown";
    const ownerAddr = typeof info.owner === "string" ? info.owner : "unknown";
    const rawAmountStr =
      typeof info.amount === "string"
        ? info.amount
        : typeof (info.tokenAmount as { amount?: unknown } | undefined)?.amount ===
            "string"
          ? String((info.tokenAmount as { amount: string }).amount)
          : "0";
    const rawAmount = parseNumericTokenBalanceRaw(rawAmountStr);
    const isUnlimited = rawAmount >= UNLIMITED_ALLOWANCE_THRESHOLD;
    const isThirdParty = targetWallet
      ? delegateAddr !== targetWallet && delegateAddr !== ownerAddr
      : delegateAddr !== ownerAddr;

    return {
      instructionIndex,
      isInnerInstruction: true,
      programId: programIdStr,
      kind:
        parsed.type === "approveChecked"
          ? "spl_approve_checked"
          : "spl_approve",
      severity: isUnlimited ? "critical" : isThirdParty ? "high" : "medium",
      summary: `Inner CPI SPL ${parsed.type} (${rawAmount.toString()} raw base units) granted to delegate ${delegateAddr} on ${sourceAddr}.`,
      accountsInvolved: [sourceAddr, delegateAddr, ownerAddr],
      delegateAddress: delegateAddr,
      rawAmount: rawAmount.toString(),
      isUnlimitedAllowance: isUnlimited,
    };
  }

  if (parsed.type === "assign" || parsed.type === "assignWithSeed") {
    const accountAddr = typeof info.account === "string" ? info.account : "unknown";
    const ownerAddr = typeof info.owner === "string" ? info.owner : "unknown";

    return {
      instructionIndex,
      isInnerInstruction: true,
      programId: programIdStr,
      kind: "system_assign",
      severity: "critical",
      summary: `Inner CPI System ${parsed.type} reassigns ${accountAddr} ownership to ${ownerAddr}.`,
      accountsInvolved: [accountAddr, ownerAddr],
      authorityTarget: accountAddr,
      destinationAddress: ownerAddr,
    };
  }

  return null;
}

function inspectPartiallyDecodedInnerInstruction(
  innerIx: PartiallyDecodedInstruction,
  instructionIndex: number,
  targetWallet?: string,
): SimulatedInstructionSignal | null {
  try {
    const programId =
      innerIx.programId instanceof PublicKey
        ? innerIx.programId
        : new PublicKey(innerIx.programId);
    const accounts = innerIx.accounts.map((acc) =>
      acc instanceof PublicKey ? acc : new PublicKey(acc),
    );
    const decodedBytes = bs58.decode(innerIx.data);
    const txIx = new TransactionInstruction({
      programId,
      keys: accounts.map((pubkey) => ({
        pubkey,
        isSigner: false,
        isWritable: true,
      })),
      data: Buffer.from(decodedBytes),
    });

    return inspectTransactionInstruction(
      txIx,
      instructionIndex,
      true,
      targetWallet,
    );
  } catch {
    return null;
  }
}

function extractAddressKeysFromMessage(
  versionedTx: VersionedTransaction,
  lookupTables: AddressLookupTableAccount[],
): PublicKey[] {
  const accountKeys = versionedTx.message.getAccountKeys({
    addressLookupTableAccounts: lookupTables,
  });

  const keys: PublicKey[] = [];
  for (let i = 0; i < accountKeys.length; i += 1) {
    const key = accountKeys.get(i);
    if (key) {
      keys.push(key);
    }
  }
  return keys;
}

function parseNumericTokenBalanceRaw(amountField: string | undefined): bigint {
  if (!amountField || !/^\d+$/.test(amountField)) {
    return BigInt(0);
  }
  return BigInt(amountField);
}

/**
 * Deserializes a base64 Solana transaction, dissects instructions statically,
 * executes RPC simulateTransaction without signature verification, and computes
 * integer-exact SOL (lamports) & SPL token balance deltas.
 */
export async function simulateSerializedTransaction(params: {
  serializedTransaction: string;
  network: SolanaNetwork;
  targetWallet?: string;
}): Promise<TransactionSimulationResult> {
  const { serializedTransaction, network, targetWallet } = params;

  const { versionedTx, transactionVersion } = decodeTransactionFromBase64(
    serializedTransaction,
  );
  const connection = getSolanaConnection(network);

  let lookupTables: AddressLookupTableAccount[] = [];
  try {
    lookupTables = await resolveLookupTables(versionedTx, network);
  } catch {
    lookupTables = [];
  }

  const allAccountKeys = extractAddressKeysFromMessage(versionedTx, lookupTables);
  const feePayer = allAccountKeys[0]?.toBase58() ?? targetWallet ?? "";
  const effectiveTarget = targetWallet ?? feePayer;

  let decompiledInstructions: TransactionInstruction[] = [];
  try {
    const txMessage = TransactionMessage.decompile(versionedTx.message, {
      addressLookupTableAccounts: lookupTables,
    });
    decompiledInstructions = txMessage.instructions;
  } catch {
    decompiledInstructions = [];
  }

  const instructionSignals: SimulatedInstructionSignal[] = [];
  const programIdSet = new Set<string>();

  for (let i = 0; i < decompiledInstructions.length; i += 1) {
    const ix = decompiledInstructions[i];
    programIdSet.add(ix.programId.toBase58());
    const signal = inspectTransactionInstruction(ix, i, false, effectiveTarget);
    if (signal) {
      instructionSignals.push(signal);
    }
  }

  const candidateKeys = allAccountKeys.slice(0, MAX_SIMULATION_ACCOUNT_FETCH);
  const candidateAddresses = candidateKeys.map((k) => k.toBase58());

  let preAccountInfos: Array<AccountInfo<Buffer> | null> = [];
  let simulationStateAvailable = true;
  let simulationRpcError: string | undefined;

  try {
    preAccountInfos = await connection.getMultipleAccountsInfo(candidateKeys);
  } catch (err) {
    simulationStateAvailable = false;
    simulationRpcError =
      err instanceof Error
        ? `Failed to fetch pre-simulation account state: ${err.message}`
        : "Failed to fetch pre-simulation account state.";
  }

  let simValue: Awaited<ReturnType<typeof connection.simulateTransaction>>["value"] | null =
    null;

  try {
    const simResult = await connection.simulateTransaction(versionedTx, {
      sigVerify: false,
      replaceRecentBlockhash: true,
      innerInstructions: true,
      accounts: {
        encoding: "base64",
        addresses: candidateAddresses,
      },
    });
    simValue = simResult.value;
  } catch (err) {
    // Some RPC nodes reject innerInstructions on simulateTransaction; retry once without it.
    try {
      const fallbackSim = await connection.simulateTransaction(versionedTx, {
        sigVerify: false,
        replaceRecentBlockhash: true,
        accounts: {
          encoding: "base64",
          addresses: candidateAddresses,
        },
      });
      simValue = fallbackSim.value;
    } catch (fallbackErr) {
      simulationStateAvailable = false;
      simulationRpcError =
        fallbackErr instanceof Error
          ? fallbackErr.message
          : err instanceof Error
            ? err.message
            : "Solana simulateTransaction RPC call failed.";
    }
  }

  // Inspect any inner CPI instructions returned by RPC simulation
  if (simValue?.innerInstructions) {
    for (const innerGroup of simValue.innerInstructions) {
      for (const innerIx of innerGroup.instructions) {
        const innerProgramId =
          typeof innerIx.programId === "string"
            ? innerIx.programId
            : innerIx.programId.toBase58();
        programIdSet.add(innerProgramId);

        const innerSignal =
          "parsed" in innerIx
            ? inspectParsedInnerInstruction(
                innerIx,
                innerGroup.index,
                effectiveTarget,
              )
            : inspectPartiallyDecodedInnerInstruction(
                innerIx,
                innerGroup.index,
                effectiveTarget,
              );

        if (innerSignal) {
          instructionSignals.push(innerSignal);
        }
      }
    }
  }

  const solDeltas: SolBalanceDelta[] = [];
  const tokenDeltas: TokenBalanceDelta[] = [];

  if (simValue && preAccountInfos.length === candidateKeys.length) {
    const postAccounts = simValue.accounts ?? [];

    for (let i = 0; i < candidateKeys.length; i += 1) {
      const pubkey = candidateKeys[i];
      const addressStr = pubkey.toBase58();
      const preInfo = preAccountInfos[i];
      const postInfo = postAccounts[i];

      if (preInfo && postInfo) {
        const preLamports = BigInt(Math.trunc(preInfo.lamports));
        const postLamports = BigInt(Math.trunc(postInfo.lamports));
        const deltaLamports = postLamports - preLamports;

        if (deltaLamports !== BigInt(0)) {
          solDeltas.push({
            address: addressStr,
            preLamports: preLamports.toString(),
            postLamports: postLamports.toString(),
            deltaLamports: deltaLamports.toString(),
          });
        }

        const preTokenUnpacked = tryUnpackTokenAccount(pubkey, preInfo);
        const postTokenUnpacked = tryUnpackSimulatedTokenAccount(pubkey, postInfo);

        if (preTokenUnpacked && postTokenUnpacked) {
          const preRaw = preTokenUnpacked.amount;
          const postRaw = postTokenUnpacked.amount;
          const deltaRaw = postRaw - preRaw;
          const preDelegate = preTokenUnpacked.delegate?.toBase58() ?? null;
          const postDelegate = postTokenUnpacked.delegate?.toBase58() ?? null;
          const delegateChanged =
            postDelegate !== null && postDelegate !== preDelegate;
          const delegatedAmountIncreased =
            postTokenUnpacked.delegatedAmount > preTokenUnpacked.delegatedAmount;

          if (deltaRaw !== BigInt(0) || delegateChanged || delegatedAmountIncreased) {
            tokenDeltas.push({
              tokenAccount: addressStr,
              mint: postTokenUnpacked.mint.toBase58(),
              owner: postTokenUnpacked.owner.toBase58(),
              decimals: null,
              preAmountRaw: preRaw.toString(),
              postAmountRaw: postRaw.toString(),
              deltaAmountRaw: deltaRaw.toString(),
              newDelegate: postDelegate,
              newDelegatedAmountRaw: postDelegate
                ? postTokenUnpacked.delegatedAmount.toString()
                : null,
            });
          }
        }
      }
    }
  }

  // Flag sudden SOL or SPL token drain relative to pre-simulation balance
  for (const solDelta of solDeltas) {
    if (effectiveTarget && solDelta.address === effectiveTarget) {
      const preLamports = BigInt(solDelta.preLamports);
      const deltaLamports = BigInt(solDelta.deltaLamports);
      if (deltaLamports < BigInt(0) && preLamports > BigInt(0)) {
        const outflowLamports = -deltaLamports;
        // Integer percentage check: outflow * 100 >= pre * 80 (avoids float division)
        const isMajorDrain =
          outflowLamports * BigInt(100) >= preLamports * BigInt(80);
        if (isMajorDrain) {
          instructionSignals.push({
            instructionIndex: -1,
            isInnerInstruction: false,
            programId: SystemProgram.programId.toBase58(),
            kind: "system_transfer",
            severity: "critical",
            summary: `Simulated sudden SOL balance drain on ${solDelta.address}: -${outflowLamports.toString()} lamports (-${formatLamportsToSolString(outflowLamports)} SOL) out of ${preLamports.toString()} lamports (>=80% balance outflow).`,
            accountsInvolved: [solDelta.address],
            rawAmount: outflowLamports.toString(),
          });
        }
      }
    }
  }

  for (const tokenDelta of tokenDeltas) {
    if (effectiveTarget && tokenDelta.owner === effectiveTarget) {
      const preRaw = BigInt(tokenDelta.preAmountRaw);
      const deltaRaw = BigInt(tokenDelta.deltaAmountRaw);
      if (deltaRaw < BigInt(0) && preRaw > BigInt(0)) {
        const outflowRaw = -deltaRaw;
        const isMajorDrain = outflowRaw * BigInt(100) >= preRaw * BigInt(80);
        if (isMajorDrain) {
          instructionSignals.push({
            instructionIndex: -1,
            isInnerInstruction: false,
            programId: TOKEN_PROGRAM_ID.toBase58(),
            kind: "spl_transfer",
            severity: "critical",
            summary: `Simulated sudden SPL token drain (mint ${tokenDelta.mint}) from ${tokenDelta.tokenAccount}: -${outflowRaw.toString()} raw base units out of ${preRaw.toString()} (>=80% balance outflow).`,
            accountsInvolved: [tokenDelta.tokenAccount, tokenDelta.mint, tokenDelta.owner],
            mintAddress: tokenDelta.mint,
            rawAmount: outflowRaw.toString(),
          });
        }
      }

      if (tokenDelta.newDelegate && tokenDelta.newDelegate !== tokenDelta.owner) {
        const delegatedRaw = parseNumericTokenBalanceRaw(
          tokenDelta.newDelegatedAmountRaw ?? undefined,
        );
        const alreadySignaled = instructionSignals.some(
          (sig) =>
            (sig.kind === "spl_approve" || sig.kind === "spl_approve_checked") &&
            sig.delegateAddress === tokenDelta.newDelegate,
        );
        if (!alreadySignaled) {
          instructionSignals.push({
            instructionIndex: -1,
            isInnerInstruction: false,
            programId: TOKEN_PROGRAM_ID.toBase58(),
            kind: "spl_approve",
            severity:
              delegatedRaw >= UNLIMITED_ALLOWANCE_THRESHOLD ? "critical" : "high",
            summary: `Post-simulation token account ${tokenDelta.tokenAccount} (mint ${tokenDelta.mint}) grants delegate authority to ${tokenDelta.newDelegate} for ${delegatedRaw.toString()} raw base units.`,
            accountsInvolved: [
              tokenDelta.tokenAccount,
              tokenDelta.mint,
              tokenDelta.newDelegate,
            ],
            delegateAddress: tokenDelta.newDelegate,
            mintAddress: tokenDelta.mint,
            rawAmount: delegatedRaw.toString(),
            isUnlimitedAllowance: delegatedRaw >= UNLIMITED_ALLOWANCE_THRESHOLD,
          });
        }
      }
    }
  }

  const hasCriticalMaliciousInstruction = instructionSignals.some(
    (sig) => sig.severity === "critical",
  );

  const uniqueAccounts = Array.from(
    new Set([
      ...candidateAddresses,
      ...instructionSignals.flatMap((sig) => sig.accountsInvolved),
    ]),
  );

  return {
    dataSource: simulationStateAvailable && simValue ? "live" : "unavailable",
    status: simulationStateAvailable && simValue ? "available" : "unavailable",
    network,
    transactionVersion,
    feePayer,
    accountsInvolved: uniqueAccounts,
    programIds: Array.from(programIdSet),
    simulationError: simValue?.err ? JSON.stringify(simValue.err) : null,
    unitsConsumed: simValue?.unitsConsumed ?? null,
    logs: simValue?.logs ?? [],
    instructionSignals,
    solDeltas,
    tokenDeltas,
    hasCriticalMaliciousInstruction,
    error: simulationRpcError,
  };
}

/**
 * Inspects active on-chain SPL Token and Token-2022 delegate approvals for a wallet.
 */
export async function fetchWalletTokenDelegations(params: {
  walletAddress: string;
  network: SolanaNetwork;
}): Promise<TokenDelegationCheckResult> {
  const { walletAddress, network } = params;

  try {
    const owner = parseSolanaPublicKey(walletAddress);
    const connection = getSolanaConnection(network);

    const [splAccounts, token2022Accounts] = await Promise.all([
      connection.getParsedTokenAccountsByOwner(owner, {
        programId: TOKEN_PROGRAM_ID,
      }),
      connection
        .getParsedTokenAccountsByOwner(owner, {
          programId: TOKEN_2022_PROGRAM_ID,
        })
        .catch(() => ({ value: [] })),
    ]);

    const allAccounts = [...splAccounts.value, ...token2022Accounts.value];
    const delegations: ActiveTokenDelegation[] = [];

    for (const item of allAccounts) {
      const data = item.account.data as ParsedAccountData;
      const parsed = data.parsed as
        | {
            info?: {
              mint?: unknown;
              delegate?: unknown;
              delegatedAmount?: { amount?: unknown; decimals?: unknown };
              tokenAmount?: { amount?: unknown; decimals?: unknown };
            };
          }
        | undefined;

      const info = parsed?.info;
      if (!info || typeof info.delegate !== "string") {
        continue;
      }

      const mint = typeof info.mint === "string" ? info.mint : "unknown";
      const delegatedRaw =
        typeof info.delegatedAmount?.amount === "string"
          ? info.delegatedAmount.amount
          : "0";
      const balanceRaw =
        typeof info.tokenAmount?.amount === "string"
          ? info.tokenAmount.amount
          : "0";
      const decimals =
        typeof info.delegatedAmount?.decimals === "number"
          ? info.delegatedAmount.decimals
          : typeof info.tokenAmount?.decimals === "number"
            ? info.tokenAmount.decimals
            : 0;

      if (parseNumericTokenBalanceRaw(delegatedRaw) > BigInt(0)) {
        delegations.push({
          tokenAccount: item.pubkey.toBase58(),
          mint,
          delegate: info.delegate,
          delegatedAmountRaw: delegatedRaw,
          balanceRaw,
          decimals,
        });
      }
    }

    return {
      status: "available",
      dataSource: "live",
      delegations,
    };
  } catch (err) {
    return {
      status: "unavailable",
      dataSource: "unavailable",
      delegations: [],
      error:
        err instanceof Error
          ? err.message
          : "Failed to inspect active token delegations via Solana RPC.",
    };
  }
}

export function isValidSolanaAddress(address: string): boolean {
  if (!address || typeof address !== "string") return false;
  try {
    const key = new PublicKey(address.trim());
    return key.toBase58() === address.trim();
  } catch {
    return false;
  }
}

export function assertValidSolanaAddress(address: string): string {
  const trimmed = address.trim();
  if (!isValidSolanaAddress(trimmed)) {
    throw new Error(`Invalid Solana wallet address: ${address}`);
  }
  return trimmed;
}



export function shortenAddress(address: string, chars = 4): string {
  if (address.length <= chars * 2 + 3) return address;
  return `${address.slice(0, chars)}...${address.slice(-chars)}`;
}