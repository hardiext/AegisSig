
use anchor_lang::prelude::*;

use crate::error::GuardrailError;

const ED25519_PROGRAM_ID: Pubkey =
    pubkey!("Ed25519SigVerify111111111111111111111111111");

pub const RISK_MESSAGE_LEN: usize = 137;
const ED25519_HEADER_LEN: usize = 16;
const ED25519_SIGNATURE_OFFSET: usize = 16;
const ED25519_PUBLIC_KEY_OFFSET: usize = 80;
const ED25519_MESSAGE_OFFSET: usize = 112;
const ED25519_INSTRUCTION_LEN: usize = 249;

// One signature, fixed offsets, and all data references
// point to the same Ed25519 instruction.
const ED25519_HEADER: [u8; 16] = [
    1, 0,
    16, 0, 255, 255,
    80, 0, 255, 255,
    112, 0,
    137, 0,
    255, 255,
];

pub fn build_risk_message(
    program_id: &Pubkey,
    vault: &Pubkey,
    recipient: &Pubkey,
    amount_lamports: u64,
    risk_score: u8,
    nonce: u64,
    valid_until: i64,
) -> [u8; RISK_MESSAGE_LEN] {
    let mut message = [0u8; RISK_MESSAGE_LEN];

    message[0..16].copy_from_slice(b"AEGISSIG_RISK_V1");
    message[16..48].copy_from_slice(program_id.as_ref());
    message[48..80].copy_from_slice(vault.as_ref());
    message[80..112].copy_from_slice(recipient.as_ref());
    message[112..120].copy_from_slice(&amount_lamports.to_le_bytes());
    message[120] = risk_score;
    message[121..129].copy_from_slice(&nonce.to_le_bytes());
    message[129..137].copy_from_slice(&valid_until.to_le_bytes());

    message
}

pub fn verify_ed25519_instruction(
    instructions_sysvar: &AccountInfo,
    authorized_verifier: &Pubkey,
    expected_message: &[u8; RISK_MESSAGE_LEN],
) -> Result<()> {
    let current_index =
        solana_instructions_sysvar::load_current_index_checked(
            instructions_sysvar,
        )
        .map_err(|_| error!(GuardrailError::InvalidEd25519Instruction))?;

    let previous_index = current_index
        .checked_sub(1)
        .ok_or_else(|| error!(GuardrailError::MissingEd25519Instruction))?;

    let ed25519_instruction =
        solana_instructions_sysvar::load_instruction_at_checked(
            previous_index as usize,
            instructions_sysvar,
        )
        .map_err(|_| error!(GuardrailError::MissingEd25519Instruction))?;

    require_keys_eq!(
        ed25519_instruction.program_id,
        ED25519_PROGRAM_ID,
        GuardrailError::InvalidEd25519Instruction
    );

    let data = &ed25519_instruction.data;

    require!(
        data.len() == ED25519_INSTRUCTION_LEN,
        GuardrailError::InvalidEd25519Instruction
    );

    require!(
        data.len() >= ED25519_HEADER_LEN
            && data[..ED25519_HEADER_LEN] == ED25519_HEADER,
        GuardrailError::InvalidEd25519Instruction
    );

    let public_key_end = ED25519_PUBLIC_KEY_OFFSET + 32;
    let message_end = ED25519_MESSAGE_OFFSET + RISK_MESSAGE_LEN;

    require!(
        data[ED25519_PUBLIC_KEY_OFFSET..public_key_end]
            == authorized_verifier.to_bytes(),
        GuardrailError::InvalidRiskAssessmentSignature
    );

    require!(
        data[ED25519_MESSAGE_OFFSET..message_end]
            == expected_message[..],
        GuardrailError::InvalidRiskAssessmentSignature
    );

    // The Solana runtime's Ed25519 precompile validates the
    // actual cryptographic signature before this instruction executes.
    // Here we bind that verified signature to the expected signer
    // and exact canonical assessment message.

    let _signature_range =
        ED25519_SIGNATURE_OFFSET..ED25519_PUBLIC_KEY_OFFSET;

    Ok(())
}
