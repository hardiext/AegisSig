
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
const INITIAL_LIMIT: u64 = 500_000_000;
const NEW_LIMIT: u64 = 1_000_000_000;

fn setup() -> (LiteSVM, Keypair, Pubkey) {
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

    (svm, authority, vault)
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
    let (mut svm, authority, vault) = setup();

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
    let (mut svm, authority, vault) = setup();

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
    let (mut svm, _authority, vault) = setup();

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
