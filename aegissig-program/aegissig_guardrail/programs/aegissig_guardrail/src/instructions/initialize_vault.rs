
use anchor_lang::prelude::*;

use crate::{
    constants::*,
    error::GuardrailError,
    state::{RiskAssessment, RiskConfig, VaultState},
};

#[derive(Accounts)]
pub struct InitializeVault<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,

    #[account(
        init,
        payer = authority,
        space = 8 + VaultState::INIT_SPACE,
        seeds = [VAULT_SEED, authority.key().as_ref()],
        bump
    )]
    pub vault: Account<'info, VaultState>,

    #[account(
        init,
        payer = authority,
        space = 8 + RiskConfig::INIT_SPACE,
        seeds = [RISK_CONFIG_SEED, vault.key().as_ref()],
        bump
    )]
    pub risk_config: Account<'info, RiskConfig>,

    #[account(
        init,
        payer = authority,
        space = 8 + RiskAssessment::INIT_SPACE,
        seeds = [RISK_ASSESSMENT_SEED, vault.key().as_ref()],
        bump
    )]
    pub risk_assessment: Account<'info, RiskAssessment>,

    #[account(
        init,
        payer = authority,
        space = 0,
        owner = system_program::ID,
        seeds = [VAULT_SOL_SEED, vault.key().as_ref()],
        bump
    )]
    /// CHECK: PDA is initialized as a zero-data System Program-owned SOL custody account.
    pub custody: UncheckedAccount<'info>,

    pub system_program: Program<'info, System>,
}

pub fn initialize_vault_handler(
    ctx: Context<InitializeVault>,
    spend_limit_lamports: u64,
    window_seconds: i64,
    authorized_verifier: Pubkey,
) -> Result<()> {
    require!(
        spend_limit_lamports > 0,
        GuardrailError::InvalidAmount
    );

    require!(
        window_seconds > 0 && window_seconds <= MAX_WINDOW_SECONDS,
        GuardrailError::InvalidSpendingWindow
    );

    require!(
        authorized_verifier != Pubkey::default(),
        GuardrailError::InvalidConfiguration
    );

    let current_time = Clock::get()?.unix_timestamp;

    let vault = &mut ctx.accounts.vault;

    vault.authority = ctx.accounts.authority.key();
    vault.custody_bump = ctx.bumps.custody;
    vault.spend_limit_lamports = spend_limit_lamports;
    vault.spent_in_window_lamports = 0;
    vault.window_started_at = current_time;
    vault.window_seconds = window_seconds;
    vault.next_nonce = 0;
    vault.bump = ctx.bumps.vault;

    let risk_config = &mut ctx.accounts.risk_config;

    risk_config.vault = vault.key();
    risk_config.authorized_verifier = authorized_verifier;
    risk_config.max_risk_score = DEFAULT_MAX_RISK_SCORE;
    risk_config.bump = ctx.bumps.risk_config;

    let assessment = &mut ctx.accounts.risk_assessment;

    assessment.vault = vault.key();
    assessment.recipient = Pubkey::default();
    assessment.amount_lamports = 0;
    assessment.risk_score = 0;
    assessment.nonce = 0;
    assessment.valid_until = 0;
    assessment.consumed = true;
    assessment.bump = ctx.bumps.risk_assessment;

    msg!("AegisSig Guardrail Vault initialized");
    msg!("Vault: {}", vault.key());
    msg!("Custody: {}", ctx.accounts.custody.key());
    msg!("Spend limit: {} lamports", spend_limit_lamports);
    msg!("Risk threshold: {}", DEFAULT_MAX_RISK_SCORE);

    Ok(())
}
