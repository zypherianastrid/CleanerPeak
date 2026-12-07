use tauri::{AppHandle, Manager};
use tauri_specta::Event;

use crate::error::AppError;
use crate::models::disk::{
    CommonFolderPreset, DiskAnalysisResult, DiskOptimizeReport, DriveInfo,
    DuplicateScanProgressEvent, DuplicateScanResult, EmptyOrBrokenItem, FolderSizeReport,
    LargeOldFileItem, OperationProgressEvent, ShredMethod, ShredReport, WipeFreeSpaceReport,
};
use crate::modules::disk_analyzer::{
    analyze_disk_with_progress, delete_empty_folders_with_progress,
    find_empty_and_broken_with_progress, find_large_and_old_files_with_progress,
    get_common_folder_presets_sync, inspect_folder_size_with_progress, list_drives_sync,
    move_items_to_trash_with_progress, open_path_in_explorer_sync,
    permanent_delete_items_with_progress, scan_disk_optimize_with_progress, DiskScanCacheState,
};
use crate::modules::duplicates::scan_duplicates_sync;
use crate::modules::shredder::{shred_files_with_progress, wipe_free_space_sync};

fn emit_op_progress(
    app: &AppHandle,
    operation: &str,
    phase: &str,
    current_path: &str,
    processed: u64,
    total: u64,
    bytes_processed: u64,
    progress_percent: f64,
) {
    let _ = OperationProgressEvent {
        operation: operation.to_string(),
        phase: phase.to_string(),
        current_path: current_path.to_string(),
        processed,
        total,
        bytes_processed,
        progress_percent,
    }
    .emit(app);
}

#[tauri::command]
#[specta::specta]
pub async fn list_drives() -> Vec<DriveInfo> {
    list_drives_sync()
}

#[tauri::command]
#[specta::specta]
pub async fn scan_disk_optimize(
    app: AppHandle,
    root_path: String,
    force_rescan: bool,
) -> Result<DiskOptimizeReport, AppError> {
    tokio::task::spawn_blocking(move || {
        let cache_state = app.state::<DiskScanCacheState>();
        emit_op_progress(&app, "disk_analyze", "running", &root_path, 0, 0, 0, 0.0);
        let res = scan_disk_optimize_with_progress(
            cache_state.inner(),
            &root_path,
            force_rescan,
            |path, files, bytes| {
                emit_op_progress(&app, "disk_analyze", "running", path, files, 0, bytes, 0.0);
            },
        );
        emit_op_progress(&app, "disk_analyze", "completed", &root_path, 0, 0, 0, 100.0);
        res
    })
    .await
    .map_err(|e| AppError::Internal(format!("Disk optimize scan panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn analyze_disk(
    app: AppHandle,
    root_path: String,
    max_depth: u32,
) -> Result<DiskAnalysisResult, AppError> {
    tokio::task::spawn_blocking(move || {
        emit_op_progress(&app, "disk_analyze", "running", &root_path, 0, 0, 0, 0.0);
        let res = analyze_disk_with_progress(&root_path, max_depth, |path, files, bytes| {
            emit_op_progress(&app, "disk_analyze", "running", path, files, 0, bytes, 0.0);
        });
        emit_op_progress(&app, "disk_analyze", "completed", &root_path, 0, 0, 0, 100.0);
        res
    })
    .await
    .map_err(|e| AppError::Internal(format!("Disk analysis panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn find_large_and_old_files(
    app: AppHandle,
    root_path: String,
    min_size_mb: u32,
    min_age_days: u32,
    exclusions: Vec<String>,
) -> Result<Vec<LargeOldFileItem>, AppError> {
    tokio::task::spawn_blocking(move || {
        emit_op_progress(&app, "disk_large_old", "running", &root_path, 0, 0, 0, 0.0);
        let res = find_large_and_old_files_with_progress(
            &root_path,
            u64::from(min_size_mb),
            min_age_days,
            &exclusions,
            |path, files, bytes| {
                emit_op_progress(&app, "disk_large_old", "running", path, files, 0, bytes, 0.0);
            },
        );
        emit_op_progress(&app, "disk_large_old", "completed", &root_path, 0, 0, 0, 100.0);
        res
    })
    .await
    .map_err(|e| AppError::Internal(format!("Large file scan panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn find_empty_and_broken(
    app: AppHandle,
    root_path: String,
    exclusions: Vec<String>,
) -> Result<Vec<EmptyOrBrokenItem>, AppError> {
    tokio::task::spawn_blocking(move || {
        emit_op_progress(&app, "disk_empty", "running", &root_path, 0, 0, 0, 0.0);
        let res = find_empty_and_broken_with_progress(
            &root_path,
            &exclusions,
            |path, scanned, bytes| {
                emit_op_progress(&app, "disk_empty", "running", path, scanned, 0, bytes, 0.0);
            },
        );
        emit_op_progress(&app, "disk_empty", "completed", &root_path, 0, 0, 0, 100.0);
        res
    })
    .await
    .map_err(|e| AppError::Internal(format!("Empty folder scan panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn delete_empty_or_broken(
    app: AppHandle,
    paths: Vec<String>,
    exclusions: Vec<String>,
) -> Result<u32, AppError> {
    tokio::task::spawn_blocking(move || {
        let total = paths.len() as u64;
        emit_op_progress(&app, "disk_delete_empty", "running", "", 0, total, 0, 0.0);
        let res = delete_empty_folders_with_progress(&paths, &exclusions, |path, done| {
            let pct = if total > 0 {
                (f64::from(done) / total as f64) * 100.0
            } else {
                100.0
            };
            emit_op_progress(
                &app,
                "disk_delete_empty",
                "running",
                path,
                u64::from(done),
                total,
                0,
                pct,
            );
        });
        emit_op_progress(&app, "disk_delete_empty", "completed", "", total, total, 0, 100.0);
        res
    })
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
    app: AppHandle,
    paths: Vec<String>,
    method: ShredMethod,
    exclusions: Vec<String>,
) -> Result<ShredReport, AppError> {
    tokio::task::spawn_blocking(move || {
        let total = paths.len() as u64;
        emit_op_progress(&app, "shred", "running", paths.first().map(String::as_str).unwrap_or(""), 0, total, 0, 0.0);
        let res = shred_files_with_progress(&paths, method, &exclusions, |path, done, bytes| {
            let pct = if total > 0 {
                (f64::from(done) / total as f64) * 100.0
            } else {
                100.0
            };
            emit_op_progress(&app, "shred", "running", path, u64::from(done), total, bytes, pct);
        });
        emit_op_progress(&app, "shred", "completed", "", total, total, 0, 100.0);
        res
    })
    .await
    .map_err(|e| AppError::Internal(format!("Shredder panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn wipe_free_space(
    app: AppHandle,
    drive_root: String,
    max_bytes_mb: u32,
    method: ShredMethod,
    dry_run: bool,
) -> Result<WipeFreeSpaceReport, AppError> {
    tokio::task::spawn_blocking(move || {
        let total = u64::from(max_bytes_mb) * 1024 * 1024;
        emit_op_progress(&app, "wipe", "running", &drive_root, 0, total, 0, 15.0);
        let res = wipe_free_space_sync(&drive_root, u64::from(max_bytes_mb), method, dry_run);
        emit_op_progress(&app, "wipe", "completed", &drive_root, total, total, total, 100.0);
        res
    })
    .await
    .map_err(|e| AppError::Internal(format!("Free space wiper panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn inspect_folder_size(
    app: AppHandle,
    root_path: String,
    exclusions: Vec<String>,
) -> Result<FolderSizeReport, AppError> {
    tokio::task::spawn_blocking(move || {
        emit_op_progress(&app, "folder_size", "running", &root_path, 0, 0, 0, 0.0);
        let res = inspect_folder_size_with_progress(&root_path, &exclusions, |path, files, bytes| {
            emit_op_progress(&app, "folder_size", "running", path, files, 0, bytes, 0.0);
        });
        emit_op_progress(&app, "folder_size", "completed", &root_path, 0, 0, 0, 100.0);
        res
    })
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
    app: AppHandle,
    paths: Vec<String>,
    exclusions: Vec<String>,
) -> Result<u32, AppError> {
    tokio::task::spawn_blocking(move || {
        let total = paths.len() as u64;
        emit_op_progress(
            &app,
            "trash",
            "running",
            paths.first().map(String::as_str).unwrap_or(""),
            0,
            total,
            0,
            10.0,
        );
        let res = move_items_to_trash_with_progress(&paths, &exclusions, |path, done| {
            let pct = if total > 0 {
                (f64::from(done) / total as f64) * 100.0
            } else {
                100.0
            };
            emit_op_progress(&app, "trash", "running", path, u64::from(done), total, 0, pct);
        });
        emit_op_progress(&app, "trash", "completed", "", total, total, 0, 100.0);
        res
    })
    .await
    .map_err(|e| AppError::Internal(format!("Trash move panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn permanent_delete_items(
    app: AppHandle,
    paths: Vec<String>,
    exclusions: Vec<String>,
) -> Result<u32, AppError> {
    tokio::task::spawn_blocking(move || {
        let total = paths.len() as u64;
        emit_op_progress(
            &app,
            "permanent_delete",
            "running",
            paths.first().map(String::as_str).unwrap_or(""),
            0,
            total,
            0,
            10.0,
        );
        let res = permanent_delete_items_with_progress(&paths, &exclusions, |path, done| {
            let pct = if total > 0 {
                (f64::from(done) / total as f64) * 100.0
            } else {
                100.0
            };
            emit_op_progress(
                &app,
                "permanent_delete",
                "running",
                path,
                u64::from(done),
                total,
                0,
                pct,
            );
        });
        emit_op_progress(&app, "permanent_delete", "completed", "", total, total, 0, 100.0);
        res
    })
    .await
    .map_err(|e| AppError::Internal(format!("Permanent delete panicked: {e}")))?
}
