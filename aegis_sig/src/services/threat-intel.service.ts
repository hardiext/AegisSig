import type { SolanaNetwork, ThreatLabel } from "@/types/common.types";

import {
  createSupabaseServerClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";

interface ThreatLabelRow {
  wallet_address: string;
  network: string;
  category: string;
  source: string;
  confidence: number | string;
  verified: boolean;
  reported_at: string | null;
}

export interface ThreatIntelCheckResult {
  status: "live" | "unavailable";
  labels: ThreatLabel[];
  error?: string;
}

export interface ThreatLookupResult {
  labelsByAddress: Map<string, ThreatLabel[]>;
  status: "available" | "unavailable";
  reason?: string;
}



function toNumberScore(value: number | string): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) {
    return 0;
  }
  return Math.max(0, Math.min(100, parsed));
}

/**
 * Checks one or more Solana addresses against the Supabase `threat_labels` table
 * scoped strictly to the requested network.
 */
export async function lookupThreatLabels(
  addresses: string[],
  network: SolanaNetwork
): Promise<ThreatLookupResult> {
  const uniqueAddresses = Array.from(new Set(addresses.filter(Boolean)));
  const labelsByAddress = new Map<string, ThreatLabel[]>();

  if (uniqueAddresses.length === 0) {
    return { labelsByAddress, status: "available" };
  }

  if (!isSupabaseServerConfigured()) {
    return {
      labelsByAddress,
      status: "unavailable",
      reason: "Supabase server credentials are not configured",
    };
  }

  try {
    const supabase = createSupabaseServerClient();
    const { data, error } = await supabase
      .from("threat_labels")
      .select(
        "wallet_address, network, category, source, confidence, verified, reported_at"
      )
      .eq("network", network)
      .eq("is_active", true)
      .in("wallet_address", uniqueAddresses);

    if (error) {
      return {
        labelsByAddress,
        status: "unavailable",
        reason: error.message,
      };
    }

    for (const row of (data ?? []) as ThreatLabelRow[]) {
      const label: ThreatLabel = {
        walletAddress: row.wallet_address,
        category: row.category,
        source: row.source,
        confidence: Number(row.confidence),
        verified: Boolean(row.verified),
        reportedAt: row.reported_at ?? undefined,
      };

      const existing = labelsByAddress.get(row.wallet_address) ?? [];
      existing.push(label);
      labelsByAddress.set(row.wallet_address, existing);
    }

    return { labelsByAddress, status: "available" };
  } catch (err) {
    return {
      labelsByAddress,
      status: "unavailable",
      reason: err instanceof Error ? err.message : "Unknown threat intel error",
    };
  }
}
export async function checkThreatLabels(params: {
  addresses: string[];
  network: SolanaNetwork;
}): Promise<ThreatIntelCheckResult> {
  const uniqueAddresses = Array.from(
    new Set(params.addresses.map((addr) => addr.trim()).filter(Boolean)),
  );

  if (uniqueAddresses.length === 0) {
    return {
      status: "live",
      labels: [],
    };
  }

  try {
    const supabase = createSupabaseServerClient();
    const { data, error } = await supabase
      .from("threat_labels")
      .select(
        "wallet_address, network, category, source, confidence, verified, reported_at",
      )
      .eq("network", params.network)
      .eq("is_active", true)
      .in("wallet_address", uniqueAddresses);

    if (error) {
      return {
        status: "unavailable",
        labels: [],
        error: `Supabase threat_labels query failed: ${error.message}`,
      };
    }

    const rows = (data ?? []) as ThreatLabelRow[];
    const labels: ThreatLabel[] = rows.map((row) => ({
      walletAddress: row.wallet_address,
      category: row.category,
      source: row.source,
      confidence: toNumberScore(row.confidence),
      verified: Boolean(row.verified),
      reportedAt: row.reported_at ?? undefined,
    }));

    return {
      status: "live",
      labels,
    };
  } catch (err) {
    return {
      status: "unavailable",
      labels: [],
      error:
        err instanceof Error
          ? err.message
          : "Unexpected error querying Supabase threat_labels.",
    };
  }
}
