"use client";

import { useCallback, useEffect, useState } from "react";
import { PublicKey, type Transaction } from "@solana/web3.js";
import type {
  SolanaNetwork,
  WalletRiskAssessment,
} from "@/types/common.types";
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
  DEFAULT_AEGISSIG_PROGRAM_ID,
  deriveClientVaultPdas,
  getClientSolanaConnection,
  getExplorerTxUrl,
  parseSolToLamports,
} from "@/features/scanner/services/vault-execution.service";

export function useGuardedTransaction(initialNetwork: SolanaNetwork = "devnet") {
  const [stage, setStage] = useState<TransactionStage>(1);
  const [network, setNetwork] = useState<SolanaNetwork>(initialNetwork);
  const [programId, setProgramId] = useState<string>(DEFAULT_AEGISSIG_PROGRAM_ID);

  useEffect(() => {
    void getOraclePublicKey()
      .then((info) => {
        if (info.programId) {
          setProgramId(info.programId);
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

  // Stage 2: Risk Assessment & Signing Flow
  const [vaultAddress, setVaultAddress] = useState("");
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

  const syncVaultFromAuthority = useCallback(
    (authorityAddress: string) => {
      try {
        const pdas = deriveClientVaultPdas(authorityAddress, programId);
        setVaultAddress(pdas.vault.toBase58());
        setWalletAddress((prev) => prev || authorityAddress);
      } catch {
        // Ignore invalid key
      }
    },
    [programId],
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
    async (authorityAddress: string, toAddress: string) => {
      if (!authorityAddress.trim() || !toAddress.trim()) {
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
          fromAddress: authorityAddress,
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
      let effectiveVault = vaultAddress.trim();

      if (connectedAuthority) {
        const expectedVault = deriveClientVaultPdas(
          connectedAuthority,
          programId,
        ).vault.toBase58();

        if (!effectiveVault) {
          effectiveVault = expectedVault;
          setVaultAddress(expectedVault);
        } else if (effectiveVault !== expectedVault) {
          setSigningError(
            `Vault PDA mismatch: ExecuteGuardedTransaction requires the Vault PDA derived from your connected wallet (${expectedVault}), not ${effectiveVault}.`,
          );
          return;
        }
      }

      if (!effectiveVault) {
        setSigningError(
          "Vault address is required. Connect your wallet to auto-derive it or enter it manually.",
        );
        return;
      }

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
        const connection = getClientSolanaConnection(network);
        const vaultPubkey = new PublicKey(effectiveVault);
        const vaultInfo = await connection.getAccountInfo(
          vaultPubkey,
          "confirmed",
        );

        if (!vaultInfo) {
          throw new Error(
            `Vault PDA ${effectiveVault} is not initialized on ${network}. Initialize your Vault on the Guardrail Vault page first.`,
          );
        }

        const result = await requestSignedAssessment({
          network,
          programId,
          vaultAddress: effectiveVault,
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
      network,
      programId,
      recipientAddress,
      serializedTransaction,
      solAmount,
      ttlSeconds,
      vaultAddress,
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
    [network, signedResult],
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
    vaultAddress,
    setVaultAddress,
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
    prefillFromWalletScan,
    generateSampleTransaction,
    runSimulation,
    requestSign,
    executeGuardedTransaction,
    resetFlow,
  };
}
