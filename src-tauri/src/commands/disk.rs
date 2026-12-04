use tauri::AppHandle;
use tauri_specta::Event;

use crate::error::AppError;
use crate::models::disk::{
    CommonFolderPreset, DiskAnalysisResult, DriveInfo, DuplicateScanProgressEvent,
    DuplicateScanResult, EmptyOrBrokenItem, FolderSizeReport, LargeOldFileItem, ShredMethod,
    ShredReport, WipeFreeSpaceReport,
};
use crate::modules::disk_analyzer::{
    analyze_disk_sync, delete_empty_folders_sync, find_empty_and_broken_sync,
    find_large_and_old_files_sync, get_common_folder_presets_sync, inspect_folder_size_sync,
    list_drives_sync, move_items_to_trash_sync, open_path_in_explorer_sync,
};
use crate::modules::duplicates::scan_duplicates_sync;
use crate::modules::shredder::{shred_files_sync, wipe_free_space_sync};

#[tauri::command]
#[specta::specta]
pub fn list_drives() -> Vec<DriveInfo> {
    list_drives_sync()
}

#[tauri::command]
#[specta::specta]
pub async fn analyze_disk(
    root_path: String,
    max_depth: u32,
) -> Result<DiskAnalysisResult, AppError> {
    tokio::task::spawn_blocking(move || analyze_disk_sync(&root_path, max_depth))
        .await
        .map_err(|e| AppError::Internal(format!("Disk analysis panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn find_large_and_old_files(
    root_path: String,
    min_size_mb: u32,
    min_age_days: u32,
    exclusions: Vec<String>,
) -> Result<Vec<LargeOldFileItem>, AppError> {
    tokio::task::spawn_blocking(move || {
        find_large_and_old_files_sync(&root_path, u64::from(min_size_mb), min_age_days, &exclusions)
    })
    .await
    .map_err(|e| AppError::Internal(format!("Large file scan panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn find_empty_and_broken(
    root_path: String,
    exclusions: Vec<String>,
) -> Result<Vec<EmptyOrBrokenItem>, AppError> {
    tokio::task::spawn_blocking(move || find_empty_and_broken_sync(&root_path, &exclusions))
        .await
        .map_err(|e| AppError::Internal(format!("Empty folder scan panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn delete_empty_or_broken(
    paths: Vec<String>,
    exclusions: Vec<String>,
) -> Result<u32, AppError> {
    tokio::task::spawn_blocking(move || delete_empty_folders_sync(&paths, &exclusions))
        .await
        .map_err(|e| AppError::Internal(format!("Empty folder delete panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn scan_duplicates(
    app: AppHandle,
    root_path: String,
    min_size_kb: u32,
    exclusions: Vec<String>,
) -> Result<DuplicateScanResult, AppError> {
    tokio::task::spawn_blocking(move || {
        scan_duplicates_sync(
            &root_path,
            u64::from(min_size_kb) * 1024,
            &exclusions,
            |ev: DuplicateScanProgressEvent| {
                let _ = ev.emit(&app);
            },
        )
    })
    .await
    .map_err(|e| AppError::Internal(format!("Duplicate scan panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn shred_files(
    paths: Vec<String>,
    method: ShredMethod,
    exclusions: Vec<String>,
) -> Result<ShredReport, AppError> {
    tokio::task::spawn_blocking(move || shred_files_sync(&paths, method, &exclusions))
        .await
        .map_err(|e| AppError::Internal(format!("Shredder panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn wipe_free_space(
    drive_root: String,
    max_bytes_mb: u32,
    method: ShredMethod,
    dry_run: bool,
) -> Result<WipeFreeSpaceReport, AppError> {
    tokio::task::spawn_blocking(move || {
        wipe_free_space_sync(&drive_root, u64::from(max_bytes_mb), method, dry_run)
    })
    .await
    .map_err(|e| AppError::Internal(format!("Free space wiper panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn inspect_folder_size(
    root_path: String,
    exclusions: Vec<String>,
) -> Result<FolderSizeReport, AppError> {
    tokio::task::spawn_blocking(move || inspect_folder_size_sync(&root_path, &exclusions))
        .await
        .map_err(|e| AppError::Internal(format!("Folder size scan panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub fn get_common_folder_presets() -> Vec<CommonFolderPreset> {
    get_common_folder_presets_sync()
}

#[tauri::command]
#[specta::specta]
pub async fn open_path_in_explorer(path: String) -> Result<(), AppError> {
    tokio::task::spawn_blocking(move || open_path_in_explorer_sync(&path))
        .await
        .map_err(|e| AppError::Internal(format!("Explorer launch panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn move_items_to_trash(
    paths: Vec<String>,
    exclusions: Vec<String>,
) -> Result<u32, AppError> {
    tokio::task::spawn_blocking(move || move_items_to_trash_sync(&paths, &exclusions))
        .await
        .map_err(|e| AppError::Internal(format!("Trash move panicked: {e}")))?
}
