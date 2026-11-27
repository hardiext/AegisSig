
use anchor_lang::{
    prelude::*,
    solana_program::{
        program::invoke_signed,
        system_instruction,
    },
};

use crate::{
    constants::{
        MAX_WINDOW_SECONDS,
        RISK_ASSESSMENT_SEED,
        RISK_CONFIG_SEED,
        VAULT_SEED,
        VAULT_SOL_SEED,
    },
    error::GuardrailError,
    state::{RiskAssessment, RiskConfig, VaultState},
};

#[derive(Accounts)]
pub struct ExecuteGuardedTransaction<'info> {
    pub authority: Signer<'info>,

    #[account(
        mut,
        seeds = [VAULT_SEED, authority.key().as_ref()],
        bump = vault.bump,
        has_one = authority @ GuardrailError::Unauthorized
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

    #[account(mut)]
    /// CHECK: Recipient must be a non-executable, zero-data System Program account.
    pub recipient: UncheckedAccount<'info>,

    pub system_program: Program<'info, System>,
}

pub fn execute_guarded_transaction_handler(
    ctx: Context<ExecuteGuardedTransaction>,
    recipient: Pubkey,
    amount_lamports: u64,
) -> Result<()> {
    // 1. Validate transfer amount.
    require!(
        amount_lamports > 0,
        GuardrailError::InvalidAmount
    );

    let current_time = Clock::get()?.unix_timestamp;

    // 2. Validate assessment recipient and amount.
    let assessment = &ctx.accounts.risk_assessment;

    require!(
        assessment.recipient == recipient
            && assessment.amount_lamports == amount_lamports,
        GuardrailError::AssessmentMismatch
    );

    require!(
        ctx.accounts.recipient.key() == recipient,
        GuardrailError::AssessmentMismatch
    );

    // 3. Prevent assessment replay.
    require!(
        !assessment.consumed,
        GuardrailError::AssessmentAlreadyConsumed
    );

    let expected_next_nonce = assessment
        .nonce
        .checked_add(1)
        .ok_or(GuardrailError::ArithmeticOverflow)?;

    require!(
        ctx.accounts.vault.next_nonce == expected_next_nonce,
        GuardrailError::InvalidNonce
    );

    // 4. Validate assessment expiration.
    require!(
        assessment.valid_until > current_time,
        GuardrailError::AssessmentExpired
    );

    // 5. Validate risk threshold.
    require!(
        assessment.risk_score <= ctx.accounts.risk_config.max_risk_score,
        GuardrailError::RiskScoreTooHigh
    );

    // 6. Validate spending window configuration.
    let vault = &ctx.accounts.vault;

    require!(
        vault.window_seconds > 0
            && vault.window_seconds <= MAX_WINDOW_SECONDS,
        GuardrailError::InvalidSpendingWindow
    );

    let elapsed = current_time
        .checked_sub(vault.window_started_at)
        .ok_or(GuardrailError::InvalidSpendingWindow)?;

    require!(
        elapsed >= 0,
        GuardrailError::InvalidSpendingWindow
    );

    let reset_window = elapsed >= vault.window_seconds;

    let new_spent = if reset_window {
        amount_lamports
    } else {
        vault.spent_in_window_lamports
            .checked_add(amount_lamports)
            .ok_or(GuardrailError::ArithmeticOverflow)?
    };

    require!(
        new_spent <= vault.spend_limit_lamports,
        GuardrailError::SpendLimitExceeded
    );

    // 7. Validate recipient account.
    let recipient_info = ctx.accounts.recipient.to_account_info();

    require!(
        recipient_info.owner == &system_program::ID
            && recipient_info.data_is_empty()
            && !recipient_info.executable,
        GuardrailError::InvalidConfiguration
    );

    // 8. Validate custody balance while preserving rent reserve.
    let custody_balance = ctx.accounts.custody.lamports();

    let rent_reserve = Rent::get()?.minimum_balance(0);

    let available_balance = custody_balance
        .checked_sub(rent_reserve)
        .ok_or(GuardrailError::InsufficientVaultBalance)?;

    require!(
        available_balance >= amount_lamports,
        GuardrailError::InsufficientVaultBalance
    );

    // 9. Prevent transfers to protocol-controlled accounts.
    require!(
        recipient != ctx.accounts.custody.key()
            && recipient != ctx.accounts.vault.key()
            && recipient != ctx.accounts.risk_config.key()
            && recipient != ctx.accounts.risk_assessment.key(),
        GuardrailError::InvalidConfiguration
    );

    // 10. Execute PDA-signed System Program transfer.
    let vault_key = ctx.accounts.vault.key();
    let custody_bump = [ctx.accounts.vault.custody_bump];

    let signer_seeds: &[&[u8]] = &[
        VAULT_SOL_SEED,
        vault_key.as_ref(),
        &custody_bump,
    ];

    let transfer_instruction = system_instruction::transfer(
        &ctx.accounts.custody.key(),
        &recipient,
        amount_lamports,
    );

    invoke_signed(
        &transfer_instruction,
        &[
            ctx.accounts.custody.to_account_info(),
            recipient_info,
            ctx.accounts.system_program.to_account_info(),
        ],
        &[signer_seeds],
    )?;

    // 11. Update vault state and consume assessment.
    let vault = &mut ctx.accounts.vault;

    if reset_window {
        vault.window_started_at = current_time;
    }

    vault.spent_in_window_lamports = new_spent;

    let assessment = &mut ctx.accounts.risk_assessment;
    assessment.consumed = true;

    msg!("AegisSig guarded transaction executed");
    msg!("Recipient: {}", recipient);
    msg!("Amount: {} lamports", amount_lamports);
    msg!("Risk score: {}", assessment.risk_score);
    msg!("Nonce: {}", assessment.nonce);
    msg!("Spent in current window: {}", new_spent);

    Ok(())
}
