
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

const INITIAL_BALANCE: u64 = 2_000_000_000;
const TEST_AMOUNT: u64 = 100_000_000;
const TEST_SCORE: u8 = 20;

fn setup() -> (LiteSVM, Keypair, Pubkey, Pubkey, Pubkey) {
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

    let initialize_data =
        aegissig_guardrail::instruction::InitializeVault {
            spend_limit_lamports: 500_000_000,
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

    svm.airdrop(&verifier.pubkey(), INITIAL_BALANCE)
        .unwrap();

    (
        svm,
        verifier,
        vault,
        risk_config,
        risk_assessment,
    )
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
    valid_until: i64,
) -> anchor_lang::solana_program::instruction::Instruction {
    let data =
        aegissig_guardrail::instruction::VerifyRiskScore {
            recipient,
            amount_lamports: amount,
            risk_score: score,
            valid_until,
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

#[test]
fn test_verify_risk_score_success() {
    let (
        mut svm,
        verifier,
        vault,
        risk_config,
        risk_assessment,
    ) = setup();

    let recipient = Keypair::new().pubkey();

    let instruction = verify_instruction(
        verifier.pubkey(),
        vault,
        risk_config,
        risk_assessment,
        recipient,
        TEST_AMOUNT,
        TEST_SCORE,
        i64::MAX,
    );

    send_transaction(&mut svm, &verifier, instruction)
        .expect("Authorized verifier should create assessment");

    let assessment = get_assessment(&svm, &risk_assessment);
    let vault_state = get_vault(&svm, &vault);

    assert_eq!(assessment.vault, vault);
    assert_eq!(assessment.recipient, recipient);
    assert_eq!(assessment.amount_lamports, TEST_AMOUNT);
    assert_eq!(assessment.risk_score, TEST_SCORE);
    assert_eq!(assessment.nonce, 0);
    assert_eq!(assessment.valid_until, i64::MAX);
    assert!(!assessment.consumed);

    assert_eq!(vault_state.next_nonce, 1);
}

#[test]
fn test_verify_risk_score_unauthorized_rejected() {
    let (
        mut svm,
        _verifier,
        vault,
        risk_config,
        risk_assessment,
    ) = setup();

    let unauthorized = Keypair::new();

    svm.airdrop(&unauthorized.pubkey(), INITIAL_BALANCE)
        .unwrap();

    let original = get_assessment(&svm, &risk_assessment);
    let recipient = Keypair::new().pubkey();

    let instruction = verify_instruction(
        unauthorized.pubkey(),
        vault,
        risk_config,
        risk_assessment,
        recipient,
        TEST_AMOUNT,
        TEST_SCORE,
        i64::MAX,
    );

    let result = send_transaction(
        &mut svm,
        &unauthorized,
        instruction,
    );

    assert!(result.is_err());

    let assessment = get_assessment(&svm, &risk_assessment);
    let vault_state = get_vault(&svm, &vault);

    assert_eq!(assessment.recipient, original.recipient);
    assert_eq!(assessment.consumed, original.consumed);
    assert_eq!(vault_state.next_nonce, 0);
}

#[test]
fn test_verify_risk_score_invalid_score_rejected() {
    let (
        mut svm,
        verifier,
        vault,
        risk_config,
        risk_assessment,
    ) = setup();

    let instruction = verify_instruction(
        verifier.pubkey(),
        vault,
        risk_config,
        risk_assessment,
        Keypair::new().pubkey(),
        TEST_AMOUNT,
        101,
        i64::MAX,
    );

    let result = send_transaction(&mut svm, &verifier, instruction);

    assert!(result.is_err());

    assert_eq!(
        get_vault(&svm, &vault).next_nonce,
        0
    );
}

#[test]
fn test_verify_risk_score_zero_amount_rejected() {
    let (
        mut svm,
        verifier,
        vault,
        risk_config,
        risk_assessment,
    ) = setup();

    let instruction = verify_instruction(
        verifier.pubkey(),
        vault,
        risk_config,
        risk_assessment,
        Keypair::new().pubkey(),
        0,
        TEST_SCORE,
        i64::MAX,
    );

    let result = send_transaction(&mut svm, &verifier, instruction);

    assert!(result.is_err());

    assert_eq!(
        get_vault(&svm, &vault).next_nonce,
        0
    );
}

#[test]
fn test_verify_risk_score_expired_rejected() {
    let (
        mut svm,
        verifier,
        vault,
        risk_config,
        risk_assessment,
    ) = setup();

    let instruction = verify_instruction(
        verifier.pubkey(),
        vault,
        risk_config,
        risk_assessment,
        Keypair::new().pubkey(),
        TEST_AMOUNT,
        TEST_SCORE,
        -1,
    );

    let result = send_transaction(&mut svm, &verifier, instruction);

    assert!(result.is_err());

    assert_eq!(
        get_vault(&svm, &vault).next_nonce,
        0
    );
}

#[test]
fn test_verify_risk_score_default_recipient_rejected() {
    let (
        mut svm,
        verifier,
        vault,
        risk_config,
        risk_assessment,
    ) = setup();

    let instruction = verify_instruction(
        verifier.pubkey(),
        vault,
        risk_config,
        risk_assessment,
        Pubkey::default(),
        TEST_AMOUNT,
        TEST_SCORE,
        i64::MAX,
    );

    let result = send_transaction(&mut svm, &verifier, instruction);

    assert!(result.is_err());

    assert_eq!(
        get_vault(&svm, &vault).next_nonce,
        0
    );
}
