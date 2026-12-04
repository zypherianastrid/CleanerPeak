use crate::error::AppError;
use crate::models::privacy::{CleanPrivacyReport, CleanPrivacyRequest, PrivacyScanResult};
use crate::modules::privacy::{clean_privacy_sync, scan_privacy_sync};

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
    tokio::task::spawn_blocking(move || clean_privacy_sync(&request, &exclusions))
        .await
        .map_err(|e| AppError::Internal(format!("Privacy clean panicked: {e}")))?
}
