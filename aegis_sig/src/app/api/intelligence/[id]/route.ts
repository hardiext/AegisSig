import { NextResponse } from "next/server";
import { z } from "zod";
import { getDefaultNetwork } from "@/constants/network.constants";
import {
  analyzeWalletIntelligence,
  getIntelligenceByScanId,
} from "@/features/intelligence/services/intelligence.service";
import { isValidSolanaAddress } from "@/lib/solana/utils";
import type { IntelligenceAnalysisResult } from "@/types/api.types";
import type { ApiResponse } from "@/types/common.types";

const uuidSchema = z.string().uuid();
const networkSchema = z.enum(["devnet", "mainnet-beta"]);

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse<ApiResponse<IntelligenceAnalysisResult>>> {
  try {
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const rawNetwork = searchParams.get("network") ?? getDefaultNetwork();
    const parsedNetwork = networkSchema.safeParse(rawNetwork);

    if (!parsedNetwork.success) {
      return NextResponse.json(
        {
          success: false,
          data: null,
          error: "Invalid network parameter (expected devnet or mainnet-beta)",
          message: "Request failed",
        },
        { status: 400 }
      );
    }

    // Mode 1: Cached scan lookup by UUID (standard `/api/intelligence/[scanId]`)
    if (uuidSchema.safeParse(id).success) {
      const cached = await getIntelligenceByScanId(id);
      if (!cached) {
        return NextResponse.json(
          {
            success: false,
            data: null,
            error: "Intelligence scan not found",
            message: "Not found",
          },
          { status: 404 }
        );
      }

      const hasFundingOrSybilFindings =
        cached.clusterSummary.hasSybilPattern ||
        cached.clusterSummary.hasBurnerPassThrough ||
        cached.findings.some(
          (f) =>
            f.type === "direct_funding" || f.type === "indirect_funding",
        );

      if (cached.edges.length === 0 && hasFundingOrSybilFindings) {
        const hydrated = await analyzeWalletIntelligence({
          address: cached.targetAddress,
          network: cached.network,
        });
        return NextResponse.json({
          success: true,
          data: { ...hydrated, scanId: cached.scanId },
          error: null,
          message: "Live 2-hop funding graph hydrated for scan",
        });
      }

      return NextResponse.json({
        success: true,
        data: cached,
        error: null,
        message: "Cached funding graph loaded",
      });
    }

    // Mode 2: Direct wallet address lookup (convenient for Orang 4 UI & quick testing)
    if (isValidSolanaAddress(id)) {
      const liveResult = await analyzeWalletIntelligence({
        address: id,
        network: parsedNetwork.data,
      });

      return NextResponse.json({
        success: true,
        data: liveResult,
        error: null,
        message: "Live 2-hop funding graph loaded",
      });
    }

    return NextResponse.json(
      {
        success: false,
        data: null,
        error: "Parameter must be a valid scan UUID or Solana wallet address",
        message: "Invalid identifier",
      },
      { status: 400 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load intelligence graph";

    return NextResponse.json(
      {
        success: false,
        data: null,
        error: message,
        message: "Request failed",
      },
      { status: 500 }
    );
  }
}
