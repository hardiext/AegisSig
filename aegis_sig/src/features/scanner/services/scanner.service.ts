"use client";

import type {
  ApiResponse,
  SolanaNetwork,
  WalletRiskAssessment,
} from "@/types/common.types";
import type { FundingGraphSignalInput } from "@/types/api.types";
import type { SignedScannerResult } from "@/features/scanner/types/scanner.types";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "/api";

async function parseApiResponse<T>(response: Response): Promise<ApiResponse<T>> {
  let payload: ApiResponse<T> | null = null;

  try {
    payload = (await response.json()) as ApiResponse<T>;
  } catch {
    payload = null;
  }

  if (!response.ok || !payload) {
    const errorMessage =
      payload?.error ?? `Request failed with status ${response.status}.`;
    throw new Error(errorMessage);
  }

  return payload;
}

export async function scanWallet(
  address: string,
  options?: {
    network?: SolanaNetwork;
    fundingGraph?: FundingGraphSignalInput;
  },
): Promise<ApiResponse<WalletRiskAssessment>> {
  const response = await fetch(`${API_BASE_URL}/scanner`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      mode: "wallet",
      walletAddress: address,
      network: options?.network,
      fundingGraph: options?.fundingGraph,
    }),
  });

  return parseApiResponse<WalletRiskAssessment>(response);
}

export async function simulateTransactionScan(params: {
  serializedTransaction: string;
  walletAddress?: string;
  network?: SolanaNetwork;
  fundingGraph?: FundingGraphSignalInput;
}): Promise<ApiResponse<WalletRiskAssessment>> {
  const response = await fetch(`${API_BASE_URL}/scanner`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      mode: "transaction",
      serializedTransaction: params.serializedTransaction,
      walletAddress: params.walletAddress,
      network: params.network,
      fundingGraph: params.fundingGraph,
    }),
  });

  return parseApiResponse<WalletRiskAssessment>(response);
}

export async function getScanById(
  scanId: string,
): Promise<ApiResponse<WalletRiskAssessment>> {
  const response = await fetch(
    `${API_BASE_URL}/scanner/${encodeURIComponent(scanId)}`,
    {
      method: "GET",
      headers: {
        Accept: "application/json",
      },
      cache: "no-store",
    },
  );

  return parseApiResponse<WalletRiskAssessment>(response);
}

export async function getOracleVerifierPublicKey(): Promise<
  ApiResponse<{
    verifierPublicKey: string;
    verifierPublicKeyHex: string;
    programId: string;
    maxTtlSeconds: number;
  }>
> {
  const response = await fetch(`${API_BASE_URL}/scanner/sign`, {
    method: "GET",
    headers: {
      Accept: "application/json",
    },
    cache: "no-store",
  });

  return parseApiResponse(response);
}

export async function requestSignedAssessment(params: {
  vaultAddress: string;
  recipientAddress: string;
  amountLamports: string;
  network?: SolanaNetwork;
  programId?: string;
  nonce?: string;
  ttlSeconds?: number;
  serializedTransaction?: string;
  fundingGraph?: FundingGraphSignalInput;
  persist?: boolean;
}): Promise<ApiResponse<SignedScannerResult>> {
  const response = await fetch(`${API_BASE_URL}/scanner/sign`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(params),
  });

  return parseApiResponse<SignedScannerResult>(response);
}
