"use client";

import { useCallback, useState } from "react";
import type { IntelligenceAnalysisResult } from "@/types/api.types";
import type { RiskLevel, SolanaNetwork } from "@/types/common.types";
import {
  fetchWalletIntelligence,
  getIntelligenceGraphById,
} from "@/features/intelligence/services/intelligence.client";

export type HopFilter = "all" | "1-hop" | "2-hop";
export type RiskFilter = "all" | RiskLevel;

export function useIntelligenceGraph(initialNetwork: SolanaNetwork = "devnet") {
  const [network, setNetwork] = useState<SolanaNetwork>(initialNetwork);
  const [queryInput, setQueryInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<IntelligenceAnalysisResult | null>(null);

  const [hopFilter, setHopFilter] = useState<HopFilter>("all");
  const [riskFilter, setRiskFilter] = useState<RiskFilter>("all");
  const [clusterFilter, setClusterFilter] = useState<string>("all");
  const [selectedAddress, setSelectedAddress] = useState<string | null>(null);

  const analyzeAddress = useCallback(
    async (overrideAddress?: string) => {
      const target = (overrideAddress ?? queryInput).trim();
      if (!target) {
        setError("Please enter a Solana wallet address or scan UUID.");
        return;
      }

      setError(null);
      setIsLoading(true);
      setSelectedAddress(null);
      setClusterFilter("all");

      try {
        const isUuid =
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            target,
          );

        const response = isUuid
          ? await getIntelligenceGraphById(target, network)
          : await fetchWalletIntelligence({
              address: target,
              network,
            });

        if (!response.success || !response.data) {
          throw new Error(
            response.error ||
              response.message ||
              "Failed to load intelligence graph.",
          );
        }

        setResult(response.data);
        setSelectedAddress(response.data.targetAddress);
      } catch (err) {
        setResult(null);
        setError(
          err instanceof Error
            ? err.message
            : "Unable to analyze wallet intelligence.",
        );
      } finally {
        setIsLoading(false);
      }
    },
    [network, queryInput],
  );

  const loadByIdOrAddress = useCallback(
    async (idOrAddress: string, targetNetwork?: SolanaNetwork) => {
      const resolvedNet = targetNetwork ?? network;
      setQueryInput(idOrAddress);
      if (targetNetwork) {
        setNetwork(targetNetwork);
      }
      setError(null);
      setIsLoading(true);
      setSelectedAddress(null);
      setClusterFilter("all");

      try {
        const response = await getIntelligenceGraphById(
          idOrAddress.trim(),
          resolvedNet,
        );
        if (!response.success || !response.data) {
          throw new Error(
            response.error ||
              response.message ||
              "Failed to load intelligence graph.",
          );
        }
        setResult(response.data);
        setSelectedAddress(response.data.targetAddress);
      } catch (err) {
        setResult(null);
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load intelligence graph.",
        );
      } finally {
        setIsLoading(false);
      }
    },
    [network],
  );

  const reset = useCallback(() => {
    setQueryInput("");
    setResult(null);
    setError(null);
    setSelectedAddress(null);
    setHopFilter("all");
    setRiskFilter("all");
    setClusterFilter("all");
  }, []);

  return {
    network,
    setNetwork,
    queryInput,
    setQueryInput,
    isLoading,
    error,
    setError,
    result,
    hopFilter,
    setHopFilter,
    riskFilter,
    setRiskFilter,
    clusterFilter,
    setClusterFilter,
    selectedAddress,
    setSelectedAddress,
    analyzeAddress,
    loadByIdOrAddress,
    reset,
  };
}
