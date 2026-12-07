use tauri::AppHandle;
use tauri_specta::Event;

use crate::error::AppError;
use crate::models::disk::OperationProgressEvent;
use crate::models::optimizer::{
    AppIconEntry, AppIconRequest, AppLeftoverSummary, BatchUpgradeItem, BulkUninstallReport,
    BulkUninstallTarget, ContextMenuEntry, DriverEntry, DriverInstallReport, DriverSourcesOverview,
    DriverUpdateTarget, InstalledApp, OutdatedApp, ProcessOverview, RamOptimizeResult,
    ScheduledTaskEntry, StartupOverview, SystemServiceEntry,
};
use crate::modules::driver_sources::build_driver_sources_overview;
use crate::modules::driver_updater::{install_driver_updates_sync, scan_drivers_online_sync};
use crate::modules::optimizer::{
    bulk_uninstall_apps_with_progress, check_software_updates_sync, clean_leftover_paths_sync,
    list_context_menu_items_sync, list_installed_apps_sync, list_processes_sync,
    list_scheduled_tasks_sync, list_services_sync, list_startup_entries_sync,
    open_driver_update_settings_sync, optimize_ram_sync, resolve_app_icons_sync,
    run_app_uninstaller_sync, scan_app_leftovers_sync, set_service_start_mode_sync,
    terminate_process_sync, toggle_startup_entry_sync, upgrade_all_software_sync,
    upgrade_software_sync,
};

#[tauri::command]
#[specta::specta]
pub async fn list_startup_entries() -> Result<StartupOverview, AppError> {
    tokio::task::spawn_blocking(list_startup_entries_sync)
        .await
        .map_err(|e| AppError::Internal(format!("Startup list panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn toggle_startup_entry(id: String, enabled: bool) -> Result<(), AppError> {
    tokio::task::spawn_blocking(move || toggle_startup_entry_sync(&id, enabled))
        .await
        .map_err(|e| AppError::Internal(format!("Startup toggle panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn list_processes() -> Result<ProcessOverview, AppError> {
    tokio::task::spawn_blocking(list_processes_sync)
        .await
        .map_err(|e| AppError::Internal(format!("Process list panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn terminate_process(pid: u32) -> Result<(), AppError> {
    tokio::task::spawn_blocking(move || terminate_process_sync(pid))
        .await
        .map_err(|e| AppError::Internal(format!("Process kill panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn optimize_ram() -> Result<RamOptimizeResult, AppError> {
    tokio::task::spawn_blocking(optimize_ram_sync)
        .await
        .map_err(|e| AppError::Internal(format!("RAM optimize panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn list_installed_apps() -> Result<Vec<InstalledApp>, AppError> {
    tokio::task::spawn_blocking(list_installed_apps_sync)
        .await
        .map_err(|e| AppError::Internal(format!("Installed apps panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn scan_app_leftovers(
    app_name: String,
    install_location: String,
    exclusions: Vec<String>,
) -> Result<AppLeftoverSummary, AppError> {
    tokio::task::spawn_blocking(move || {
        scan_app_leftovers_sync(&app_name, &install_location, &exclusions)
    })
    .await
    .map_err(|e| AppError::Internal(format!("Leftover scan panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn clean_app_leftovers(
    paths: Vec<String>,
    exclusions: Vec<String>,
) -> Result<u32, AppError> {
    tokio::task::spawn_blocking(move || clean_leftover_paths_sync(&paths, &exclusions))
        .await
        .map_err(|e| AppError::Internal(format!("Leftover clean panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn check_software_updates() -> Result<Vec<OutdatedApp>, AppError> {
    tokio::task::spawn_blocking(check_software_updates_sync)
        .await
        .map_err(|e| AppError::Internal(format!("Winget check panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn upgrade_software(package_id: String) -> Result<String, AppError> {
    tokio::task::spawn_blocking(move || upgrade_software_sync(&package_id))
        .await
        .map_err(|e| AppError::Internal(format!("Winget upgrade panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn run_app_uninstaller(
    uninstall_string: String,
    quiet_uninstall_string: String,
    silent: bool,
) -> Result<String, AppError> {
    tokio::task::spawn_blocking(move || {
        run_app_uninstaller_sync(&uninstall_string, &quiet_uninstall_string, silent)
    })
    .await
    .map_err(|e| AppError::Internal(format!("App uninstaller panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn bulk_uninstall_apps(
    app: AppHandle,
    targets: Vec<BulkUninstallTarget>,
    silent: bool,
    clean_leftovers: bool,
    exclusions: Vec<String>,
) -> Result<BulkUninstallReport, AppError> {
    tokio::task::spawn_blocking(move || {
        let total = targets.len() as u64;
        let _ = OperationProgressEvent {
            operation: "bulk_uninstall".to_string(),
            phase: "running".to_string(),
            current_path: targets
                .first()
                .map(|t| format!("Uninstalling {}...", t.name))
                .unwrap_or_default(),
            processed: 0,
            total,
            bytes_processed: 0,
            progress_percent: 0.0,
        }
        .emit(&app);

        let report = bulk_uninstall_apps_with_progress(
            &targets,
            silent,
            clean_leftovers,
            &exclusions,
            |label, done, tot, _leftovers| {
                let pct = if tot > 0 {
                    (f64::from(done) / f64::from(tot)) * 100.0
                } else {
                    100.0
                };
                let _ = OperationProgressEvent {
                    operation: "bulk_uninstall".to_string(),
                    phase: "running".to_string(),
                    current_path: label.to_string(),
                    processed: u64::from(done),
                    total: u64::from(tot),
                    bytes_processed: 0,
                    progress_percent: pct,
                }
                .emit(&app);
            },
        );

        let _ = OperationProgressEvent {
            operation: "bulk_uninstall".to_string(),
            phase: "completed".to_string(),
            current_path: String::new(),
            processed: total,
            total,
            bytes_processed: 0,
            progress_percent: 100.0,
        }
        .emit(&app);

        report
    })
    .await
    .map_err(|e| AppError::Internal(format!("Bulk uninstaller panicked: {e}")))
}

#[tauri::command]
#[specta::specta]
pub async fn upgrade_all_software(package_ids: Vec<String>) -> Result<Vec<BatchUpgradeItem>, AppError> {
    tokio::task::spawn_blocking(move || upgrade_all_software_sync(&package_ids))
        .await
        .map_err(|e| AppError::Internal(format!("Batch upgrade panicked: {e}")))
}

#[tauri::command]
#[specta::specta]
pub async fn resolve_app_icons(requests: Vec<AppIconRequest>) -> Result<Vec<AppIconEntry>, AppError> {
    tokio::task::spawn_blocking(move || resolve_app_icons_sync(&requests))
        .await
        .map_err(|e| AppError::Internal(format!("App icon resolution panicked: {e}")))
}

#[tauri::command]
#[specta::specta]
pub async fn list_services() -> Result<Vec<SystemServiceEntry>, AppError> {
    tokio::task::spawn_blocking(list_services_sync)
        .await
        .map_err(|e| AppError::Internal(format!("Service list panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn set_service_start_mode(name: String, start_mode: String) -> Result<(), AppError> {
    tokio::task::spawn_blocking(move || set_service_start_mode_sync(&name, &start_mode))
        .await
        .map_err(|e| AppError::Internal(format!("Service config panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn list_scheduled_tasks() -> Result<Vec<ScheduledTaskEntry>, AppError> {
    tokio::task::spawn_blocking(list_scheduled_tasks_sync)
        .await
        .map_err(|e| AppError::Internal(format!("Scheduled tasks panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn list_context_menu_items() -> Result<Vec<ContextMenuEntry>, AppError> {
    tokio::task::spawn_blocking(list_context_menu_items_sync)
        .await
        .map_err(|e| AppError::Internal(format!("Context menu list panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn scan_drivers(app: AppHandle) -> Result<Vec<DriverEntry>, AppError> {
    tokio::task::spawn_blocking(move || scan_drivers_online_sync(&app))
        .await
        .map_err(|e| AppError::Internal(format!("Driver scan panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn install_driver_updates(
    app: AppHandle,
    targets: Vec<DriverUpdateTarget>,
) -> Result<DriverInstallReport, AppError> {
    tokio::task::spawn_blocking(move || install_driver_updates_sync(&app, targets))
        .await
        .map_err(|e| AppError::Internal(format!("Driver install panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn open_driver_update_settings() -> Result<(), AppError> {
    tokio::task::spawn_blocking(open_driver_update_settings_sync)
        .await
        .map_err(|e| AppError::Internal(format!("Driver update launch panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn get_driver_sources() -> Result<DriverSourcesOverview, AppError> {
    tokio::task::spawn_blocking(|| Ok(build_driver_sources_overview()))
        .await
        .map_err(|e| AppError::Internal(format!("Driver sources lookup panicked: {e}")))?
}
