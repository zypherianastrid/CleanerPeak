use tauri::AppHandle;

use crate::error::AppError;
use crate::models::platform::{
    ElevationStatus, ExportFormat, ExportReportResult, PrivacyTweakItem, SchedulerConfig,
    UpdateCheckResult,
};
use crate::modules::platform::{
    check_app_update_sync, export_report_sync, get_elevation_status_sync,
    list_privacy_tweaks_sync, relaunch_as_admin_sync, run_scheduled_clean_now_sync,
    set_privacy_tweak_sync, toggle_mini_widget_window, SchedulerStore,
};

#[tauri::command]
#[specta::specta]
pub fn get_scheduler_config() -> Result<SchedulerConfig, AppError> {
    SchedulerStore::default_app_store()?.load()
}

#[tauri::command]
#[specta::specta]
pub fn save_scheduler_config(config: SchedulerConfig) -> Result<SchedulerConfig, AppError> {
    SchedulerStore::default_app_store()?.save(config)
}

#[tauri::command]
#[specta::specta]
pub async fn run_scheduled_clean_now() -> Result<SchedulerConfig, AppError> {
    tokio::task::spawn_blocking(run_scheduled_clean_now_sync)
        .await
        .map_err(|e| AppError::Internal(format!("Scheduled clean panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn export_report(format: ExportFormat) -> Result<ExportReportResult, AppError> {
    tokio::task::spawn_blocking(move || export_report_sync(format, None))
        .await
        .map_err(|e| AppError::Internal(format!("Report export panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub fn list_privacy_tweaks() -> Result<Vec<PrivacyTweakItem>, AppError> {
    list_privacy_tweaks_sync()
}

#[tauri::command]
#[specta::specta]
pub fn set_privacy_tweak(id: String, enabled: bool) -> Result<Vec<PrivacyTweakItem>, AppError> {
    set_privacy_tweak_sync(&id, enabled)
}

#[tauri::command]
#[specta::specta]
pub fn get_elevation_status() -> ElevationStatus {
    get_elevation_status_sync()
}

#[tauri::command]
#[specta::specta]
pub fn relaunch_as_admin() -> Result<bool, AppError> {
    relaunch_as_admin_sync()
}

#[tauri::command]
#[specta::specta]
pub fn check_app_update() -> UpdateCheckResult {
    check_app_update_sync()
}

#[tauri::command]
#[specta::specta]
pub fn toggle_mini_widget(app: AppHandle) -> Result<bool, AppError> {
    toggle_mini_widget_window(&app)
}
