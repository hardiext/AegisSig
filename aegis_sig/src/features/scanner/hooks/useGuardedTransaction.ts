"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Transaction } from "@solana/web3.js";
import type {
  SolanaNetwork,
  WalletRiskAssessment,
} from "@/types/common.types";
import {
  checkOnChainVaultStatus,
  DEFAULT_AEGISSIG_PROGRAM_ID,
  deriveGuardrailPdas,
} from "@/lib/solana/vault-validation";
import type { SignedScannerResult } from "@/features/scanner/types/scanner.types";
import type {
  ExecutionStatus,
  ScannerDiagnostics,
  TransactionStage,
} from "@/features/scanner/types/scanner-ui.types";
import {
  getOraclePublicKey,
  requestSignedAssessment,
  scanTransaction,
} from "@/features/scanner/services/scanner-client.service";
import {
  buildGuardedVaultTransaction,
  buildSampleTransferTransactionBase64,
  getClientSolanaConnection,
  getExplorerTxUrl,
  parseSolToLamports,
} from "@/features/scanner/services/vault-execution.service";
import { ensureVaultInitialized } from "@/features/vault-ui/services/vault-client.service";
import type { VaultLifecycleStatus } from "@/features/vault-ui/types/vault-ui.types";

const DEFAULT_INIT_SPEND_LIMIT_LAMPORTS = BigInt(5_000_000_000); // 5 SOL
const DEFAULT_INIT_WINDOW_SECONDS = 86400; // 24h

export function useGuardedTransaction(initialNetwork: SolanaNetwork = "devnet") {
  const [stage, setStage] = useState<TransactionStage>(1);
  const [network, setNetwork] = useState<SolanaNetwork>(initialNetwork);
  const [programId, setProgramId] = useState<string>(DEFAULT_AEGISSIG_PROGRAM_ID);
  const [oraclePubkey, setOraclePubkey] = useState<string>("");

  useEffect(() => {
    void getOraclePublicKey()
      .then((info) => {
        if (info.programId) {
          setProgramId(info.programId);
        }
        if (info.verifierPublicKey) {
          setOraclePubkey(info.verifierPublicKey);
        }
      })
      .catch(() => {
        // Fallback to DEFAULT_AEGISSIG_PROGRAM_ID
      });
  }, []);

  // Stage 1: Input & Simulation
  const [serializedTransaction, setSerializedTransaction] = useState("");
  const [walletAddress, setWalletAddress] = useState("");
  const [isSimulating, setIsSimulating] = useState(false);
  const [isBuildingSample, setIsBuildingSample] = useState(false);
  const [simulationError, setSimulationError] = useState<string | null>(null);
  const [simulationAssessment, setSimulationAssessment] =
    useState<WalletRiskAssessment | null>(null);
  const [simulationDiagnostics, setSimulationDiagnostics] =
    useState<ScannerDiagnostics | null>(null);
  const [simulationMessage, setSimulationMessage] = useState<string | null>(null);

  // Stage 2: Risk Assessment, Vault Lifecycle & Signing Flow
  const authorityRef = useRef<string | null>(null);
  const [authorityAddress, setAuthorityAddress] = useState<string | null>(null);
  const [vaultAddress, setVaultAddress] = useState("");
  const [vaultStatus, setVaultStatus] = useState<VaultLifecycleStatus>("idle");
  const [vaultStatusReason, setVaultStatusReason] = useState<string | null>(null);
  const [vaultInitError, setVaultInitError] = useState<string | null>(null);
  const [vaultInitSignature, setVaultInitSignature] = useState<string | null>(null);
  const [recipientAddress, setRecipientAddress] = useState("");
  const [solAmount, setSolAmount] = useState("0.01");
  const [ttlSeconds, setTtlSeconds] = useState(180);
  const [isSigning, setIsSigning] = useState(false);
  const [signingError, setSigningError] = useState<string | null>(null);
  const [signedResult, setSignedResult] = useState<SignedScannerResult | null>(null);

  // Stage 3: Guarded Execution via Anchor Vault
  const [executionStatus, setExecutionStatus] = useState<ExecutionStatus>("idle");
  const [executionError, setExecutionError] = useState<string | null>(null);
  const [txSignature, setTxSignature] = useState<string | null>(null);
  const [explorerUrl, setExplorerUrl] = useState<string | null>(null);

  const clearSigningAndExecutionState = useCallback(() => {
    setSigningError(null);
    setSignedResult(null);
    setExecutionStatus("idle");
    setExecutionError(null);
    setTxSignature(null);
    setExplorerUrl(null);
    setStage((prev) => (prev === 3 ? (simulationAssessment ? 2 : 1) : prev));
  }, [simulationAssessment]);

  const checkVaultStatus = useCallback(
    async (authority: string | null) => {
      const normalized = authority?.trim() || null;
      const previous = authorityRef.current;
      authorityRef.current = normalized;

      if (!normalized) {
        setAuthorityAddress(null);
        setVaultAddress("");
        setVaultStatus("idle");
        setVaultStatusReason(null);
        setVaultInitError(null);
        setVaultInitSignature(null);
        clearSigningAndExecutionState();
        return;
      }

      if (previous && previous !== normalized) {
        clearSigningAndExecutionState();
      }

      setAuthorityAddress(normalized);
      setVaultInitError(null);

      try {
        const pdas = deriveGuardrailPdas(normalized, programId);
        setVaultAddress(pdas.vault.toBase58());
        setWalletAddress((prev) => prev || normalized);
      } catch {
        setVaultStatus("validation_failed");
        setVaultStatusReason("Invalid connected wallet authority public key.");
        return;
      }

      setVaultStatus("checking");
      setVaultStatusReason(null);

      const connection = getClientSolanaConnection(network);
      const validation = await checkOnChainVaultStatus({
        connection,
        programId,
        authorityAddress: normalized,
        includeRiskConfig: true,
      });

      // Ignore stale async response if wallet switched while RPC was in flight
      if (authorityRef.current !== normalized) {
        return;
      }

      setVaultStatus(validation.status);
      setVaultStatusReason(validation.reason);
    },
    [clearSigningAndExecutionState, network, programId],
  );

  const syncVaultFromAuthority = useCallback(
    (authority: string | null) => {
      void checkVaultStatus(authority);
    },
    [checkVaultStatus],
  );

  const initializeVaultInline = useCallback(
    async (params: {
      authorityAddress: string;
      signTransaction: (tx: Transaction) => Promise<Transaction>;
    }) => {
      const verifier = oraclePubkey;
      if (!verifier) {
        setVaultInitError(
          "Oracle verifier public key is not loaded yet. Please retry in a moment.",
        );
        return;
      }

      setVaultInitError(null);
      setVaultInitSignature(null);
      setVaultStatus("initializing");
      setVaultStatusReason(null);

      try {
        const outcome = await ensureVaultInitialized({
          authorityAddress: params.authorityAddress,
          network,
          spendLimitLamports: DEFAULT_INIT_SPEND_LIMIT_LAMPORTS,
          windowSeconds: DEFAULT_INIT_WINDOW_SECONDS,
          authorizedVerifierAddress: verifier,
          signTransaction: params.signTransaction,
          programId,
        });

        if (outcome.signature) {
          setVaultInitSignature(outcome.signature);
        }

        await checkVaultStatus(params.authorityAddress);
      } catch (err) {
        setVaultInitError(
          err instanceof Error
            ? err.message
            : "Vault initialization transaction failed.",
        );
        await checkVaultStatus(params.authorityAddress);
      }
    },
    [checkVaultStatus, network, oraclePubkey, programId],
  );

  const prefillFromWalletScan = useCallback(
    (targetWallet: string, targetNetwork: SolanaNetwork) => {
      setNetwork(targetNetwork);
      setRecipientAddress(targetWallet);
      setWalletAddress(targetWallet);
    },
    [],
  );

  const generateSampleTransaction = useCallback(
    async (fromAddress: string, toAddress: string) => {
      if (!fromAddress.trim() || !toAddress.trim()) {
        setSimulationError(
          "Connect a wallet (or enter wallet address) and recipient address to build a sample transaction.",
        );
        return;
      }

      const lamportsBig = parseSolToLamports(solAmount) ?? BigInt(10_000_000);
      setSimulationError(null);
      setIsBuildingSample(true);

      try {
        const base64 = await buildSampleTransferTransactionBase64({
          fromAddress,
          toAddress,
          lamports: Number(lamportsBig),
          network,
        });
        setSerializedTransaction(base64);
      } catch (err) {
        setSimulationError(
          err instanceof Error
            ? err.message
            : "Failed to build sample serialized transaction.",
        );
      } finally {
        setIsBuildingSample(false);
      }
    },
    [network, solAmount],
  );

  const runSimulation = useCallback(async () => {
    const txPayload = serializedTransaction.trim();
    if (!txPayload || txPayload.length < 16) {
      setSimulationError(
        "Please enter a valid Base64 serialized Solana transaction.",
      );
      return;
    }

    setSimulationError(null);
    setSigningError(null);
    setSignedResult(null);
    setExecutionStatus("idle");
    setExecutionError(null);
    setTxSignature(null);
    setExplorerUrl(null);
    setIsSimulating(true);

    try {
      const result = await scanTransaction({
        serializedTransaction: txPayload,
        walletAddress: walletAddress.trim() || undefined,
        network,
      });

      setSimulationAssessment(result.assessment);
      setSimulationDiagnostics(result.diagnostics);
      setSimulationMessage(result.message ?? null);

      if (!recipientAddress.trim() && result.assessment.walletAddress) {
        setRecipientAddress(result.assessment.walletAddress);
      }

      setStage(2);
    } catch (err) {
      setSimulationError(
        err instanceof Error
          ? err.message
          : "Transaction simulation failed. Please verify the Base64 payload.",
      );
    } finally {
      setIsSimulating(false);
    }
  }, [network, recipientAddress, serializedTransaction, walletAddress]);

  const requestSign = useCallback(
    async (connectedAuthority?: string | null) => {
      const activeAuthority = connectedAuthority?.trim() || authorityAddress;
      if (!activeAuthority) {
        setSigningError(
          "Connect your Solana wallet first to derive and validate your Vault PDA.",
        );
        return;
      }

      if (vaultStatus !== "ready") {
        setSigningError(
          vaultStatusReason ||
            `Vault PDA must be in Vault Ready state before requesting an Oracle signature (current: ${vaultStatus}).`,
        );
        return;
      }

      const derivedVault = deriveGuardrailPdas(
        activeAuthority,
        programId,
      ).vault.toBase58();

      if (!recipientAddress.trim()) {
        setSigningError("Recipient address is required.");
        return;
      }

      const lamports = parseSolToLamports(solAmount);
      if (!lamports) {
        setSigningError("Enter a valid positive SOL amount (up to 9 decimals).");
        return;
      }

      setSigningError(null);
      setSignedResult(null);
      setExecutionStatus("idle");
      setExecutionError(null);
      setTxSignature(null);
      setExplorerUrl(null);
      setIsSigning(true);

      try {
        const result = await requestSignedAssessment({
          network,
          programId,
          authorityAddress: activeAuthority,
          vaultAddress: derivedVault,
          recipientAddress: recipientAddress.trim(),
          amountLamports: lamports.toString(),
          ttlSeconds: Math.min(300, Math.max(1, Math.trunc(ttlSeconds))),
          ...(serializedTransaction.trim().length >= 16
            ? { serializedTransaction: serializedTransaction.trim() }
            : {}),
          persist: true,
        });

        setSignedResult(result);
        setSimulationAssessment(result.assessment);
        setStage(3);
      } catch (err) {
        setSigningError(
          err instanceof Error
            ? err.message
            : "Oracle signing request failed.",
        );
      } finally {
        setIsSigning(false);
      }
    },
    [
      authorityAddress,
      network,
      programId,
      recipientAddress,
      serializedTransaction,
      solAmount,
      ttlSeconds,
      vaultStatus,
      vaultStatusReason,
    ],
  );

  const executeGuardedTransaction = useCallback(
    async (params: {
      authorityAddress: string;
      signTransaction: (tx: Transaction) => Promise<Transaction>;
    }) => {
      if (!signedResult) {
        setExecutionError(
          "No signed assessment bundle available. Complete Stage 2 first.",
        );
        return;
      }

      const activeAuthority = params.authorityAddress.trim();
      if (!authorityAddress || activeAuthority !== authorityAddress) {
        setExecutionStatus("failed");
        setExecutionError(
          "Connected wallet authority changed since the assessment was signed. Re-sign with the active wallet.",
        );
        return;
      }

      const expectedVault = deriveGuardrailPdas(
        activeAuthority,
        signedResult.signedAssessment.programId,
      ).vault.toBase58();
      if (signedResult.signedAssessment.vault !== expectedVault) {
        setExecutionStatus("failed");
        setExecutionError(
          `Vault PDA mismatch: signed assessment targets ${signedResult.signedAssessment.vault}, but active authority ${activeAuthority} derives ${expectedVault}.`,
        );
        return;
      }

      if (
        signedResult.signedAssessment.validUntil <=
        Math.floor(Date.now() / 1000)
      ) {
        setExecutionStatus("failed");
        setExecutionError(
          "Signed risk assessment TTL has expired. Return to Stage 2 and request a fresh Oracle signature.",
        );
        return;
      }

      setExecutionError(null);
      setTxSignature(null);
      setExplorerUrl(null);
      setExecutionStatus("building");

      try {
        const connection = getClientSolanaConnection(network);
        const latestBlockhash = await connection.getLatestBlockhash("confirmed");

        const tx = buildGuardedVaultTransaction({
          authorityAddress: params.authorityAddress,
          signedAssessment: signedResult.signedAssessment,
          recentBlockhash: latestBlockhash.blockhash,
        });

        setExecutionStatus("awaiting_signature");
        const signedTx = await params.signTransaction(tx);

        setExecutionStatus("pending");
        const signature = await connection.sendRawTransaction(
          signedTx.serialize(),
          {
            skipPreflight: false,
            preflightCommitment: "confirmed",
          },
        );

        setTxSignature(signature);
        setExplorerUrl(getExplorerTxUrl(signature, network));

        const confirmation = await connection.confirmTransaction(
          {
            signature,
            blockhash: latestBlockhash.blockhash,
            lastValidBlockHeight: latestBlockhash.lastValidBlockHeight,
          },
          "confirmed",
        );

        if (confirmation.value.err) {
          throw new Error(
            `On-chain execution failed: ${JSON.stringify(confirmation.value.err)}`,
          );
        }

        setExecutionStatus("confirmed");
      } catch (err) {
        setExecutionStatus("failed");
        setExecutionError(
          err instanceof Error
            ? err.message
            : "Guarded Vault transaction execution failed.",
        );
      }
    },
    [authorityAddress, network, signedResult],
  );

  const resetFlow = useCallback(() => {
    setStage(1);
    setSerializedTransaction("");
    setSimulationError(null);
    setSimulationAssessment(null);
    setSimulationDiagnostics(null);
    setSimulationMessage(null);
    setSigningError(null);
    setSignedResult(null);
    setExecutionStatus("idle");
    setExecutionError(null);
    setTxSignature(null);
    setExplorerUrl(null);
  }, []);

  return {
    stage,
    setStage,
    network,
    setNetwork,
    programId,
    oraclePubkey,
    serializedTransaction,
    setSerializedTransaction,
    walletAddress,
    setWalletAddress,
    isSimulating,
    isBuildingSample,
    simulationError,
    simulationAssessment,
    simulationDiagnostics,
    simulationMessage,
    authorityAddress,
    vaultAddress,
    vaultStatus,
    vaultStatusReason,
    vaultInitError,
    vaultInitSignature,
    recipientAddress,
    setRecipientAddress,
    solAmount,
    setSolAmount,
    ttlSeconds,
    setTtlSeconds,
    isSigning,
    signingError,
    signedResult,
    executionStatus,
    executionError,
    txSignature,
    explorerUrl,
    syncVaultFromAuthority,
    checkVaultStatus,
    initializeVaultInline,
    prefillFromWalletScan,
    generateSampleTransaction,
    runSimulation,
    requestSign,
    executeGuardedTransaction,
    resetFlow,
  };
}
