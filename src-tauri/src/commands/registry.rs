use crate::error::AppError;
use crate::models::registry::{
    FixRegistryReport, RegistryBackupSummary, RegistryIssue, RegistryScanResult,
    RestoreRegistryReport,
};
use crate::modules::registry::{
    fix_registry_issues_sync, list_registry_backups_sync, restore_registry_backup_sync,
    scan_registry_issues_sync,
};

#[tauri::command]
#[specta::specta]
pub async fn scan_registry() -> Result<RegistryScanResult, AppError> {
    tokio::task::spawn_blocking(scan_registry_issues_sync)
        .await
        .map_err(|e| AppError::Internal(format!("Registry scan panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn fix_registry_issues(
    issues: Vec<RegistryIssue>,
    dry_run: bool,
) -> Result<FixRegistryReport, AppError> {
    tokio::task::spawn_blocking(move || {
        let report = fix_registry_issues_sync(&issues, dry_run)?;
        // [OPTIMASI-#9] Record registry repair runs into HistoryStore
        if !dry_run && report.fixed_count > 0 {
            if let Ok(history) = crate::modules::monitor::HistoryStore::default_app_store() {
                let _ = history.record_event("Registry Cleaner", report.fixed_count, 0);
            }
        }
        Ok(report)
    })
    .await
    .map_err(|e| AppError::Internal(format!("Registry fix panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub fn list_registry_backups() -> Result<Vec<RegistryBackupSummary>, AppError> {
    list_registry_backups_sync()
}

#[tauri::command]
#[specta::specta]
pub async fn restore_registry_backup(backup_id: String) -> Result<RestoreRegistryReport, AppError> {
    tokio::task::spawn_blocking(move || restore_registry_backup_sync(&backup_id))
        .await
        .map_err(|e| AppError::Internal(format!("Registry restore panicked: {e}")))?
}
