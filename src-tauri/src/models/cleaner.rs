use serde::{Deserialize, Serialize};
use specta::Type;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum RiskLevel {
    Safe,
    Moderate,
    Caution,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum CleanerScope {
    SystemJunk,
    BrowserPrivacy,
    AppCache,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct CleanerTargetRule {
    pub path: String,
    #[serde(default)]
    pub extensions: Vec<String>,
    #[serde(default)]
    pub globs: Vec<String>,
    #[serde(default)]
    pub min_age_days: Option<u32>,
    #[serde(default)]
    pub max_depth: Option<u32>,
    #[serde(default)]
    pub recursive: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct CleanerDefinition {
    pub id: String,
    pub name: String,
    pub description: String,
    pub scope: CleanerScope,
    pub risk: RiskLevel,
    #[serde(default)]
    pub platforms: Vec<String>,
    #[serde(default = "default_true")]
    pub enabled_by_default: bool,
    pub targets: Vec<CleanerTargetRule>,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ScannedFileItem {
    pub path: String,
    #[specta(type = f64)]
    pub size_bytes: u64,
    #[specta(type = f64)]
    pub modified_unix: u64,
    pub category_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct CategoryScanSummary {
    pub category_id: String,
    pub name: String,
    pub description: String,
    pub scope: CleanerScope,
    pub risk: RiskLevel,
    #[specta(type = f64)]
    pub file_count: u64,
    #[specta(type = f64)]
    pub total_bytes: u64,
    pub sample_paths: Vec<String>,
    pub files: Vec<ScannedFileItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ScanResult {
    pub scan_id: String,
    #[specta(type = f64)]
    pub duration_ms: u64,
    #[specta(type = f64)]
    pub total_files: u64,
    #[specta(type = f64)]
    pub total_bytes: u64,
    #[specta(type = f64)]
    pub skipped_protected: u64,
    pub cancelled: bool,
    pub categories: Vec<CategoryScanSummary>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum CleanMode {
    Quarantine,
    RecycleBin,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct CleanRequest {
    pub files: Vec<ScannedFileItem>,
    pub mode: CleanMode,
    pub dry_run: bool,
    pub retention_days: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct CleanFileOutcome {
    pub path: String,
    #[specta(type = f64)]
    pub size_bytes: u64,
    pub status: String,
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct CleanReport {
    pub batch_id: Option<String>,
    pub dry_run: bool,
    pub mode: CleanMode,
    #[specta(type = f64)]
    pub processed_count: u64,
    #[specta(type = f64)]
    pub skipped_count: u64,
    #[specta(type = f64)]
    pub failed_count: u64,
    #[specta(type = f64)]
    pub reclaimed_bytes: u64,
    pub outcomes: Vec<CleanFileOutcome>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct QuarantineBatch {
    pub batch_id: String,
    #[specta(type = f64)]
    pub created_unix: u64,
    #[specta(type = f64)]
    pub expires_unix: u64,
    #[specta(type = f64)]
    pub item_count: u64,
    #[specta(type = f64)]
    pub total_bytes: u64,
    pub restored: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct QuarantineEntry {
    pub id: String,
    pub batch_id: String,
    pub original_path: String,
    pub vault_path: String,
    #[specta(type = f64)]
    pub size_bytes: u64,
    pub category_id: String,
    #[specta(type = f64)]
    pub quarantined_unix: u64,
    #[specta(type = f64)]
    pub expires_unix: u64,
    pub restored: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct RestoreReport {
    pub batch_id: String,
    #[specta(type = f64)]
    pub restored_count: u64,
    #[specta(type = f64)]
    pub failed_count: u64,
    #[specta(type = f64)]
    pub restored_bytes: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum TaskPhase {
    Running,
    Paused,
    Completed,
    Cancelled,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type, tauri_specta::Event)]
pub struct ScanProgressEvent {
    pub scan_id: String,
    pub phase: TaskPhase,
    pub current_category: String,
    pub current_path: String,
    #[specta(type = f64)]
    pub files_found: u64,
    #[specta(type = f64)]
    pub bytes_found: u64,
    pub progress_percent: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type, tauri_specta::Event)]
pub struct CleanProgressEvent {
    pub batch_id: String,
    pub phase: TaskPhase,
    pub dry_run: bool,
    pub current_path: String,
    #[specta(type = f64)]
    pub processed_files: u64,
    #[specta(type = f64)]
    pub total_files: u64,
    #[specta(type = f64)]
    pub reclaimed_bytes: u64,
    pub progress_percent: f64,
}
