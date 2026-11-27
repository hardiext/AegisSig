use anchor_lang::prelude::*;

#[constant]
pub const VAULT_SEED: &[u8] = b"vault";

#[constant]
pub const VAULT_SOL_SEED: &[u8] = b"vault_sol";

#[constant]
pub const RISK_CONFIG_SEED: &[u8] = b"risk_config";

#[constant]
pub const RISK_ASSESSMENT_SEED: &[u8] = b"risk_assessment";

pub const MIN_RISK_SCORE: u8 = 0;
pub const MAX_RISK_SCORE: u8 = 100;

pub const DEFAULT_MAX_RISK_SCORE: u8 = 30;

pub const MAX_WINDOW_SECONDS: i64 = 31_536_000;

pub const MAX_ASSESSMENT_TTL_SECONDS: i64 = 300;
