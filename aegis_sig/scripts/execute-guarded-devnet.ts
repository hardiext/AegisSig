import * as anchor from "@coral-xyz/anchor";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";

import { loadEnvConfig } from "@next/env";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  buildEd25519VerifyInstruction,
  buildVerifyRiskScoreInstruction,
  fetchVaultNextNonce,
} from "../src/lib/solana/verifier";

loadEnvConfig(process.cwd());

const PROGRAM_ID = new PublicKey(
  "14RMNyr6wBa49gM2Vtw4vC3kRFuTxSKCE2ph923VkpuF"
);

const AUTHORITY_ADDRESS = new PublicKey(
  "GFf1aBFHZiiV45PFtmbqQozJJnUwCBj63PNgJz2gK93m"
);

const AMOUNT_LAMPORTS = BigInt(1000000);
const WALLET_PATH = path.join(
  os.homedir(),
  ".config/solana/aegissig-devnet.json"
);

async function main() {
  const shouldSend = process.argv.includes("--send");

  console.log("\n=== AEGISSIG GUARDED DEVNET EXECUTION ===\n");
  console.log("Mode:", shouldSend ? "SEND TRANSACTION" : "SIMULATION ONLY");

  // Load authority from local wallet file.
  const secretKey = Uint8Array.from(
    JSON.parse(fs.readFileSync(WALLET_PATH, "utf8"))
  );
  const authority = Keypair.fromSecretKey(secretKey);

  if (!authority.publicKey.equals(AUTHORITY_ADDRESS)) {
    throw new Error("Authority wallet mismatch.");
  }

  // Connect to Devnet.
  const rpcUrl =
    process.env.HELIUS_DEVNET_RPC_URL?.trim() ||
    (process.env.HELIUS_API_KEY?.trim()
      ? `https://devnet.helius-rpc.com/?api-key=${process.env.HELIUS_API_KEY.trim()}`
      : "https://api.devnet.solana.com");

  const connection = new Connection(rpcUrl, "confirmed");

  const provider = new anchor.AnchorProvider(
    connection,
    new anchor.Wallet(authority),
    {
      commitment: "confirmed",
      preflightCommitment: "confirmed",
    }
  );

  const idlPath = path.resolve(
    "src/lib/solana/idl/aegissig_guardrail.json"
  );
  const idl = JSON.parse(fs.readFileSync(idlPath, "utf8")) as anchor.Idl;
  const program = new anchor.Program(idl, provider) as any;

  // Derive program accounts.
  const [vault] = PublicKey.findProgramAddressSync(
    [Buffer.from("vault"), authority.publicKey.toBuffer()],
    PROGRAM_ID
  );

  const [riskConfig] = PublicKey.findProgramAddressSync(
    [Buffer.from("risk_config"), vault.toBuffer()],
    PROGRAM_ID
  );

  const [riskAssessment] = PublicKey.findProgramAddressSync(
    [Buffer.from("risk_assessment"), vault.toBuffer()],
    PROGRAM_ID
  );

  const [custody] = PublicKey.findProgramAddressSync(
    [Buffer.from("vault_sol"), vault.toBuffer()],
    PROGRAM_ID
  );

  // Validate deployed accounts.
  const vaultInfo = await connection.getAccountInfo(vault, "confirmed");
  const custodyInfo = await connection.getAccountInfo(custody, "confirmed");

  if (!vaultInfo || !vaultInfo.owner.equals(PROGRAM_ID)) {
    throw new Error("Vault account missing or has incorrect owner.");
  }

  if (!custodyInfo || !custodyInfo.owner.equals(SystemProgram.programId)) {
    throw new Error("Custody account missing or has incorrect owner.");
  }

  const custodyBalance = await connection.getBalance(custody, "confirmed");

  if (custodyBalance < Number(AMOUNT_LAMPORTS)) {
    throw new Error("Insufficient custody balance.");
  }

  // Generate a recipient. It does not need to sign this transfer.
  const recipient = Keypair.generate().publicKey;

  // Read nonce directly from chain before requesting a fresh signature.
  const currentNonce = await fetchVaultNextNonce({
    connection,
    vault,
    programId: PROGRAM_ID,
  });

  console.log("Authority:", authority.publicKey.toBase58());
  console.log("Vault:", vault.toBase58());
  console.log("Custody:", custody.toBase58());
  console.log("Custody balance:", custodyBalance, "lamports");
  console.log("Recipient:", recipient.toBase58());
  console.log("Amount:", AMOUNT_LAMPORTS.toString(), "lamports");
  console.log("On-chain nonce:", currentNonce.toString());

  // Request a fresh server-signed risk assessment.
  const baseUrl = (
    process.env.AEGISSIG_API_BASE_URL || "http://localhost:3000"
  ).replace(/\/+$/, "");

  const response = await fetch(`${baseUrl}/api/scanner/sign`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      network: "devnet",
      programId: PROGRAM_ID.toBase58(),
      vaultAddress: vault.toBase58(),
      recipientAddress: recipient.toBase58(),
      amountLamports: Number(AMOUNT_LAMPORTS),
      persist: false,
    }),
  });

  const result = await response.json();

  if (!response.ok || !result.success || !result.data?.signedAssessment) {
    throw new Error(
      `Signing API rejected request: ${result.error || result.message || response.status}`
    );
  }

  const signed = result.data.signedAssessment;

  // Validate all signed transaction parameters.
  if (signed.programId !== PROGRAM_ID.toBase58()) {
    throw new Error("Signed program ID mismatch.");
  }

  if (signed.vault !== vault.toBase58()) {
    throw new Error("Signed vault mismatch.");
  }

  if (signed.recipient !== recipient.toBase58()) {
    throw new Error("Signed recipient mismatch.");
  }

  if (BigInt(signed.amountLamports) !== AMOUNT_LAMPORTS) {
    throw new Error("Signed amount mismatch.");
  }

  if (BigInt(signed.nonce) !== currentNonce) {
    throw new Error(
      `Nonce mismatch. On-chain: ${currentNonce}, signed: ${signed.nonce}`
    );
  }

  if (Date.now() / 1000 >= Number(signed.validUntil)) {
    throw new Error("Risk assessment has expired.");
  }

  if (signed.instructionOrder?.[0] !== "Ed25519SigVerify111111111111111111111111111" ||
      signed.instructionOrder?.[1] !== "verify_risk_score") {
    throw new Error("Unexpected signed instruction order.");
  }

  console.log("\nRisk score:", signed.riskScore);
  console.log("Verifier:", signed.verifierPublicKey);
  console.log("Signed nonce:", signed.nonce);
  console.log("Valid until:", signed.validUntil);

  // Reconstruct the Ed25519 precompile instruction.
  const ed25519Ix = buildEd25519VerifyInstruction({
    signature: Buffer.from(signed.signatureBase64, "base64"),
    verifierPublicKey: new PublicKey(signed.verifierPublicKey),
    canonicalMessage: Buffer.from(signed.canonicalMessageBase64, "base64"),
  });

  // Build the on-chain risk verification instruction.
  const verifyRiskScoreIx = buildVerifyRiskScoreInstruction({
    programId: PROGRAM_ID,
    vault,
    riskConfig,
    riskAssessment,
    recipient,
    amountLamports: AMOUNT_LAMPORTS,
    riskScore: Number(signed.riskScore),
    validUntil: BigInt(signed.validUntil),
  });

  // Build the guarded transfer instruction using the deployed IDL.
  const executeIx = await program.methods
    .executeGuardedTransaction(
      recipient,
      new anchor.BN(AMOUNT_LAMPORTS.toString())
    )
    .accountsStrict({
      authority: authority.publicKey,
      vault,
      riskConfig,
      riskAssessment,
      custody,
      recipient,
      systemProgram: SystemProgram.programId,
    })
    .instruction();

  // Instruction order is security-critical.
  const transaction = new Transaction().add(
    ed25519Ix,
    verifyRiskScoreIx,
    executeIx
  );

  const latestBlockhash = await connection.getLatestBlockhash("confirmed");
  transaction.feePayer = authority.publicKey;
  transaction.recentBlockhash = latestBlockhash.blockhash;
  transaction.partialSign(authority);

  console.log("\nInstruction order:");
  console.log("1. Ed25519 signature verification");
  console.log("2. verify_risk_score");
  console.log("3. execute_guarded_transaction");

  // Always simulate before sending.
  console.log("\nSimulating transaction...");
  const simulation = await connection.simulateTransaction(transaction);

  if (simulation.value.err) {
    console.error("\nSimulation logs:");
    for (const log of simulation.value.logs || []) {
      console.error(log);
    }
    throw new Error(
      `Transaction simulation failed: ${JSON.stringify(simulation.value.err)}`
    );
  }

  console.log("Simulation: SUCCESS");
  console.log("Compute units:", simulation.value.unitsConsumed ?? "unknown");

  if (!shouldSend) {
    console.log("\nSimulation completed. No transaction was sent.");
    console.log("To execute on Devnet, run:");
    console.log("npm run execute:devnet -- --send");
    return;
  }

  console.log("\nSending guarded transaction...");
  const signature = await sendAndConfirmTransaction(
    connection,
    transaction,
    [authority],
    {
      commitment: "confirmed",
      preflightCommitment: "confirmed",
    }
  );

  console.log("\n=== GUARDED EXECUTION CONFIRMED ===");
  console.log("Signature:", signature);
  console.log(
    "Explorer:",
    `https://explorer.solana.com/tx/${signature}?cluster=devnet`
  );

  const [finalCustodyBalance, finalRecipientBalance] = await Promise.all([
    connection.getBalance(custody, "confirmed"),
    connection.getBalance(recipient, "confirmed"),
  ]);

  console.log("Final custody:", finalCustodyBalance, "lamports");
  console.log("Recipient balance:", finalRecipientBalance, "lamports");
}

main().catch((error) => {
  console.error("\nGUARDED EXECUTION FAILED:");
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
