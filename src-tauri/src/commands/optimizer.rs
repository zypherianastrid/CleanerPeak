use crate::error::AppError;
use crate::models::optimizer::{
    AppIconEntry, AppIconRequest, AppLeftoverSummary, BatchUpgradeItem, ContextMenuEntry,
    InstalledApp, OutdatedApp, ProcessOverview, RamOptimizeResult, ScheduledTaskEntry,
    StartupOverview, SystemServiceEntry,
};
use crate::modules::optimizer::{
    check_software_updates_sync, clean_leftover_paths_sync, list_context_menu_items_sync,
    list_installed_apps_sync, list_processes_sync, list_scheduled_tasks_sync, list_services_sync,
    list_startup_entries_sync, optimize_ram_sync, resolve_app_icons_sync,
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
