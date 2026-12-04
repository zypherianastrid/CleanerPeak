use serde::Serialize;
use specta::Type;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct AppInfo {
    pub name: String,
    pub version: String,
    pub platform: String,
    pub arch: String,
    pub is_tauri: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct E2eContext {
    pub enabled: bool,
    pub fixtures_dir: String,
    pub data_dir: String,
}
