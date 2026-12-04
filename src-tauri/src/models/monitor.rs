use serde::{Deserialize, Serialize};
use specta::Type;

use crate::models::optimizer::ProcessEntry;

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct LiveSystemSnapshot {
    pub cpu_percent: f32,
    pub ram_percent: f32,
    #[specta(type = f64)]
    pub ram_used_bytes: u64,
    #[specta(type = f64)]
    pub ram_total_bytes: u64,
    pub disk_percent: f32,
    #[specta(type = f64)]
    pub disk_read_bytes_per_sec: u64,
    #[specta(type = f64)]
    pub disk_write_bytes_per_sec: u64,
    #[specta(type = f64)]
    pub network_rx_bytes_per_sec: u64,
    #[specta(type = f64)]
    pub network_tx_bytes_per_sec: u64,
    pub cpu_temp_celsius: Option<f32>,
    pub gpu_name: Option<String>,
    pub gpu_temp_celsius: Option<f32>,
    pub gpu_usage_percent: Option<f32>,
    pub top_processes: Vec<ProcessEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct NetworkProcessStat {
    pub pid: u32,
    pub name: String,
    #[specta(type = f64)]
    pub rx_bytes_per_sec: u64,
    #[specta(type = f64)]
    pub tx_bytes_per_sec: u64,
    pub active_connections: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct SmartDriveHealth {
    pub drive: String,
    pub model: String,
    pub media_type: String,
    pub health_status: String,
    pub temperature_celsius: Option<f32>,
    pub trim_enabled: bool,
    pub last_optimized: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct PowerPlanEntry {
    pub guid: String,
    pub name: String,
    pub is_active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct GamingModeStatus {
    pub enabled: bool,
    pub paused_processes: Vec<String>,
    pub previous_power_plan_guid: Option<String>,
    pub active_power_plan_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct CleaningHistoryEntry {
    pub id: String,
    #[specta(type = f64)]
    pub timestamp_unix: u64,
    pub action_kind: String,
    pub items_cleaned: u32,
    #[specta(type = f64)]
    pub bytes_freed: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct UsageStatsSummary {
    #[specta(type = f64)]
    pub total_bytes_freed: u64,
    pub total_items_cleaned: u32,
    pub total_sessions: u32,
    pub history: Vec<CleaningHistoryEntry>,
}
