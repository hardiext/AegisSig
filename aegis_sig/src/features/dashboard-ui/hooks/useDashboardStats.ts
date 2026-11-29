"use client";

import { useCallback, useEffect, useState } from "react";
import type { SolanaNetwork } from "@/types/common.types";
import {
  fetchDashboardSummary,
  type DashboardSummaryData,
} from "@/features/dashboard-ui/services/dashboard-client.service";

export function useDashboardStats(initialNetwork: SolanaNetwork = "devnet") {
  const [network, setNetwork] = useState<SolanaNetwork>(initialNetwork);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<DashboardSummaryData | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await fetchDashboardSummary(network);
      setSummary(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load dashboard stats.",
      );
    } finally {
      setIsLoading(false);
    }
  }, [network]);

  useEffect(() => {
    void load();
  }, [load]);

  return {
    network,
    setNetwork,
    isLoading,
    error,
    summary,
    refresh: load,
  };
}
