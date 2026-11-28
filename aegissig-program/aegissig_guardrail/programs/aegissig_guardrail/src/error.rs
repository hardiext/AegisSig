use anchor_lang::prelude::*;

#[error_code]
pub enum GuardrailError {
    #[msg("Unauthorized authority")]
    Unauthorized,

    #[msg("Unauthorized risk verifier")]
    UnauthorizedVerifier,

    #[msg("Invalid risk score")]
    InvalidRiskScore,

    #[msg("Risk score exceeds configured threshold")]
    RiskScoreTooHigh,

    #[msg("Transaction exceeds spend limit")]
    SpendLimitExceeded,

    #[msg("Invalid spending window")]
    InvalidSpendingWindow,

    #[msg("Invalid transaction amount")]
    InvalidAmount,

    #[msg("Risk assessment has expired")]
    AssessmentExpired,

    #[msg("Risk assessment has already been consumed")]
    AssessmentAlreadyConsumed,

    #[msg("Risk assessment does not match transaction")]
    AssessmentMismatch,

    #[msg("Invalid transaction nonce")]
    InvalidNonce,

    #[msg("Arithmetic overflow")]
    ArithmeticOverflow,

    #[msg("Invalid account configuration")]
    InvalidConfiguration,

    #[msg("Insufficient vault balance")]
    InsufficientVaultBalance,

    #[msg("Risk assessment TTL exceeds maximum allowed duration")]
    AssessmentTtlTooLong,

        #[msg("Ed25519 verification instruction is missing")]
    MissingEd25519Instruction,

    #[msg("Invalid Ed25519 verification instruction")]
    InvalidEd25519Instruction,

    #[msg("Risk assessment signature or payload is invalid")]
    InvalidRiskAssessmentSignature,
}
