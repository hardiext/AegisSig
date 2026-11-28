"use client";

import { useCallback, useState } from "react";
import type {
  SolanaNetwork,
  WalletRiskAssessment,
} from "@/types/common.types";
import type { ScannerDiagnostics } from "@/features/scanner/types/scanner-ui.types";
import {
  getAssessmentById,
  scanWallet,
} from "@/features/scanner/services/scanner-client.service";

export function useScanner(initialNetwork: SolanaNetwork = "devnet") {
  const [network, setNetwork] = useState<SolanaNetwork>(initialNetwork);
  const [address, setAddress] = useState("");
  const [lookupId, setLookupId] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [error, setError] = useState("");
  const [assessment, setAssessment] = useState<WalletRiskAssessment | null>(null);
  const [diagnostics, setDiagnostics] = useState<ScannerDiagnostics | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const analyzeWallet = useCallback(
    async (overrideAddress?: string) => {
      const targetAddress = (overrideAddress ?? address).trim();

      if (!targetAddress) {
        setError("Please enter a wallet address.");
        return;
      }

      if (targetAddress.length < 32 || targetAddress.length > 44) {
        setError("Please enter a valid Solana wallet address.");
        return;
      }

      setError("");
      setAssessment(null);
      setDiagnostics(null);
      setStatusMessage(null);
      setIsAnalyzing(true);

      try {
        const result = await scanWallet({
          walletAddress: targetAddress,
          network,
        });
        setAssessment(result.assessment);
        setDiagnostics(result.diagnostics);
        setStatusMessage(result.message ?? null);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to analyze wallet. Please try again.",
        );
      } finally {
        setIsAnalyzing(false);
      }
    },
    [address, network],
  );

  const fetchAssessmentDetail = useCallback(async (scanId: string) => {
    const trimmed = scanId.trim();
    if (!trimmed) {
      setError("Please enter an assessment UUID.");
      return;
    }

    setError("");
    setIsLoadingDetail(true);

    try {
      const detail = await getAssessmentById(trimmed);
      setAssessment(detail);
      setAddress(detail.walletAddress);
      setNetwork(detail.network);
      setDiagnostics(null);
      setStatusMessage("Loaded persisted assessment details.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load assessment details.",
      );
    } finally {
      setIsLoadingDetail(false);
    }
  }, []);

  const reset = useCallback(() => {
    setAddress("");
    setLookupId("");
    setAssessment(null);
    setDiagnostics(null);
    setStatusMessage(null);
    setIsAnalyzing(false);
    setIsLoadingDetail(false);
    setError("");
  }, []);

  return {
    network,
    setNetwork,
    address,
    setAddress,
    lookupId,
    setLookupId,
    isAnalyzing,
    isLoadingDetail,
    error,
    setError,
    assessment,
    diagnostics,
    statusMessage,
    analyzeWallet,
    fetchAssessmentDetail,
    reset,
  };
}
