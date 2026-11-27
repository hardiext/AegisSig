
use {
    anchor_lang::{
        prelude::Pubkey,
        solana_program::system_program,
        AccountDeserialize,
        InstructionData,
        ToAccountMetas,
    },
    aegissig_guardrail::constants::*,
    litesvm::LiteSVM,
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
};

const INITIAL_BALANCE: u64 = 5_000_000_000;
const DEPOSIT_AMOUNT: u64 = 1_000_000_000;
const TEST_AMOUNT: u64 = 100_000_000;
const TEST_SCORE: u8 = 20;
const SPEND_LIMIT: u64 = 500_000_000;

struct TestContext {
    svm: LiteSVM,
    authority: Keypair,
    verifier: Keypair,
    vault: Pubkey,
    risk_config: Pubkey,
    risk_assessment: Pubkey,
    custody: Pubkey,
}

fn setup() -> TestContext {
    let program_id = aegissig_guardrail::id();

    let authority = Keypair::new();
    let verifier = Keypair::new();

    let vault = Pubkey::find_program_address(
        &[VAULT_SEED, authority.pubkey().as_ref()],
        &program_id,
    ).0;

    let risk_config = Pubkey::find_program_address(
        &[RISK_CONFIG_SEED, vault.as_ref()],
        &program_id,
    ).0;

    let risk_assessment = Pubkey::find_program_address(
        &[RISK_ASSESSMENT_SEED, vault.as_ref()],
        &program_id,
    ).0;

    let custody = Pubkey::find_program_address(
        &[VAULT_SOL_SEED, vault.as_ref()],
        &program_id,
    ).0;

    let mut svm = LiteSVM::new();

    let program_bytes = include_bytes!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../target/deploy/aegissig_guardrail.so"
    ));

    svm.add_program(program_id, program_bytes).unwrap();

    svm.airdrop(&authority.pubkey(), INITIAL_BALANCE)
        .unwrap();

    svm.airdrop(&verifier.pubkey(), INITIAL_BALANCE)
        .unwrap();

    // Initialize vault.
    let initialize_data =
        aegissig_guardrail::instruction::InitializeVault {
            spend_limit_lamports: SPEND_LIMIT,
            window_seconds: 86_400,
            authorized_verifier: verifier.pubkey(),
        }
        .data();

    let initialize_ix =
        anchor_lang::solana_program::instruction::Instruction::new_with_bytes(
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

    let deposit_ix =
        anchor_lang::solana_program::instruction::Instruction::new_with_bytes(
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

fn send_transaction(
    svm: &mut LiteSVM,
    signer: &Keypair,
    instruction: anchor_lang::solana_program::instruction::Instruction,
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

fn verify_instruction(
    verifier: Pubkey,
    vault: Pubkey,
    risk_config: Pubkey,
    risk_assessment: Pubkey,
    recipient: Pubkey,
    amount: u64,
    score: u8,
) -> anchor_lang::solana_program::instruction::Instruction {
    let data =
        aegissig_guardrail::instruction::VerifyRiskScore {
            recipient,
            amount_lamports: amount,
            risk_score: score,
            valid_until: i64::MAX,
        }
        .data();

    anchor_lang::solana_program::instruction::Instruction::new_with_bytes(
        aegissig_guardrail::id(),
        &data,
        aegissig_guardrail::accounts::VerifyRiskScore {
            verifier,
            vault,
            risk_config,
            risk_assessment,
        }
        .to_account_metas(None),
    )
}

fn execute_instruction(
    authority: Pubkey,
    vault: Pubkey,
    risk_config: Pubkey,
    risk_assessment: Pubkey,
    custody: Pubkey,
    recipient: Pubkey,
    amount: u64,
) -> anchor_lang::solana_program::instruction::Instruction {
    let data =
        aegissig_guardrail::instruction::ExecuteGuardedTransaction {
            recipient,
            amount_lamports: amount,
        }
        .data();

    anchor_lang::solana_program::instruction::Instruction::new_with_bytes(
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

fn create_assessment(
    ctx: &mut TestContext,
    recipient: Pubkey,
    amount: u64,
    score: u8,
) {
    let instruction = verify_instruction(
        ctx.verifier.pubkey(),
        ctx.vault,
        ctx.risk_config,
        ctx.risk_assessment,
        recipient,
        amount,
        score,
    );

    send_transaction(&mut ctx.svm, &ctx.verifier, instruction)
        .expect("Risk assessment should succeed");
}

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

fn get_balance(svm: &LiteSVM, address: &Pubkey) -> u64 {
    svm.get_account(address)
        .map(|account| account.lamports)
        .unwrap_or(0)
}

// TEST 1: Valid assessment allows SOL transfer.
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

    send_transaction(&mut ctx.svm, &ctx.authority, instruction)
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

// TEST 2: Risk score above configured threshold is rejected.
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

    assert!(!get_assessment(
        &ctx.svm,
        &ctx.risk_assessment
    ).consumed);
}

// TEST 3: Transaction amount mismatch is rejected.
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

    assert!(!get_assessment(
        &ctx.svm,
        &ctx.risk_assessment
    ).consumed);
}

// TEST 4: A consumed assessment cannot be executed again.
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

    send_transaction(
        &mut ctx.svm,
        &ctx.authority,
        instruction.clone(),
    )
    .expect("First execution should succeed");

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

    assert!(get_assessment(
        &ctx.svm,
        &ctx.risk_assessment
    ).consumed);
}
