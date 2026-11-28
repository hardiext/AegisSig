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
    aegissig_guardrail::state::VaultState,
    litesvm::LiteSVM,
    solana_account::Account,
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
    std::str::FromStr,
};

const INITIAL_BALANCE: u64 = 5_000_000_000;
const DEPOSIT_AMOUNT: u64 = 1_000_000_000;
const TEST_AMOUNT: u64 = 100_000_000;
const TEST_SCORE: u8 = 20;
const SPEND_LIMIT: u64 = 500_000_000;
const RISK_MESSAGE_LEN: usize = 137;

struct TestContext {
    svm: LiteSVM,
    authority: Keypair,
    verifier: Keypair,
    vault: Pubkey,
    risk_config: Pubkey,
    risk_assessment: Pubkey,
    custody: Pubkey,
}

// ============================================================
// TEST SETUP
// ============================================================

fn setup() -> TestContext {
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

    // LiteSVM with native precompiles enabled.
    let mut svm = LiteSVM::new().with_precompiles();

    // Fund the authority before it pays for initialization and deposit.
    svm.airdrop(&authority.pubkey(), INITIAL_BALANCE)
        .expect("Authority airdrop should succeed");

    let program_bytes = include_bytes!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../target/deploy/aegissig_guardrail.so"
    ));

    svm.add_program(program_id, program_bytes).unwrap();

    // Initialize vault.
    let initialize_data =
        aegissig_guardrail::instruction::InitializeVault {
            spend_limit_lamports: SPEND_LIMIT,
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

    // Deposit SOL into custody.
    let deposit_data =
        aegissig_guardrail::instruction::Deposit {
            amount_lamports: DEPOSIT_AMOUNT,
        }
        .data();

    let deposit_ix = Instruction::new_with_bytes(
        program_id,
        &deposit_data,
        aegissig_guardrail::accounts::Deposit {
            authority: authority.pubkey(),
            vault,
            custody,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );

    send_transaction(&mut svm, &authority, deposit_ix)
        .expect("Vault deposit should succeed");

    TestContext {
        svm,
        authority,
        verifier,
        vault,
        risk_config,
        risk_assessment,
        custody,
    }
}

// ============================================================
// SECOND VAULT HELPER
// ============================================================

fn create_second_vault(
    ctx: &mut TestContext,
) -> (Pubkey, Pubkey, Pubkey, Pubkey) {
    let program_id = aegissig_guardrail::id();

    let authority_b = Keypair::new();
    let verifier_b = Keypair::new();

    let vault_b = Pubkey::find_program_address(
        &[VAULT_SEED, authority_b.pubkey().as_ref()],
        &program_id,
    )
    .0;

    let risk_config_b = Pubkey::find_program_address(
        &[RISK_CONFIG_SEED, vault_b.as_ref()],
        &program_id,
    )
    .0;

    let risk_assessment_b = Pubkey::find_program_address(
        &[RISK_ASSESSMENT_SEED, vault_b.as_ref()],
        &program_id,
    )
    .0;

    let custody_b = Pubkey::find_program_address(
        &[VAULT_SOL_SEED, vault_b.as_ref()],
        &program_id,
    )
    .0;

    ctx.svm
        .airdrop(&authority_b.pubkey(), INITIAL_BALANCE)
        .expect("Vault B authority should receive SOL");

    let initialize_data =
        aegissig_guardrail::instruction::InitializeVault {
            spend_limit_lamports: SPEND_LIMIT,
            window_seconds: 86_400,
            authorized_verifier: verifier_b.pubkey(),
        }
        .data();

    let initialize_ix = Instruction::new_with_bytes(
        program_id,
        &initialize_data,
        aegissig_guardrail::accounts::InitializeVault {
            authority: authority_b.pubkey(),
            vault: vault_b,
            risk_config: risk_config_b,
            risk_assessment: risk_assessment_b,
            custody: custody_b,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );

    send_transaction(
        &mut ctx.svm,
        &authority_b,
        initialize_ix,
    )
    .expect("Vault B initialization should succeed");

    (
        vault_b,
        risk_config_b,
        risk_assessment_b,
        custody_b,
    )
}

// ============================================================
// TRANSACTION HELPERS
// ============================================================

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
        .map(|metadata| {
            println!("TRANSACTION LOGS:");

            for log in metadata.logs {
                println!("{}", log);
            }
        })
        .map_err(|e| format!("{e:?}"))
}

// ============================================================
// ED25519 SIGNED ASSESSMENT HELPER
// ============================================================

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

    // Risk Engine signs the canonical risk assessment message.
    let signature = verifier.sign_message(message);

    let ed25519_program_id = Pubkey::from_str(
        "Ed25519SigVerify111111111111111111111111111",
    )
    .map_err(|e| e.to_string())?;

    // Ed25519 instruction header:
    // - 1 signature
    // - Signature offset: 16
    // - Public key offset: 80
    // - Message offset: 112
    // - Message length: 137
    // - All instruction indexes: 0xffff (same instruction)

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

    // Ed25519 verification must be immediately before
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

    // The fee payer signs the Solana transaction.
    // The verifier signature is embedded in the Ed25519 instruction.
    let transaction = VersionedTransaction::try_new(
        VersionedMessage::Legacy(transaction_message),
        &[fee_payer],
    )
    .map_err(|e| e.to_string())?;

    svm.send_transaction(transaction)
        .map(|_| ())
        .map_err(|e| format!("{e:?}"))
}

// ============================================================
// VERIFY RISK SCORE INSTRUCTION
// ============================================================

fn verify_instruction(
    vault: Pubkey,
    risk_config: Pubkey,
    risk_assessment: Pubkey,
    recipient: Pubkey,
    amount: u64,
    score: u8,
    valid_until: i64,
) -> Instruction {
    let data =
        aegissig_guardrail::instruction::VerifyRiskScore {
            recipient,
            amount_lamports: amount,
            risk_score: score,
            valid_until,
        }
        .data();

    Instruction::new_with_bytes(
        aegissig_guardrail::id(),
        &data,
        aegissig_guardrail::accounts::VerifyRiskScore {
            vault,
            risk_config,
            risk_assessment,
            instructions: solana_instructions_sysvar::ID,
        }
        .to_account_metas(None),
    )
}

// ============================================================
// EXECUTE GUARDED TRANSACTION INSTRUCTION
// ============================================================

fn execute_instruction(
    authority: Pubkey,
    vault: Pubkey,
    risk_config: Pubkey,
    risk_assessment: Pubkey,
    custody: Pubkey,
    recipient: Pubkey,
    amount: u64,
) -> Instruction {
    let data =
        aegissig_guardrail::instruction::ExecuteGuardedTransaction {
            recipient,
            amount_lamports: amount,
        }
        .data();

    Instruction::new_with_bytes(
        aegissig_guardrail::id(),
        &data,
        aegissig_guardrail::accounts::ExecuteGuardedTransaction {
            authority,
            vault,
            risk_config,
            risk_assessment,
            custody,
            recipient,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    )
}

// ============================================================
// CREATE SIGNED RISK ASSESSMENT
// ============================================================

fn create_assessment(
    ctx: &mut TestContext,
    recipient: Pubkey,
    amount: u64,
    score: u8,
) {
    let valid_until = ctx
        .svm
        .get_sysvar::<Clock>()
        .unix_timestamp
        .checked_add(60)
        .expect("Timestamp should not overflow");

    create_assessment_with_expiry(
        ctx,
        recipient,
        amount,
        score,
        valid_until,
    );
}

fn create_assessment_with_expiry(
    ctx: &mut TestContext,
    recipient: Pubkey,
    amount: u64,
    score: u8,
    valid_until: i64,
) {
    // Read the current nonce from VaultState.
    let vault_state = get_vault_state(
        &ctx.svm,
        &ctx.vault,
    );

    // Build the canonical risk assessment message.
    let message =
        aegissig_guardrail::instructions::ed25519::build_risk_message(
            &aegissig_guardrail::id(),
            &ctx.vault,
            &recipient,
            amount,
            score,
            vault_state.next_nonce,
            valid_until,
        );

    // Build VerifyRiskScore instruction.
    let instruction = verify_instruction(
        ctx.vault,
        ctx.risk_config,
        ctx.risk_assessment,
        recipient,
        amount,
        score,
        valid_until,
    );

    // The verifier signs the assessment.
    // The authority pays for and signs the transaction.
    send_signed_assessment(
        &mut ctx.svm,
        &ctx.authority,
        &ctx.verifier,
        instruction,
        &message,
    )
    .expect("Signed risk assessment should succeed");
}

// ============================================================
// UPDATE SPEND LIMIT
// ============================================================

fn update_spend_limit(
    ctx: &mut TestContext,
    new_limit: u64,
) {
    let data =
        aegissig_guardrail::instruction::UpdateSpendLimit {
            new_spend_limit_lamports: new_limit,
        }
        .data();

    let instruction = Instruction::new_with_bytes(
        aegissig_guardrail::id(),
        &data,
        aegissig_guardrail::accounts::UpdateSpendLimit {
            authority: ctx.authority.pubkey(),
            vault: ctx.vault,
        }
        .to_account_metas(None),
    );

    send_transaction(
        &mut ctx.svm,
        &ctx.authority,
        instruction,
    )
    .expect("Spend limit update should succeed");
}

// ============================================================
// RECIPIENT SUBSTITUTION HELPER
// ============================================================

fn execute_with_different_recipient_account(
    ctx: &TestContext,
    assessed_recipient: Pubkey,
    actual_recipient_account: Pubkey,
    amount: u64,
) -> Instruction {
    let data =
        aegissig_guardrail::instruction::ExecuteGuardedTransaction {
            recipient: assessed_recipient,
            amount_lamports: amount,
        }
        .data();

    Instruction::new_with_bytes(
        aegissig_guardrail::id(),
        &data,
        aegissig_guardrail::accounts::ExecuteGuardedTransaction {
            authority: ctx.authority.pubkey(),
            vault: ctx.vault,
            risk_config: ctx.risk_config,
            risk_assessment: ctx.risk_assessment,
            custody: ctx.custody,
            recipient: actual_recipient_account,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    )
}

// ============================================================
// ACCOUNT STATE HELPERS
// ============================================================

fn get_assessment(
    svm: &LiteSVM,
    address: &Pubkey,
) -> aegissig_guardrail::state::RiskAssessment {
    let account = svm
        .get_account(address)
        .expect("Risk assessment account should exist");

    let mut data: &[u8] = &account.data;

    aegissig_guardrail::state::RiskAssessment::try_deserialize(
        &mut data,
    )
    .expect("Risk assessment should deserialize")
}

fn get_vault_state(
    svm: &LiteSVM,
    address: &Pubkey,
) -> aegissig_guardrail::state::VaultState {
    let account = svm
        .get_account(address)
        .expect("Vault account should exist");

    let mut data: &[u8] = &account.data;

    aegissig_guardrail::state::VaultState::try_deserialize(
        &mut data,
    )
    .expect("Vault state should deserialize")
}

fn assert_vault_state_unchanged(
    before: &aegissig_guardrail::state::VaultState,
    after: &aegissig_guardrail::state::VaultState,
    label: &str,
) {
    assert_eq!(
        after.authority,
        before.authority,
        "{label}: authority changed"
    );

    assert_eq!(
        after.custody_bump,
        before.custody_bump,
        "{label}: custody_bump changed"
    );

    assert_eq!(
        after.spend_limit_lamports,
        before.spend_limit_lamports,
        "{label}: spend_limit_lamports changed"
    );

    assert_eq!(
        after.spent_in_window_lamports,
        before.spent_in_window_lamports,
        "{label}: spent_in_window_lamports changed"
    );

    assert_eq!(
        after.window_started_at,
        before.window_started_at,
        "{label}: window_started_at changed"
    );

    assert_eq!(
        after.window_seconds,
        before.window_seconds,
        "{label}: window_seconds changed"
    );

    assert_eq!(
        after.next_nonce,
        before.next_nonce,
        "{label}: next_nonce changed"
    );

    assert_eq!(
        after.bump,
        before.bump,
        "{label}: bump changed"
    );
}

fn get_balance(
    svm: &LiteSVM,
    address: &Pubkey,
) -> u64 {
    svm.get_account(address)
        .map(|account| account.lamports)
        .unwrap_or(0)
}

// ============================================================
// TEST 1: VALID ASSESSMENT ALLOWS SOL TRANSFER
// ============================================================

#[test]
fn test_execute_guarded_transaction_success() {
    let mut ctx = setup();
    let recipient = Keypair::new().pubkey();

    create_assessment(
        &mut ctx,
        recipient,
        TEST_AMOUNT,
        TEST_SCORE,
    );

    let custody_before = get_balance(&ctx.svm, &ctx.custody);
    let recipient_before = get_balance(&ctx.svm, &recipient);

    let instruction = execute_instruction(
        ctx.authority.pubkey(),
        ctx.vault,
        ctx.risk_config,
        ctx.risk_assessment,
        ctx.custody,
        recipient,
        TEST_AMOUNT,
    );

    send_transaction(
        &mut ctx.svm,
        &ctx.authority,
        instruction,
    )
    .expect("Valid guarded transaction should succeed");

    let custody_after = get_balance(&ctx.svm, &ctx.custody);
    let recipient_after = get_balance(&ctx.svm, &recipient);

    assert_eq!(
        custody_before - custody_after,
        TEST_AMOUNT
    );

    assert_eq!(
        recipient_after - recipient_before,
        TEST_AMOUNT
    );

    let assessment = get_assessment(
        &ctx.svm,
        &ctx.risk_assessment,
    );

    assert!(assessment.consumed);

    println!("Guarded transaction success");
}

// ============================================================
// TEST 2: HIGH RISK SCORE REJECTED
// ============================================================

#[test]
fn test_execute_high_risk_score_rejected() {
    let mut ctx = setup();
    let recipient = Keypair::new().pubkey();

    create_assessment(
        &mut ctx,
        recipient,
        TEST_AMOUNT,
        80,
    );

    let custody_before = get_balance(&ctx.svm, &ctx.custody);

    let instruction = execute_instruction(
        ctx.authority.pubkey(),
        ctx.vault,
        ctx.risk_config,
        ctx.risk_assessment,
        ctx.custody,
        recipient,
        TEST_AMOUNT,
    );

    let result = send_transaction(
        &mut ctx.svm,
        &ctx.authority,
        instruction,
    );

    assert!(result.is_err());

    assert_eq!(
        get_balance(&ctx.svm, &ctx.custody),
        custody_before
    );

    assert!(
        !get_assessment(
            &ctx.svm,
            &ctx.risk_assessment
        )
        .consumed
    );
}

// ============================================================
// TEST 3: AMOUNT MISMATCH REJECTED
// ============================================================

#[test]
fn test_execute_amount_mismatch_rejected() {
    let mut ctx = setup();
    let recipient = Keypair::new().pubkey();

    create_assessment(
        &mut ctx,
        recipient,
        TEST_AMOUNT,
        TEST_SCORE,
    );

    let instruction = execute_instruction(
        ctx.authority.pubkey(),
        ctx.vault,
        ctx.risk_config,
        ctx.risk_assessment,
        ctx.custody,
        recipient,
        TEST_AMOUNT - 1,
    );

    let result = send_transaction(
        &mut ctx.svm,
        &ctx.authority,
        instruction,
    );

    assert!(result.is_err());

    assert!(
        !get_assessment(
            &ctx.svm,
            &ctx.risk_assessment
        )
        .consumed
    );
}

// ============================================================
// TEST 4: ASSESSMENT REPLAY REJECTED
// ============================================================

#[test]
fn test_execute_assessment_replay_rejected() {
    let mut ctx = setup();
    let recipient = Keypair::new().pubkey();

    create_assessment(
        &mut ctx,
        recipient,
        TEST_AMOUNT,
        TEST_SCORE,
    );

    let instruction = execute_instruction(
        ctx.authority.pubkey(),
        ctx.vault,
        ctx.risk_config,
        ctx.risk_assessment,
        ctx.custody,
        recipient,
        TEST_AMOUNT,
    );

    let recipient_before = get_balance(&ctx.svm, &recipient);

    let first_execution = send_transaction(
        &mut ctx.svm,
        &ctx.authority,
        instruction.clone(),
    );

    first_execution.expect("First execution should succeed");

    let recipient_after_first = get_balance(
        &ctx.svm,
        &recipient,
    );

    let vault_after_first = get_vault_state(
        &ctx.svm,
        &ctx.vault,
    );

    let custody_after_first = get_balance(
        &ctx.svm,
        &ctx.custody,
    );

    let result = send_transaction(
        &mut ctx.svm,
        &ctx.authority,
        instruction,
    );

    assert!(result.is_err());

    assert_eq!(
        get_balance(&ctx.svm, &ctx.custody),
        custody_after_first
    );

    assert_eq!(
        get_balance(&ctx.svm, &recipient),
        recipient_after_first
    );

    let vault_after_replay = get_vault_state(
        &ctx.svm,
        &ctx.vault,
    );

    assert_eq!(
        vault_after_replay.spent_in_window_lamports,
        vault_after_first.spent_in_window_lamports
    );

    assert_eq!(
        vault_after_replay.next_nonce,
        vault_after_first.next_nonce
    );

    assert_eq!(
        get_balance(&ctx.svm, &recipient) - recipient_before,
        TEST_AMOUNT
    );

    assert!(
        get_assessment(
            &ctx.svm,
            &ctx.risk_assessment
        )
        .consumed
    );
}

// ============================================================
// TEST 5: SPEND LIMIT EXCEEDED
// ============================================================

#[test]
fn test_execute_spend_limit_exceeded() {
    let mut ctx = setup();
    let recipient = Keypair::new().pubkey();

    let amount = SPEND_LIMIT + 100_000_000;

    create_assessment(
        &mut ctx,
        recipient,
        amount,
        TEST_SCORE,
    );

    let custody_before = get_balance(&ctx.svm, &ctx.custody);

    let instruction = execute_instruction(
        ctx.authority.pubkey(),
        ctx.vault,
        ctx.risk_config,
        ctx.risk_assessment,
        ctx.custody,
        recipient,
        amount,
    );

    let result = send_transaction(
        &mut ctx.svm,
        &ctx.authority,
        instruction,
    );

    assert!(result.is_err());

    assert_eq!(
        get_balance(&ctx.svm, &ctx.custody),
        custody_before
    );

    assert!(
        !get_assessment(
            &ctx.svm,
            &ctx.risk_assessment
        )
        .consumed
    );
}

// ============================================================
// TEST 6: INSUFFICIENT CUSTODY BALANCE
// ============================================================

#[test]
fn test_execute_insufficient_custody_balance() {
    let mut ctx = setup();
    let recipient = Keypair::new().pubkey();

    update_spend_limit(
        &mut ctx,
        2_000_000_000,
    );

    let amount = DEPOSIT_AMOUNT + 1;

    create_assessment(
        &mut ctx,
        recipient,
        amount,
        TEST_SCORE,
    );

    let custody_before = get_balance(
        &ctx.svm,
        &ctx.custody,
    );

    let instruction = execute_instruction(
        ctx.authority.pubkey(),
        ctx.vault,
        ctx.risk_config,
        ctx.risk_assessment,
        ctx.custody,
        recipient,
        amount,
    );

    let result = send_transaction(
        &mut ctx.svm,
        &ctx.authority,
        instruction,
    );

    assert!(
        result.is_err(),
        "Transfer exceeding available custody balance must fail"
    );

    assert_eq!(
        get_balance(&ctx.svm, &ctx.custody),
        custody_before
    );

    assert!(
        !get_assessment(
            &ctx.svm,
            &ctx.risk_assessment
        )
        .consumed
    );
}

// ============================================================
// TEST 7: RECIPIENT ACCOUNT MISMATCH
// ============================================================

#[test]
fn test_execute_recipient_account_mismatch() {
    let mut ctx = setup();

    let assessed_recipient = Keypair::new().pubkey();
    let different_recipient = Keypair::new().pubkey();

    create_assessment(
        &mut ctx,
        assessed_recipient,
        TEST_AMOUNT,
        TEST_SCORE,
    );

    let instruction = execute_with_different_recipient_account(
        &ctx,
        assessed_recipient,
        different_recipient,
        TEST_AMOUNT,
    );

    let result = send_transaction(
        &mut ctx.svm,
        &ctx.authority,
        instruction,
    );

    assert!(result.is_err());

    assert!(
        !get_assessment(
            &ctx.svm,
            &ctx.risk_assessment
        )
        .consumed
    );
}

// ============================================================
// TEST 8: EXPIRED ASSESSMENT
// ============================================================

#[test]
fn test_execute_expired_assessment_rejected() {
    let mut ctx = setup();
    let recipient = Keypair::new().pubkey();

    let clock = ctx.svm.get_sysvar::<Clock>();
    let valid_until = clock.unix_timestamp + 10;

    create_assessment_with_expiry(
        &mut ctx,
        recipient,
        TEST_AMOUNT,
        TEST_SCORE,
        valid_until,
    );

    let mut expired_clock = ctx.svm.get_sysvar::<Clock>();
    expired_clock.unix_timestamp = valid_until + 1;
    ctx.svm.set_sysvar(&expired_clock);

    let instruction = execute_instruction(
        ctx.authority.pubkey(),
        ctx.vault,
        ctx.risk_config,
        ctx.risk_assessment,
        ctx.custody,
        recipient,
        TEST_AMOUNT,
    );

    let result = send_transaction(
        &mut ctx.svm,
        &ctx.authority,
        instruction,
    );

    assert!(result.is_err());

    assert!(
        !get_assessment(
            &ctx.svm,
            &ctx.risk_assessment
        )
        .consumed
    );
}

// ============================================================
// TEST 9: UNAUTHORIZED AUTHORITY
// ============================================================

#[test]
fn test_execute_unauthorized_authority_rejected() {
    let mut ctx = setup();

    let recipient = Keypair::new().pubkey();

    create_assessment(
        &mut ctx,
        recipient,
        TEST_AMOUNT,
        TEST_SCORE,
    );

    let unauthorized = Keypair::new();

    ctx.svm
        .airdrop(&unauthorized.pubkey(), INITIAL_BALANCE)
        .unwrap();

    let instruction = execute_instruction(
        unauthorized.pubkey(),
        ctx.vault,
        ctx.risk_config,
        ctx.risk_assessment,
        ctx.custody,
        recipient,
        TEST_AMOUNT,
    );

    let result = send_transaction(
        &mut ctx.svm,
        &unauthorized,
        instruction,
    );

    assert!(result.is_err());

    assert!(
        !get_assessment(
            &ctx.svm,
            &ctx.risk_assessment
        )
        .consumed
    );
}

// ============================================================
// TEST 10: SPENDING ACCUMULATES WITHIN WINDOW
// ============================================================

#[test]
fn test_execute_spending_accumulates_within_window() {
    let mut ctx = setup();

    let amounts = [
        100_000_000u64,
        150_000_000u64,
        200_000_000u64,
    ];

    let mut expected_spent = 0u64;

    for amount in amounts {
        let recipient = Keypair::new().pubkey();

        create_assessment(
            &mut ctx,
            recipient,
            amount,
            TEST_SCORE,
        );

        let instruction = execute_instruction(
            ctx.authority.pubkey(),
            ctx.vault,
            ctx.risk_config,
            ctx.risk_assessment,
            ctx.custody,
            recipient,
            amount,
        );

        send_transaction(
            &mut ctx.svm,
            &ctx.authority,
            instruction,
        )
        .expect("Transaction within spend limit should succeed");

        expected_spent += amount;

        let vault = get_vault_state(
            &ctx.svm,
            &ctx.vault,
        );

        assert_eq!(
            vault.spent_in_window_lamports,
            expected_spent,
            "Spending must accumulate within the same window"
        );
    }

    let recipient = Keypair::new().pubkey();
    let amount = 100_000_000u64;

    create_assessment(
        &mut ctx,
        recipient,
        amount,
        TEST_SCORE,
    );

    let custody_before = get_balance(
        &ctx.svm,
        &ctx.custody,
    );

    let instruction = execute_instruction(
        ctx.authority.pubkey(),
        ctx.vault,
        ctx.risk_config,
        ctx.risk_assessment,
        ctx.custody,
        recipient,
        amount,
    );

    let result = send_transaction(
        &mut ctx.svm,
        &ctx.authority,
        instruction,
    );

    assert!(
        result.is_err(),
        "Spending above the cumulative limit must fail"
    );

    assert_eq!(
        get_balance(&ctx.svm, &ctx.custody),
        custody_before
    );

    let vault = get_vault_state(
        &ctx.svm,
        &ctx.vault,
    );

    assert_eq!(
        vault.spent_in_window_lamports,
        450_000_000
    );

    assert!(
        !get_assessment(
            &ctx.svm,
            &ctx.risk_assessment
        )
        .consumed
    );
}

// ============================================================
// TEST 11: SPENDING WINDOW EXACT BOUNDARY
// ============================================================

#[test]
fn test_execute_spending_window_resets_at_exact_boundary() {
    let mut ctx = setup();

    let first_recipient = Keypair::new().pubkey();

    create_assessment(
        &mut ctx,
        first_recipient,
        TEST_AMOUNT,
        TEST_SCORE,
    );

    let first_instruction = execute_instruction(
        ctx.authority.pubkey(),
        ctx.vault,
        ctx.risk_config,
        ctx.risk_assessment,
        ctx.custody,
        first_recipient,
        TEST_AMOUNT,
    );

    send_transaction(
        &mut ctx.svm,
        &ctx.authority,
        first_instruction,
    )
    .expect("First transaction should succeed");

    let before_reset = get_vault_state(
        &ctx.svm,
        &ctx.vault,
    );

    assert_eq!(
        before_reset.spent_in_window_lamports,
        TEST_AMOUNT
    );

    let boundary_time = before_reset
        .window_started_at
        .checked_add(before_reset.window_seconds)
        .expect("Boundary timestamp should not overflow");

    let mut clock = ctx.svm.get_sysvar::<Clock>();
    clock.unix_timestamp = boundary_time;
    ctx.svm.set_sysvar(&clock);

    let second_recipient = Keypair::new().pubkey();

    create_assessment(
        &mut ctx,
        second_recipient,
        TEST_AMOUNT,
        TEST_SCORE,
    );

    let second_instruction = execute_instruction(
        ctx.authority.pubkey(),
        ctx.vault,
        ctx.risk_config,
        ctx.risk_assessment,
        ctx.custody,
        second_recipient,
        TEST_AMOUNT,
    );

    send_transaction(
        &mut ctx.svm,
        &ctx.authority,
        second_instruction,
    )
    .expect("Transaction at exact window boundary should succeed");

    let after_reset = get_vault_state(
        &ctx.svm,
        &ctx.vault,
    );

    assert_eq!(
        after_reset.window_started_at,
        boundary_time,
        "Window start must move to the boundary timestamp"
    );

    assert_eq!(
        after_reset.spent_in_window_lamports,
        TEST_AMOUNT,
        "Spending counter must reset before recording the new transaction"
    );
}

// ============================================================
// TEST 12: BACKWARD CLOCK REJECTED
// ============================================================

#[test]
fn test_execute_backward_clock_rejected() {
    let mut ctx = setup();

    let recipient = Keypair::new().pubkey();

    create_assessment(
        &mut ctx,
        recipient,
        TEST_AMOUNT,
        TEST_SCORE,
    );

    let current_time = ctx.svm.get_sysvar::<Clock>().unix_timestamp;

    let mut vault_account = ctx
        .svm
        .get_account(&ctx.vault)
        .expect("Vault account must exist");

    let mut data = vault_account.data.as_slice();

    let mut vault_state = VaultState::try_deserialize(&mut data)
        .expect("VaultState must deserialize");

    vault_state.window_started_at = current_time
        .checked_add(3600)
        .expect("Timestamp must not overflow");

    let mut serialized_data = Vec::new();

    vault_state
        .try_serialize(&mut serialized_data)
        .expect("VaultState must serialize");

    vault_account.data = serialized_data;

    ctx.svm
        .set_account(ctx.vault, vault_account)
        .expect("Vault account must be updated");

    let modified_vault = get_vault_state(
        &ctx.svm,
        &ctx.vault,
    );

    let actual_clock = ctx.svm.get_sysvar::<Clock>();

    println!("Current clock: {}", actual_clock.unix_timestamp);
    println!(
        "Modified window_started_at: {}",
        modified_vault.window_started_at
    );

    assert_eq!(
        modified_vault.window_started_at,
        current_time + 3600,
        "Modified window_started_at must persist in LiteSVM"
    );

    let custody_before = get_balance(
        &ctx.svm,
        &ctx.custody,
    );

    let instruction = execute_instruction(
        ctx.authority.pubkey(),
        ctx.vault,
        ctx.risk_config,
        ctx.risk_assessment,
        ctx.custody,
        recipient,
        TEST_AMOUNT,
    );

    let result = send_transaction(
        &mut ctx.svm,
        &ctx.authority,
        instruction,
    );

    assert!(
        result.is_err(),
        "Execution must reject a spending window that starts in the future"
    );

    assert_eq!(
        get_balance(&ctx.svm, &ctx.custody),
        custody_before,
        "Custody balance must remain unchanged"
    );

    let assessment = get_assessment(
        &ctx.svm,
        &ctx.risk_assessment,
    );

    assert!(
        !assessment.consumed,
        "Assessment must remain unconsumed"
    );
}

// ============================================================
// TEST 13: OVERWRITTEN ASSESSMENT
// ============================================================

#[test]
fn test_execute_overwritten_assessment_rejected() {
    let mut ctx = setup();

    let first_recipient = Keypair::new().pubkey();
    let second_recipient = Keypair::new().pubkey();

    let second_amount = TEST_AMOUNT * 2;

    create_assessment(
        &mut ctx,
        first_recipient,
        TEST_AMOUNT,
        TEST_SCORE,
    );

    let first_assessment = get_assessment(
        &ctx.svm,
        &ctx.risk_assessment,
    );

    assert_eq!(first_assessment.recipient, first_recipient);
    assert_eq!(first_assessment.nonce, 0);

    create_assessment(
        &mut ctx,
        second_recipient,
        second_amount,
        TEST_SCORE,
    );

    let overwritten_assessment = get_assessment(
        &ctx.svm,
        &ctx.risk_assessment,
    );

    assert_eq!(
        overwritten_assessment.recipient,
        second_recipient,
    );

    assert_eq!(
        overwritten_assessment.amount_lamports,
        second_amount,
    );

    assert_eq!(overwritten_assessment.nonce, 1);
    assert!(!overwritten_assessment.consumed);

    let custody_before = get_balance(
        &ctx.svm,
        &ctx.custody,
    );

    let first_recipient_before = get_balance(
        &ctx.svm,
        &first_recipient,
    );

    let instruction = execute_instruction(
        ctx.authority.pubkey(),
        ctx.vault,
        ctx.risk_config,
        ctx.risk_assessment,
        ctx.custody,
        first_recipient,
        TEST_AMOUNT,
    );

    let result = send_transaction(
        &mut ctx.svm,
        &ctx.authority,
        instruction,
    );

    assert!(
        result.is_err(),
        "Execution using an overwritten assessment must fail"
    );

    assert_eq!(
        get_balance(&ctx.svm, &ctx.custody),
        custody_before,
    );

    assert_eq!(
        get_balance(&ctx.svm, &first_recipient),
        first_recipient_before,
    );

    let final_assessment = get_assessment(
        &ctx.svm,
        &ctx.risk_assessment,
    );

    assert_eq!(final_assessment.recipient, second_recipient);
    assert_eq!(final_assessment.nonce, 1);
    assert!(!final_assessment.consumed);
}

// ============================================================
// TEST 14: RISK CONFIG AS RECIPIENT
// ============================================================

#[test]
fn test_execute_risk_config_as_recipient_rejected() {
    let mut ctx = setup();

    let recipient = ctx.risk_config;

    create_assessment(
        &mut ctx,
        recipient,
        TEST_AMOUNT,
        TEST_SCORE,
    );

    let custody_before = get_balance(
        &ctx.svm,
        &ctx.custody,
    );

    let instruction = execute_instruction(
        ctx.authority.pubkey(),
        ctx.vault,
        ctx.risk_config,
        ctx.risk_assessment,
        ctx.custody,
        recipient,
        TEST_AMOUNT,
    );

    let result = send_transaction(
        &mut ctx.svm,
        &ctx.authority,
        instruction,
    );

    assert!(result.is_err());

    assert_eq!(
        get_balance(&ctx.svm, &ctx.custody),
        custody_before
    );

    assert!(
        !get_assessment(
            &ctx.svm,
            &ctx.risk_assessment
        )
        .consumed
    );
}

// ============================================================
// TEST 15: RISK ASSESSMENT AS RECIPIENT
// ============================================================

#[test]
fn test_execute_risk_assessment_as_recipient_rejected() {
    let mut ctx = setup();

    let recipient = ctx.risk_assessment;

    create_assessment(
        &mut ctx,
        recipient,
        TEST_AMOUNT,
        TEST_SCORE,
    );

    let custody_before = get_balance(
        &ctx.svm,
        &ctx.custody,
    );

    let instruction = execute_instruction(
        ctx.authority.pubkey(),
        ctx.vault,
        ctx.risk_config,
        ctx.risk_assessment,
        ctx.custody,
        recipient,
        TEST_AMOUNT,
    );

    let result = send_transaction(
        &mut ctx.svm,
        &ctx.authority,
        instruction,
    );

    assert!(result.is_err());

    assert_eq!(
        get_balance(&ctx.svm, &ctx.custody),
        custody_before
    );

    assert!(
        !get_assessment(
            &ctx.svm,
            &ctx.risk_assessment
        )
        .consumed
    );
}

// ============================================================
// TEST 16: EXECUTABLE ACCOUNT AS RECIPIENT
// ============================================================

#[test]
fn test_execute_executable_account_as_recipient_rejected() {
    let mut ctx = setup();

    let recipient = aegissig_guardrail::id();

    create_assessment(
        &mut ctx,
        recipient,
        TEST_AMOUNT,
        TEST_SCORE,
    );

    let custody_before = get_balance(
        &ctx.svm,
        &ctx.custody,
    );

    let instruction = execute_instruction(
        ctx.authority.pubkey(),
        ctx.vault,
        ctx.risk_config,
        ctx.risk_assessment,
        ctx.custody,
        recipient,
        TEST_AMOUNT,
    );

    let result = send_transaction(
        &mut ctx.svm,
        &ctx.authority,
        instruction,
    );

    assert!(result.is_err());

    assert_eq!(
        get_balance(&ctx.svm, &ctx.custody),
        custody_before
    );

    assert!(
        !get_assessment(
            &ctx.svm,
            &ctx.risk_assessment
        )
        .consumed
    );
}

// ============================================================
// TEST 17: ZERO SPENDING WINDOW
// ============================================================

#[test]
fn test_execute_zero_window_rejected() {
    let mut ctx = setup();

    let recipient = Keypair::new().pubkey();

    create_assessment(
        &mut ctx,
        recipient,
        TEST_AMOUNT,
        TEST_SCORE,
    );

    let mut vault_account = ctx
        .svm
        .get_account(&ctx.vault)
        .expect("Vault account must exist");

    let mut data = vault_account.data.as_slice();

    let mut vault_state = VaultState::try_deserialize(&mut data)
        .expect("VaultState must deserialize");

    vault_state.window_seconds = 0;

    let mut serialized_data = Vec::new();

    vault_state
        .try_serialize(&mut serialized_data)
        .expect("VaultState must serialize");

    vault_account.data = serialized_data;

    ctx.svm
        .set_account(ctx.vault, vault_account)
        .expect("Vault account must be updated");

    let modified_vault = get_vault_state(
        &ctx.svm,
        &ctx.vault,
    );

    assert_eq!(
        modified_vault.window_seconds,
        0,
        "Invalid spending window must persist"
    );

    let custody_before = get_balance(
        &ctx.svm,
        &ctx.custody,
    );

    let instruction = execute_instruction(
        ctx.authority.pubkey(),
        ctx.vault,
        ctx.risk_config,
        ctx.risk_assessment,
        ctx.custody,
        recipient,
        TEST_AMOUNT,
    );

    let result = send_transaction(
        &mut ctx.svm,
        &ctx.authority,
        instruction,
    );

    let error = result.expect_err(
        "Execution must reject a zero spending window"
    );

    assert!(
        error.contains("Custom(6005)"),
        "Expected InvalidSpendingWindow (6005), got: {error}"
    );

    assert_eq!(
        get_balance(&ctx.svm, &ctx.custody),
        custody_before,
        "Custody balance must remain unchanged"
    );

    let assessment = get_assessment(
        &ctx.svm,
        &ctx.risk_assessment,
    );

    assert!(
        !assessment.consumed,
        "Assessment must remain unconsumed"
    );
}

// ============================================================
// TEST 18: CROSS-VAULT RISK CONFIG SUBSTITUTION
// ============================================================

#[test]
fn test_execute_cross_vault_risk_config_rejected() {
    let mut ctx = setup();

    let (vault_b, risk_config_b, _, custody_b) =
        create_second_vault(&mut ctx);

    let recipient = Keypair::new().pubkey();

    create_assessment(
        &mut ctx,
        recipient,
        TEST_AMOUNT,
        TEST_SCORE,
    );

    let custody_a_before = get_balance(
        &ctx.svm,
        &ctx.custody,
    );

    let custody_b_before = get_balance(
        &ctx.svm,
        &custody_b,
    );

    let vault_a_before = get_vault_state(
        &ctx.svm,
        &ctx.vault,
    );

    let vault_b_before = get_vault_state(
        &ctx.svm,
        &vault_b,
    );

    let instruction = execute_instruction(
        ctx.authority.pubkey(),
        ctx.vault,
        risk_config_b,
        ctx.risk_assessment,
        ctx.custody,
        recipient,
        TEST_AMOUNT,
    );

    let result = send_transaction(
        &mut ctx.svm,
        &ctx.authority,
        instruction,
    );

    let error = result.expect_err(
        "Risk Config from Vault B must be rejected by Vault A"
    );

    assert!(
        error.contains("Custom(2006)"),
        "Expected ConstraintSeeds (2006), got: {error}"
    );

    assert_eq!(
        get_balance(&ctx.svm, &ctx.custody),
        custody_a_before
    );

    assert_eq!(
        get_balance(&ctx.svm, &custody_b),
        custody_b_before
    );

    assert_vault_state_unchanged(
        &vault_a_before,
        &get_vault_state(&ctx.svm, &ctx.vault),
        "Vault A",
    );

    assert_vault_state_unchanged(
        &vault_b_before,
        &get_vault_state(&ctx.svm, &vault_b),
        "Vault B",
    );

    assert!(
        !get_assessment(
            &ctx.svm,
            &ctx.risk_assessment
        )
        .consumed
    );
}

// ============================================================
// TEST 19: CROSS-VAULT RISK ASSESSMENT SUBSTITUTION
// ============================================================

#[test]
fn test_execute_cross_vault_risk_assessment_rejected() {
    let mut ctx = setup();

    let (vault_b, _, risk_assessment_b, custody_b) =
        create_second_vault(&mut ctx);

    let recipient = Keypair::new().pubkey();

    create_assessment(
        &mut ctx,
        recipient,
        TEST_AMOUNT,
        TEST_SCORE,
    );

    let custody_a_before = get_balance(
        &ctx.svm,
        &ctx.custody,
    );

    let custody_b_before = get_balance(
        &ctx.svm,
        &custody_b,
    );

    let vault_a_before = get_vault_state(
        &ctx.svm,
        &ctx.vault,
    );

    let vault_b_before = get_vault_state(
        &ctx.svm,
        &vault_b,
    );

    assert_vault_state_unchanged(
        &vault_a_before,
        &get_vault_state(&ctx.svm, &ctx.vault),
        "Vault A",
    );

    assert_vault_state_unchanged(
        &vault_b_before,
        &get_vault_state(&ctx.svm, &vault_b),
        "Vault B",
    );

    let instruction = execute_instruction(
        ctx.authority.pubkey(),
        ctx.vault,
        ctx.risk_config,
        risk_assessment_b,
        ctx.custody,
        recipient,
        TEST_AMOUNT,
    );

    let result = send_transaction(
        &mut ctx.svm,
        &ctx.authority,
        instruction,
    );

    let error = result.expect_err(
        "Risk Assessment from Vault B must be rejected by Vault A"
    );

    assert!(
        error.contains("Custom(2006)"),
        "Expected ConstraintSeeds (2006), got: {error}"
    );

    assert_eq!(
        get_balance(&ctx.svm, &ctx.custody),
        custody_a_before
    );

    assert_eq!(
        get_balance(&ctx.svm, &custody_b),
        custody_b_before
    );

    assert!(
        !get_assessment(
            &ctx.svm,
            &ctx.risk_assessment
        )
        .consumed
    );
}

// ============================================================
// TEST 20: CROSS-VAULT CUSTODY SUBSTITUTION
// ============================================================

#[test]
fn test_execute_cross_vault_custody_rejected() {
    let mut ctx = setup();

    let (vault_b, _, _, custody_b) =
        create_second_vault(&mut ctx);

    let recipient = Keypair::new().pubkey();

    create_assessment(
        &mut ctx,
        recipient,
        TEST_AMOUNT,
        TEST_SCORE,
    );

    let custody_a_before = get_balance(
        &ctx.svm,
        &ctx.custody,
    );

    let custody_b_before = get_balance(
        &ctx.svm,
        &custody_b,
    );

    let vault_a_before = get_vault_state(
        &ctx.svm,
        &ctx.vault,
    );

    let vault_b_before = get_vault_state(
        &ctx.svm,
        &vault_b,
    );

    assert_vault_state_unchanged(
        &vault_a_before,
        &get_vault_state(&ctx.svm, &ctx.vault),
        "Vault A",
    );

    assert_vault_state_unchanged(
        &vault_b_before,
        &get_vault_state(&ctx.svm, &vault_b),
        "Vault B",
    );

    let instruction = execute_instruction(
        ctx.authority.pubkey(),
        ctx.vault,
        ctx.risk_config,
        ctx.risk_assessment,
        custody_b,
        recipient,
        TEST_AMOUNT,
    );

    let result = send_transaction(
        &mut ctx.svm,
        &ctx.authority,
        instruction,
    );

    let error = result.expect_err(
        "Custody from Vault B must be rejected by Vault A"
    );

    assert!(
        error.contains("Custom(2006)"),
        "Expected ConstraintSeeds (2006), got: {error}"
    );

    assert_eq!(
        get_balance(&ctx.svm, &ctx.custody),
        custody_a_before
    );

    assert_eq!(
        get_balance(&ctx.svm, &custody_b),
        custody_b_before
    );

    assert!(
        !get_assessment(
            &ctx.svm,
            &ctx.risk_assessment
        )
        .consumed
    );
}

// ============================================================
// TEST 21: NON-SYSTEM-OWNED RECIPIENT
// ============================================================

#[test]
fn test_execute_recipient_non_system_owner_rejected() {
    let mut ctx = setup();

    let recipient = Keypair::new().pubkey();

    create_assessment(
        &mut ctx,
        recipient,
        TEST_AMOUNT,
        TEST_SCORE,
    );

    let account = Account {
        lamports: 1_000_000,
        data: Vec::new(),
        owner: aegissig_guardrail::id(),
        executable: false,
        rent_epoch: 0,
    };

    ctx.svm
        .set_account(recipient, account)
        .expect("Recipient account should be created");

    let custody_before = get_balance(
        &ctx.svm,
        &ctx.custody,
    );

    let recipient_before = get_balance(
        &ctx.svm,
        &recipient,
    );

    let instruction = execute_instruction(
        ctx.authority.pubkey(),
        ctx.vault,
        ctx.risk_config,
        ctx.risk_assessment,
        ctx.custody,
        recipient,
        TEST_AMOUNT,
    );

    let result = send_transaction(
        &mut ctx.svm,
        &ctx.authority,
        instruction,
    );

    assert!(
        result.is_err(),
        "Non-System-owned recipient must be rejected"
    );

    assert_eq!(
        get_balance(&ctx.svm, &ctx.custody),
        custody_before
    );

    assert_eq!(
        get_balance(&ctx.svm, &recipient),
        recipient_before
    );

    assert!(
        !get_assessment(
            &ctx.svm,
            &ctx.risk_assessment
        )
        .consumed
    );
}

// ============================================================
// TEST 22: RECIPIENT WITH DATA
// ============================================================

#[test]
fn test_execute_recipient_with_data_rejected() {
    let mut ctx = setup();

    let recipient = Keypair::new().pubkey();

    create_assessment(
        &mut ctx,
        recipient,
        TEST_AMOUNT,
        TEST_SCORE,
    );

    let account = Account {
        lamports: 1_000_000,
        data: vec![1, 2, 3, 4],
        owner: system_program::ID,
        executable: false,
        rent_epoch: 0,
    };

    ctx.svm
        .set_account(recipient, account)
        .expect("Recipient account should be created");

    let custody_before = get_balance(
        &ctx.svm,
        &ctx.custody,
    );

    let recipient_before = get_balance(
        &ctx.svm,
        &recipient,
    );

    let instruction = execute_instruction(
        ctx.authority.pubkey(),
        ctx.vault,
        ctx.risk_config,
        ctx.risk_assessment,
        ctx.custody,
        recipient,
        TEST_AMOUNT,
    );

    let result = send_transaction(
        &mut ctx.svm,
        &ctx.authority,
        instruction,
    );

    assert!(
        result.is_err(),
        "Recipient containing data must be rejected"
    );

    assert_eq!(
        get_balance(&ctx.svm, &ctx.custody),
        custody_before
    );

    assert_eq!(
        get_balance(&ctx.svm, &recipient),
        recipient_before
    );

    assert!(
        !get_assessment(
            &ctx.svm,
            &ctx.risk_assessment
        )
        .consumed
    );
}

// ============================================================
// TEST 23: CUSTODY NON-SYSTEM OWNER
// ============================================================

#[test]
fn test_execute_custody_non_system_owner_rejected() {
    let mut ctx = setup();

    let recipient = Keypair::new().pubkey();

    create_assessment(
        &mut ctx,
        recipient,
        TEST_AMOUNT,
        TEST_SCORE,
    );

    let custody_before = get_balance(
        &ctx.svm,
        &ctx.custody,
    );

    let recipient_before = get_balance(
        &ctx.svm,
        &recipient,
    );

    let mut custody_account = ctx
        .svm
        .get_account(&ctx.custody)
        .expect("Custody account must exist");

    custody_account.owner = aegissig_guardrail::id();

    ctx.svm
        .set_account(ctx.custody, custody_account)
        .expect("Custody account must be updated");

    let instruction = execute_instruction(
        ctx.authority.pubkey(),
        ctx.vault,
        ctx.risk_config,
        ctx.risk_assessment,
        ctx.custody,
        recipient,
        TEST_AMOUNT,
    );

    let result = send_transaction(
        &mut ctx.svm,
        &ctx.authority,
        instruction,
    );

    assert!(
        result.is_err(),
        "Custody with non-System owner must be rejected"
    );

    assert_eq!(
        get_balance(&ctx.svm, &ctx.custody),
        custody_before,
        "Custody balance must remain unchanged"
    );

    assert_eq!(
        get_balance(&ctx.svm, &recipient),
        recipient_before,
        "Recipient balance must remain unchanged"
    );

    assert!(
        !get_assessment(
            &ctx.svm,
            &ctx.risk_assessment
        )
        .consumed,
        "Assessment must remain unconsumed"
    );
}

// ============================================================
// TEST 24: CUSTODY WITH DATA
// ============================================================

#[test]
fn test_execute_custody_with_data_rejected() {
    let mut ctx = setup();

    let recipient = Keypair::new().pubkey();

    create_assessment(
        &mut ctx,
        recipient,
        TEST_AMOUNT,
        TEST_SCORE,
    );

    let custody_before = get_balance(
        &ctx.svm,
        &ctx.custody,
    );

    let recipient_before = get_balance(
        &ctx.svm,
        &recipient,
    );

    let mut custody_account = ctx
        .svm
        .get_account(&ctx.custody)
        .expect("Custody account must exist");

    custody_account.data = vec![1, 2, 3, 4];

    ctx.svm
        .set_account(ctx.custody, custody_account)
        .expect("Custody account must be updated");

    let instruction = execute_instruction(
        ctx.authority.pubkey(),
        ctx.vault,
        ctx.risk_config,
        ctx.risk_assessment,
        ctx.custody,
        recipient,
        TEST_AMOUNT,
    );

    let result = send_transaction(
        &mut ctx.svm,
        &ctx.authority,
        instruction,
    );

    assert!(
        result.is_err(),
        "Custody with data must be rejected"
    );

    assert_eq!(
        get_balance(&ctx.svm, &ctx.custody),
        custody_before,
        "Custody balance must remain unchanged"
    );

    assert_eq!(
        get_balance(&ctx.svm, &recipient),
        recipient_before,
        "Recipient balance must remain unchanged"
    );

    assert!(
        !get_assessment(
            &ctx.svm,
            &ctx.risk_assessment
        )
        .consumed,
        "Assessment must remain unconsumed"
    );
}