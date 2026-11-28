"use client";

import { useCallback, useEffect, useState } from "react";
import type { RiskLevel, SolanaNetwork } from "@/types/common.types";
import type {
  ActivityFeedData,
  ActivityFilterTab,
  ActivityScanRecord,
  ActivityVaultTransactionRecord,
  SelectedActivityDetail,
} from "@/features/activity-ui/types/activity-ui.types";
import {
  fetchActivityFeed,
  fetchScanAssessmentDetail,
} from "@/features/activity-ui/services/activity-client.service";

export function useActivityFeed(initialNetwork: SolanaNetwork = "devnet") {
  const [network, setNetwork] = useState<SolanaNetwork>(initialNetwork);
  const [vaultAddress, setVaultAddress] = useState("");
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<ActivityFilterTab>("all");
  const [riskFilter, setRiskFilter] = useState<"all" | RiskLevel>("all");

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<ActivityFeedData | null>(null);

  const [selectedDetail, setSelectedDetail] =
    useState<SelectedActivityDetail | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const loadFeed = useCallback(
    async (overrideVault?: string) => {
      setIsLoading(true);
      setError(null);

      try {
        const feed = await fetchActivityFeed({
          network,
          vaultAddress: (overrideVault ?? vaultAddress).trim() || undefined,
          limit: 30,
        });
        setData(feed);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to load activity feed.",
        );
      } finally {
        setIsLoading(false);
      }
    },
    [network, vaultAddress],
  );

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  const openScanDetail = useCallback(async (scan: ActivityScanRecord) => {
    setSelectedDetail({ kind: "scan", summary: scan, full: null });
    setDetailError(null);
    setIsLoadingDetail(true);

    try {
      const full = await fetchScanAssessmentDetail(scan.id);
      setSelectedDetail({ kind: "scan", summary: scan, full });
    } catch (err) {
      setDetailError(
        err instanceof Error
          ? err.message
          : "Unable to load full assessment details.",
      );
    } finally {
      setIsLoadingDetail(false);
    }
  }, []);

  const openVaultTxDetail = useCallback((tx: ActivityVaultTransactionRecord) => {
    setDetailError(null);
    setIsLoadingDetail(false);
    setSelectedDetail({ kind: "vault", tx });
  }, []);

  const closeDetail = useCallback(() => {
    setSelectedDetail(null);
    setDetailError(null);
  }, []);

  return {
    network,
    setNetwork,
    vaultAddress,
    setVaultAddress,
    search,
    setSearch,
    activeTab,
    setActiveTab,
    riskFilter,
    setRiskFilter,
    isLoading,
    error,
    data,
    selectedDetail,
    isLoadingDetail,
    detailError,
    loadFeed,
    openScanDetail,
    openVaultTxDetail,
    closeDetail,
  };
}
