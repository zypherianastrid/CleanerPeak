use crate::error::AppError;
use crate::models::health::{HealthCheckSummary, RecycleBinStats};
use crate::modules::health::{clear_recycle_bin, query_recycle_bin, run_health_check_sync};

#[tauri::command]
#[specta::specta]
pub async fn run_health_check(exclusions: Vec<String>) -> Result<HealthCheckSummary, AppError> {
    tokio::task::spawn_blocking(move || run_health_check_sync(&exclusions))
        .await
        .map_err(|e| AppError::Internal(format!("Health check panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub fn get_recycle_bin_stats() -> RecycleBinStats {
    query_recycle_bin()
}

#[tauri::command]
#[specta::specta]
pub async fn empty_recycle_bin() -> Result<(), AppError> {
    tokio::task::spawn_blocking(clear_recycle_bin)
        .await
        .map_err(|e| AppError::Internal(format!("Empty recycle bin panicked: {e}")))?
}
