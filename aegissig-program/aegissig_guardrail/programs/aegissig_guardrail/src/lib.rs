pub mod constants;
pub mod error;
pub mod instructions;
pub mod state;

use anchor_lang::prelude::*;

pub use constants::*;
pub use error::*;
pub use instructions::*;
pub use state::*;

declare_id!("14RMNyr6wBa49gM2Vtw4vC3kRFuTxSKCE2ph923VkpuF");

#[program]
pub mod aegissig_guardrail {
    use super::*;

    pub fn initialize_vault(
        ctx: Context<InitializeVault>,
        spend_limit_lamports: u64,
        window_seconds: i64,
        authorized_verifier: Pubkey,
    ) -> Result<()> {
        instructions::initialize_vault::initialize_vault_handler(
            ctx,
            spend_limit_lamports,
            window_seconds,
            authorized_verifier,
        )
    }
    pub fn deposit(
        ctx: Context<Deposit>,
        amount_lamports: u64,
    ) -> Result<()> {
        instructions::deposit::deposit_handler(ctx, amount_lamports)
    }

    pub fn update_spend_limit(
    ctx: Context<UpdateSpendLimit>,
    new_spend_limit_lamports: u64,
    ) -> Result<()> {
        instructions::update_spend_limit::update_spend_limit_handler(
            ctx,
            new_spend_limit_lamports,
        )
    }
    pub fn update_risk_config(
    ctx: Context<UpdateRiskConfig>,
    new_authorized_verifier: Pubkey,
    new_max_risk_score: u8,
    ) -> Result<()> {
        instructions::update_risk_config::update_risk_config_handler(
            ctx,
            new_authorized_verifier,
            new_max_risk_score,
        )
    }

    pub fn verify_risk_score(
    ctx: Context<VerifyRiskScore>,
    recipient: Pubkey,
    amount_lamports: u64,
    risk_score: u8,
    valid_until: i64,
    ) -> Result<()> {
        instructions::verify_risk_score::verify_risk_score_handler(
            ctx,
            recipient,
            amount_lamports,
            risk_score,
            valid_until,
        )
    }
    pub fn execute_guarded_transaction(
    ctx: Context<ExecuteGuardedTransaction>,
    recipient: Pubkey,
    amount_lamports: u64,
    ) -> Result<()> {
        instructions::execute_guarded_transaction::execute_guarded_transaction_handler(
            ctx,
            recipient,
            amount_lamports,
        )
    }
}
