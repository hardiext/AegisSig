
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

const VERIFIER_ADDRESS = new PublicKey(
  process.env.RISK_VERIFIER_PUBLIC_KEY ??
  "3nQRqy5xxhauQhjXACnLzSyZ629CjRhTMFWGzR6Rg8R1"
);

const RPC_URL =
  process.env.ANCHOR_PROVIDER_URL ??
  "https://api.devnet.solana.com";

const WALLET_PATH = path.join(
  os.homedir(),
  ".config/solana/aegissig-devnet.json"
);

const SPEND_LIMIT = new anchor.BN("500000000"); // 0.5 SOL
const WINDOW_SECONDS = new anchor.BN("86400"); // 24 hours

async function main() {
  console.log("\n=== AEGISSIG DEVNET INITIALIZATION ===\n");

  // 1. Load authority wallet
  if (!fs.existsSync(WALLET_PATH)) {
    throw new Error("Authority wallet not found.");
  }

  const secretKey = Uint8Array.from(
    JSON.parse(fs.readFileSync(WALLET_PATH, "utf8"))
  );

  const authority = Keypair.fromSecretKey(secretKey);

  if (!authority.publicKey.equals(AUTHORITY_ADDRESS)) {
    throw new Error("Authority wallet does not match deployer.");
  }

  console.log("Authority:", authority.publicKey.toBase58());
  console.log("Verifier:", VERIFIER_ADDRESS.toBase58());

  // 2. Connect to Devnet
  const connection = new Connection(RPC_URL, "confirmed");

  const provider = new anchor.AnchorProvider(
    connection,
    new anchor.Wallet(authority),
    {
      commitment: "confirmed",
      preflightCommitment: "confirmed",
    }
  );

  // 3. Load IDL
  const idlPath = path.resolve(
    process.cwd(),
    "src/lib/solana/idl/aegissig_guardrail.json"
  );

  if (!fs.existsSync(idlPath)) {
    throw new Error("Anchor IDL not found.");
  }

  const idl = JSON.parse(
    fs.readFileSync(idlPath, "utf8")
  ) as Idl;

  const program = new anchor.Program(idl, provider) as any;

  if (!program.programId.equals(PROGRAM_ID)) {
    throw new Error("Program ID mismatch.");
  }

  // 4. Derive PDAs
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

  console.log("\n--- PDA ADDRESSES ---");
  console.log("Vault:", vault.toBase58());
  console.log("Risk Config:", riskConfig.toBase58());
  console.log("Risk Assessment:", riskAssessment.toBase58());
  console.log("Custody:", custody.toBase58());

  // 5. Check existing vault
  const existingVault = await connection.getAccountInfo(vault);

  if (existingVault) {
    if (!existingVault.owner.equals(PROGRAM_ID)) {
      throw new Error("Existing vault has incorrect owner.");
    }

    const config = await program.account.riskConfig.fetch(riskConfig);

    if (!config.authorizedVerifier.equals(VERIFIER_ADDRESS)) {
      throw new Error(
        "Vault exists, but authorized verifier does not match. " +
        "Use update_risk_config instead of initializing again."
      );
    }

    console.log("\nVault already initialized.");
    console.log("Authorized verifier matches.");
    console.log("Initialization skipped.");

    return;
  }

  // 6. Check authority balance
  const balance = await connection.getBalance(
    authority.publicKey
  );

  console.log(
    "\nAuthority balance:",
    balance / LAMPORTS_PER_SOL,
    "SOL"
  );

  if (balance < 0.05 * LAMPORTS_PER_SOL) {
    throw new Error("Insufficient SOL. Please fund authority wallet.");
  }

  // 7. Initialize vault
  console.log("\nInitializing AegisSig Vault...");

  const signature = await program.methods
    .initializeVault(
      SPEND_LIMIT,
      WINDOW_SECONDS,
      VERIFIER_ADDRESS
    )
    .accounts({
      authority: authority.publicKey,
      vault,
      riskConfig,
      riskAssessment,
      custody,
      systemProgram: SystemProgram.programId,
    })
    .rpc();

  console.log("\nTransaction:", signature);

  // 8. Confirm transaction
  const confirmation = await connection.confirmTransaction(
    signature,
    "confirmed"
  );

  if (confirmation.value.err) {
    throw new Error("Vault initialization transaction failed.");
  }

  // 9. Verify on-chain accounts
  const vaultAccount = await program.account.vaultState.fetch(vault);
  const configAccount = await program.account.riskConfig.fetch(riskConfig);
  const assessmentAccount =
    await program.account.riskAssessment.fetch(riskAssessment);

  const custodyAccount = await connection.getAccountInfo(custody);

  if (!configAccount.authorizedVerifier.equals(VERIFIER_ADDRESS)) {
    throw new Error("Verifier registration verification failed.");
  }

  if (!vaultAccount.authority.equals(authority.publicKey)) {
    throw new Error("Vault authority verification failed.");
  }

  if (!assessmentAccount.consumed) {
    throw new Error("Initial assessment state is incorrect.");
  }

  if (
    !custodyAccount ||
    !custodyAccount.owner.equals(SystemProgram.programId) ||
    custodyAccount.data.length !== 0
  ) {
    throw new Error("Custody account verification failed.");
  }

  console.log("\n=== INITIALIZATION SUCCESS ===");
  console.log("Vault: VERIFIED");
  console.log("Risk Config: VERIFIED");
  console.log("Risk Assessment: VERIFIED");
  console.log("Custody: VERIFIED");
  console.log("Authorized Verifier: VERIFIED");
  console.log("Spend Limit: 0.5 SOL");
  console.log("Window: 24 hours");
  console.log("Max Risk Score:", configAccount.maxRiskScore);
  console.log("Signature:", signature);
}

main().catch((error) => {
  console.error("\nINITIALIZATION FAILED:");
  console.error(error);
  process.exitCode = 1;
});
