use anchor_lang::prelude::*;

#[account]
#[derive(InitSpace)]
pub struct VaultState {
    pub authority: Pubkey,
    pub custody_bump: u8,
    pub spend_limit_lamports: u64,
    pub spent_in_window_lamports: u64,
    pub window_started_at: i64,
    pub window_seconds: i64,
    pub next_nonce: u64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct RiskConfig {
    pub vault: Pubkey,
    pub authorized_verifier: Pubkey,
    pub max_risk_score: u8,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct RiskAssessment {
    pub vault: Pubkey,
    pub recipient: Pubkey,
    pub amount_lamports: u64,
    pub risk_score: u8,
    pub nonce: u64,
    pub valid_until: i64,
    pub consumed: bool,
    pub bump: u8,
}
