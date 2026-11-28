# AegisSig — Intelligence Module (Orang 3: Wallet Graph & Cluster Analyst / 2B)

Modul ini mengimplementasikan **2-hop funding graph & Sybil/bundling cluster analysis** sesuai **AEGISSIG Development Standard v1.0** dan tersinkronisasi dengan **AEGISSIG Risk Engine Integration Specification v1.0** (Orang 2) serta **AegisSig Guardrail Anchor Program** (Orang 1).

> **Batasan Peran:** Modul ini **tidak** menyimpan private key, **tidak** membuat Ed25519 signature, dan **tidak** mengubah smart contract Anchor (`14RMNyr6wBa49gM2Vtw4vC3kRFuTxSKCE2ph923VkpuF`). Penandatanganan canonical message 137-byte `AEGISSIG_RISK_V1` dilakukan sepenuhnya oleh **Orang 2 (2A)**.

---

## 1. Output & Alur Data

1. **Wallet Funding Tracker (`src/lib/helius/client.ts` & `funding-graph.service.ts`)**
   - Mengambil transaksi parsed via **Helius Enhanced Transactions API** (server-side) dengan fallback ke **Solana RPC `getParsedTransactions`**.
   - Melacak pendanaan masuk hingga **2 hops** ke belakang (`Hop 0 ← Hop 1 ← Hop 2`).
   - Satuan `amount`: integer **lamports** untuk SOL (`mint === null`), integer **raw token base units** untuk SPL token.

2. **Cluster & Sybil Detection (`src/features/intelligence/services/cluster-detector.service.ts`)**
   - **Common Funder Cluster (`CLU-...`)**: 1 sumber Hop-2 mendanai `>= 2` wallet Hop-1 yang mengalir ke target.
   - **Sybil / Bundling Dispersion**: 1 wallet menyebar dana ke `>= 3` penerima berbeda dalam `<= 15 menit`.
   - **Rapid Pass-Through / Burner Hop**: Wallet Hop-1 meneruskan `>= 70%` dana dari Hop-2 ke target dalam `<= 1 jam`.
   - **Threat Label Matching (`src/services/threat-intel.service.ts`)**: Mencocokkan `Hop 0/1/2` ke tabel Supabase `threat_labels` sesuai `network` (`Hop 0: 1.0`, `Hop 1: 0.75`, `Hop 2: 0.45`).

---

## 2. Kontrak Output JSON untuk Orang 2 (2A — Risk Engine & Ed25519 Signer)

Saat Orang 2 menerima request `POST /api/v1/risk/assess` (berisi `vault`, `recipient`, `amountLamports`, `programId`), Orang 2 memanggil `analyzeWalletIntelligence({ address: recipient, network })` atau `POST /api/intelligence`:

| Kebutuhan Orang 2 | Field pada `IntelligenceAnalysisResult` |
|---|---|
| Wallet yang dianalisis | `targetAddress` |
| Daftar wallet terkait | `relatedWallets` (`address`, `hop`, `role`, `totalAmountLamports`, `riskScore`, `clusterId`) |
| Funding source | `fundingSources` (`funderAddress`, `hop`, `fundedRecipients`, `totalAmountLamports`, `signatures`, `isThreatLabeled`, `clusterId`) |
| Kedalaman relasi (1-hop / 2-hop) | `relationDepth` (`0 \| 1 \| 2`) & `relationDepthLabel` (`"0-hop" \| "1-hop" \| "2-hop"`) |
| Cluster ID jika ditemukan | `primaryClusterId` (`"CLU-..." \| null`) & `clusterIds` |
| Risk findings | `findings` (`RiskFinding[]`) & `reasons` (`string[]`) |
| Risk score / indikator graf | `subScores.threatIntelligence` ($T$), `subScores.fundingGraph` ($G$), `graphRiskScore` (`0-100`), `graphRiskLevel` |

### Integrasi dengan Formula & Threshold On-Chain Orang 1
Di Anchor (`constants.rs`), `DEFAULT_MAX_RISK_SCORE = 30` (`assessment.risk_score <= risk_config.max_risk_score`):

```ts
import { analyzeWalletIntelligence } from "@/features/intelligence/services/intelligence.service";
import { calculateCompositeRiskScore } from "@/services/risk-engine.service";

const intel = await analyzeWalletIntelligence({
  address: recipient,
  network: "devnet",
});

const finalRisk = calculateCompositeRiskScore({
  threatIntelligence: intel.subScores.threatIntelligence, // T (40%)
  fundingGraph: intel.subScores.fundingGraph,             // G (30%)
  behavioralAnomaly: simulationResult.behavioralScore,    // B (15%) dari Orang 2
  tokenApproval: simulationResult.approvalScore,          // A (10%) dari Orang 2
  walletContext: simulationResult.contextScore,           // W (5%)  dari Orang 2
});

// Orang 2 membulatkan finalRisk.score menjadi integer u8 (0-100),
// lalu memasukkan ke 137-byte canonical message AEGISSIG_RISK_V1 dan sign dengan Ed25519.
```

---

## 3. Kontrak untuk Orang 4 (Frontend & Visual UX)

Gunakan `fetchWalletIntelligence` / `getIntelligenceGraphById` di `src/features/intelligence/services/intelligence.client.ts`:
- `data.nodes` (`GraphNode[]`) dan `data.edges` (`GraphEdge[]`) untuk diagram koneksi klaster.
- `data.primaryClusterId`, `data.clusterSummary`, `data.findings`, dan `data.reasons` untuk panel bukti risiko.
