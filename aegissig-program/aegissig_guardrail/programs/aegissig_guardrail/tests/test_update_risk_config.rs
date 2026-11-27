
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


fn setup() -> (LiteSVM, Keypair, Pubkey, Pubkey) {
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

    (svm, authority, vault, risk_config)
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

fn update_instruction(
    authority: Pubkey,
    vault: Pubkey,
    risk_config: Pubkey,
    new_verifier: Pubkey,
    new_max_score: u8,
) -> anchor_lang::solana_program::instruction::Instruction {
    let data =
        aegissig_guardrail::instruction::UpdateRiskConfig {
            new_authorized_verifier: new_verifier,
            new_max_risk_score: new_max_score,
        }
        .data();

    anchor_lang::solana_program::instruction::Instruction::new_with_bytes(
        aegissig_guardrail::id(),
        &data,
        aegissig_guardrail::accounts::UpdateRiskConfig {
            authority,
            vault,
            risk_config,
        }
        .to_account_metas(None),
    )
}

fn get_risk_config(
    svm: &LiteSVM,
    risk_config: &Pubkey,
) -> aegissig_guardrail::state::RiskConfig {
    let account = svm
        .get_account(risk_config)
        .expect("Risk config account should exist");

    let mut data: &[u8] = &account.data;

    aegissig_guardrail::state::RiskConfig::try_deserialize(
        &mut data,
    )
    .expect("Risk config should deserialize")
}

#[test]
fn test_update_risk_config_success() {
    let (mut svm, authority, vault, risk_config) = setup();

    let new_verifier = Keypair::new().pubkey();
    let new_max_score = 50;

    let instruction = update_instruction(
        authority.pubkey(),
        vault,
        risk_config,
        new_verifier,
        new_max_score,
    );

    send_transaction(&mut svm, &authority, instruction)
        .expect("Valid risk config update should succeed");

    let config = get_risk_config(&svm, &risk_config);

    assert_eq!(config.authorized_verifier, new_verifier);
    assert_eq!(config.max_risk_score, new_max_score);
    assert_eq!(config.vault, vault);
}

#[test]
fn test_update_risk_config_invalid_score_rejected() {
    let (mut svm, authority, vault, risk_config) = setup();

    let original = get_risk_config(&svm, &risk_config);
    let new_verifier = Keypair::new().pubkey();

    let instruction = update_instruction(
        authority.pubkey(),
        vault,
        risk_config,
        new_verifier,
        101,
    );

    let result = send_transaction(&mut svm, &authority, instruction);

    assert!(result.is_err(), "Risk score above 100 must be rejected");

    let config = get_risk_config(&svm, &risk_config);

    assert_eq!(config.authorized_verifier, original.authorized_verifier);
    assert_eq!(config.max_risk_score, original.max_risk_score);
}

#[test]
fn test_update_risk_config_default_verifier_rejected() {
    let (mut svm, authority, vault, risk_config) = setup();

    let original = get_risk_config(&svm, &risk_config);

    let instruction = update_instruction(
        authority.pubkey(),
        vault,
        risk_config,
        Pubkey::default(),
        50,
    );

    let result = send_transaction(&mut svm, &authority, instruction);

    assert!(result.is_err(), "Default verifier must be rejected");

    let config = get_risk_config(&svm, &risk_config);

    assert_eq!(config.authorized_verifier, original.authorized_verifier);
    assert_eq!(config.max_risk_score, original.max_risk_score);
}

#[test]
fn test_update_risk_config_unauthorized_rejected() {
    let (mut svm, _authority, vault, risk_config) = setup();

    let unauthorized = Keypair::new();

    svm.airdrop(&unauthorized.pubkey(), INITIAL_BALANCE)
        .unwrap();

    let original = get_risk_config(&svm, &risk_config);

    let instruction = update_instruction(
        unauthorized.pubkey(),
        vault,
        risk_config,
        Keypair::new().pubkey(),
        50,
    );

    let result = send_transaction(
        &mut svm,
        &unauthorized,
        instruction,
    );

    assert!(result.is_err(), "Unauthorized update must be rejected");

    let config = get_risk_config(&svm, &risk_config);

    assert_eq!(config.authorized_verifier, original.authorized_verifier);
    assert_eq!(config.max_risk_score, original.max_risk_score);
}
