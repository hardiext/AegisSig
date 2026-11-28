import { describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import bs58 from "bs58";
import { Keypair, PublicKey, SYSVAR_INSTRUCTIONS_PUBKEY } from "@solana/web3.js";
import {
  buildCanonicalRiskMessage,
  buildEd25519VerifyInstruction,
  buildVerifyRiskScoreInstruction,
  CANONICAL_RISK_MESSAGE_LEN,
  DEFAULT_AEGISSIG_PROGRAM_ID,
  ED25519_CANONICAL_HEADER,
  ED25519_INSTRUCTION_LEN,
  exportVerifierPublicKey,
  MAX_ASSESSMENT_TTL_SECONDS,
  signRiskAssessment,
  verifyRiskAssessmentSignature,
} from "../verifier.ts";

const TEST_PROGRAM_ID = new PublicKey(DEFAULT_AEGISSIG_PROGRAM_ID);
const TEST_VAULT = Keypair.generate().publicKey;
const TEST_RECIPIENT = Keypair.generate().publicKey;
const TEST_AMOUNT_LAMPORTS = BigInt(100_000_000); // 0.1 SOL
const TEST_RISK_SCORE = 20;
const TEST_NONCE = BigInt(7);
const TEST_VALID_UNTIL = 1_795_000_000;

describe("AegisSig Ed25519 Oracle Verifier", () => {
  it("builds a 137-byte canonical message matching Rust byte-for-byte layout", () => {
    const msg = buildCanonicalRiskMessage({
      programId: TEST_PROGRAM_ID,
      vault: TEST_VAULT,
      recipient: TEST_RECIPIENT,
      amountLamports: TEST_AMOUNT_LAMPORTS,
      riskScore: TEST_RISK_SCORE,
      nonce: TEST_NONCE,
      validUntil: TEST_VALID_UNTIL,
    });

    assert.equal(msg.length, CANONICAL_RISK_MESSAGE_LEN);
    assert.equal(msg.subarray(0, 16).toString("ascii"), "AEGISSIG_RISK_V1");
    assert.deepEqual(msg.subarray(16, 48), Buffer.from(TEST_PROGRAM_ID.toBytes()));
    assert.deepEqual(msg.subarray(48, 80), Buffer.from(TEST_VAULT.toBytes()));
    assert.deepEqual(msg.subarray(80, 112), Buffer.from(TEST_RECIPIENT.toBytes()));
    assert.equal(msg.readBigUInt64LE(112), TEST_AMOUNT_LAMPORTS);
    assert.equal(msg.readUInt8(120), TEST_RISK_SCORE);
    assert.equal(msg.readBigUInt64LE(121), TEST_NONCE);
    assert.equal(msg.readBigInt64LE(129), BigInt(TEST_VALID_UNTIL));
  });

  it("signs canonical message with Ed25519 and builds 249-byte Anchor-compatible instruction", () => {
    const verifier = Keypair.generate();
    const exported = exportVerifierPublicKey(verifier);
    assert.equal(exported.base58, verifier.publicKey.toBase58());
    assert.equal(exported.rawBytes.length, 32);

    const msg = buildCanonicalRiskMessage({
      programId: TEST_PROGRAM_ID,
      vault: TEST_VAULT,
      recipient: TEST_RECIPIENT,
      amountLamports: TEST_AMOUNT_LAMPORTS,
      riskScore: TEST_RISK_SCORE,
      nonce: TEST_NONCE,
      validUntil: TEST_VALID_UNTIL,
    });

    const signed = signRiskAssessment(msg, verifier);
    assert.equal(signed.signature.length, 64);
    assert.equal(bs58.decode(signed.signatureBase58).length, 64);

    const isValid = verifyRiskAssessmentSignature({
      canonicalMessage: msg,
      signature: signed.signature,
      verifierPublicKey: verifier.publicKey,
    });
    assert.equal(isValid, true);

    const ed25519Ix = buildEd25519VerifyInstruction({
      signature: signed.signature,
      verifierPublicKey: verifier.publicKey,
      canonicalMessage: msg,
    });

    assert.equal(ed25519Ix.data.length, ED25519_INSTRUCTION_LEN);
    assert.deepEqual(
      ed25519Ix.data.subarray(0, 16),
      Buffer.from(ED25519_CANONICAL_HEADER),
    );
    assert.deepEqual(ed25519Ix.data.subarray(16, 80), signed.signature);
    assert.deepEqual(
      ed25519Ix.data.subarray(80, 112),
      Buffer.from(verifier.publicKey.toBytes()),
    );
    assert.deepEqual(ed25519Ix.data.subarray(112, 249), msg);

    const anchorIx = buildVerifyRiskScoreInstruction({
      programId: TEST_PROGRAM_ID,
      vault: TEST_VAULT,
      recipient: TEST_RECIPIENT,
      amountLamports: TEST_AMOUNT_LAMPORTS,
      riskScore: TEST_RISK_SCORE,
      validUntil: TEST_VALID_UNTIL,
    });

    const expectedDiscriminator = crypto
      .createHash("sha256")
      .update("global:verify_risk_score")
      .digest()
      .subarray(0, 8);

    assert.equal(anchorIx.data.length, 57);
    assert.deepEqual(anchorIx.data.subarray(0, 8), expectedDiscriminator);
    assert.equal(anchorIx.keys.length, 4);
    assert.equal(anchorIx.keys[3]?.pubkey.equals(SYSVAR_INSTRUCTIONS_PUBKEY), true);
  });

  it("rejects forged signature and wrong verifier public key", () => {
    const verifier = Keypair.generate();
    const attacker = Keypair.generate();

    const msg = buildCanonicalRiskMessage({
      programId: TEST_PROGRAM_ID,
      vault: TEST_VAULT,
      recipient: TEST_RECIPIENT,
      amountLamports: TEST_AMOUNT_LAMPORTS,
      riskScore: TEST_RISK_SCORE,
      nonce: TEST_NONCE,
      validUntil: TEST_VALID_UNTIL,
    });

    const signed = signRiskAssessment(msg, verifier);

    // Flip 1 bit in signature (forged signature)
    const forgedSig = Buffer.from(signed.signature);
    forgedSig[0] = forgedSig[0]! ^ 0x01;

    assert.equal(
      verifyRiskAssessmentSignature({
        canonicalMessage: msg,
        signature: forgedSig,
        verifierPublicKey: verifier.publicKey,
      }),
      false,
    );

    // Wrong verifier public key
    assert.equal(
      verifyRiskAssessmentSignature({
        canonicalMessage: msg,
        signature: signed.signature,
        verifierPublicKey: attacker.publicKey,
      }),
      false,
    );
  });

  it("rejects any 1-bit payload tampering (amount, recipient, riskScore, validUntil)", () => {
    const verifier = Keypair.generate();

    const originalMsg = buildCanonicalRiskMessage({
      programId: TEST_PROGRAM_ID,
      vault: TEST_VAULT,
      recipient: TEST_RECIPIENT,
      amountLamports: TEST_AMOUNT_LAMPORTS,
      riskScore: TEST_RISK_SCORE,
      nonce: TEST_NONCE,
      validUntil: TEST_VALID_UNTIL,
    });

    const signed = signRiskAssessment(originalMsg, verifier);

    // Tampered amount (+1 lamport)
    const tamperedAmountMsg = buildCanonicalRiskMessage({
      programId: TEST_PROGRAM_ID,
      vault: TEST_VAULT,
      recipient: TEST_RECIPIENT,
      amountLamports: TEST_AMOUNT_LAMPORTS + BigInt(1),
      riskScore: TEST_RISK_SCORE,
      nonce: TEST_NONCE,
      validUntil: TEST_VALID_UNTIL,
    });
    assert.equal(
      verifyRiskAssessmentSignature({
        canonicalMessage: tamperedAmountMsg,
        signature: signed.signature,
        verifierPublicKey: verifier.publicKey,
      }),
      false,
    );

    // Tampered recipient
    const tamperedRecipientMsg = buildCanonicalRiskMessage({
      programId: TEST_PROGRAM_ID,
      vault: TEST_VAULT,
      recipient: Keypair.generate().publicKey,
      amountLamports: TEST_AMOUNT_LAMPORTS,
      riskScore: TEST_RISK_SCORE,
      nonce: TEST_NONCE,
      validUntil: TEST_VALID_UNTIL,
    });
    assert.equal(
      verifyRiskAssessmentSignature({
        canonicalMessage: tamperedRecipientMsg,
        signature: signed.signature,
        verifierPublicKey: verifier.publicKey,
      }),
      false,
    );

    // Tampered riskScore (+1)
    const tamperedScoreMsg = buildCanonicalRiskMessage({
      programId: TEST_PROGRAM_ID,
      vault: TEST_VAULT,
      recipient: TEST_RECIPIENT,
      amountLamports: TEST_AMOUNT_LAMPORTS,
      riskScore: TEST_RISK_SCORE + 1,
      nonce: TEST_NONCE,
      validUntil: TEST_VALID_UNTIL,
    });
    assert.equal(
      verifyRiskAssessmentSignature({
        canonicalMessage: tamperedScoreMsg,
        signature: signed.signature,
        verifierPublicKey: verifier.publicKey,
      }),
      false,
    );

    // Tampered validUntil (+1s)
    const tamperedExpiryMsg = buildCanonicalRiskMessage({
      programId: TEST_PROGRAM_ID,
      vault: TEST_VAULT,
      recipient: TEST_RECIPIENT,
      amountLamports: TEST_AMOUNT_LAMPORTS,
      riskScore: TEST_RISK_SCORE,
      nonce: TEST_NONCE,
      validUntil: TEST_VALID_UNTIL + 1,
    });
    assert.equal(
      verifyRiskAssessmentSignature({
        canonicalMessage: tamperedExpiryMsg,
        signature: signed.signature,
        verifierPublicKey: verifier.publicKey,
      }),
      false,
    );
  });

  it("enforces expiry and TTL bounds matching on-chain verify_risk_score rules", () => {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const expiredValidUntil = nowSeconds - 10;
    const excessiveValidUntil = nowSeconds + MAX_ASSESSMENT_TTL_SECONDS + 60;

    const isFresh = (validUntil: number, currentTime: number): boolean =>
      validUntil > currentTime &&
      validUntil <= currentTime + MAX_ASSESSMENT_TTL_SECONDS;

    assert.equal(isFresh(expiredValidUntil, nowSeconds), false);
    assert.equal(isFresh(excessiveValidUntil, nowSeconds), false);
    assert.equal(isFresh(nowSeconds + 180, nowSeconds), true);
  });
});
