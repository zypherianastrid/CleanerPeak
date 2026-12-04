use serde::{Deserialize, Serialize};
use specta::Type;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum ScheduleCadence {
    Daily,
    Weekly,
    Manual,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct SchedulerConfig {
    pub enabled: bool,
    pub cadence: ScheduleCadence,
    pub day_of_week: String,
    pub hour: u32,
    pub minute: u32,
    pub notify_after_clean: bool,
    #[serde(default)]
    pub idle_only: bool,
    #[serde(default = "default_idle_minutes")]
    pub idle_minutes: u32,
    #[specta(type = Option<f64>)]
    pub last_run_unix: Option<u64>,
    pub next_run_summary: String,
}

fn default_idle_minutes() -> u32 {
    10
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum ExportFormat {
    Json,
    Csv,
    Markdown,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ExportReportResult {
    pub path: String,
    pub format: ExportFormat,
    pub record_count: u32,
    pub preview_content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct PrivacyTweakItem {
    pub id: String,
    pub title: String,
    pub description: String,
    pub enabled: bool,
    pub reversible: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ElevationStatus {
    pub is_admin: bool,
    pub platform: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub latest_version: String,
    pub update_available: bool,
    pub channel: String,
    pub notes: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct SettingsProfilePayload {
    pub schema_version: u32,
    pub settings_json: String,
    pub scheduler: SchedulerConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ProfileExportResult {
    pub path: String,
    pub json_content: String,
}
