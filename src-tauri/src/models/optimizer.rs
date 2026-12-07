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

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct BulkUninstallTarget {
    pub id: String,
    pub name: String,
    pub uninstall_string: String,
    pub quiet_uninstall_string: String,
    pub install_location: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct BulkUninstallItemResult {
    pub id: String,
    pub name: String,
    pub success: bool,
    pub message: String,
    pub leftovers_cleaned: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct BulkUninstallReport {
    pub succeeded: u32,
    pub failed: u32,
    pub leftovers_cleaned: u32,
    pub results: Vec<BulkUninstallItemResult>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct DriverEntry {
    pub id: String,
    pub device_name: String,
    pub provider: String,
    pub driver_version: String,
    pub driver_date: String,
    pub device_class: String,
    pub inf_name: String,
    pub status: String,
    pub hardware_id: String,
    pub available_version: Option<String>,
    pub available_date: Option<String>,
    #[specta(type = Option<f64>)]
    pub download_size_bytes: Option<u64>,
    pub update_source: Option<String>,
    pub update_id: Option<String>,
    pub source_priority: Option<u8>,
    pub source_url: Option<String>,
    pub vendor_portal_url: Option<String>,
    pub supported_os: Option<String>,
    pub validation_status: Option<String>,
    pub sha256: Option<String>,
    pub signature_status: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct DriverSourceDescriptor {
    pub priority: u8,
    pub name: String,
    pub category: String,
    pub usage: String,
    pub url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct DriverVendorEntry {
    pub name: String,
    pub kind: String,
    pub device_types: String,
    pub url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct DriverSourcesOverview {
    pub detected_oem: String,
    pub detected_model: String,
    pub priorities: Vec<DriverSourceDescriptor>,
    pub chip_vendors: Vec<DriverVendorEntry>,
    pub oem_vendors: Vec<DriverVendorEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct DriverUpdateTarget {
    pub id: String,
    pub device_name: String,
    pub hardware_id: String,
    pub update_source: String,
    pub update_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct DriverInstallItemResult {
    pub id: String,
    pub device_name: String,
    pub success: bool,
    pub reboot_required: bool,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct DriverInstallReport {
    pub succeeded: u32,
    pub failed: u32,
    pub reboot_required: bool,
    pub results: Vec<DriverInstallItemResult>,
}
