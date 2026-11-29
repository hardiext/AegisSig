"use client";

import { useCallback, useEffect, useState } from "react";
import type { Transaction } from "@solana/web3.js";
import type { SolanaNetwork } from "@/types/common.types";
import { DEFAULT_AEGISSIG_PROGRAM_ID } from "@/lib/solana/vault-validation";
import {
  getOraclePublicKey,
  requestSignedAssessment,
} from "@/features/scanner/services/scanner-client.service";
import {
  buildGuardedVaultTransaction,
  formatLamportsToSol,
  getClientSolanaConnection,
  getExplorerTxUrl,
  parseSolToLamports,
} from "@/features/scanner/services/vault-execution.service";
import {
  buildDepositTransaction,
  buildUpdateRiskConfigTransaction,
  buildUpdateSpendLimitTransaction,
  ensureVaultInitialized,
  fetchOnChainVaultState,
} from "@/features/vault-ui/services/vault-client.service";
import type {
  OnChainVaultData,
  VaultLifecycleStatus,
  VaultRecentTx,
  VaultTxStatus,
} from "@/features/vault-ui/types/vault-ui.types";

export function useVaultManager(
  authorityAddress: string | null,
  signTransaction: (tx: Transaction) => Promise<Transaction>,
  initialNetwork: SolanaNetwork = "devnet",
) {
  const [network, setNetwork] = useState<SolanaNetwork>(initialNetwork);
  const [programId, setProgramId] = useState<string>(DEFAULT_AEGISSIG_PROGRAM_ID);
  const [lifecycleStatus, setLifecycleStatus] =
    useState<VaultLifecycleStatus>("idle");
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [vaultData, setVaultData] = useState<OnChainVaultData | null>(null);
  const [recentTxs, setRecentTxs] = useState<VaultRecentTx[]>([]);
  const [oraclePubkey, setOraclePubkey] = useState<string>("");

  // Form states
  const [depositSol, setDepositSol] = useState("0.1");
  const [withdrawSol, setWithdrawSol] = useState("0.01");
  const [withdrawRecipient, setWithdrawRecipient] = useState("");
  const [maxRiskScoreInput, setMaxRiskScoreInput] = useState("30");
  const [spendLimitSolInput, setSpendLimitSolInput] = useState("5");
  const [windowSecondsInput, setWindowSecondsInput] = useState("86400");

  // Transaction status
  const [txStatus, setTxStatus] = useState<VaultTxStatus>("idle");
  const [txError, setTxError] = useState<string | null>(null);
  const [txSignature, setTxSignature] = useState<string | null>(null);
  const [txExplorerUrl, setTxExplorerUrl] = useState<string | null>(null);
  const [txActionLabel, setTxActionLabel] = useState<string | null>(null);

  useEffect(() => {
    void getOraclePublicKey()
      .then((info) => {
        setOraclePubkey(info.verifierPublicKey);
        if (info.programId) {
          setProgramId(info.programId);
        }
      })
      .catch(() => {
        // Non-fatal if oracle endpoint not yet configured
      });
  }, []);

  const refreshVault = useCallback(async () => {
    if (!authorityAddress) {
      setLifecycleStatus("idle");
      setVaultData(null);
      setRecentTxs([]);
      setLoadError(null);
      return;
    }

    setIsLoading(true);
    setLifecycleStatus("checking");
    setLoadError(null);

    try {
      const result = await fetchOnChainVaultState(
        authorityAddress,
        network,
        programId,
      );
      setVaultData(result.vault);
      setRecentTxs(result.recentTxs);
      setLifecycleStatus(result.status);

      if (result.status === "ready") {
        setMaxRiskScoreInput(String(result.vault.maxRiskScore));
        setSpendLimitSolInput(
          formatLamportsToSol(result.vault.spendLimitLamports),
        );
      } else if (
        result.status === "validation_failed" ||
        result.status === "check_failed"
      ) {
        setLoadError(
          result.reason ||
            "Failed to verify on-chain Vault state. Please retry.",
        );
      }

      if (!withdrawRecipient) {
        setWithdrawRecipient(authorityAddress);
      }
    } catch (err) {
      setLifecycleStatus("check_failed");
      setLoadError(
        err instanceof Error
          ? err.message
          : "Network error while checking on-chain Vault state.",
      );
    } finally {
      setIsLoading(false);
    }
  }, [authorityAddress, network, programId, withdrawRecipient]);

  useEffect(() => {
    void refreshVault();
  }, [refreshVault]);

  const submitTransaction = useCallback(
    async (label: string, buildTx: (blockhash: string) => Transaction) => {
      if (!authorityAddress) {
        setTxError("Connect a Solana wallet first.");
        return;
      }

      setTxActionLabel(label);
      setTxError(null);
      setTxSignature(null);
      setTxExplorerUrl(null);
      setTxStatus("building");

      try {
        const connection = getClientSolanaConnection(network);
        const latest = await connection.getLatestBlockhash("confirmed");
        const tx = buildTx(latest.blockhash);

        setTxStatus("awaiting_signature");
        const signed = await signTransaction(tx);

        setTxStatus("pending");
        const sig = await connection.sendRawTransaction(signed.serialize(), {
          skipPreflight: false,
          preflightCommitment: "confirmed",
        });

        setTxSignature(sig);
        setTxExplorerUrl(getExplorerTxUrl(sig, network));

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
            `Transaction failed on-chain: ${JSON.stringify(conf.value.err)}`,
          );
        }

        setTxStatus("confirmed");
        await refreshVault();
      } catch (err) {
        setTxStatus("failed");
        setTxError(
          err instanceof Error ? err.message : `${label} transaction failed.`,
        );
      }
    },
    [authorityAddress, network, refreshVault, signTransaction],
  );

  const initializeVault = useCallback(async () => {
    if (!authorityAddress) return;
    const limitLamports = parseSolToLamports(spendLimitSolInput);
    const windowSec = Number(windowSecondsInput);
    const verifier = oraclePubkey || vaultData?.authorizedVerifier;

    if (!limitLamports) {
      setTxStatus("failed");
      setTxActionLabel("Initialize Vault");
      setTxError("Enter a valid positive spend limit in SOL.");
      return;
    }
    if (!Number.isInteger(windowSec) || windowSec <= 0) {
      setTxStatus("failed");
      setTxActionLabel("Initialize Vault");
      setTxError("Window seconds must be a positive integer.");
      return;
    }
    if (!verifier) {
      setTxStatus("failed");
      setTxActionLabel("Initialize Vault");
      setTxError("Oracle verifier public key is not available from backend.");
      return;
    }

    setTxActionLabel("Initialize Vault");
    setTxError(null);
    setTxSignature(null);
    setTxExplorerUrl(null);
    setLifecycleStatus("initializing");
    setTxStatus("building");

    try {
      const outcome = await ensureVaultInitialized({
        authorityAddress,
        network,
        spendLimitLamports: limitLamports,
        windowSeconds: windowSec,
        authorizedVerifierAddress: verifier,
        signTransaction,
        programId,
        onStatusChange: (phase) => {
          if (phase === "building" || phase === "checking") {
            setTxStatus("building");
          } else if (phase === "awaiting_signature") {
            setTxStatus("awaiting_signature");
          } else if (phase === "pending" || phase === "verifying") {
            setTxStatus("pending");
          }
        },
      });

      if (outcome.signature) {
        setTxSignature(outcome.signature);
        setTxExplorerUrl(outcome.explorerUrl);
      }

      setTxStatus("confirmed");
      await refreshVault();
    } catch (err) {
      setTxStatus("failed");
      setTxError(
        err instanceof Error
          ? err.message
          : "Vault initialization transaction failed.",
      );
      await refreshVault();
    }
  }, [
    authorityAddress,
    network,
    oraclePubkey,
    programId,
    refreshVault,
    signTransaction,
    spendLimitSolInput,
    vaultData?.authorizedVerifier,
    windowSecondsInput,
  ]);

  const depositToVault = useCallback(async () => {
    if (!authorityAddress) return;
    const lamports = parseSolToLamports(depositSol);
    if (!lamports) {
      setTxError("Enter a valid positive deposit amount in SOL.");
      return;
    }

    await submitTransaction("Deposit SOL", (blockhash) =>
      buildDepositTransaction({
        authorityAddress,
        amountLamports: lamports,
        recentBlockhash: blockhash,
        programId,
      }),
    );
  }, [authorityAddress, depositSol, programId, submitTransaction]);

  const withdrawGuarded = useCallback(async () => {
    if (!authorityAddress || lifecycleStatus !== "ready" || !vaultData?.initialized) {
      setTxError("Vault must be initialized and validated before withdrawing.");
      return;
    }

    const lamports = parseSolToLamports(withdrawSol);
    if (!lamports) {
      setTxError("Enter a valid positive withdrawal amount in SOL.");
      return;
    }

    const recipient = withdrawRecipient.trim() || authorityAddress;

    setTxActionLabel("Guarded Withdrawal");
    setTxError(null);
    setTxSignature(null);
    setTxExplorerUrl(null);
    setTxStatus("signing_oracle");

    try {
      const signed = await requestSignedAssessment({
        network,
        programId,
        authorityAddress,
        vaultAddress: vaultData.vaultAddress,
        recipientAddress: recipient,
        amountLamports: lamports.toString(),
        persist: true,
      });

      await submitTransaction("Guarded Withdrawal", (blockhash) =>
        buildGuardedVaultTransaction({
          authorityAddress,
          signedAssessment: signed.signedAssessment,
          recentBlockhash: blockhash,
        }),
      );
    } catch (err) {
      setTxStatus("failed");
      setTxError(
        err instanceof Error
          ? err.message
          : "Oracle signing rejected guarded withdrawal.",
      );
    }
  }, [
    authorityAddress,
    lifecycleStatus,
    network,
    programId,
    submitTransaction,
    vaultData,
    withdrawRecipient,
    withdrawSol,
  ]);

  const updateRiskConfiguration = useCallback(async () => {
    if (!authorityAddress || lifecycleStatus !== "ready" || !vaultData?.initialized) {
      return;
    }
    const score = Number(maxRiskScoreInput);
    const verifier = vaultData.authorizedVerifier || oraclePubkey;

    if (!Number.isInteger(score) || score < 0 || score > 100) {
      setTxError("Max risk score must be an integer between 0 and 100.");
      return;
    }
    if (!verifier) {
      setTxError("Authorized verifier public key is required.");
      return;
    }

    await submitTransaction("Update Risk Config", (blockhash) =>
      buildUpdateRiskConfigTransaction({
        authorityAddress,
        authorizedVerifierAddress: verifier,
        maxRiskScore: score,
        recentBlockhash: blockhash,
        programId,
      }),
    );
  }, [
    authorityAddress,
    lifecycleStatus,
    maxRiskScoreInput,
    oraclePubkey,
    programId,
    submitTransaction,
    vaultData,
  ]);

  const updateSpendLimit = useCallback(async () => {
    if (!authorityAddress || lifecycleStatus !== "ready" || !vaultData?.initialized) {
      return;
    }
    const limitLamports = parseSolToLamports(spendLimitSolInput);
    if (!limitLamports) {
      setTxError("Enter a valid positive spend limit in SOL.");
      return;
    }

    await submitTransaction("Update Spend Limit", (blockhash) =>
      buildUpdateSpendLimitTransaction({
        authorityAddress,
        newSpendLimitLamports: limitLamports,
        recentBlockhash: blockhash,
        programId,
      }),
    );
  }, [
    authorityAddress,
    lifecycleStatus,
    programId,
    spendLimitSolInput,
    submitTransaction,
    vaultData,
  ]);

  return {
    network,
    setNetwork,
    programId,
    lifecycleStatus,
    isLoading,
    loadError,
    vaultData,
    recentTxs,
    oraclePubkey,
    depositSol,
    setDepositSol,
    withdrawSol,
    setWithdrawSol,
    withdrawRecipient,
    setWithdrawRecipient,
    maxRiskScoreInput,
    setMaxRiskScoreInput,
    spendLimitSolInput,
    setSpendLimitSolInput,
    windowSecondsInput,
    setWindowSecondsInput,
    txStatus,
    txError,
    txSignature,
    txExplorerUrl,
    txActionLabel,
    refreshVault,
    initializeVault,
    depositToVault,
    withdrawGuarded,
    updateRiskConfiguration,
    updateSpendLimit,
  };
}
