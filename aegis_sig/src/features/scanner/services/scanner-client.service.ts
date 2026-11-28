import type {
  ApiResponse,
  SolanaNetwork,
  WalletRiskAssessment,
} from "@/types/common.types";
import type { SignedScannerResult } from "@/features/scanner/types/scanner.types";
import type {
  OraclePublicKeyInfo,
  ScannerDiagnostics,
  ScannerRouteApiResponse,
  SignAssessmentApiResponse,
  SignAssessmentRequest,
} from "@/features/scanner/types/scanner-ui.types";

export interface ScanWalletResult {
  assessment: WalletRiskAssessment;
  diagnostics: ScannerDiagnostics | null;
  message?: string;
}

export async function scanWallet(params: {
  walletAddress: string;
  network?: SolanaNetwork;
}): Promise<ScanWalletResult> {
  const response = await fetch("/api/scanner", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      mode: "wallet",
      walletAddress: params.walletAddress.trim(),
      ...(params.network ? { network: params.network } : {}),
    }),
  });

  const payload = (await response.json()) as ScannerRouteApiResponse;

  if (!response.ok || !payload.success || !payload.data) {
    throw new Error(
      payload.error ||
        payload.message ||
        `Wallet risk analysis failed (${response.status}).`,
    );
  }

  return {
    assessment: payload.data,
    diagnostics: payload.diagnostics ?? null,
    message: payload.message,
  };
}

export async function scanTransaction(params: {
  serializedTransaction: string;
  walletAddress?: string;
  network?: SolanaNetwork;
}): Promise<ScanWalletResult> {
  const response = await fetch("/api/scanner", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      mode: "transaction",
      serializedTransaction: params.serializedTransaction.trim(),
      ...(params.walletAddress?.trim()
        ? { walletAddress: params.walletAddress.trim() }
        : {}),
      ...(params.network ? { network: params.network } : {}),
    }),
  });

  const payload = (await response.json()) as ScannerRouteApiResponse;

  if (!response.ok || !payload.success || !payload.data) {
    throw new Error(
      payload.error ||
        payload.message ||
        `Transaction simulation failed (${response.status}).`,
    );
  }

  return {
    assessment: payload.data,
    diagnostics: payload.diagnostics ?? null,
    message: payload.message,
  };
}

export async function getAssessmentById(
  scanId: string,
): Promise<WalletRiskAssessment> {
  const response = await fetch(`/api/scanner/${encodeURIComponent(scanId.trim())}`, {
    method: "GET",
    headers: {
      Accept: "application/json",
    },
    cache: "no-store",
  });

  const payload = (await response.json()) as ApiResponse<WalletRiskAssessment | null>;

  if (!response.ok || !payload.success || !payload.data) {
    throw new Error(
      payload.error ||
        payload.message ||
        `Failed to load assessment (${response.status}).`,
    );
  }

  return payload.data;
}

export async function requestSignedAssessment(
  params: SignAssessmentRequest,
): Promise<SignedScannerResult> {
  const response = await fetch("/api/scanner/sign", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(params),
  });

  const payload = (await response.json()) as SignAssessmentApiResponse;

  if (!response.ok || !payload.success || !payload.data) {
    throw new Error(
      payload.error ||
        payload.message ||
        `Signed assessment rejected (${response.status}).`,
    );
  }

  return payload.data;
}

export async function getOraclePublicKey(): Promise<OraclePublicKeyInfo> {
  const response = await fetch("/api/scanner/sign", {
    method: "GET",
    headers: {
      Accept: "application/json",
    },
    cache: "no-store",
  });

  const payload = (await response.json()) as ApiResponse<OraclePublicKeyInfo | null>;

  if (!response.ok || !payload.success || !payload.data) {
    throw new Error(
      payload.error ||
        payload.message ||
        `Failed to fetch oracle public key (${response.status}).`,
    );
  }

  return payload.data;
}
