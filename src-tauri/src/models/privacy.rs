use serde::{Deserialize, Serialize};
use specta::Type;

use crate::models::cleaner::{CategoryScanSummary, ScannedFileItem};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum BrowserId {
    Chrome,
    Edge,
    Firefox,
    Brave,
    Opera,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct BrowserScanSummary {
    pub id: BrowserId,
    pub name: String,
    pub detected: bool,
    pub profile_count: u32,
    #[specta(type = f64)]
    pub cache_bytes: u64,
    pub cookies_count: u32,
    pub history_count: u32,
    pub sessions_count: u32,
    pub autofill_count: u32,
    pub cache_files: Vec<ScannedFileItem>,
    pub trace_files: Vec<ScannedFileItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct PrivacyScanResult {
    pub browsers_detected: u32,
    pub total_traces: u32,
    #[specta(type = f64)]
    pub total_cache_bytes: u64,
    pub browsers: Vec<BrowserScanSummary>,
    pub app_caches: Vec<CategoryScanSummary>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct CleanPrivacyRequest {
    pub browser_ids: Vec<BrowserId>,
    pub clean_cache: bool,
    pub clean_cookies: bool,
    pub clean_history: bool,
    pub clean_sessions: bool,
    pub clean_autofill: bool,
    pub cookie_whitelist: Vec<String>,
    pub app_cache_files: Vec<ScannedFileItem>,
    pub dry_run: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct CleanPrivacyReport {
    pub dry_run: bool,
    #[specta(type = f64)]
    pub reclaimed_bytes: u64,
    pub cleared_traces: u32,
    pub preserved_whitelisted_cookies: u32,
    pub batch_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct RunningBrowserInfo {
    pub id: BrowserId,
    pub name: String,
    pub process_name: String,
    pub process_count: u32,
}
