use serde::{Deserialize, Serialize};
use specta::Type;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum StartupImpact {
    Low,
    Medium,
    High,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum StartupSource {
    RegistryRun,
    StartupFolder,
    ScheduledTask,
    Service,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct StartupEntry {
    pub id: String,
    pub name: String,
    pub publisher: String,
    pub command: String,
    pub source: StartupSource,
    pub impact: StartupImpact,
    pub impact_seconds: u32,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct StartupOverview {
    pub items: Vec<StartupEntry>,
    pub current_boot_seconds: u32,
    pub optimized_boot_seconds: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ProcessEntry {
    pub pid: u32,
    pub name: String,
    pub cpu_percent: f64,
    #[specta(type = f64)]
    pub memory_bytes: u64,
    pub status: String,
    pub is_protected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ProcessOverview {
    pub total_processes: u32,
    pub ram_usage_percent: u32,
    #[specta(type = f64)]
    pub reclaimable_ram_bytes: u64,
    pub processes: Vec<ProcessEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct RamOptimizeResult {
    #[specta(type = f64)]
    pub freed_bytes: u64,
    pub trimmed_processes: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct InstalledApp {
    pub id: String,
    pub name: String,
    pub publisher: String,
    pub version: String,
    pub install_date: String,
    #[specta(type = f64)]
    pub size_bytes: u64,
    pub uninstall_string: String,
    pub quiet_uninstall_string: String,
    pub install_location: String,
    pub display_icon: String,
    pub install_source: String,
    pub registry_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct AppLeftoverSummary {
    pub registry_keys: u32,
    pub appdata_files: u32,
    pub scheduled_tasks: u32,
    pub paths: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct OutdatedApp {
    pub id: String,
    pub name: String,
    pub current_version: String,
    pub available_version: String,
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct SystemServiceEntry {
    pub name: String,
    pub display_name: String,
    pub status: String,
    pub start_mode: String,
    pub is_protected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ScheduledTaskEntry {
    pub name: String,
    pub path: String,
    pub state: String,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ContextMenuEntry {
    pub id: String,
    pub name: String,
    pub scope: String,
    pub registry_path: String,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct BatchUpgradeItem {
    pub id: String,
    pub success: bool,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct AppIconRequest {
    pub id: String,
    pub display_icon: String,
    pub install_location: String,
    pub uninstall_string: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct AppIconEntry {
    pub id: String,
    pub data_url: String,
}
