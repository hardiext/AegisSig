use anchor_lang::prelude::*;

use crate::{
    constants::{
        MAX_RISK_SCORE,
        MAX_ASSESSMENT_TTL_SECONDS,
        RISK_ASSESSMENT_SEED,
        RISK_CONFIG_SEED,
        VAULT_SEED,
    },
    error::GuardrailError,
    instructions::ed25519::{
        build_risk_message,
        verify_ed25519_instruction,
        RISK_MESSAGE_LEN,
    },
    state::{RiskAssessment, RiskConfig, VaultState},
};

#[derive(Accounts)]
pub struct VerifyRiskScore<'info> {
    #[account(
        mut,
        seeds = [VAULT_SEED, vault.authority.as_ref()],
        bump = vault.bump
    )]
    pub vault: Account<'info, VaultState>,

    #[account(
        seeds = [RISK_CONFIG_SEED, vault.key().as_ref()],
        bump = risk_config.bump,
        has_one = vault @ GuardrailError::InvalidConfiguration
    )]
    pub risk_config: Account<'info, RiskConfig>,

    #[account(
        mut,
        seeds = [RISK_ASSESSMENT_SEED, vault.key().as_ref()],
        bump = risk_assessment.bump,
        has_one = vault @ GuardrailError::InvalidConfiguration
    )]
    pub risk_assessment: Account<'info, RiskAssessment>,

    /// CHECK: Address is constrained to the canonical instructions sysvar.
    #[account(address = solana_instructions_sysvar::ID)]
    pub instructions: UncheckedAccount<'info>,
}

pub fn verify_risk_score_handler(
    ctx: Context<VerifyRiskScore>,
    recipient: Pubkey,
    amount_lamports: u64,
    risk_score: u8,
    valid_until: i64,
) -> Result<()> {
    require!(
        recipient != Pubkey::default(),
        GuardrailError::InvalidConfiguration
    );

    require!(
        amount_lamports > 0,
        GuardrailError::InvalidAmount
    );

    require!(
        risk_score <= MAX_RISK_SCORE,
        GuardrailError::InvalidRiskScore
    );

    let current_time = Clock::get()?.unix_timestamp;

    require!(
        valid_until > current_time,
        GuardrailError::AssessmentExpired
    );

    let max_valid_until = current_time
        .checked_add(MAX_ASSESSMENT_TTL_SECONDS)
        .ok_or(GuardrailError::ArithmeticOverflow)?;

    require!(
        valid_until <= max_valid_until,
        GuardrailError::AssessmentTtlTooLong
    );

    let vault = &mut ctx.accounts.vault;
    let assessment = &mut ctx.accounts.risk_assessment;
    let risk_config = &ctx.accounts.risk_config;

    let current_nonce = vault.next_nonce;

    let next_nonce = current_nonce
        .checked_add(1)
        .ok_or(GuardrailError::ArithmeticOverflow)?;

    let expected_message: [u8; RISK_MESSAGE_LEN] = build_risk_message(
        &crate::ID,
        &vault.key(),
        &recipient,
        amount_lamports,
        risk_score,
        current_nonce,
        valid_until,
    );

    let instructions_sysvar = ctx.accounts.instructions.to_account_info();

    verify_ed25519_instruction(
        &instructions_sysvar,
        &risk_config.authorized_verifier,
        &expected_message,
    )?;

    assessment.vault = vault.key();
    assessment.recipient = recipient;
    assessment.amount_lamports = amount_lamports;
    assessment.risk_score = risk_score;
    assessment.nonce = current_nonce;
    assessment.valid_until = valid_until;
    assessment.consumed = false;

    vault.next_nonce = next_nonce;

    msg!("AegisSig signed risk assessment accepted");
    msg!("Recipient: {}", recipient);
    msg!("Amount: {} lamports", amount_lamports);
    msg!("Risk score: {}", risk_score);
    msg!("Nonce: {}", current_nonce);
    msg!("Valid until: {}", valid_until);

    Ok(())
}
