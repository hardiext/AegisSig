import assert from "node:assert/strict";
import test from "node:test";
import { Keypair } from "@solana/web3.js";
import type { ParsedTransactionWithMeta } from "@solana/web3.js";
import {
  parseHeliusTransactions,
  parseSolanaRpcTransaction,
} from "@/lib/helius/client";
import { analyzeWalletIntelligence } from "@/features/intelligence/services/intelligence.service";
import { calculateCompositeRiskScore } from "@/services/risk-engine.service";
import type { ThreatLabel, Transfer } from "@/types/common.types";

function makeWallet(): string {
  return Keypair.generate().publicKey.toBase58();
}

test("parseHeliusTransactions extracts native lamports and raw SPL amounts cleanly", () => {
  const from = makeWallet();
  const to = makeWallet();
  const mint = makeWallet();

  const transfers = parseHeliusTransactions([
    {
      signature: "sig-helius-1",
      timestamp: 1700000000,
      nativeTransfers: [
        { fromUserAccount: from, toUserAccount: to, amount: 500_000_000 },
      ],
      tokenTransfers: [
        {
          fromUserAccount: from,
          toUserAccount: to,
          mint,
          tokenAmount: 25,
        },
      ],
      accountData: [
        {
          account: to,
          tokenBalanceChanges: [
            {
              userAccount: to,
              mint,
              rawTokenAmount: { tokenAmount: "25000000", decimals: 6 },
            },
          ],
        },
      ],
    },
  ]);

  assert.equal(transfers.length, 2);
  assert.equal(transfers[0].amount, 500_000_000);
  assert.equal(transfers[0].mint, null);
  assert.equal(transfers[1].amount, 25_000_000);
  assert.equal(transfers[1].mint, mint);
});

test("parseSolanaRpcTransaction inspects parsed and inner instructions, ignoring mere accountKeys", () => {
  const sender = makeWallet();
  const receiver = makeWallet();
  const bystander = makeWallet();

  const mockTx = {
    blockTime: 1700000100,
    meta: {
      err: null,
      innerInstructions: [
        {
          index: 0,
          instructions: [
            {
              program: "system",
              parsed: {
                type: "transfer",
                info: {
                  source: sender,
                  destination: receiver,
                  lamports: 120_000_000,
                },
              },
            },
          ],
        },
      ],
    },
    transaction: {
      message: {
        accountKeys: [
          { pubkey: { toBase58: () => sender } },
          { pubkey: { toBase58: () => receiver } },
          { pubkey: { toBase58: () => bystander } },
        ],
        instructions: [],
      },
    },
  } as unknown as ParsedTransactionWithMeta;

  const parsed = parseSolanaRpcTransaction("sig-rpc-1", mockTx);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].fromAddress, sender);
  assert.equal(parsed[0].toAddress, receiver);
  assert.equal(parsed[0].amount, 120_000_000);
});

test("Test Evidence 1 (Wallet Normal): clean 2-hop funding produces low risk (<= 30) and no clusterId", async () => {
  const target = makeWallet();
  const cleanHop1 = makeWallet();
  const cleanHop2 = makeWallet();

  const transfersByAddress = new Map<string, Transfer[]>([
    [
      target,
      [
        {
          signature: "sig-norm-1",
          fromAddress: cleanHop1,
          toAddress: target,
          amount: 200_000_000,
          mint: null,
          timestamp: "2026-11-27T10:00:00.000Z",
        },
      ],
    ],
    [
      cleanHop1,
      [
        {
          signature: "sig-norm-2",
          fromAddress: cleanHop2,
          toAddress: cleanHop1,
          amount: 5_000_000_000,
          mint: null,
          timestamp: "2026-11-20T08:00:00.000Z",
        },
      ],
    ],
  ]);

  const result = await analyzeWalletIntelligence(
    { address: target, network: "devnet" },
    {
      persistResults: false,
      fetchTransfers: async (address) => ({
        transfers: transfersByAddress.get(address) ?? [],
        provider: "helius",
      }),
      lookupThreats: async () => ({
        labelsByAddress: new Map(),
        status: "available",
      }),
    }
  );

  assert.equal(result.targetAddress, target);
  assert.equal(result.relationDepth, 2);
  assert.equal(result.relationDepthLabel, "2-hop");
  assert.equal(result.primaryClusterId, null);
  assert.equal(result.clusterIds.length, 0);
  assert.equal(result.relatedWallets.length, 2);
  assert.equal(result.fundingSources.length, 2);
  assert.equal(result.findings.length, 0);
  assert.equal(result.graphRiskScore, 0);
  assert.equal(result.graphRiskLevel, "low");
  assert.equal(result.clusterSummary.hasSybilPattern, false);
  assert.equal(result.clusterSummary.hasBurnerPassThrough, false);
  assert.ok(result.graphRiskScore <= 30);
});

test("Test Evidence 2 (Wallet Mencurigakan): rapid burner pass-through + threat-labeled source triggers risk > 30 without cluster", async () => {
  const target = makeWallet();
  const burnerHop1 = makeWallet();
  const flaggedHop2 = makeWallet();

  const transfersByAddress = new Map<string, Transfer[]>([
    [
      target,
      [
        {
          signature: "sig-susp-1",
          fromAddress: burnerHop1,
          toAddress: target,
          amount: 850_000_000,
          mint: null,
          timestamp: "2026-11-27T10:05:00.000Z",
        },
      ],
    ],
    [
      burnerHop1,
      [
        {
          signature: "sig-susp-2",
          fromAddress: flaggedHop2,
          toAddress: burnerHop1,
          amount: 1_000_000_000,
          mint: null,
          timestamp: "2026-11-27T10:02:00.000Z",
        },
      ],
    ],
  ]);

  const labelsByAddress = new Map<string, ThreatLabel[]>([
    [
      flaggedHop2,
      [
        {
          walletAddress: flaggedHop2,
          category: "phishing_operator",
          source: "aegissig-threat-feed",
          confidence: 90,
          verified: true,
        },
      ],
    ],
  ]);

  const result = await analyzeWalletIntelligence(
    { address: target, network: "devnet" },
    {
      persistResults: false,
      fetchTransfers: async (address) => ({
        transfers: transfersByAddress.get(address) ?? [],
        provider: "helius",
      }),
      lookupThreats: async () => ({
        labelsByAddress,
        status: "available",
      }),
    }
  );

  assert.equal(result.relationDepth, 2);
  assert.equal(result.relationDepthLabel, "2-hop");
  assert.equal(result.primaryClusterId, null);
  assert.equal(result.clusterSummary.hasSybilPattern, false);
  assert.equal(result.clusterSummary.hasBurnerPassThrough, true);
  assert.equal(result.clusterSummary.matchedThreatLabelsCount, 1);
  assert.equal(result.subScores.threatIntelligence, 40.5);
  assert.equal(result.subScores.fundingGraph, 25);
  assert.ok(result.graphRiskScore > 30);
  assert.equal(result.graphRiskLevel, "medium");
  assert.equal(result.findings.length, 2);
});

test("Test Evidence 3 (Wallet Cluster): detects 2-hop common-funder Sybil clusterId, burner pass-through, and threat exposure", async () => {
  const target = makeWallet();
  const hop1A = makeWallet();
  const hop1B = makeWallet();
  const commonFunderHop2 = makeWallet();
  const extraVictim1 = makeWallet();
  const extraVictim2 = makeWallet();

  const transfersByAddress = new Map<string, Transfer[]>([
    [
      target,
      [
        {
          signature: "sig-h1-a",
          fromAddress: hop1A,
          toAddress: target,
          amount: 900_000_000,
          mint: null,
          timestamp: "2026-11-27T10:05:00.000Z",
        },
        {
          signature: "sig-h1-b",
          fromAddress: hop1B,
          toAddress: target,
          amount: 400_000_000,
          mint: null,
          timestamp: "2026-11-27T10:07:00.000Z",
        },
      ],
    ],
    [
      hop1A,
      [
        {
          signature: "sig-h2-a",
          fromAddress: commonFunderHop2,
          toAddress: hop1A,
          amount: 1_000_000_000,
          mint: null,
          timestamp: "2026-11-27T10:00:00.000Z",
        },
      ],
    ],
    [
      hop1B,
      [
        {
          signature: "sig-h2-b",
          fromAddress: commonFunderHop2,
          toAddress: hop1B,
          amount: 1_000_000_000,
          mint: null,
          timestamp: "2026-11-27T10:02:00.000Z",
        },
      ],
    ],
    [
      commonFunderHop2,
      [
        {
          signature: "sig-h2-a",
          fromAddress: commonFunderHop2,
          toAddress: hop1A,
          amount: 1_000_000_000,
          mint: null,
          timestamp: "2026-11-27T10:00:00.000Z",
        },
        {
          signature: "sig-h2-b",
          fromAddress: commonFunderHop2,
          toAddress: hop1B,
          amount: 1_000_000_000,
          mint: null,
          timestamp: "2026-11-27T10:02:00.000Z",
        },
        {
          signature: "sig-h2-c",
          fromAddress: commonFunderHop2,
          toAddress: extraVictim1,
          amount: 1_000_000_000,
          mint: null,
          timestamp: "2026-11-27T10:03:00.000Z",
        },
        {
          signature: "sig-h2-d",
          fromAddress: commonFunderHop2,
          toAddress: extraVictim2,
          amount: 1_000_000_000,
          mint: null,
          timestamp: "2026-11-27T10:04:00.000Z",
        },
      ],
    ],
  ]);

  const labelsByAddress = new Map<string, ThreatLabel[]>([
    [
      commonFunderHop2,
      [
        {
          walletAddress: commonFunderHop2,
          category: "drainer_funder",
          source: "aegissig-threat-feed",
          confidence: 90,
          verified: true,
        },
      ],
    ],
  ]);

  const result = await analyzeWalletIntelligence(
    { address: target, network: "devnet" },
    {
      persistResults: false,
      fetchTransfers: async (address) => ({
        transfers: transfersByAddress.get(address) ?? [],
        provider: "helius",
      }),
      lookupThreats: async () => ({
        labelsByAddress,
        status: "available",
      }),
    }
  );

  assert.equal(result.targetAddress, target);
  assert.equal(result.network, "devnet");
  assert.equal(result.dataSource, "live");
  assert.equal(result.availability, "complete");
  assert.equal(result.relationDepth, 2);
  assert.equal(result.relationDepthLabel, "2-hop");

  // 4 nodes: target (hop 0), hop1A & hop1B (hop 1), commonFunderHop2 (hop 2)
  assert.equal(result.nodes.length, 4);
  assert.equal(result.edges.length, 4);
  assert.equal(result.relatedWallets.length, 3);
  assert.equal(result.fundingSources.length, 3);

  // Cluster & burner detection assertions
  assert.ok(result.primaryClusterId?.startsWith("CLU-"));
  assert.equal(result.clusterIds.length, 1);
  assert.equal(result.clusterSummary.hasSybilPattern, true);
  assert.equal(result.clusterSummary.hasBurnerPassThrough, true);
  assert.ok(result.clusterSummary.commonFunders.length >= 1);
  assert.equal(
    result.clusterSummary.commonFunders[0].clusterId,
    result.primaryClusterId
  );

  // Sub-scores T and G should reflect Hop-2 threat label (90 * 0.45 = 40.5) & Sybil cluster + burner
  assert.equal(result.subScores.threatIntelligence, 40.5);
  assert.ok(result.subScores.fundingGraph >= 60);
  assert.ok(result.graphRiskScore >= 55);
  assert.ok(result.findings.length >= 3);
  assert.ok(result.reasons.length >= 3);

  // Verify integration with shared composite formula for Orang 2 (exceeds Anchor DEFAULT_MAX_RISK_SCORE = 30)
  const composite = calculateCompositeRiskScore({
    threatIntelligence: result.subScores.threatIntelligence,
    fundingGraph: result.subScores.fundingGraph,
    behavioralAnomaly: 80,
    tokenApproval: 90,
    walletContext: 50,
  });
  assert.ok(composite.score > 30);
  assert.ok(["medium", "high", "critical"].includes(composite.level));
});

test("analyzeWalletIntelligence rejects invalid Solana address", async () => {
  await assert.rejects(
    () =>
      analyzeWalletIntelligence({
        address: "not-a-valid-solana-address",
        network: "devnet",
      }),
    /Invalid Solana/i
  );
});

