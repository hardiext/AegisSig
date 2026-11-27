
use anchor_lang::prelude::*;

use crate::{
    constants::VAULT_SEED,
    error::GuardrailError,
    state::VaultState,
};

#[derive(Accounts)]
pub struct UpdateSpendLimit<'info> {
    pub authority: Signer<'info>,

    #[account(
        mut,
        seeds = [VAULT_SEED, authority.key().as_ref()],
        bump = vault.bump,
        has_one = authority @ GuardrailError::Unauthorized
    )]
    pub vault: Account<'info, VaultState>,
}

pub fn update_spend_limit_handler(
    ctx: Context<UpdateSpendLimit>,
    new_spend_limit_lamports: u64,
) -> Result<()> {
    require!(
        new_spend_limit_lamports > 0,
        GuardrailError::InvalidAmount
    );

    let vault = &mut ctx.accounts.vault;

    let old_limit = vault.spend_limit_lamports;

    vault.spend_limit_lamports = new_spend_limit_lamports;

    msg!("AegisSig spend limit updated");
    msg!("Previous limit: {} lamports", old_limit);
    msg!("New limit: {} lamports", new_spend_limit_lamports);

    Ok(())
}
