use serde::{Deserialize, Serialize};
use specta::Type;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum RegistrySeverity {
    Low,
    Medium,
    High,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum RegistryCategory {
    SharedDll,
    FileExtension,
    UninstallEntry,
    StartupReference,
    AppPath,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct RegistryIssue {
    pub id: String,
    pub title: String,
    pub category: RegistryCategory,
    pub severity: RegistrySeverity,
    pub hive: String,
    pub key_path: String,
    pub value_name: Option<String>,
    pub value_data: String,
    pub display_path: String,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct RegistryScanResult {
    pub issue_count: u32,
    pub issues: Vec<RegistryIssue>,
    pub backup_ready: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct RegistryBackupSummary {
    pub backup_id: String,
    #[specta(type = f64)]
    pub created_unix: u64,
    pub entry_count: u32,
    pub reg_file_path: String,
    pub restored: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct FixRegistryReport {
    pub backup_id: Option<String>,
    pub dry_run: bool,
    pub fixed_count: u32,
    pub failed_count: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct RestoreRegistryReport {
    pub backup_id: String,
    pub restored_count: u32,
    pub failed_count: u32,
}
