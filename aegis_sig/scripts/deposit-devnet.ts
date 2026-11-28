
import * as anchor from "@coral-xyz/anchor";
import { Idl } from "@coral-xyz/anchor";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  LAMPORTS_PER_SOL,
} from "@solana/web3.js";

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PROGRAM_ID = new PublicKey(
  "14RMNyr6wBa49gM2Vtw4vC3kRFuTxSKCE2ph923VkpuF"
);

const AUTHORITY_ADDRESS = new PublicKey(
  "GFf1aBFHZiiV45PFtmbqQozJJnUwCBj63PNgJz2gK93m"
);

const TARGET_CUSTODY_BALANCE = 0.1 * LAMPORTS_PER_SOL;

const WALLET_PATH = path.join(
  os.homedir(),
  ".config/solana/aegissig-devnet.json"
);

async function main() {
  console.log("\n=== AEGISSIG DEVNET DEPOSIT ===\n");

  // Load authority
  const secretKey = Uint8Array.from(
    JSON.parse(fs.readFileSync(WALLET_PATH, "utf8"))
  );

  const authority = Keypair.fromSecretKey(secretKey);

  if (!authority.publicKey.equals(AUTHORITY_ADDRESS)) {
    throw new Error("Authority wallet mismatch.");
  }

  // Connect Devnet
  const connection = new Connection(
    "https://api.devnet.solana.com",
    "confirmed"
  );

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

  const idl = JSON.parse(
    fs.readFileSync(idlPath, "utf8")
  ) as Idl;

  const program = new anchor.Program(idl, provider) as any;

  // Derive Vault PDA
  const [vault] = PublicKey.findProgramAddressSync(
    [
      Buffer.from("vault"),
      authority.publicKey.toBuffer(),
    ],
    PROGRAM_ID
  );

  // Derive Custody PDA
  const [custody] = PublicKey.findProgramAddressSync(
    [
      Buffer.from("vault_sol"),
      vault.toBuffer(),
    ],
    PROGRAM_ID
  );

  console.log("Authority:", authority.publicKey.toBase58());
  console.log("Vault:", vault.toBase58());
  console.log("Custody:", custody.toBase58());

  // Verify Vault
  const vaultAccount = await program.account.vaultState.fetch(vault);

  if (!vaultAccount.authority.equals(authority.publicKey)) {
    throw new Error("Vault authority mismatch.");
  }

  // Verify custody
  const custodyAccount = await connection.getAccountInfo(custody);

  if (
    !custodyAccount ||
    !custodyAccount.owner.equals(SystemProgram.programId) ||
    custodyAccount.data.length !== 0
  ) {
    throw new Error("Invalid custody account.");
  }

  // Deposit only the difference to reach 0.1 SOL
  const currentBalance = await connection.getBalance(custody);
  const amountToDeposit = Math.max(
    0,
    TARGET_CUSTODY_BALANCE - currentBalance
  );

  console.log(
    "\nCurrent custody:",
    currentBalance / LAMPORTS_PER_SOL,
    "SOL"
  );

  if (amountToDeposit === 0) {
    console.log("\nCustody already has at least 0.1 SOL.");
    console.log("Deposit skipped.");
    return;
  }

  const authorityBalance = await connection.getBalance(
    authority.publicKey
  );

  if (authorityBalance < amountToDeposit + 10_000_000) {
    throw new Error("Insufficient authority balance for deposit and fees.");
  }

  console.log(
    "\nDepositing:",
    amountToDeposit / LAMPORTS_PER_SOL,
    "SOL"
  );

  const signature = await program.methods
    .deposit(new anchor.BN(String(amountToDeposit)))
    .accounts({
      authority: authority.publicKey,
      vault,
      custody,
      systemProgram: SystemProgram.programId,
    })
    .rpc();

  console.log("\nTransaction:", signature);

  const confirmation = await connection.confirmTransaction(
    signature,
    "confirmed"
  );

  if (confirmation.value.err) {
    throw new Error("Deposit transaction failed.");
  }

  // Verify final balance
  const finalBalance = await connection.getBalance(
    custody,
    "confirmed"
  );

  console.log("\n=== DEPOSIT SUCCESS ===");
  console.log(
    "Custody balance:",
    finalBalance / LAMPORTS_PER_SOL,
    "SOL"
  );
  console.log("Transaction:", signature);
}

main().catch((error) => {
  console.error("\nDEPOSIT FAILED:");
  console.error(error);
  process.exitCode = 1;
});
