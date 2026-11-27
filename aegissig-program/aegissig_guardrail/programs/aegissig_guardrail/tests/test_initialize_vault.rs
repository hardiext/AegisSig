
use {
    anchor_lang::{
        prelude::Pubkey,
        solana_program::system_program,
        AccountDeserialize,
        InstructionData,
        ToAccountMetas,
    },
    aegissig_guardrail::{
        constants::*,
        state::{RiskAssessment, RiskConfig, VaultState},
    },
    litesvm::LiteSVM,
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
};

#[test]
fn test_initialize_vault_success() {
    // 1. Program dan authority
    let program_id = aegissig_guardrail::id();
    let authority = Keypair::new();
    let verifier = Keypair::new();

    // 2. Derive PDA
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


    svm.airdrop(&authority.pubkey(), 2_000_000_000)
        .unwrap();


    let spend_limit = 500_000_000u64;
    let window_seconds = 86_400i64;

    let instruction_data =
        aegissig_guardrail::instruction::InitializeVault {
            spend_limit_lamports: spend_limit,
            window_seconds,
            authorized_verifier: verifier.pubkey(),
        }.data();

    let instruction = anchor_lang::solana_program::instruction::Instruction::new_with_bytes(
        program_id,
        &instruction_data,
        aegissig_guardrail::accounts::InitializeVault {
            authority: authority.pubkey(),
            vault,
            risk_config,
            risk_assessment,
            custody,
            system_program: system_program::ID,
        }.to_account_metas(None),
    );

    // 5. Build and send transaction
    let mut message = Message::new(
        &[instruction],
        Some(&authority.pubkey()),
    );

    // Gunakan blockhash dari LiteSVM
    message.recent_blockhash = svm.latest_blockhash();
    let transaction = VersionedTransaction::try_new(
        VersionedMessage::Legacy(message),
        &[&authority],
    ).unwrap();

    svm.send_transaction(transaction)
        .expect("InitializeVault transaction should succeed");

    // 6. Verify VaultState
    let vault_account = svm.get_account(&vault)
        .expect("Vault account should exist");

    let mut vault_data: &[u8] = &vault_account.data;
    let vault_state = VaultState::try_deserialize(&mut vault_data).unwrap();

    assert_eq!(vault_state.authority, authority.pubkey());
    assert_eq!(vault_state.spend_limit_lamports, spend_limit);
    assert_eq!(vault_state.spent_in_window_lamports, 0);
    assert_eq!(vault_state.window_seconds, window_seconds);
    assert_eq!(vault_state.next_nonce, 0);

    // 7. Verify RiskConfig
    let config_account = svm.get_account(&risk_config)
        .expect("RiskConfig account should exist");

    let mut config_data: &[u8] = &config_account.data;
    let config = RiskConfig::try_deserialize(&mut config_data).unwrap();

    assert_eq!(config.vault, vault);
    assert_eq!(config.authorized_verifier, verifier.pubkey());
    assert_eq!(config.max_risk_score, DEFAULT_MAX_RISK_SCORE);

    // 8. Verify initial RiskAssessment
    let assessment_account = svm.get_account(&risk_assessment)
        .expect("RiskAssessment account should exist");

    let mut assessment_data: &[u8] = &assessment_account.data;
    let assessment = RiskAssessment::try_deserialize(&mut assessment_data).unwrap();

    assert_eq!(assessment.vault, vault);
    assert_eq!(assessment.consumed, true);

    // 9. Verify SOL custody PDA
    let custody_account = svm.get_account(&custody)
        .expect("Custody account should exist");

    assert_eq!(custody_account.owner, system_program::ID);
    assert_eq!(custody_account.data.len(), 0);

    println!("InitializeVault integration test passed!");
}
