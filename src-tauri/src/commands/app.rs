use crate::error::AppError;
use crate::models::app::{AppInfo, E2eContext, SystemAccentInfo};

pub fn build_app_info() -> AppInfo {
    AppInfo {
        name: "CleanerPeak".to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        platform: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        is_tauri: true,
    }
}

#[tauri::command]
#[specta::specta]
pub fn get_app_info() -> AppInfo {
    let info = build_app_info();
    tracing::debug!(platform = %info.platform, arch = %info.arch, "Fetched app info");
    info
}

#[tauri::command]
#[specta::specta]
pub fn get_e2e_context() -> E2eContext {
    let enabled = crate::modules::e2e::is_e2e_mode();
    E2eContext {
        enabled,
        fixtures_dir: crate::modules::e2e::resolve_fixtures_dir()
            .to_string_lossy()
            .to_string(),
        data_dir: crate::modules::e2e::resolve_app_data_dir()
            .to_string_lossy()
            .to_string(),
    }
}

#[tauri::command]
#[specta::specta]
pub async fn get_system_accent_info() -> Result<SystemAccentInfo, AppError> {
    tokio::task::spawn_blocking(crate::modules::theme::get_system_accent_info_sync)
        .await
        .map_err(|e| AppError::Internal(format!("System accent read panicked: {e}")))
}

#[cfg(test)]
mod tests {
    use super::build_app_info;

    #[test]
    fn build_app_info_returns_expected_metadata() {
        let info = build_app_info();
        assert_eq!(info.name, "CleanerPeak");
        assert_eq!(info.version, env!("CARGO_PKG_VERSION"));
        assert!(!info.platform.is_empty());
        assert!(!info.arch.is_empty());
        assert!(info.is_tauri);
    }
}
