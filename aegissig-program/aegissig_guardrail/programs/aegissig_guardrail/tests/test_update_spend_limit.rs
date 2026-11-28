
use {
    anchor_lang::{
        prelude::Pubkey,
        solana_program::system_program,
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
};

const INITIAL_BALANCE: u64 = 2_000_000_000;
const INITIAL_LIMIT: u64 = 500_000_000;
const NEW_LIMIT: u64 = 1_000_000_000;

fn setup() -> (LiteSVM, Keypair, Keypair, Pubkey) {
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
            spend_limit_lamports: INITIAL_LIMIT,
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

    (svm, authority, verifier, vault)
}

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

fn update_instruction(
    authority: Pubkey,
    vault: Pubkey,
    new_limit: u64,
) -> anchor_lang::solana_program::instruction::Instruction {
    let data =
        aegissig_guardrail::instruction::UpdateSpendLimit {
            new_spend_limit_lamports: new_limit,
        }
        .data();

    anchor_lang::solana_program::instruction::Instruction::new_with_bytes(
        aegissig_guardrail::id(),
        &data,
        aegissig_guardrail::accounts::UpdateSpendLimit {
            authority,
            vault,
        }
        .to_account_metas(None),
    )
}

fn get_spend_limit(svm: &LiteSVM, vault: &Pubkey) -> u64 {
    let account = svm
        .get_account(vault)
        .expect("Vault account should exist");

    let mut data: &[u8] = &account.data;

    let vault_state =
        aegissig_guardrail::state::VaultState::try_deserialize(
            &mut data,
        )
        .expect("Vault state should deserialize");

    vault_state.spend_limit_lamports
}

#[test]
fn test_update_spend_limit_success() {
    let (mut svm, authority, _verifier, vault) = setup();

    assert_eq!(get_spend_limit(&svm, &vault), INITIAL_LIMIT);

    let instruction = update_instruction(
        authority.pubkey(),
        vault,
        NEW_LIMIT,
    );

    send_transaction(&mut svm, &authority, instruction)
        .expect("Authorized spend limit update should succeed");

    assert_eq!(
        get_spend_limit(&svm, &vault),
        NEW_LIMIT,
        "Spend limit should be updated"
    );
}

#[test]
fn test_update_spend_limit_zero_rejected() {
    let (mut svm, authority, _verifier, vault) = setup();

    let instruction = update_instruction(
        authority.pubkey(),
        vault,
        0,
    );

    let result = send_transaction(&mut svm, &authority, instruction);

    assert!(
        result.is_err(),
        "Zero spend limit must be rejected"
    );

    assert_eq!(
        get_spend_limit(&svm, &vault),
        INITIAL_LIMIT,
        "Spend limit must remain unchanged"
    );
}

#[test]
fn test_update_spend_limit_unauthorized_rejected() {
    let (mut svm, _authority, _verifier, vault) = setup();

    let unauthorized = Keypair::new();

    svm.airdrop(&unauthorized.pubkey(), INITIAL_BALANCE)
        .unwrap();

    let instruction = update_instruction(
        unauthorized.pubkey(),
        vault,
        NEW_LIMIT,
    );

    let result = send_transaction(
        &mut svm,
        &unauthorized,
        instruction,
    );

    assert!(
        result.is_err(),
        "Unauthorized spend limit update must be rejected"
    );

    assert_eq!(
        get_spend_limit(&svm, &vault),
        INITIAL_LIMIT,
        "Unauthorized update must not change spend limit"
    );
}


#[test]
fn test_update_spend_limit_invalid_window_rejected() {
    let (mut svm, authority, _verifier, vault) = setup();

    // Ambil akun VaultState.
    let mut vault_account = svm
        .get_account(&vault)
        .expect("Vault account should exist");

    // Deserialize VaultState.
    let mut data = vault_account.data.as_slice();
    let mut vault_state =
        aegissig_guardrail::state::VaultState::try_deserialize(&mut data)
            .expect("VaultState should deserialize");

    // Simulasikan konfigurasi spending window yang tidak valid.
    vault_state.window_seconds = -1;

    // Serialize kembali VaultState.
    let mut serialized_data = Vec::new();
    vault_state
        .try_serialize(&mut serialized_data)
        .expect("VaultState should serialize");

    vault_account.data = serialized_data;

    svm.set_account(vault, vault_account)
        .expect("Vault account should be updated");

    // Pastikan kondisi invalid benar-benar tersimpan.
    let account = svm
        .get_account(&vault)
        .expect("Vault account should exist");

    let mut data = account.data.as_slice();
    let modified_state =
        aegissig_guardrail::state::VaultState::try_deserialize(&mut data)
            .expect("VaultState should deserialize");

    assert_eq!(modified_state.window_seconds, -1);

    // Coba update spend limit.
    let instruction = update_instruction(
        authority.pubkey(),
        vault,
        NEW_LIMIT,
    );

    let result = send_transaction(&mut svm, &authority, instruction);

    assert!(
        result.is_err(),
        "Invalid spending window must be rejected"
    );

    assert_eq!(
        get_spend_limit(&svm, &vault),
        INITIAL_LIMIT,
        "Spend limit must remain unchanged"
    );
}


#[test]
fn test_authorized_verifier_cannot_update_spend_limit() {
    let (mut svm, _authority, verifier, vault) = setup();

    let original_limit = get_spend_limit(&svm, &vault);

    let instruction = update_instruction(
        verifier.pubkey(),
        vault,
        NEW_LIMIT,
    );

    let result = send_transaction(&mut svm, &verifier, instruction);

    assert!(
        result.is_err(),
        "Verifier must not update vault spend limit"
    );

    assert_eq!(
        get_spend_limit(&svm, &vault),
        original_limit,
        "Verifier must not change spend limit"
    );
}
fn initialize_second_vault(
    svm: &mut LiteSVM,
) -> Pubkey {
    let program_id = aegissig_guardrail::id();

    let authority_b = Keypair::new();
    let verifier_b = Keypair::new();

    let vault_b = Pubkey::find_program_address(
        &[VAULT_SEED, authority_b.pubkey().as_ref()],
        &program_id,
    ).0;

    let risk_config_b = Pubkey::find_program_address(
        &[RISK_CONFIG_SEED, vault_b.as_ref()],
        &program_id,
    ).0;

    let risk_assessment_b = Pubkey::find_program_address(
        &[RISK_ASSESSMENT_SEED, vault_b.as_ref()],
        &program_id,
    ).0;

    let custody_b = Pubkey::find_program_address(
        &[VAULT_SOL_SEED, vault_b.as_ref()],
        &program_id,
    ).0;

    svm.airdrop(&authority_b.pubkey(), INITIAL_BALANCE)
        .expect("Vault B authority should receive SOL");

    let data = aegissig_guardrail::instruction::InitializeVault {
        spend_limit_lamports: INITIAL_LIMIT,
        window_seconds: 86_400,
        authorized_verifier: verifier_b.pubkey(),
    }
    .data();

    let instruction =
        anchor_lang::solana_program::instruction::Instruction::new_with_bytes(
            program_id,
            &data,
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

    send_transaction(svm, &authority_b, instruction)
        .expect("Vault B initialization should succeed");

    vault_b
}

#[test]
fn test_update_spend_limit_cross_vault_rejected() {
    let (mut svm, authority_a, _verifier_a, vault_a) = setup();

    let vault_b = initialize_second_vault(&mut svm);

    let original_a = get_spend_limit(&svm, &vault_a);
    let original_b = get_spend_limit(&svm, &vault_b);

    let instruction = update_instruction(
        authority_a.pubkey(),
        vault_b,
        NEW_LIMIT,
    );

    let result = send_transaction(
        &mut svm,
        &authority_a,
        instruction,
    );

    assert!(
        result.is_err(),
        "Vault A authority must not update Vault B spend limit"
    );

    assert_eq!(
        get_spend_limit(&svm, &vault_a),
        original_a,
        "Vault A spend limit must remain unchanged"
    );

    assert_eq!(
        get_spend_limit(&svm, &vault_b),
        original_b,
        "Vault B spend limit must remain unchanged"
    );
}
