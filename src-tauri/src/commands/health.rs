use tauri::AppHandle;
use tauri_specta::Event;

use crate::error::AppError;
use crate::models::disk::OperationProgressEvent;
use crate::models::health::{HealthCheckSummary, RecycleBinStats};
use crate::modules::health::{clear_recycle_bin, query_recycle_bin, run_health_check_sync};

#[tauri::command]
#[specta::specta]
pub async fn run_health_check(
    app: AppHandle,
    exclusions: Vec<String>,
) -> Result<HealthCheckSummary, AppError> {
    tokio::task::spawn_blocking(move || {
        let _ = OperationProgressEvent {
            operation: "health_scan".to_string(),
            phase: "running".to_string(),
            current_path: "Scanning system junk, browser traces, startup & RAM...".to_string(),
            processed: 0,
            total: 4,
            bytes_processed: 0,
            progress_percent: 25.0,
        }
        .emit(&app);
        let res = run_health_check_sync(&exclusions);
        let (files, bytes) = res
            .as_ref()
            .map(|s| (s.junk_files, s.junk_bytes))
            .unwrap_or((0, 0));
        let _ = OperationProgressEvent {
            operation: "health_scan".to_string(),
            phase: "completed".to_string(),
            current_path: String::new(),
            processed: files,
            total: files,
            bytes_processed: bytes,
            progress_percent: 100.0,
        }
        .emit(&app);
        res
    })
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
