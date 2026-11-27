
use anchor_lang::prelude::*;

use crate::{
    constants::{MAX_RISK_SCORE, RISK_CONFIG_SEED, VAULT_SEED},
    error::GuardrailError,
    state::{RiskConfig, VaultState},
};

#[derive(Accounts)]
pub struct UpdateRiskConfig<'info> {
    pub authority: Signer<'info>,

    #[account(
        seeds = [VAULT_SEED, authority.key().as_ref()],
        bump = vault.bump,
        has_one = authority @ GuardrailError::Unauthorized
    )]
    pub vault: Account<'info, VaultState>,

    #[account(
        mut,
        seeds = [RISK_CONFIG_SEED, vault.key().as_ref()],
        bump = risk_config.bump,
        has_one = vault @ GuardrailError::InvalidConfiguration
    )]
    pub risk_config: Account<'info, RiskConfig>,
}

pub fn update_risk_config_handler(
    ctx: Context<UpdateRiskConfig>,
    new_authorized_verifier: Pubkey,
    new_max_risk_score: u8,
) -> Result<()> {
    require!(
        new_authorized_verifier != Pubkey::default(),
        GuardrailError::InvalidConfiguration
    );

    require!(
        new_max_risk_score <= MAX_RISK_SCORE,
        GuardrailError::InvalidRiskScore
    );

    let config = &mut ctx.accounts.risk_config;

    config.authorized_verifier = new_authorized_verifier;
    config.max_risk_score = new_max_risk_score;

    msg!("AegisSig risk configuration updated");
    msg!("New verifier: {}", new_authorized_verifier);
    msg!("New maximum risk score: {}", new_max_risk_score);

    Ok(())
}
