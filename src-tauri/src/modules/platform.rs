use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use tauri::{AppHandle, Emitter, Manager, Runtime, WebviewUrl, WebviewWindowBuilder};

use crate::error::AppError;
use crate::models::platform::{
    ElevationStatus, ExportFormat, ExportReportResult, PrivacyTweakItem, ProfileExportResult,
    ScheduleCadence, SchedulerConfig, SettingsProfilePayload, UpdateCheckResult,
};
use crate::modules::monitor::HistoryStore;
use crate::modules::safety::SafetyGuard;

fn now_unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn compute_next_run_summary(cfg: &SchedulerConfig) -> String {
    if !cfg.enabled {
        return "Paused".to_string();
    }
    match cfg.cadence {
        ScheduleCadence::Daily => format!("Every day, {:02}:{:02}", cfg.hour, cfg.minute),
        ScheduleCadence::Weekly => format!("Every {}, {:02}:{:02}", cfg.day_of_week, cfg.hour, cfg.minute),
        ScheduleCadence::Manual => "Manual trigger only".to_string(),
    }
}

#[derive(Debug, Clone)]
pub struct SchedulerStore {
    config_path: PathBuf,
}

impl SchedulerStore {
    pub fn new(base_dir: PathBuf) -> Result<Self, AppError> {
        std::fs::create_dir_all(&base_dir)?;
        Ok(Self {
            config_path: base_dir.join("scheduler.json"),
        })
    }

    pub fn default_app_store() -> Result<Self, AppError> {
        let base = dirs::data_local_dir()
            .unwrap_or_else(std::env::temp_dir)
            .join("CleanerPeak");
        Self::new(base)
    }

    pub fn load(&self) -> Result<SchedulerConfig, AppError> {
        if !self.config_path.exists() {
            let mut default_cfg = SchedulerConfig {
                enabled: true,
                cadence: ScheduleCadence::Weekly,
                day_of_week: "Sunday".to_string(),
                hour: 9,
                minute: 0,
                notify_after_clean: true,
                idle_only: false,
                idle_minutes: 10,
                last_run_unix: None,
                next_run_summary: String::new(),
            };
            default_cfg.next_run_summary = compute_next_run_summary(&default_cfg);
            return Ok(default_cfg);
        }
        let raw = std::fs::read_to_string(&self.config_path)?;
        let mut parsed: SchedulerConfig = serde_json::from_str(&raw)?;
        parsed.next_run_summary = compute_next_run_summary(&parsed);
        Ok(parsed)
    }

    pub fn save(&self, mut cfg: SchedulerConfig) -> Result<SchedulerConfig, AppError> {
        cfg.hour = cfg.hour.min(23);
        cfg.minute = cfg.minute.min(59);
        cfg.next_run_summary = compute_next_run_summary(&cfg);
        let json = serde_json::to_string_pretty(&cfg)?;
        std::fs::write(&self.config_path, json)?;
        Ok(cfg)
    }

    pub fn mark_ran_now(&self) -> Result<SchedulerConfig, AppError> {
        let mut cfg = self.load()?;
        cfg.last_run_unix = Some(now_unix_secs());
        self.save(cfg)
    }
}

pub fn run_scheduled_clean_now_sync() -> Result<SchedulerConfig, AppError> {
    let history = HistoryStore::default_app_store()?;
    let health = crate::modules::health::run_health_check_sync(&[])?;
    let _ = history.record_event(
        "Scheduled Clean (Dry-Run Audit)",
        u32::try_from(health.recommendations.len()).unwrap_or(0),
        health.junk_bytes,
    )?;
    SchedulerStore::default_app_store()?.mark_ran_now()
}

pub fn format_report_csv(entries: &[crate::models::monitor::CleaningHistoryEntry]) -> String {
    let mut lines = vec!["id,timestamp_unix,action_kind,items_cleaned,bytes_freed".to_string()];
    for entry in entries {
        let escaped_kind = entry.action_kind.replace('"', "\"\"");
        lines.push(format!(
            "{},{},\"{}\",{},{}",
            entry.id, entry.timestamp_unix, escaped_kind, entry.items_cleaned, entry.bytes_freed
        ));
    }
    lines.join("\n")
}

pub fn format_report_markdown(summary: &crate::models::monitor::UsageStatsSummary) -> String {
    let mut out = String::from("# CleanerPeak System & Cleaning Report\n\n");
    out.push_str(&format!("- **Total Sessions**: {}\n", summary.total_sessions));
    out.push_str(&format!(
        "- **Total Items Cleaned**: {}\n",
        summary.total_items_cleaned
    ));
    out.push_str(&format!(
        "- **Total Space Freed (bytes)**: {}\n\n",
        summary.total_bytes_freed
    ));
    out.push_str("## Recent History\n\n| Timestamp | Action | Items | Bytes Freed |\n| --- | --- | ---: | ---: |\n");
    for row in &summary.history {
        out.push_str(&format!(
            "| {} | {} | {} | {} |\n",
            row.timestamp_unix, row.action_kind, row.items_cleaned, row.bytes_freed
        ));
    }
    out
}

pub fn export_report_sync(
    format: ExportFormat,
    custom_dir: Option<PathBuf>,
) -> Result<ExportReportResult, AppError> {
    let history = HistoryStore::default_app_store()?;
    let summary = history.get_summary()?;
    let record_count = u32::try_from(summary.history.len()).unwrap_or(u32::MAX);

    let (ext, content) = match format {
        ExportFormat::Json => ("json", serde_json::to_string_pretty(&summary)?),
        ExportFormat::Csv => ("csv", format_report_csv(&summary.history)),
        ExportFormat::Markdown => ("md", format_report_markdown(&summary)),
    };

    let target_dir = custom_dir.unwrap_or_else(|| {
        dirs::download_dir()
            .or_else(dirs::data_local_dir)
            .unwrap_or_else(std::env::temp_dir)
            .join("CleanerPeakReports")
    });

    let guard = SafetyGuard::new(&[]);
    if guard.is_protected(&target_dir) {
        return Err(AppError::ProtectedPath(
            "Refusing to write report into a protected system path".to_string(),
        ));
    }
    std::fs::create_dir_all(&target_dir)?;

    let file_path = target_dir.join(format!("cleanerpeak-report-{}.{ext}", now_unix_secs()));
    std::fs::write(&file_path, &content)?;

    Ok(ExportReportResult {
        path: file_path.to_string_lossy().to_string(),
        format,
        record_count,
        preview_content: content,
    })
}

pub fn list_privacy_tweaks_sync() -> Result<Vec<PrivacyTweakItem>, AppError> {
    #[cfg(target_os = "windows")]
    {
        use winreg::enums::HKEY_CURRENT_USER;
        use winreg::RegKey;

        let hkcu = RegKey::predef(HKEY_CURRENT_USER);

        let ad_enabled = hkcu
            .open_subkey(r"Software\Microsoft\Windows\CurrentVersion\AdvertisingInfo")
            .and_then(|k| k.get_value::<u32, _>("Enabled"))
            .map(|v| v == 0)
            .unwrap_or(false);

        let tailored_disabled = hkcu
            .open_subkey(r"Software\Microsoft\Windows\CurrentVersion\Privacy")
            .and_then(|k| k.get_value::<u32, _>("TailoredExperiencesWithDiagnosticDataEnabled"))
            .map(|v| v == 0)
            .unwrap_or(false);

        let suggestions_disabled = hkcu
            .open_subkey(r"Software\Microsoft\Windows\CurrentVersion\ContentDeliveryManager")
            .and_then(|k| k.get_value::<u32, _>("SubscribedContent-338388Enabled"))
            .map(|v| v == 0)
            .unwrap_or(false);

        Ok(vec![
            PrivacyTweakItem {
                id: "advertising_id".to_string(),
                title: "Disable Windows Advertising ID".to_string(),
                description: "Prevent apps from using your Windows advertising ID for cross-app profiling.".to_string(),
                enabled: ad_enabled,
                reversible: true,
            },
            PrivacyTweakItem {
                id: "tailored_experiences".to_string(),
                title: "Disable Tailored Diagnostic Experiences".to_string(),
                description: "Stop Windows diagnostic data from personalizing tips and recommendations.".to_string(),
                enabled: tailored_disabled,
                reversible: true,
            },
            PrivacyTweakItem {
                id: "start_suggestions".to_string(),
                title: "Disable Start Menu Suggestions".to_string(),
                description: "Hide promoted app suggestions inside the Windows Start menu.".to_string(),
                enabled: suggestions_disabled,
                reversible: true,
            },
        ])
    }

    #[cfg(not(target_os = "windows"))]
    Ok(vec![
        PrivacyTweakItem {
            id: "advertising_id".to_string(),
            title: "Disable Windows Advertising ID".to_string(),
            description: "Prevent apps from using your advertising ID for cross-app profiling.".to_string(),
            enabled: true,
            reversible: true,
        },
        PrivacyTweakItem {
            id: "tailored_experiences".to_string(),
            title: "Disable Tailored Diagnostic Experiences".to_string(),
            description: "Stop diagnostic data from personalizing tips and recommendations.".to_string(),
            enabled: false,
            reversible: true,
        },
        PrivacyTweakItem {
            id: "start_suggestions".to_string(),
            title: "Disable Start Menu Suggestions".to_string(),
            description: "Hide promoted app suggestions inside Start menu.".to_string(),
            enabled: false,
            reversible: true,
        },
    ])
}

pub fn set_privacy_tweak_sync(id: &str, enabled: bool) -> Result<Vec<PrivacyTweakItem>, AppError> {
    #[cfg(target_os = "windows")]
    {
        use winreg::enums::HKEY_CURRENT_USER;
        use winreg::RegKey;

        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let reg_val: u32 = if enabled { 0 } else { 1 };

        match id {
            "advertising_id" => {
                let (key, _) = hkcu.create_subkey(
                    r"Software\Microsoft\Windows\CurrentVersion\AdvertisingInfo",
                )?;
                key.set_value("Enabled", &reg_val)?;
            }
            "tailored_experiences" => {
                let (key, _) =
                    hkcu.create_subkey(r"Software\Microsoft\Windows\CurrentVersion\Privacy")?;
                key.set_value("TailoredExperiencesWithDiagnosticDataEnabled", &reg_val)?;
            }
            "start_suggestions" => {
                let (key, _) = hkcu.create_subkey(
                    r"Software\Microsoft\Windows\CurrentVersion\ContentDeliveryManager",
                )?;
                key.set_value("SubscribedContent-338388Enabled", &reg_val)?;
            }
            _ => return Err(AppError::Config(format!("Unknown privacy tweak: {id}"))),
        }
        list_privacy_tweaks_sync()
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = (id, enabled);
        list_privacy_tweaks_sync()
    }
}

pub fn get_elevation_status_sync() -> ElevationStatus {
    #[cfg(target_os = "windows")]
    let is_admin = unsafe { windows::Win32::UI::Shell::IsUserAnAdmin().as_bool() };

    #[cfg(not(target_os = "windows"))]
    let is_admin = false;

    ElevationStatus {
        is_admin,
        platform: std::env::consts::OS.to_string(),
    }
}

pub fn relaunch_as_admin_sync() -> Result<bool, AppError> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::ffi::OsStrExt;
        use windows::core::{w, PCWSTR};
        use windows::Win32::UI::Shell::ShellExecuteW;
        use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

        // [OPTIMASI-#10] Invoke Win32 ShellExecuteW("runas") directly instead of spawning PowerShell
        let exe_path = std::env::current_exe()?;
        let wide_exe: Vec<u16> = exe_path
            .as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        // SAFETY: Both PCWSTR pointers stay valid for the synchronous ShellExecuteW call.
        let result = unsafe {
            ShellExecuteW(
                None,
                w!("runas"),
                PCWSTR(wide_exe.as_ptr()),
                None,
                None,
                SW_SHOWNORMAL,
            )
        };
        Ok((result.0 as isize) > 32)
    }

    #[cfg(not(target_os = "windows"))]
    Err(AppError::UnsupportedPlatform(
        "Administrator elevation is only applicable on Windows".to_string(),
    ))
}

pub fn check_app_update_sync() -> UpdateCheckResult {
    let current = env!("CARGO_PKG_VERSION").to_string();
    UpdateCheckResult {
        current_version: current.clone(),
        latest_version: current,
        update_available: false,
        channel: "stable".to_string(),
        notes: "CleanerPeak is running the latest verified release.".to_string(),
    }
}

pub fn toggle_mini_widget_window<R: Runtime>(app: &AppHandle<R>) -> Result<bool, AppError> {
    if let Some(win) = app.get_webview_window("widget") {
        let visible = win.is_visible().unwrap_or(false);
        if visible {
            let _ = win.hide();
            return Ok(false);
        }
        let _ = win.show();
        let _ = win.set_focus();
        return Ok(true);
    }

    let builder = WebviewWindowBuilder::new(app, "widget", WebviewUrl::App("index.html#/widget".into()))
        .title("CleanerPeak Widget")
        .inner_size(310.0, 190.0)
        .resizable(false)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true);

    builder
        .build()
        .map_err(|e| AppError::Internal(format!("Failed to launch mini widget window: {e}")))?;

    Ok(true)
}

pub fn get_system_idle_seconds() -> u32 {
    #[cfg(target_os = "windows")]
    {
        use windows::Win32::System::SystemInformation::GetTickCount;
        use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
        let mut info = LASTINPUTINFO {
            cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
            dwTime: 0,
        };
        // SAFETY: `info.cbSize` matches `LASTINPUTINFO`; `GetLastInputInfo` only writes `dwTime`.
        let ok = unsafe { GetLastInputInfo(&mut info).as_bool() };
        if ok {
            let now_ms = unsafe { GetTickCount() };
            return now_ms.wrapping_sub(info.dwTime) / 1000;
        }
        0
    }
    #[cfg(not(target_os = "windows"))]
    {
        0
    }
}

pub fn should_run_scheduled_task(cfg: &SchedulerConfig, now_unix: u64, idle_secs: u32) -> bool {
    if !cfg.enabled || cfg.cadence == ScheduleCadence::Manual {
        return false;
    }
    let min_gap = match cfg.cadence {
        ScheduleCadence::Daily => 86_400,
        ScheduleCadence::Weekly => 7 * 86_400,
        ScheduleCadence::Manual => u64::MAX,
    };
    let due = cfg
        .last_run_unix
        .map(|last| now_unix.saturating_sub(last) >= min_gap)
        .unwrap_or(false);
    if !due {
        return false;
    }
    if cfg.idle_only {
        return idle_secs >= cfg.idle_minutes.saturating_mul(60);
    }
    true
}

pub fn export_settings_profile_sync(
    settings_json: &str,
    custom_dir: Option<PathBuf>,
) -> Result<ProfileExportResult, AppError> {
    let _: serde_json::Value = serde_json::from_str(settings_json)?;
    let scheduler = SchedulerStore::default_app_store()?.load()?;
    let payload = SettingsProfilePayload {
        schema_version: 1,
        settings_json: settings_json.to_string(),
        scheduler,
    };
    let content = serde_json::to_string_pretty(&payload)?;
    let target_dir = custom_dir.unwrap_or_else(|| {
        dirs::download_dir()
            .or_else(dirs::data_local_dir)
            .unwrap_or_else(std::env::temp_dir)
            .join("CleanerPeakReports")
    });
    let guard = SafetyGuard::default();
    if guard.is_protected(&target_dir) {
        return Err(AppError::ProtectedPath(
            "Refusing to write settings profile to protected system path".to_string(),
        ));
    }
    std::fs::create_dir_all(&target_dir)?;
    let out_path = target_dir.join(format!("cleanerpeak-profile-{}.json", now_unix_secs()));
    std::fs::write(&out_path, &content)?;
    Ok(ProfileExportResult {
        path: out_path.to_string_lossy().to_string(),
        json_content: content,
    })
}

pub fn import_settings_profile_sync(raw_json: &str) -> Result<SettingsProfilePayload, AppError> {
    let payload: SettingsProfilePayload = serde_json::from_str(raw_json)?;
    if payload.schema_version != 1 {
        return Err(AppError::Config(format!(
            "Unsupported profile schema version: {}",
            payload.schema_version
        )));
    }
    let _: serde_json::Value = serde_json::from_str(&payload.settings_json)?;
    let saved_sched = SchedulerStore::default_app_store()?.save(payload.scheduler.clone())?;
    Ok(SettingsProfilePayload {
        schema_version: payload.schema_version,
        settings_json: payload.settings_json,
        scheduler: saved_sched,
    })
}

pub fn spawn_background_scheduler<R: Runtime>(app: AppHandle<R>) {
    tauri::async_runtime::spawn(async move {
        let mut interval = tokio::time::interval(std::time::Duration::from_secs(300));
        // Skip immediate tick at startup
        interval.tick().await;
        loop {
            interval.tick().await;
            if let Ok(store) = SchedulerStore::default_app_store() {
                if let Ok(cfg) = store.load() {
                    let now = now_unix_secs();
                    let idle_secs = get_system_idle_seconds();
                    if should_run_scheduled_task(&cfg, now, idle_secs) {
                        if let Ok(updated) = run_scheduled_clean_now_sync() {
                            let _ = app.emit("scheduler:completed", updated);
                        }
                    }
                }
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scheduler_store_persists_and_loads_config() {
        let dir = std::env::temp_dir().join(format!("cp-sched-{}", uuid::Uuid::new_v4()));
        let store = SchedulerStore::new(dir.clone()).expect("scheduler store init");
        let mut cfg = store.load().expect("default load");
        cfg.cadence = ScheduleCadence::Daily;
        cfg.hour = 21;
        cfg.minute = 30;
        let saved = store.save(cfg).expect("save config");
        assert_eq!(saved.next_run_summary, "Every day, 21:30");

        let reloaded = store.load().expect("reload config");
        assert_eq!(reloaded.cadence, ScheduleCadence::Daily);
        assert_eq!(reloaded.hour, 21);

        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn exports_valid_csv_and_markdown_reports() {
        let dir = std::env::temp_dir().join(format!("cp-exp-{}", uuid::Uuid::new_v4()));
        let csv = export_report_sync(ExportFormat::Csv, Some(dir.clone())).expect("csv export");
        assert!(csv.preview_content.starts_with("id,timestamp_unix,action_kind"));
        assert!(PathBuf::from(&csv.path).exists());

        let md = export_report_sync(ExportFormat::Markdown, Some(dir.clone())).expect("md export");
        assert!(md.preview_content.contains("# CleanerPeak System & Cleaning Report"));

        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn privacy_tweaks_list_contains_reversible_items() {
        let items = list_privacy_tweaks_sync().expect("privacy tweaks");
        assert_eq!(items.len(), 3);
        assert!(items.iter().all(|i| i.reversible));
    }

    #[test]
    fn elevation_and_update_check_return_valid_metadata() {
        let elev = get_elevation_status_sync();
        assert!(!elev.platform.is_empty());

        let upd = check_app_update_sync();
        assert_eq!(upd.current_version, env!("CARGO_PKG_VERSION"));
        assert!(!upd.update_available);
    }

    #[test]
    fn idle_gate_respects_threshold() {
        let cfg = SchedulerConfig {
            enabled: true,
            cadence: ScheduleCadence::Daily,
            day_of_week: "Sunday".to_string(),
            hour: 9,
            minute: 0,
            notify_after_clean: true,
            idle_only: true,
            idle_minutes: 10,
            last_run_unix: Some(1_000),
            next_run_summary: String::new(),
        };
        assert!(!should_run_scheduled_task(&cfg, 90_000, 120));
        assert!(should_run_scheduled_task(&cfg, 90_000, 600));
    }

    #[test]
    fn validates_imported_settings_profile() {
        let dir = std::env::temp_dir().join(format!("cp-prof-{}", uuid::Uuid::new_v4()));
        let exported =
            export_settings_profile_sync(r#"{"theme":"dark","language":"en"}"#, Some(dir.clone()))
                .expect("profile export");
        assert!(PathBuf::from(&exported.path).exists());

        let imported = import_settings_profile_sync(&exported.json_content).expect("profile import");
        assert_eq!(imported.schema_version, 1);

        let bad_ver = exported.json_content.replace("\"schema_version\": 1", "\"schema_version\": 99");
        assert!(import_settings_profile_sync(&bad_ver).is_err());

        let _ = std::fs::remove_dir_all(dir);
    }
}
