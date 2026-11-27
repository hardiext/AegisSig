
use anchor_lang::prelude::*;

use crate::{
    constants::{VAULT_SEED, VAULT_SOL_SEED},
    error::GuardrailError,
    state::VaultState,
};

#[derive(Accounts)]
pub struct Deposit<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,

    #[account(
        seeds = [VAULT_SEED, authority.key().as_ref()],
        bump = vault.bump,
        has_one = authority
    )]
    pub vault: Account<'info, VaultState>,

    #[account(
        mut,
        seeds = [VAULT_SOL_SEED, vault.key().as_ref()],
        bump = vault.custody_bump,
        constraint = custody.owner == &system_program::ID
            @ GuardrailError::InvalidConfiguration,
        constraint = custody.data_is_empty()
            @ GuardrailError::InvalidConfiguration
    )]
    /// CHECK: PDA custody is System Program-owned and has no data.
    pub custody: UncheckedAccount<'info>,

    pub system_program: Program<'info, System>,
}

pub fn deposit_handler(
    ctx: Context<Deposit>,
    amount_lamports: u64,
) -> Result<()> {
    // Deposit tidak boleh bernilai nol.
    require!(
        amount_lamports > 0,
        GuardrailError::InvalidAmount
    );

    // Transfer SOL dari authority ke custody PDA.
    let cpi_accounts = anchor_lang::system_program::Transfer {
        from: ctx.accounts.authority.to_account_info(),
        to: ctx.accounts.custody.to_account_info(),
    };

    let cpi_context = CpiContext::new(
        ctx.accounts.system_program.key(),
        cpi_accounts,
    );

    anchor_lang::system_program::transfer(
        cpi_context,
        amount_lamports,
    )?;

    msg!("AegisSig deposit successful");
    msg!("Vault: {}", ctx.accounts.vault.key());
    msg!("Custody: {}", ctx.accounts.custody.key());
    msg!("Deposited: {} lamports", amount_lamports);

    Ok(())
}
