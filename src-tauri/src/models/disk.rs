use serde::{Deserialize, Serialize};
use specta::Type;

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct DriveInfo {
    pub name: String,
    pub mount_point: String,
    pub file_system: String,
    #[specta(type = f64)]
    pub total_bytes: u64,
    #[specta(type = f64)]
    pub available_bytes: u64,
    #[specta(type = f64)]
    pub used_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct DiskTreeNode {
    pub name: String,
    pub path: String,
    #[specta(type = f64)]
    pub size_bytes: u64,
    pub file_count: u32,
    pub children: Vec<DiskTreeNode>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct LargestFolderEntry {
    pub name: String,
    pub path: String,
    #[specta(type = f64)]
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct DiskAnalysisResult {
    pub root_path: String,
    #[specta(type = f64)]
    pub total_scanned_bytes: u64,
    pub tree: DiskTreeNode,
    pub largest_folders: Vec<LargestFolderEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct LargeOldFileItem {
    pub path: String,
    pub name: String,
    #[specta(type = f64)]
    pub size_bytes: u64,
    #[specta(type = f64)]
    pub modified_unix: u64,
    pub age_days: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum EmptyBrokenKind {
    EmptyFolder,
    BrokenShortcut,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct EmptyOrBrokenItem {
    pub path: String,
    pub kind: EmptyBrokenKind,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct DuplicateCopy {
    pub path: String,
    #[specta(type = f64)]
    pub modified_unix: u64,
    pub keep_recommended: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct DuplicateGroup {
    pub hash: String,
    pub file_name: String,
    #[specta(type = f64)]
    pub size_bytes: u64,
    #[specta(type = f64)]
    pub reclaimable_bytes: u64,
    pub copies: Vec<DuplicateCopy>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct DuplicateScanResult {
    pub total_duplicate_files: u32,
    #[specta(type = f64)]
    pub reclaimable_bytes: u64,
    pub groups: Vec<DuplicateGroup>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum DuplicateStage {
    SizeGroup,
    PartialHash,
    FullHash,
    Completed,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type, tauri_specta::Event)]
pub struct DuplicateScanProgressEvent {
    pub stage: DuplicateStage,
    pub candidates: u32,
    pub groups_found: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum ShredMethod {
    ZeroPass,
    RandomPass,
    Dod3Pass,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ShredReport {
    pub shredded_count: u32,
    pub skipped_protected: u32,
    pub failed_count: u32,
    #[specta(type = f64)]
    pub shredded_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct WipeFreeSpaceReport {
    pub drive_root: String,
    pub method: ShredMethod,
    #[specta(type = f64)]
    pub wiped_bytes: u64,
    pub dry_run: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct FolderSizeItem {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    #[specta(type = f64)]
    pub size_bytes: u64,
    pub percentage: f64,
    pub file_count: u32,
    pub folder_count: u32,
    #[specta(type = f64)]
    pub modified_unix: u64,
    pub extension: String,
    pub category: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct FileTypeBreakdown {
    pub category: String,
    #[specta(type = f64)]
    pub size_bytes: u64,
    pub file_count: u32,
    pub percentage: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct FolderSizeReport {
    pub root_path: String,
    pub parent_path: Option<String>,
    #[specta(type = f64)]
    pub total_size_bytes: u64,
    pub total_files: u32,
    pub total_folders: u32,
    #[specta(type = f64)]
    pub scan_ms: u64,
    pub truncated: bool,
    pub is_protected: bool,
    pub items: Vec<FolderSizeItem>,
    pub breakdown: Vec<FileTypeBreakdown>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct CommonFolderPreset {
    pub id: String,
    pub label: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type, tauri_specta::Event)]
pub struct OperationProgressEvent {
    pub operation: String,
    pub phase: String,
    pub current_path: String,
    #[specta(type = f64)]
    pub processed: u64,
    #[specta(type = f64)]
    pub total: u64,
    #[specta(type = f64)]
    pub bytes_processed: u64,
    pub progress_percent: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct DiskOptimizeReport {
    pub analysis: DiskAnalysisResult,
    pub folder: FolderSizeReport,
    pub from_cache: bool,
}
