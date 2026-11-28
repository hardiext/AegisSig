import {
  createSupabaseServerClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";
import type { SolanaNetwork, ThreatLabel } from "@/types/common.types";

export interface ThreatLookupResult {
  labelsByAddress: Map<string, ThreatLabel[]>;
  status: "available" | "unavailable";
  reason?: string;
}

interface ThreatLabelRow {
  wallet_address: string;
  network: string;
  category: string;
  source: string;
  confidence: number;
  verified: boolean;
  reported_at: string | null;
}

/**
 * Queries `threat_labels` for a set of wallet addresses on a single Solana network.
 * Never mixes devnet and mainnet-beta records.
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
