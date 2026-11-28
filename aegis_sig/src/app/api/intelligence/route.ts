import { NextResponse } from "next/server";
import { ZodError } from "zod";
import {
  analyzeIntelligenceSchema,
  analyzeWalletIntelligence,
} from "@/features/intelligence/services/intelligence.service";
import type { IntelligenceAnalysisResult } from "@/types/api.types";
import type { ApiResponse } from "@/types/common.types";

export async function POST(
  request: Request
): Promise<NextResponse<ApiResponse<IntelligenceAnalysisResult>>> {
  try {
    const body = (await request.json()) as unknown;
    const parsed = analyzeIntelligenceSchema.parse(body);
    const result = await analyzeWalletIntelligence(parsed);

    return NextResponse.json({
      success: true,
      data: result,
      error: null,
      message: "2-hop funding graph and cluster analysis completed",
    });
  } catch (err) {
    if (err instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          data: null,
          error: err.issues.map((i) => i.message).join("; "),
          message: "Invalid intelligence analysis request",
        },
        { status: 400 }
      );
    }

    const message =
      err instanceof Error ? err.message : "Failed to analyze wallet graph";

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
