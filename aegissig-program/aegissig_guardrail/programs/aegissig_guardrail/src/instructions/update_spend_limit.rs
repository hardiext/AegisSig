
use anchor_lang::prelude::*;

use crate::{
    constants::{MAX_WINDOW_SECONDS, VAULT_SEED},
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
    // 1. Validate new spend limit.
    require!(
        new_spend_limit_lamports > 0,
        GuardrailError::InvalidAmount
    );

    let vault = &mut ctx.accounts.vault;

    // 2. Validate spending window configuration.
    require!(
        vault.window_seconds > 0
            && vault.window_seconds <= MAX_WINDOW_SECONDS,
        GuardrailError::InvalidSpendingWindow
    );

    // 3. Get current timestamp.
    let current_time = Clock::get()?.unix_timestamp;

    // 4. Validate spending window clock.
    let elapsed = current_time
        .checked_sub(vault.window_started_at)
        .ok_or(GuardrailError::InvalidSpendingWindow)?;

    require!(
        elapsed >= 0,
        GuardrailError::InvalidSpendingWindow
    );

    let window_expired = elapsed >= vault.window_seconds;

    // 5. Determine current spending.
    let current_spent = if window_expired {
        0
    } else {
        vault.spent_in_window_lamports
    };

    // 6. New limit cannot be lower than current spending.
    require!(
        new_spend_limit_lamports >= current_spent,
        GuardrailError::SpendLimitExceeded
    );

    // 7. Update spend limit.
    let old_limit = vault.spend_limit_lamports;

    vault.spend_limit_lamports = new_spend_limit_lamports;

    msg!("AegisSig spend limit updated");
    msg!("Previous limit: {} lamports", old_limit);
    msg!("New limit: {} lamports", new_spend_limit_lamports);
    msg!("Current spending: {} lamports", current_spent);

    Ok(())
}
