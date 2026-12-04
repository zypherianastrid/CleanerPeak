use tauri::State;

use crate::error::AppError;
use crate::models::monitor::{
    GamingModeStatus, LiveSystemSnapshot, NetworkProcessStat, PowerPlanEntry, SmartDriveHealth,
    UsageStatsSummary,
};
use crate::modules::monitor::{
    get_gaming_mode_status_sync, list_network_processes_sync, list_power_plans_sync,
    list_smart_drives_sync, set_power_plan_sync, toggle_gaming_mode_sync, GamingModeState,
    HistoryStore, MonitorState,
};

#[tauri::command]
#[specta::specta]
pub async fn get_live_system_snapshot(
    state: State<'_, MonitorState>,
) -> Result<LiveSystemSnapshot, AppError> {
    state.snapshot()
}

#[tauri::command]
#[specta::specta]
pub async fn list_network_processes(
    state: State<'_, MonitorState>,
) -> Result<Vec<NetworkProcessStat>, AppError> {
    list_network_processes_sync(&state)
}

#[tauri::command]
#[specta::specta]
pub async fn list_smart_drives() -> Result<Vec<SmartDriveHealth>, AppError> {
    tokio::task::spawn_blocking(list_smart_drives_sync)
        .await
        .map_err(|e| AppError::Internal(format!("SMART drive query panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn list_power_plans() -> Result<Vec<PowerPlanEntry>, AppError> {
    tokio::task::spawn_blocking(list_power_plans_sync)
        .await
        .map_err(|e| AppError::Internal(format!("Power plan query panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn set_power_plan(guid: String) -> Result<Vec<PowerPlanEntry>, AppError> {
    tokio::task::spawn_blocking(move || set_power_plan_sync(&guid))
        .await
        .map_err(|e| AppError::Internal(format!("Power plan switch panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn get_gaming_mode_status(
    state: State<'_, GamingModeState>,
) -> Result<GamingModeStatus, AppError> {
    get_gaming_mode_status_sync(&state)
}

#[tauri::command]
#[specta::specta]
pub async fn toggle_gaming_mode(
    state: State<'_, GamingModeState>,
    enable: bool,
) -> Result<GamingModeStatus, AppError> {
    toggle_gaming_mode_sync(&state, enable)
}

#[tauri::command]
#[specta::specta]
pub async fn get_usage_history() -> Result<UsageStatsSummary, AppError> {
    tokio::task::spawn_blocking(|| HistoryStore::default_app_store()?.get_summary())
        .await
        .map_err(|e| AppError::Internal(format!("History DB query panicked: {e}")))?
}

#[tauri::command]
#[specta::specta]
pub async fn record_cleaning_event(
    action_kind: String,
    items_cleaned: u32,
    bytes_freed: f64,
) -> Result<UsageStatsSummary, AppError> {
    let bytes = bytes_freed.max(0.0).round() as u64;
    tokio::task::spawn_blocking(move || {
        let store = HistoryStore::default_app_store()?;
        store.record_event(&action_kind, items_cleaned, bytes)?;
        store.get_summary()
    })
    .await
    .map_err(|e| AppError::Internal(format!("History DB record panicked: {e}")))?
}
