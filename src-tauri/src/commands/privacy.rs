use crate::error::AppError;
use crate::models::privacy::{
    BrowserId, CleanPrivacyReport, CleanPrivacyRequest, PrivacyScanResult, RunningBrowserInfo,
};
use crate::modules::privacy::{
    clean_privacy_sync, close_running_browsers_sync, detect_running_browsers_sync, scan_privacy_sync,
};

#[tauri::command]
#[specta::specta]
pub async fn scan_privacy(
    cookie_whitelist: Vec<String>,
    exclusions: Vec<String>,
) -> Result<PrivacyScanResult, AppError> {
    tokio::task::spawn_blocking(move || scan_privacy_sync(&cookie_whitelist, &exclusions))
        .await
        .map_err(|e| AppError::Internal(format!("Privacy scan panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn clean_privacy(
    request: CleanPrivacyRequest,
    exclusions: Vec<String>,
) -> Result<CleanPrivacyReport, AppError> {
    tokio::task::spawn_blocking(move || {
        let report = clean_privacy_sync(&request, &exclusions)?;
        // [OPTIMASI-#9] Record real privacy cleaning runs into HistoryStore
        if !request.dry_run && (report.reclaimed_bytes > 0 || report.cleared_traces > 0) {
            if let Ok(history) = crate::modules::monitor::HistoryStore::default_app_store() {
                let _ = history.record_event(
                    "Privacy Cleaner",
                    report.cleared_traces,
                    report.reclaimed_bytes,
                );
            }
        }
        Ok(report)
    })
    .await
    .map_err(|e| AppError::Internal(format!("Privacy clean panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn detect_running_browsers() -> Result<Vec<RunningBrowserInfo>, AppError> {
    tokio::task::spawn_blocking(detect_running_browsers_sync)
        .await
        .map_err(|e| AppError::Internal(format!("Browser detect panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn close_running_browsers(browser_ids: Vec<BrowserId>) -> Result<u32, AppError> {
    tokio::task::spawn_blocking(move || close_running_browsers_sync(&browser_ids))
        .await
        .map_err(|e| AppError::Internal(format!("Browser close panicked: {e}")))?
}
