use std::path::PathBuf;

use cleanerpeak_lib::models::cleaner::{CleanMode, CleanRequest, ScannedFileItem};
use cleanerpeak_lib::models::disk::ShredMethod;
use cleanerpeak_lib::models::platform::ExportFormat;
use cleanerpeak_lib::models::optimizer::AppIconRequest;
use cleanerpeak_lib::modules::cleaner_defs::parse_toml_definitions;
use cleanerpeak_lib::modules::disk_analyzer::{
    analyze_disk_sync, find_empty_and_broken_sync, find_large_and_old_files_sync,
    get_common_folder_presets_sync, inspect_folder_size_sync, move_items_to_trash_sync,
    open_path_in_explorer_sync,
};
use cleanerpeak_lib::modules::duplicates::scan_duplicates_sync;
use cleanerpeak_lib::modules::e2e::{is_e2e_mode, resolve_app_data_dir};
use cleanerpeak_lib::modules::health::run_health_check_sync;
use cleanerpeak_lib::modules::monitor::{
    list_power_plans_sync, list_smart_drives_sync, HistoryStore, MonitorState,
};
use cleanerpeak_lib::modules::optimizer::{
    is_valid_service_name, is_valid_winget_id, list_installed_apps_sync, list_processes_sync,
    list_startup_entries_sync, optimize_ram_sync, parse_uninstall_command, resolve_app_icons_sync,
    scan_app_leftovers_sync,
};
use cleanerpeak_lib::modules::platform::{
    export_report_sync, export_settings_profile_sync, import_settings_profile_sync,
};
use cleanerpeak_lib::modules::quarantine::QuarantineStore;
use cleanerpeak_lib::modules::shredder::{shred_files_sync, wipe_free_space_sync};
use cleanerpeak_lib::modules::theme::get_system_accent_info_sync;

#[test]
fn qa_quarantine_and_restore_unicode_spaces_and_readonly_files() {
    let base = std::env::temp_dir().join(format!("cp_qa_q_{}", uuid::Uuid::new_v4()));
    let work = base.join("unicöde fôlder 🚀");
    let store_dir = base.join("vault_store");
    std::fs::create_dir_all(&work).unwrap();

    let space_file = work.join("tést file (1).tmp");
    std::fs::write(&space_file, b"SPACE_UNICODE_DATA_123").unwrap();

    let ro_file = work.join("readonly_sample.tmp");
    std::fs::write(&ro_file, b"READONLY_DATA").unwrap();
    let mut perms = std::fs::metadata(&ro_file).unwrap().permissions();
    perms.set_readonly(true);
    std::fs::set_permissions(&ro_file, perms).unwrap();

    let store = QuarantineStore::new(store_dir).unwrap();
    let req = CleanRequest {
        files: vec![ScannedFileItem {
            path: space_file.to_string_lossy().to_string(),
            size_bytes: 22,
            modified_unix: 0,
            category_id: "qa_e2e".to_string(),
        }],
        mode: CleanMode::Quarantine,
        dry_run: false,
        retention_days: 7,
    };

    let report = store.execute_clean(&req, &[], |_| {}).unwrap();
    assert_eq!(report.processed_count, 1);
    assert!(!space_file.exists(), "Unicode/space file should move into quarantine vault");

    let batch_id = report.batch_id.expect("batch_id expected");
    let restored = store.restore_batch(&batch_id).unwrap();
    assert_eq!(restored.restored_count, 1);
    assert!(space_file.exists(), "Unicode/space file should restore cleanly to original path");

    // Clean up readonly attribute before removing temp workspace
    let mut rw = std::fs::metadata(&ro_file).unwrap().permissions();
    #[allow(clippy::permissions_set_readonly_false)]
    rw.set_readonly(false);
    let _ = std::fs::set_permissions(&ro_file, rw);
    let _ = std::fs::remove_dir_all(base);
}

#[test]
fn qa_crlf_custom_cleaner_and_disk_duplicates_shredder() {
    // CRLF line endings in custom TOML cleaner definitions
    let crlf_toml = "[[definitions]]\r\nid = \"qa_crlf\"\r\nname = \"QA CRLF\"\r\ndescription = \"Test\"\r\nscope = \"system_junk\"\r\nrisk = \"safe\"\r\nenabled_by_default = true\r\nplatforms = [\"windows\"]\r\n[[definitions.targets]]\r\npath = \"%TEMP%\"\r\n";
    let defs = parse_toml_definitions(crlf_toml).expect("CRLF TOML should parse cleanly");
    assert_eq!(defs.len(), 1);

    let root = std::env::temp_dir().join(format!("cp_qa_disk_{}", uuid::Uuid::new_v4()));
    let sub_a = root.join("sub a");
    let sub_b = root.join("sub b");
    let empty = root.join("empty_folder");
    std::fs::create_dir_all(&sub_a).unwrap();
    std::fs::create_dir_all(&sub_b).unwrap();
    std::fs::create_dir_all(&empty).unwrap();

    let payload = vec![7u8; 65_536];
    let orig = sub_a.join("dup.bin");
    let copy = sub_b.join("dup_copy.bin");
    std::fs::write(&orig, &payload).unwrap();
    std::fs::write(&copy, &payload).unwrap();

    let analysis = analyze_disk_sync(&root.to_string_lossy(), 2).unwrap();
    assert!(analysis.total_scanned_bytes >= 131_072);

    let large = find_large_and_old_files_sync(&root.to_string_lossy(), 0, 0, &[]).unwrap();
    assert_eq!(large.len(), 2);

    let empties = find_empty_and_broken_sync(&root.to_string_lossy(), &[]).unwrap();
    assert_eq!(empties.len(), 1);

    let dups = scan_duplicates_sync(&root.to_string_lossy(), 1, &[], |_| {}).unwrap();
    assert_eq!(dups.groups.len(), 1);
    assert_eq!(dups.groups[0].copies.len(), 2);

    // Shredder destroys safe copy but refuses C:\Windows\System32
    let shred_report = shred_files_sync(
        &[
            copy.to_string_lossy().to_string(),
            r"C:\Windows\System32\notepad.exe".to_string(),
        ],
        ShredMethod::Dod3Pass,
        &[],
    )
    .unwrap();
    assert_eq!(shred_report.shredded_count, 1);
    assert_eq!(shred_report.skipped_protected, 1);
    assert!(!copy.exists());

    // Free space wipe blocks system dir & works in dry-run on temp root
    assert!(wipe_free_space_sync(r"C:\Windows\System32", 1, ShredMethod::ZeroPass, true).is_err());
    assert!(wipe_free_space_sync(&root.to_string_lossy(), 1, ShredMethod::ZeroPass, true).is_ok());

    let _ = std::fs::remove_dir_all(root);
}

#[test]
fn qa_health_optimizer_monitor_and_platform_exports() {
    let health = run_health_check_sync(&[]).expect("health check should succeed");
    assert!(health.score >= 20 && health.score <= 100);
    assert!(health.ram_total_bytes > 0);

    let startup = list_startup_entries_sync().expect("startup entries");
    assert!(startup.current_boot_seconds >= 14);

    let procs = list_processes_sync().expect("process list");
    assert!(procs.total_processes > 0);

    let ram_res = optimize_ram_sync().expect("ram optimize should not fail");
    let _ = ram_res.trimmed_processes;

    assert!(!is_valid_winget_id("--source evil"));
    assert!(!is_valid_service_name("Spooler obj= LocalSystem"));
    assert!(scan_app_leftovers_sync("Microsoft", "", &[]).unwrap().paths.is_empty());

    let mon = MonitorState::default();
    let snap = mon.snapshot().expect("live snapshot");
    assert!(snap.ram_total_bytes > 0);
    assert!(!list_smart_drives_sync().unwrap().is_empty());
    assert!(!list_power_plans_sync().unwrap().is_empty());

    // E2E isolation check & export/history in temp workspace
    let tmp = std::env::temp_dir().join(format!("cp_qa_plat_{}", uuid::Uuid::new_v4()));
    let hist = HistoryStore::new(tmp.clone()).unwrap();
    hist.record_event("QA Test Clean", 5, 1024).unwrap();
    assert_eq!(hist.get_summary().unwrap().total_sessions, 1);

    let rep = export_report_sync(ExportFormat::Csv, Some(tmp.clone())).unwrap();
    assert!(PathBuf::from(&rep.path).exists());

    let prof = export_settings_profile_sync(r#"{"theme":"light"}"#, Some(tmp.clone())).unwrap();
    assert!(PathBuf::from(&prof.path).exists());
    let imported = import_settings_profile_sync(&prof.json_content).unwrap();
    assert_eq!(imported.schema_version, 1);

    let _ = is_e2e_mode();
    let _ = resolve_app_data_dir();
    let _ = std::fs::remove_dir_all(tmp);
}

#[test]
fn qa_folder_size_and_app_manager_backend() {
    let root = std::env::temp_dir().join(format!("cp_qa_fsize_{}", uuid::Uuid::new_v4()));
    let media = root.join("Media");
    let docs = root.join("Docs");
    std::fs::create_dir_all(&media).unwrap();
    std::fs::create_dir_all(&docs).unwrap();
    std::fs::write(media.join("clip.mp4"), vec![1u8; 4096]).unwrap();
    std::fs::write(docs.join("readme.md"), vec![2u8; 1024]).unwrap();
    let trash_target = root.join("discard.zip");
    std::fs::write(&trash_target, vec![3u8; 2048]).unwrap();

    let report = inspect_folder_size_sync(&root.to_string_lossy(), &[]).unwrap();
    assert_eq!(report.total_size_bytes, 7168);
    assert_eq!(report.total_files, 3);
    assert_eq!(report.total_folders, 2);
    assert!(!report.is_protected);
    assert!(report.breakdown.iter().any(|b| b.category == "Video"));

    // Trash helper protects System32 and moves allowed items
    let moved = move_items_to_trash_sync(
        &[
            trash_target.to_string_lossy().to_string(),
            r"C:\Windows\System32\notepad.exe".to_string(),
        ],
        &[],
    )
    .unwrap();
    assert_eq!(moved, 1);
    assert!(!trash_target.exists());
    assert!(PathBuf::from(r"C:\Windows\System32\notepad.exe").exists());

    assert!(!get_common_folder_presets_sync().is_empty());
    assert!(open_path_in_explorer_sync(r"C:\NonExistent_QA_Path_999").is_err());

    // App Manager uninstall parser + Windows Uninstall inventory + native icon extraction
    let apps = list_installed_apps_sync().unwrap();
    assert!(!apps.is_empty());
    let icon_reqs: Vec<AppIconRequest> = apps
        .iter()
        .take(5)
        .map(|a| AppIconRequest {
            id: a.id.clone(),
            display_icon: a.display_icon.clone(),
            install_location: a.install_location.clone(),
            uninstall_string: a.uninstall_string.clone(),
        })
        .collect();
    let icons = resolve_app_icons_sync(&icon_reqs);
    assert!(
        icons.iter().any(|i| i.data_url.starts_with("data:image/png;base64,")),
        "Expected at least one extracted native Windows app icon PNG"
    );
    assert!(parse_uninstall_command(r#""C:\Program Files\Demo\uninst.exe" /S"#).is_some());
    assert!(parse_uninstall_command("cmd.exe /c del *").is_none());

    // Auto Windows Wallpaper / DWM Accent Color reader
    let accent = get_system_accent_info_sync();
    assert!(accent.hex.starts_with('#') && accent.hex.len() == 7);

    let _ = std::fs::remove_dir_all(root);
}
