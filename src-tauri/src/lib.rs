pub mod commands;
pub mod error;
pub mod models;
pub mod modules;
pub mod services;

use models::cleaner::{CleanProgressEvent, ScanProgressEvent};
use models::disk::{DuplicateScanProgressEvent, OperationProgressEvent};
use specta_typescript::Typescript;
use tauri_specta::{collect_commands, collect_events, Builder};

pub fn specta_builder() -> Builder<tauri::Wry> {
    Builder::<tauri::Wry>::new()
        .commands(collect_commands![
            commands::app::get_app_info,
            commands::app::get_e2e_context,
            commands::app::get_system_accent_info,
            commands::cleaner::list_cleaner_definitions,
            commands::cleaner::start_scan,
            commands::cleaner::pause_scan,
            commands::cleaner::resume_scan,
            commands::cleaner::cancel_scan,
            commands::cleaner::execute_clean,
            commands::cleaner::list_quarantine_batches,
            commands::cleaner::restore_quarantine_batch,
            commands::cleaner::purge_expired_quarantine,
            commands::cleaner::is_path_protected,
            commands::health::run_health_check,
            commands::health::get_recycle_bin_stats,
            commands::health::empty_recycle_bin,
            commands::privacy::scan_privacy,
            commands::privacy::clean_privacy,
            commands::privacy::detect_running_browsers,
            commands::privacy::close_running_browsers,
            commands::registry::scan_registry,
            commands::registry::fix_registry_issues,
            commands::registry::list_registry_backups,
            commands::registry::restore_registry_backup,
            commands::disk::list_drives,
            commands::disk::analyze_disk,
            commands::disk::scan_disk_optimize,
            commands::disk::find_large_and_old_files,
            commands::disk::find_empty_and_broken,
            commands::disk::delete_empty_or_broken,
            commands::disk::scan_duplicates,
            commands::disk::shred_files,
            commands::disk::wipe_free_space,
            commands::disk::inspect_folder_size,
            commands::disk::get_common_folder_presets,
            commands::disk::open_path_in_explorer,
            commands::disk::move_items_to_trash,
            commands::disk::permanent_delete_items,
            commands::optimizer::list_startup_entries,
            commands::optimizer::toggle_startup_entry,
            commands::optimizer::list_processes,
            commands::optimizer::terminate_process,
            commands::optimizer::optimize_ram,
            commands::optimizer::list_installed_apps,
            commands::optimizer::scan_app_leftovers,
            commands::optimizer::clean_app_leftovers,
            commands::optimizer::check_software_updates,
            commands::optimizer::upgrade_software,
            commands::optimizer::run_app_uninstaller,
            commands::optimizer::bulk_uninstall_apps,
            commands::optimizer::upgrade_all_software,
            commands::optimizer::resolve_app_icons,
            commands::optimizer::list_services,
            commands::optimizer::set_service_start_mode,
            commands::optimizer::list_scheduled_tasks,
            commands::optimizer::list_context_menu_items,
            commands::optimizer::scan_drivers,
            commands::optimizer::install_driver_updates,
            commands::optimizer::get_driver_sources,
            commands::optimizer::open_driver_update_settings,
            commands::monitor::get_live_system_snapshot,
            commands::monitor::list_network_processes,
            commands::monitor::list_smart_drives,
            commands::monitor::list_power_plans,
            commands::monitor::set_power_plan,
            commands::monitor::get_gaming_mode_status,
            commands::monitor::toggle_gaming_mode,
            commands::monitor::get_usage_history,
            commands::monitor::record_cleaning_event,
            commands::platform::get_scheduler_config,
            commands::platform::save_scheduler_config,
            commands::platform::run_scheduled_clean_now,
            commands::platform::export_report,
            commands::platform::list_privacy_tweaks,
            commands::platform::set_privacy_tweak,
            commands::platform::get_elevation_status,
            commands::platform::relaunch_as_admin,
            commands::platform::check_app_update,
            commands::platform::toggle_mini_widget,
            commands::platform::export_settings_profile,
            commands::platform::import_settings_profile,
        ])
        .events(collect_events![
            ScanProgressEvent,
            CleanProgressEvent,
            DuplicateScanProgressEvent,
            OperationProgressEvent,
        ])
}

pub fn typescript_exporter() -> Typescript {
    Typescript::default()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    services::logging::init_logging();
    tracing::info!(version = env!("CARGO_PKG_VERSION"), "Starting CleanerPeak");

    let builder = specta_builder();

    #[cfg(debug_assertions)]
    builder
        .export(typescript_exporter(), "../src/lib/bindings.ts")
        .expect("Failed to export TypeScript bindings");

    tauri::Builder::default()
        .manage(commands::cleaner::ScanManagerState::default())
        .manage(modules::monitor::MonitorState::default())
        .manage(modules::monitor::GamingModeState::default())
        .manage(modules::disk_analyzer::DiskScanCacheState::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .invoke_handler(builder.invoke_handler())
        .setup(move |app| {
            builder.mount_events(app);
            #[cfg(desktop)]
            if let Err(err) = services::tray::init_tray(app.handle()) {
                tracing::warn!(error = %err, "Failed to initialize system tray");
            }
            modules::platform::spawn_background_scheduler(app.handle().clone());
            tracing::info!("CleanerPeak Tauri application setup complete");
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::{specta_builder, typescript_exporter};

    #[test]
    fn export_typescript_bindings_succeeds() {
        let out_path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("..")
            .join("src")
            .join("lib")
            .join("bindings.ts");
        let builder = specta_builder();
        builder
            .export(typescript_exporter(), &out_path)
            .expect("TypeScript export should succeed");
        let content = std::fs::read_to_string(&out_path).expect("Bindings file should exist");
        assert!(content.contains("getAppInfo"));
        assert!(content.contains("startScan"));
        assert!(content.contains("executeClean"));
        assert!(content.contains("restoreQuarantineBatch"));
        assert!(content.contains("scanProgressEvent"));
        assert!(content.contains("cleanProgressEvent"));
    }
}
