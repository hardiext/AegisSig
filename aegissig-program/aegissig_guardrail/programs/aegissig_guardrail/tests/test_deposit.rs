
use {
    anchor_lang::{
        prelude::Pubkey,
        solana_program::system_program,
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

const DEPOSIT_AMOUNT: u64 = 500_000_000;
const INITIAL_BALANCE: u64 = 2_000_000_000;

fn setup() -> (LiteSVM, Keypair, Pubkey, Pubkey) {
    let program_id = aegissig_guardrail::id();

    let authority = Keypair::new();
    let verifier = Keypair::new();

    // Derive Vault PDA
    let vault = Pubkey::find_program_address(
        &[VAULT_SEED, authority.pubkey().as_ref()],
        &program_id,
    )
    .0;

    // Derive RiskConfig PDA
    let risk_config = Pubkey::find_program_address(
        &[RISK_CONFIG_SEED, vault.as_ref()],
        &program_id,
    )
    .0;

    // Derive RiskAssessment PDA
    let risk_assessment = Pubkey::find_program_address(
        &[RISK_ASSESSMENT_SEED, vault.as_ref()],
        &program_id,
    )
    .0;

    // Derive SOL Custody PDA
    let custody = Pubkey::find_program_address(
        &[VAULT_SOL_SEED, vault.as_ref()],
        &program_id,
    )
    .0;

    // Initialize LiteSVM
    let mut svm = LiteSVM::new();

    let program_bytes = include_bytes!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../target/deploy/aegissig_guardrail.so"
    ));

    svm.add_program(program_id, program_bytes).unwrap();

    // Fund authority
    svm.airdrop(&authority.pubkey(), INITIAL_BALANCE)
        .unwrap();

    // Initialize Vault
    let initialize_data =
        aegissig_guardrail::instruction::InitializeVault {
            spend_limit_lamports: DEPOSIT_AMOUNT,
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

    let mut message = Message::new(
        &[initialize_ix],
        Some(&authority.pubkey()),
    );

    message.recent_blockhash = svm.latest_blockhash();

    let transaction = VersionedTransaction::try_new(
        VersionedMessage::Legacy(message),
        &[&authority],
    )
    .unwrap();

    svm.send_transaction(transaction)
        .expect("Vault initialization should succeed");

    (svm, authority, vault, custody)
}

// Build Deposit instruction
fn create_deposit_instruction(
    authority: Pubkey,
    vault: Pubkey,
    custody: Pubkey,
    amount: u64,
) -> anchor_lang::solana_program::instruction::Instruction {
    let program_id = aegissig_guardrail::id();

    let data = aegissig_guardrail::instruction::Deposit {
        amount_lamports: amount,
    }
    .data();

    anchor_lang::solana_program::instruction::Instruction::new_with_bytes(
        program_id,
        &data,
        aegissig_guardrail::accounts::Deposit {
            authority,
            vault,
            custody,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    )
}

// Send transaction through LiteSVM
fn send_transaction(
    svm: &mut LiteSVM,
    authority: &Keypair,
    instruction: anchor_lang::solana_program::instruction::Instruction,
) -> Result<(), String> {
    let mut message = Message::new(
        &[instruction],
        Some(&authority.pubkey()),
    );

    message.recent_blockhash = svm.latest_blockhash();

    let transaction = VersionedTransaction::try_new(
        VersionedMessage::Legacy(message),
        &[authority],
    )
    .map_err(|e| e.to_string())?;

    svm.send_transaction(transaction)
        .map(|_| ())
        .map_err(|e| format!("{e:?}"))
}

// Test 1: Valid deposit
#[test]
fn test_deposit_success() {
    let (mut svm, authority, vault, custody) = setup();

    let custody_before = svm
        .get_account(&custody)
        .expect("Custody account should exist")
        .lamports;

    let instruction = create_deposit_instruction(
        authority.pubkey(),
        vault,
        custody,
        DEPOSIT_AMOUNT,
    );

    send_transaction(&mut svm, &authority, instruction)
        .expect("Valid deposit should succeed");

    let custody_after = svm
        .get_account(&custody)
        .expect("Custody account should exist")
        .lamports;

    assert_eq!(
        custody_after - custody_before,
        DEPOSIT_AMOUNT,
        "Custody balance should increase by deposited amount"
    );

    println!("Deposit success test passed!");
}

// Test 2: Zero deposit must be rejected
#[test]
fn test_deposit_zero_amount_rejected() {
    let (mut svm, authority, vault, custody) = setup();

    let custody_before = svm
        .get_account(&custody)
        .unwrap()
        .lamports;

    let instruction = create_deposit_instruction(
        authority.pubkey(),
        vault,
        custody,
        0,
    );

    let result = send_transaction(&mut svm, &authority, instruction);

    assert!(
        result.is_err(),
        "Zero amount deposit must be rejected"
    );

    let custody_after = svm
        .get_account(&custody)
        .unwrap()
        .lamports;

    assert_eq!(
        custody_after,
        custody_before,
        "Custody balance must not change"
    );

    println!("Zero deposit rejection test passed!");
}

// Test 3: Unauthorized authority must be rejected
#[test]
fn test_deposit_unauthorized_authority_rejected() {
    let (mut svm, _authority, vault, custody) = setup();

    let unauthorized = Keypair::new();

    svm.airdrop(&unauthorized.pubkey(), INITIAL_BALANCE)
        .unwrap();

    let custody_before = svm
        .get_account(&custody)
        .unwrap()
        .lamports;

    let instruction = create_deposit_instruction(
        unauthorized.pubkey(),
        vault,
        custody,
        DEPOSIT_AMOUNT,
    );

    let result = send_transaction(
        &mut svm,
        &unauthorized,
        instruction,
    );

    assert!(
        result.is_err(),
        "Unauthorized authority must be rejected"
    );

    let custody_after = svm
        .get_account(&custody)
        .unwrap()
        .lamports;

    assert_eq!(
        custody_after,
        custody_before,
        "Unauthorized deposit must not change custody balance"
    );

    println!("Unauthorized deposit rejection test passed!");
}



// Test 4: Custody owned by a non-System Program must be rejected
#[test]
fn test_deposit_custody_non_system_owner_rejected() {
    let (mut svm, authority, vault, custody) = setup();

    let mut custody_account = svm
        .get_account(&custody)
        .expect("Custody account should exist");

    custody_account.owner = aegissig_guardrail::id();

    svm.set_account(custody, custody_account)
        .expect("Custody account should be updated");

    let custody_before = svm.get_account(&custody).unwrap().lamports;

    let instruction = create_deposit_instruction(
        authority.pubkey(),
        vault,
        custody,
        DEPOSIT_AMOUNT,
    );

    let result = send_transaction(&mut svm, &authority, instruction);

    assert!(
        result.is_err(),
        "Deposit must reject custody owned by a non-System Program"
    );

    let custody_after = svm.get_account(&custody).unwrap().lamports;

    assert_eq!(
        custody_after,
        custody_before,
        "Custody balance must not change"
    );
}

// Test 5: Custody containing data must be rejected
#[test]
fn test_deposit_custody_with_data_rejected() {
    let (mut svm, authority, vault, custody) = setup();

    let mut custody_account = svm
        .get_account(&custody)
        .expect("Custody account should exist");

    custody_account.data = vec![1, 2, 3, 4];

    svm.set_account(custody, custody_account)
        .expect("Custody account should be updated");

    let custody_before = svm.get_account(&custody).unwrap().lamports;

    let instruction = create_deposit_instruction(
        authority.pubkey(),
        vault,
        custody,
        DEPOSIT_AMOUNT,
    );

    let result = send_transaction(&mut svm, &authority, instruction);

    assert!(
        result.is_err(),
        "Deposit must reject custody containing data"
    );

    let custody_after = svm.get_account(&custody).unwrap().lamports;

    assert_eq!(
        custody_after,
        custody_before,
        "Custody balance must not change"
    );
}
