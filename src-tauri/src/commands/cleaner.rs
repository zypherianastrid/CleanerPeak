use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use tauri::{AppHandle, State};
use tauri_specta::Event;

use crate::error::AppError;
use crate::models::cleaner::{
    CleanProgressEvent, CleanReport, CleanRequest, CleanerDefinition, QuarantineBatch,
    RestoreReport, ScanResult,
};
use crate::modules::cleaner_defs::load_all_definitions;
use crate::modules::quarantine::QuarantineStore;
use crate::modules::scanner::{run_parallel_scan, TaskControl};

#[derive(Default)]
pub struct ScanManagerState {
    active_scans: Arc<Mutex<HashMap<String, TaskControl>>>,
}

impl ScanManagerState {
    fn register(&self, scan_id: &str) -> TaskControl {
        let control = TaskControl::new();
        if let Ok(mut map) = self.active_scans.lock() {
            map.insert(scan_id.to_string(), control.clone());
        }
        control
    }

    fn get(&self, scan_id: &str) -> Option<TaskControl> {
        self.active_scans
            .lock()
            .ok()
            .and_then(|map| map.get(scan_id).cloned())
    }

    fn unregister(&self, scan_id: &str) {
        if let Ok(mut map) = self.active_scans.lock() {
            map.remove(scan_id);
        }
    }
}

fn custom_cleaners_dir() -> Option<PathBuf> {
    dirs::config_dir().map(|dir| dir.join("CleanerPeak").join("cleaners"))
}

#[tauri::command]
#[specta::specta]
pub fn list_cleaner_definitions() -> Result<Vec<CleanerDefinition>, AppError> {
    load_all_definitions(custom_cleaners_dir().as_deref())
}

#[tauri::command]
#[specta::specta]
pub async fn start_scan(
    app: AppHandle,
    state: State<'_, ScanManagerState>,
    category_ids: Option<Vec<String>>,
    exclusions: Vec<String>,
) -> Result<ScanResult, AppError> {
    let scan_id = uuid::Uuid::new_v4().to_string();
    let mut defs = load_all_definitions(custom_cleaners_dir().as_deref())?;

    if let Some(ids) = category_ids {
        if !ids.is_empty() {
            defs.retain(|d| ids.iter().any(|id| id == &d.id));
        }
    }

    let control = state.register(&scan_id);
    let active_map = Arc::clone(&state.active_scans);
    let scan_id_for_task = scan_id.clone();

    let result = tokio::task::spawn_blocking(move || {
        run_parallel_scan(scan_id_for_task, &defs, &exclusions, &control, |event| {
            let _ = event.emit(&app);
        })
    })
    .await
    .map_err(|e| AppError::Internal(format!("Scan task panicked: {e}")))?;

    if let Ok(mut map) = active_map.lock() {
        map.remove(&scan_id);
    }

    result
}

#[tauri::command]
#[specta::specta]
pub fn pause_scan(state: State<'_, ScanManagerState>, scan_id: String) -> Result<bool, AppError> {
    let Some(control) = state.get(&scan_id) else {
        return Ok(false);
    };
    control.pause();
    tracing::info!(scan_id = %scan_id, "Scan paused");
    Ok(true)
}

#[tauri::command]
#[specta::specta]
pub fn resume_scan(state: State<'_, ScanManagerState>, scan_id: String) -> Result<bool, AppError> {
    let Some(control) = state.get(&scan_id) else {
        return Ok(false);
    };
    control.resume();
    tracing::info!(scan_id = %scan_id, "Scan resumed");
    Ok(true)
}

#[tauri::command]
#[specta::specta]
pub fn cancel_scan(state: State<'_, ScanManagerState>, scan_id: String) -> Result<bool, AppError> {
    let Some(control) = state.get(&scan_id) else {
        return Ok(false);
    };
    control.cancel();
    state.unregister(&scan_id);
    tracing::info!(scan_id = %scan_id, "Scan cancelled");
    Ok(true)
}

#[tauri::command]
#[specta::specta]
pub async fn execute_clean(
    app: AppHandle,
    request: CleanRequest,
    exclusions: Vec<String>,
) -> Result<CleanReport, AppError> {
    tokio::task::spawn_blocking(move || {
        let store = QuarantineStore::default_app_store()?;
        let report = store.execute_clean(&request, &exclusions, |event: CleanProgressEvent| {
            let _ = event.emit(&app);
        })?;
        if !request.dry_run && report.processed_count > 0 {
            if let Ok(history) = crate::modules::monitor::HistoryStore::default_app_store() {
                let _ = history.record_event(
                    "Junk Cleaner",
                    u32::try_from(report.processed_count).unwrap_or(u32::MAX),
                    report.reclaimed_bytes,
                );
            }
        }
        Ok(report)
    })
    .await
    .map_err(|e| AppError::Internal(format!("Clean task panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub fn list_quarantine_batches() -> Result<Vec<QuarantineBatch>, AppError> {
    let store = QuarantineStore::default_app_store()?;
    store.list_batches()
}

#[tauri::command]
#[specta::specta]
pub fn restore_quarantine_batch(batch_id: String) -> Result<RestoreReport, AppError> {
    let store = QuarantineStore::default_app_store()?;
    store.restore_batch(&batch_id)
}

#[tauri::command]
#[specta::specta]
pub fn purge_expired_quarantine() -> Result<u32, AppError> {
    let store = QuarantineStore::default_app_store()?;
    let count = store.purge_expired(None)?;
    Ok(u32::try_from(count).unwrap_or(u32::MAX))
}

#[tauri::command]
#[specta::specta]
pub fn is_path_protected(path: String, exclusions: Vec<String>) -> bool {
    let guard = crate::modules::safety::SafetyGuard::new(&exclusions);
    guard.is_protected(std::path::Path::new(&path))
}
