
use {
    anchor_lang::{
        prelude::{Clock, Pubkey},
        solana_program::{
            instruction::Instruction,
            system_program,
        },
        AccountDeserialize,
        AccountSerialize,
        InstructionData,
        ToAccountMetas,
    },
    aegissig_guardrail::constants::*,
    litesvm::LiteSVM,
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
    std::str::FromStr,
};

const INITIAL_BALANCE: u64 = 2_000_000_000;
const TEST_AMOUNT: u64 = 100_000_000;
const TEST_SCORE: u8 = 20;
const RISK_MESSAGE_LEN: usize = 137;

fn future_timestamp(svm: &LiteSVM, seconds: i64) -> i64 {
    svm.get_sysvar::<Clock>()
        .unix_timestamp
        .checked_add(seconds)
        .expect("Timestamp calculation should not overflow")
}

fn setup() -> (LiteSVM, Keypair, Keypair, Pubkey, Pubkey, Pubkey) {
    let program_id = aegissig_guardrail::id();

    let authority = Keypair::new();
    let verifier = Keypair::new();

    let vault = Pubkey::find_program_address(
        &[VAULT_SEED, authority.pubkey().as_ref()],
        &program_id,
    )
    .0;

    let risk_config = Pubkey::find_program_address(
        &[RISK_CONFIG_SEED, vault.as_ref()],
        &program_id,
    )
    .0;

    let risk_assessment = Pubkey::find_program_address(
        &[RISK_ASSESSMENT_SEED, vault.as_ref()],
        &program_id,
    )
    .0;

    let custody = Pubkey::find_program_address(
        &[VAULT_SOL_SEED, vault.as_ref()],
        &program_id,
    )
    .0;

    let mut svm = LiteSVM::new()
        .with_precompiles();

    let program_bytes = include_bytes!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../target/deploy/aegissig_guardrail.so"
    ));

    svm.add_program(program_id, program_bytes).unwrap();

    svm.airdrop(&authority.pubkey(), INITIAL_BALANCE)
        .unwrap();

    let initialize_data =
        aegissig_guardrail::instruction::InitializeVault {
            spend_limit_lamports: 500_000_000,
            window_seconds: 86_400,
            authorized_verifier: verifier.pubkey(),
        }
        .data();

    let initialize_ix = Instruction::new_with_bytes(
        program_id,
        &initialize_data,
        aegissig_guardrail::accounts::InitializeVault {
            authority: authority.pubkey(),
            vault,
            risk_config,
            risk_assessment,
            custody,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );

    send_transaction(&mut svm, &authority, initialize_ix)
        .expect("Vault initialization should succeed");

    (
        svm,
        authority,
        verifier,
        vault,
        risk_config,
        risk_assessment,
    )
}

// Ordinary single-instruction transaction.
// Used for vault initialization.
fn send_transaction(
    svm: &mut LiteSVM,
    signer: &Keypair,
    instruction: Instruction,
) -> Result<(), String> {
    let mut message = Message::new(
        &[instruction],
        Some(&signer.pubkey()),
    );

    message.recent_blockhash = svm.latest_blockhash();

    let transaction = VersionedTransaction::try_new(
        VersionedMessage::Legacy(message),
        &[signer],
    )
    .map_err(|e| e.to_string())?;

    svm.send_transaction(transaction)
        .map(|_| ())
        .map_err(|e| format!("{e:?}"))
}

// Build and submit a transaction containing:
// 1. Ed25519 signature verification instruction.
// 2. Anchor VerifyRiskScore instruction.
//
// The verifier signs the assessment.
// The fee payer signs the Solana transaction.
fn send_signed_assessment(
    svm: &mut LiteSVM,
    fee_payer: &Keypair,
    verifier: &Keypair,
    verify_instruction: Instruction,
    message: &[u8],
) -> Result<(), String> {
    if message.len() != RISK_MESSAGE_LEN {
        return Err(format!(
            "Invalid risk message length: expected {}, got {}",
            RISK_MESSAGE_LEN,
            message.len()
        ));
    }

    let signature = verifier.sign_message(message);

    let ed25519_program_id = Pubkey::from_str(
        "Ed25519SigVerify111111111111111111111111111",
    )
    .map_err(|e| e.to_string())?;

    // Canonical Ed25519 instruction header.
    let mut data = vec![
        1, 0,
        16, 0, 255, 255,
        80, 0, 255, 255,
        112, 0,
        137, 0,
        255, 255,
    ];

    data.extend_from_slice(signature.as_ref());
    data.extend_from_slice(verifier.pubkey().as_ref());
    data.extend_from_slice(message);

    let ed25519_instruction = Instruction {
        program_id: ed25519_program_id,
        accounts: vec![],
        data,
    };

    // Ed25519 verification must execute immediately before
    // the Anchor VerifyRiskScore instruction.
    let instructions = [
        ed25519_instruction,
        verify_instruction,
    ];

    let mut transaction_message = Message::new(
        &instructions,
        Some(&fee_payer.pubkey()),
    );

    transaction_message.recent_blockhash = svm.latest_blockhash();

    // Only the fee payer signs the Solana transaction.
    // The verifier's signature is embedded in the Ed25519 instruction.
    let transaction = VersionedTransaction::try_new(
        VersionedMessage::Legacy(transaction_message),
        &[fee_payer],
    )
    .map_err(|e| e.to_string())?;

    svm.send_transaction(transaction)
        .map(|_| ())
        .map_err(|e| format!("{e:?}"))
}

// Reads the assessment account.
fn get_assessment(
    svm: &LiteSVM,
    risk_assessment: &Pubkey,
) -> aegissig_guardrail::state::RiskAssessment {
    let account = svm
        .get_account(risk_assessment)
        .expect("Risk assessment account should exist");

    let mut data: &[u8] = &account.data;

    aegissig_guardrail::state::RiskAssessment::try_deserialize(
        &mut data,
    )
    .expect("Risk assessment should deserialize")
}

// Reads the vault account.
fn get_vault(
    svm: &LiteSVM,
    vault: &Pubkey,
) -> aegissig_guardrail::state::VaultState {
    let account = svm
        .get_account(vault)
        .expect("Vault account should exist");

    let mut data: &[u8] = &account.data;

    aegissig_guardrail::state::VaultState::try_deserialize(
        &mut data,
    )
    .expect("Vault should deserialize")
}

// Creates the canonical signed assessment and submits it.
//
// Nonce is read directly from the current VaultState.
// This also supports consecutive assessment overwrites.
fn send_assessment(
    svm: &mut LiteSVM,
    fee_payer: &Keypair,
    verifier: &Keypair,
    vault: Pubkey,
    risk_config: Pubkey,
    risk_assessment: Pubkey,
    recipient: Pubkey,
    amount: u64,
    score: u8,
    valid_until: i64,
) -> Result<(), String> {
    let vault_state = get_vault(svm, &vault);

    let message =
        aegissig_guardrail::instructions::ed25519::build_risk_message(
            &aegissig_guardrail::id(),
            &vault,
            &recipient,
            amount,
            score,
            vault_state.next_nonce,
            valid_until,
        );

    let verify_data =
        aegissig_guardrail::instruction::VerifyRiskScore {
            recipient,
            amount_lamports: amount,
            risk_score: score,
            valid_until,
        }
        .data();

    let verify_instruction = Instruction::new_with_bytes(
        aegissig_guardrail::id(),
        &verify_data,
        aegissig_guardrail::accounts::VerifyRiskScore {
            vault,
            risk_config,
            risk_assessment,
            instructions: solana_instructions_sysvar::ID,
        }
        .to_account_metas(None),
    );

    send_signed_assessment(
        svm,
        fee_payer,
        verifier,
        verify_instruction,
        &message,
    )
}

// 1. Authorized verifier can create a valid assessment.
#[test]
fn test_verify_risk_score_success() {
    let (
        mut svm,
        authority,
        verifier,
        vault,
        risk_config,
        risk_assessment,
    ) = setup();

    let recipient = Keypair::new().pubkey();

    let valid_until = future_timestamp(
        &svm,
        MAX_ASSESSMENT_TTL_SECONDS,
    );

    send_assessment(
        &mut svm,
        &authority,
        &verifier,
        vault,
        risk_config,
        risk_assessment,
        recipient,
        TEST_AMOUNT,
        TEST_SCORE,
        valid_until,
    )
    .expect("Authorized verifier should create assessment");

    let assessment = get_assessment(&svm, &risk_assessment);
    let vault_state = get_vault(&svm, &vault);

    assert_eq!(assessment.vault, vault);
    assert_eq!(assessment.recipient, recipient);
    assert_eq!(assessment.amount_lamports, TEST_AMOUNT);
    assert_eq!(assessment.risk_score, TEST_SCORE);
    assert_eq!(assessment.nonce, 0);
    assert_eq!(assessment.valid_until, valid_until);
    assert!(!assessment.consumed);

    assert_eq!(vault_state.next_nonce, 1);
}

// 2. Unauthorized verifier cannot create an assessment.
#[test]
fn test_verify_risk_score_unauthorized_rejected() {
    let (
        mut svm,
        authority,
        _verifier,
        vault,
        risk_config,
        risk_assessment,
    ) = setup();

    let unauthorized = Keypair::new();

    let original = get_assessment(&svm, &risk_assessment);
    let recipient = Keypair::new().pubkey();

    let valid_until = future_timestamp(&svm, 60);

    let result = send_assessment(
        &mut svm,
        &authority,
        &unauthorized,
        vault,
        risk_config,
        risk_assessment,
        recipient,
        TEST_AMOUNT,
        TEST_SCORE,
        valid_until,
    );

    assert!(result.is_err());

    let assessment = get_assessment(&svm, &risk_assessment);
    let vault_state = get_vault(&svm, &vault);

    assert_eq!(assessment.recipient, original.recipient);
    assert_eq!(assessment.consumed, original.consumed);
    assert_eq!(vault_state.next_nonce, 0);
}

// 3. Risk score above the maximum is rejected.
#[test]
fn test_verify_risk_score_invalid_score_rejected() {
    let (
        mut svm,
        authority,
        verifier,
        vault,
        risk_config,
        risk_assessment,
    ) = setup();

    let valid_until = future_timestamp(&svm, 60);

    let result = send_assessment(
        &mut svm,
        &authority,
        &verifier,
        vault,
        risk_config,
        risk_assessment,
        Keypair::new().pubkey(),
        TEST_AMOUNT,
        101,
        valid_until,
    );

    assert!(result.is_err());

    assert_eq!(get_vault(&svm, &vault).next_nonce, 0);
}

// 4. Zero transaction amount is rejected.
#[test]
fn test_verify_risk_score_zero_amount_rejected() {
    let (
        mut svm,
        authority,
        verifier,
        vault,
        risk_config,
        risk_assessment,
    ) = setup();

    let valid_until = future_timestamp(&svm, 60);

    let result = send_assessment(
        &mut svm,
        &authority,
        &verifier,
        vault,
        risk_config,
        risk_assessment,
        Keypair::new().pubkey(),
        0,
        TEST_SCORE,
        valid_until,
    );

    assert!(result.is_err());

    assert_eq!(get_vault(&svm, &vault).next_nonce, 0);
}

// 5. Expired assessment is rejected.
#[test]
fn test_verify_risk_score_expired_rejected() {
    let (
        mut svm,
        authority,
        verifier,
        vault,
        risk_config,
        risk_assessment,
    ) = setup();

    let current_time = svm.get_sysvar::<Clock>().unix_timestamp;

    let valid_until = current_time
        .checked_sub(1)
        .expect("Timestamp calculation should not overflow");

    let result = send_assessment(
        &mut svm,
        &authority,
        &verifier,
        vault,
        risk_config,
        risk_assessment,
        Keypair::new().pubkey(),
        TEST_AMOUNT,
        TEST_SCORE,
        valid_until,
    );

    assert!(result.is_err());

    assert_eq!(get_vault(&svm, &vault).next_nonce, 0);
}

// 6. Default recipient is rejected.
#[test]
fn test_verify_risk_score_default_recipient_rejected() {
    let (
        mut svm,
        authority,
        verifier,
        vault,
        risk_config,
        risk_assessment,
    ) = setup();

    let valid_until = future_timestamp(&svm, 60);

    let result = send_assessment(
        &mut svm,
        &authority,
        &verifier,
        vault,
        risk_config,
        risk_assessment,
        Pubkey::default(),
        TEST_AMOUNT,
        TEST_SCORE,
        valid_until,
    );

    assert!(result.is_err());

    assert_eq!(get_vault(&svm, &vault).next_nonce, 0);
}

// 7. Maximum allowed TTL (300 seconds) is accepted.
#[test]
fn test_verify_risk_score_max_ttl_accepted() {
    let (
        mut svm,
        authority,
        verifier,
        vault,
        risk_config,
        risk_assessment,
    ) = setup();

    let valid_until = future_timestamp(
        &svm,
        MAX_ASSESSMENT_TTL_SECONDS,
    );

    send_assessment(
        &mut svm,
        &authority,
        &verifier,
        vault,
        risk_config,
        risk_assessment,
        Keypair::new().pubkey(),
        TEST_AMOUNT,
        TEST_SCORE,
        valid_until,
    )
    .expect("Maximum allowed TTL should be accepted");

    let assessment = get_assessment(&svm, &risk_assessment);

    assert_eq!(assessment.valid_until, valid_until);
    assert!(!assessment.consumed);
}

// 8. TTL above 300 seconds is rejected.
#[test]
fn test_verify_risk_score_ttl_too_long_rejected() {
    let (
        mut svm,
        authority,
        verifier,
        vault,
        risk_config,
        risk_assessment,
    ) = setup();

    let valid_until = future_timestamp(
        &svm,
        MAX_ASSESSMENT_TTL_SECONDS + 1,
    );

    let result = send_assessment(
        &mut svm,
        &authority,
        &verifier,
        vault,
        risk_config,
        risk_assessment,
        Keypair::new().pubkey(),
        TEST_AMOUNT,
        TEST_SCORE,
        valid_until,
    );

    assert!(result.is_err());

    assert_eq!(get_vault(&svm, &vault).next_nonce, 0);
}

// 9. Overwriting an assessment increments the nonce.
#[test]
fn test_verify_risk_score_overwrite_increments_nonce() {
    let (
        mut svm,
        authority,
        verifier,
        vault,
        risk_config,
        risk_assessment,
    ) = setup();

    let first_recipient = Keypair::new().pubkey();
    let second_recipient = Keypair::new().pubkey();

    let first_valid_until = future_timestamp(&svm, 60);

    send_assessment(
        &mut svm,
        &authority,
        &verifier,
        vault,
        risk_config,
        risk_assessment,
        first_recipient,
        TEST_AMOUNT,
        TEST_SCORE,
        first_valid_until,
    )
    .expect("First assessment should succeed");

    let first = get_assessment(&svm, &risk_assessment);

    assert_eq!(first.nonce, 0);
    assert_eq!(first.recipient, first_recipient);
    assert!(!first.consumed);

    // Second assessment uses the updated nonce automatically.
    let second_valid_until = future_timestamp(&svm, 120);

    send_assessment(
        &mut svm,
        &authority,
        &verifier,
        vault,
        risk_config,
        risk_assessment,
        second_recipient,
        TEST_AMOUNT * 2,
        TEST_SCORE,
        second_valid_until,
    )
    .expect("Second assessment should overwrite the first");

    let assessment = get_assessment(&svm, &risk_assessment);
    let vault_state = get_vault(&svm, &vault);

    assert_eq!(assessment.nonce, 1);
    assert_eq!(assessment.recipient, second_recipient);
    assert_eq!(assessment.amount_lamports, TEST_AMOUNT * 2);
    assert_eq!(assessment.valid_until, second_valid_until);
    assert!(!assessment.consumed);

    assert_eq!(vault_state.next_nonce, 2);
}

// 10. Assessment expiring exactly now is rejected.
#[test]
fn test_verify_risk_score_exact_expiration_boundary_rejected() {
    let (
        mut svm,
        authority,
        verifier,
        vault,
        risk_config,
        risk_assessment,
    ) = setup();

    let current_time = svm.get_sysvar::<Clock>().unix_timestamp;

    let result = send_assessment(
        &mut svm,
        &authority,
        &verifier,
        vault,
        risk_config,
        risk_assessment,
        Keypair::new().pubkey(),
        TEST_AMOUNT,
        TEST_SCORE,
        current_time,
    );

    assert!(
        result.is_err(),
        "Assessment expiring exactly now must be rejected"
    );

    assert_eq!(get_vault(&svm, &vault).next_nonce, 0);
}

// 11. Nonce overflow is rejected.
#[test]
fn test_verify_risk_score_nonce_overflow_rejected() {
    let (
        mut svm,
        authority,
        verifier,
        vault,
        risk_config,
        risk_assessment,
    ) = setup();

    // Force nonce to u64::MAX.
    let mut vault_state = get_vault(&svm, &vault);
    vault_state.next_nonce = u64::MAX;

    let mut serialized = Vec::new();

    vault_state
        .try_serialize(&mut serialized)
        .expect("Vault serialization should succeed");

    let mut vault_account = svm
        .get_account(&vault)
        .expect("Vault account should exist");

    vault_account.data = serialized;

    svm.set_account(vault, vault_account)
        .expect("Vault account update should succeed");

    // Calculate timestamp before borrowing svm mutably.
    let valid_until = future_timestamp(&svm, 60);

    // Attempt to create a new assessment.
    // The canonical message is signed with nonce u64::MAX.
    let result = send_assessment(
        &mut svm,
        &authority,
        &verifier,
        vault,
        risk_config,
        risk_assessment,
        Keypair::new().pubkey(),
        TEST_AMOUNT,
        TEST_SCORE,
        valid_until,
    );

    assert!(
        result.is_err(),
        "Nonce overflow must be rejected"
    );

    assert_eq!(
        get_vault(&svm, &vault).next_nonce,
        u64::MAX,
        "Nonce must remain unchanged after failed transaction"
    );
}
