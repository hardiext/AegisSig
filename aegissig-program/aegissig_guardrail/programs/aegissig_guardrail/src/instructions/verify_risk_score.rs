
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
    state::{RiskAssessment, RiskConfig, VaultState},
};

#[derive(Accounts)]
pub struct VerifyRiskScore<'info> {
    pub verifier: Signer<'info>,

   #[account(
    mut,
    seeds = [VAULT_SEED, vault.authority.as_ref()],
    bump = vault.bump
    )]
    pub vault: Account<'info, VaultState>,

    #[account(
        seeds = [RISK_CONFIG_SEED, vault.key().as_ref()],
        bump = risk_config.bump,
        has_one = vault @ GuardrailError::InvalidConfiguration,
        constraint = risk_config.authorized_verifier == verifier.key()
            @ GuardrailError::UnauthorizedVerifier
    )]
    pub risk_config: Account<'info, RiskConfig>,

    #[account(
        mut,
        seeds = [RISK_ASSESSMENT_SEED, vault.key().as_ref()],
        bump = risk_assessment.bump,
        has_one = vault @ GuardrailError::InvalidConfiguration
    )]
    pub risk_assessment: Account<'info, RiskAssessment>,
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

    let next_nonce = vault.next_nonce
        .checked_add(1)
        .ok_or(GuardrailError::ArithmeticOverflow)?;

    let current_nonce = vault.next_nonce;

    assessment.vault = vault.key();
    assessment.recipient = recipient;
    assessment.amount_lamports = amount_lamports;
    assessment.risk_score = risk_score;
    assessment.nonce = current_nonce;
    assessment.valid_until = valid_until;
    assessment.consumed = false;

    vault.next_nonce = next_nonce;

    msg!("AegisSig risk assessment created");
    msg!("Recipient: {}", recipient);
    msg!("Amount: {} lamports", amount_lamports);
    msg!("Risk score: {}", risk_score);
    msg!("Nonce: {}", current_nonce);
    msg!("Valid until: {}", valid_until);

    Ok(())
}
