import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";

const RPC_URL =
  process.env.NEXT_PUBLIC_SOLANA_RPC_URL || "https://api.devnet.solana.com";
const KEYPAIR_PATH =
  process.env.DEVNET_KEYPAIR_PATH ||
  path.join(os.homedir(), ".config/solana/devnet-test.json");

const HOP1_FUND_LAMPORTS = 50_000_000; // 0.05 SOL
const TARGET_FORWARD_LAMPORTS = 40_000_000; // 0.04 SOL (80% pass-through >= 70% threshold)
const MIN_REQUIRED_LAMPORTS = 200_000_000; // 0.20 SOL

async function transferSol(connection, fromKp, toPubkey, lamports) {
  const tx = new Transaction().add(
    SystemProgram.transfer({
      fromPubkey: fromKp.publicKey,
      toPubkey,
      lamports,
    })
  );
  return sendAndConfirmTransaction(connection, tx, [fromKp], {
    commitment: "confirmed",
  });
}

async function main() {
  if (!fs.existsSync(KEYPAIR_PATH)) {
    console.error(`Keypair file not found at: ${KEYPAIR_PATH}`);
    process.exit(1);
  }

  const secret = JSON.parse(fs.readFileSync(KEYPAIR_PATH, "utf8"));
  const sourceKp = Keypair.fromSecretKey(Uint8Array.from(secret));
  const connection = new Connection(RPC_URL, "confirmed");

  const balance = await connection.getBalance(sourceKp.publicKey);
  console.log("Source (Hop 2):", sourceKp.publicKey.toBase58());
  console.log("Balance (SOL):", (balance / LAMPORTS_PER_SOL).toFixed(4));

  if (balance < MIN_REQUIRED_LAMPORTS) {
    console.error(
      `Insufficient Devnet SOL (need >= 0.20 SOL). Claim at https://faucet.solana.com for ${sourceKp.publicKey.toBase58()}`
    );
    process.exit(1);
  }

  const hop1AKp = Keypair.generate();
  const hop1BKp = Keypair.generate();
  const extraKp = Keypair.generate();
  const targetKp = Keypair.generate();

  console.log("\n[1/2] Funding Hop 1A, Hop 1B, and Extra from Source (Hop 2)...");
  const sig1 = await transferSol(
    connection,
    sourceKp,
    hop1AKp.publicKey,
    HOP1_FUND_LAMPORTS
  );
  console.log("  Source -> Hop 1A:", hop1AKp.publicKey.toBase58(), "| sig:", sig1);

  const sig2 = await transferSol(
    connection,
    sourceKp,
    hop1BKp.publicKey,
    HOP1_FUND_LAMPORTS
  );
  console.log("  Source -> Hop 1B:", hop1BKp.publicKey.toBase58(), "| sig:", sig2);

  const sig3 = await transferSol(
    connection,
    sourceKp,
    extraKp.publicKey,
    HOP1_FUND_LAMPORTS
  );
  console.log("  Source -> Extra :", extraKp.publicKey.toBase58(), "| sig:", sig3);

  console.log("\n[2/2] Forwarding 80% funds from Hop 1A & Hop 1B to Target (Hop 0)...");
  const sig4 = await transferSol(
    connection,
    hop1AKp,
    targetKp.publicKey,
    TARGET_FORWARD_LAMPORTS
  );
  console.log("  Hop 1A -> Target:", targetKp.publicKey.toBase58(), "| sig:", sig4);

  const sig5 = await transferSol(
    connection,
    hop1BKp,
    targetKp.publicKey,
    TARGET_FORWARD_LAMPORTS
  );
  console.log("  Hop 1B -> Target:", targetKp.publicKey.toBase58(), "| sig:", sig5);

  console.log("\n=== DEVNET 2-HOP SCENARIO READY ===");
  console.log(`TARGET_ADDRESS=${targetKp.publicKey.toBase58()}`);
}

main().catch((err) => {
  console.error("Scenario failed:", err);
  process.exit(1);
});
