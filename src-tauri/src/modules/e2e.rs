use std::path::PathBuf;

/// Returns `true` ONLY in debug builds when `APP_E2E=1` is set.
/// Production/release builds compile this unconditionally to `false`.
pub fn is_e2e_mode() -> bool {
    #[cfg(debug_assertions)]
    {
        std::env::var("APP_E2E").as_deref() == Ok("1")
    }
    #[cfg(not(debug_assertions))]
    {
        false
    }
}

/// Resolves app data storage directory:
/// - In normal mode: `%LOCALAPPDATA%\CleanerPeak`
/// - In debug `APP_E2E=1` mode: `%TEMP%\cleanerpeak_e2e_data`
pub fn resolve_app_data_dir() -> PathBuf {
    #[cfg(debug_assertions)]
    if is_e2e_mode() {
        let dir = std::env::temp_dir().join("cleanerpeak_e2e_data");
        let _ = std::fs::create_dir_all(&dir);
        return dir;
    }

    dirs::data_local_dir()
        .unwrap_or_else(std::env::temp_dir)
        .join("CleanerPeak")
}

/// Resolves report/profile export directory cleanly:
/// - In normal mode: `%USERPROFILE%\Downloads\CleanerPeakReports`
/// - In debug `APP_E2E=1` mode: `%TEMP%\cleanerpeak_e2e_data\reports`
pub fn resolve_reports_dir() -> PathBuf {
    #[cfg(debug_assertions)]
    if is_e2e_mode() {
        let dir = resolve_app_data_dir().join("reports");
        let _ = std::fs::create_dir_all(&dir);
        return dir;
    }

    dirs::download_dir()
        .or_else(dirs::data_local_dir)
        .unwrap_or_else(std::env::temp_dir)
        .join("CleanerPeakReports")
}

/// Resolves deterministic `qa/fixtures` directory path in debug `APP_E2E=1` mode.
pub fn resolve_fixtures_dir() -> PathBuf {
    #[cfg(debug_assertions)]
    if is_e2e_mode() {
        let local_fixtures = std::path::PathBuf::from("qa").join("fixtures");
        if local_fixtures.exists() {
            return local_fixtures;
        }
        let manifest_fixtures = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("..")
            .join("qa")
            .join("fixtures");
        return manifest_fixtures;
    }

    std::path::PathBuf::new()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn e2e_mode_defaults_off_without_env_and_never_compiled_for_release() {
        // Without APP_E2E=1, normal app data dir points to CleanerPeak (unless env is set externally)
        if std::env::var("APP_E2E").as_deref() != Ok("1") {
            assert!(!is_e2e_mode());
            assert!(resolve_app_data_dir().ends_with("CleanerPeak"));
        } else {
            assert!(resolve_app_data_dir().ends_with("cleanerpeak_e2e_data"));
        }
    }
}
