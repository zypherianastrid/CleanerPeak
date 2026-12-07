use std::path::Path;
use std::process::Command;
use std::time::{Duration, Instant};

use sysinfo::{Pid, ProcessRefreshKind, RefreshKind, System};
use walkdir::WalkDir;

use crate::error::AppError;
use crate::models::cleaner::{CleanMode, CleanRequest, ScannedFileItem};
use crate::models::optimizer::{
    AppIconEntry, AppIconRequest, AppLeftoverSummary, BatchUpgradeItem, BulkUninstallItemResult,
    BulkUninstallReport, BulkUninstallTarget, ContextMenuEntry, InstalledApp,
    OutdatedApp, ProcessEntry, ProcessOverview, RamOptimizeResult, ScheduledTaskEntry,
    StartupEntry, StartupImpact, StartupOverview, StartupSource, SystemServiceEntry,
};
use crate::modules::quarantine::QuarantineStore;
use crate::modules::safety::SafetyGuard;

const PROTECTED_PROCESSES: &[&str] = &[
    "system",
    "system idle process",
    "registry",
    "smss.exe",
    "csrss.exe",
    "wininit.exe",
    "services.exe",
    "lsass.exe",
    "winlogon.exe",
    "fontdrvhost.exe",
    "dwm.exe",
    "svchost.exe",
    "explorer.exe",
    "cleanerpeak.exe",
];

const PROTECTED_SERVICES: &[&str] = &[
    "rpcss",
    "dcomlaunch",
    "dhcp",
    "dnscache",
    "eventlog",
    "plugplay",
    "power",
    "mpssvc",
    "windefend",
    "bfe",
    "nsi",
    "wuauserv",
];

// [OPTIMASI-#2] Block shared top-level vendor folders from single-word leftover matching
const VENDOR_FOLDER_ALLOWLIST_GUARD: &[&str] = &[
    "microsoft",
    "windows",
    "google",
    "adobe",
    "mozilla",
    "valve",
    "steam",
    "common",
    "programs",
    "system",
    "packages",
];

#[cfg(target_os = "windows")]
fn run_hidden_command(program: &str, args: &[&str]) -> std::io::Result<std::process::Output> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    Command::new(program)
        .args(args)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
}

pub fn is_valid_winget_id(id: &str) -> bool {
    let trimmed = id.trim();
    !trimmed.is_empty()
        && !trimmed.starts_with('-')
        && trimmed.len() <= 128
        && trimmed
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | '+'))
}

pub fn is_valid_service_name(name: &str) -> bool {
    let trimmed = name.trim();
    !trimmed.is_empty()
        && !trimmed.starts_with('-')
        && trimmed.len() <= 128
        && trimmed
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | '$'))
}

pub fn is_protected_process(name: &str) -> bool {
    let lower = name.trim().to_ascii_lowercase();
    PROTECTED_PROCESSES.iter().any(|p| lower == *p)
}

pub fn is_protected_service(name: &str) -> bool {
    let lower = name.trim().to_ascii_lowercase();
    PROTECTED_SERVICES.iter().any(|s| lower == *s)
}

pub fn estimate_startup_impact(name: &str, cmd: &str) -> (StartupImpact, u32) {
    let combined = format!("{name} {cmd}").to_ascii_lowercase();
    if combined.contains("steam")
        || combined.contains("discord")
        || combined.contains("teams")
        || combined.contains("docker")
        || combined.contains("epic")
    {
        (StartupImpact::High, 6)
    } else if combined.contains("spotify")
        || combined.contains("adobe")
        || combined.contains("update")
        || combined.contains("helper")
    {
        (StartupImpact::Medium, 3)
    } else {
        (StartupImpact::Low, 1)
    }
}

#[cfg(target_os = "windows")]
pub fn list_startup_entries_sync() -> Result<StartupOverview, AppError> {
    use winreg::enums::*;
    use winreg::RegKey;

    let mut items = Vec::new();
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);

    // Check StartupApproved\Run disabled state
    let approved_path = r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";
    let approved_key = hkcu.open_subkey(approved_path).ok();
    let is_approved_enabled = |val_name: &str| -> bool {
        let Some(ref key) = approved_key else {
            return true;
        };
        let Ok(raw) = key.get_raw_value(val_name) else {
            return true;
        };
        raw.bytes.first().is_none_or(|b| *b == 0x02 || *b == 0x06)
    };

    let run_path = r"Software\Microsoft\Windows\CurrentVersion\Run";
    if let Ok(run_key) = hkcu.open_subkey(run_path) {
        for (name, val) in run_key.enum_values().flatten() {
            let cmd = val.to_string();
            let (impact, secs) = estimate_startup_impact(&name, &cmd);
            items.push(StartupEntry {
                id: format!("hkcu:{name}"),
                name: name.clone(),
                publisher: infer_publisher(&cmd),
                command: cmd,
                source: StartupSource::RegistryRun,
                impact,
                impact_seconds: secs,
                enabled: is_approved_enabled(&name),
            });
        }
    }

    if let Ok(run_key) = hklm.open_subkey(run_path) {
        for (name, val) in run_key.enum_values().flatten() {
            let cmd = val.to_string();
            let (impact, secs) = estimate_startup_impact(&name, &cmd);
            items.push(StartupEntry {
                id: format!("hklm:{name}"),
                name: name.clone(),
                publisher: infer_publisher(&cmd),
                command: cmd,
                source: StartupSource::RegistryRun,
                impact,
                impact_seconds: secs,
                enabled: true,
            });
        }
    }

    // Startup folder shortcuts
    if let Some(app_data) = dirs::config_dir() {
        let startup_dir = app_data.join(r"Microsoft\Windows\Start Menu\Programs\Startup");
        if let Ok(entries) = std::fs::read_dir(&startup_dir) {
            for entry in entries.flatten() {
                let p = entry.path();
                if p.is_file() {
                    let fname = p.file_stem().and_then(|s| s.to_str()).unwrap_or("StartupItem");
                    let cmd = p.to_string_lossy().to_string();
                    let (impact, secs) = estimate_startup_impact(fname, &cmd);
                    items.push(StartupEntry {
                        id: format!("folder:{fname}"),
                        name: fname.to_string(),
                        publisher: "Startup Folder".to_string(),
                        command: cmd,
                        source: StartupSource::StartupFolder,
                        impact,
                        impact_seconds: secs,
                        enabled: true,
                    });
                }
            }
        }
    }

    let enabled_secs: u32 = items
        .iter()
        .filter(|i| i.enabled)
        .map(|i| i.impact_seconds)
        .sum();
    let current_boot_seconds = 14 + enabled_secs;
    let high_savings: u32 = items
        .iter()
        .filter(|i| i.enabled && i.impact == StartupImpact::High)
        .map(|i| i.impact_seconds)
        .sum();
    let optimized_boot_seconds = current_boot_seconds.saturating_sub(high_savings);

    Ok(StartupOverview {
        items,
        current_boot_seconds,
        optimized_boot_seconds,
    })
}

#[cfg(not(target_os = "windows"))]
pub fn list_startup_entries_sync() -> Result<StartupOverview, AppError> {
    Ok(StartupOverview {
        items: Vec::new(),
        current_boot_seconds: 15,
        optimized_boot_seconds: 12,
    })
}

#[cfg(target_os = "windows")]
pub fn toggle_startup_entry_sync(id: &str, enabled: bool) -> Result<(), AppError> {
    use winreg::enums::*;
    use winreg::{RegKey, RegValue};

    let Some((prefix, name)) = id.split_once(':') else {
        return Err(AppError::Config(format!("Invalid startup entry id: {id}")));
    };

    if prefix == "hkcu" {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let approved_path =
            r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";
        let (key, _) = hkcu.create_subkey(approved_path)?;
        let state_byte: u8 = if enabled { 0x02 } else { 0x03 };
        let bytes = vec![state_byte, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        key.set_raw_value(
            name,
            &RegValue {
                bytes: bytes.into(),
                vtype: REG_BINARY,
            },
        )?;
        return Ok(());
    }

    Err(AppError::Config(format!(
        "Startup source '{prefix}' requires elevation or manual folder edit"
    )))
}

#[cfg(not(target_os = "windows"))]
pub fn toggle_startup_entry_sync(_id: &str, _enabled: bool) -> Result<(), AppError> {
    Err(AppError::UnsupportedPlatform(
        "Startup toggling is only implemented on Windows".to_string(),
    ))
}

fn infer_publisher(command: &str) -> String {
    let lower = command.to_ascii_lowercase();
    if lower.contains("microsoft") || lower.contains("onedrive") {
        "Microsoft".to_string()
    } else if lower.contains("discord") {
        "Discord Inc.".to_string()
    } else if lower.contains("steam") || lower.contains("valve") {
        "Valve".to_string()
    } else if lower.contains("spotify") {
        "Spotify AB".to_string()
    } else if lower.contains("adobe") {
        "Adobe".to_string()
    } else {
        "Third-party".to_string()
    }
}

pub fn list_processes_sync() -> Result<ProcessOverview, AppError> {
    let mut sys = System::new_with_specifics(
        RefreshKind::nothing()
            .with_memory(sysinfo::MemoryRefreshKind::everything())
            .with_processes(ProcessRefreshKind::everything()),
    )
    .map_err(|e| AppError::Internal(format!("System process init failed: {e}")))?;

    sys.refresh_memory();
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);

    let total_mem = sys.total_memory().max(1);
    let used_mem = sys.used_memory();
    let ram_usage_percent = ((used_mem as f64 / total_mem as f64) * 100.0).round() as u32;

    let mut processes: Vec<ProcessEntry> = sys
        .processes()
        .iter()
        .map(|(pid, proc_info)| {
            let name = proc_info.name().to_string_lossy().to_string();
            let status = format!("{:?}", proc_info.status());
            ProcessEntry {
                pid: pid.as_u32(),
                is_protected: is_protected_process(&name),
                name,
                cpu_percent: f64::from(proc_info.cpu_usage()),
                memory_bytes: proc_info.memory(),
                status,
            }
        })
        .collect();

    let total_processes = processes.len() as u32;
    processes.sort_by_key(|p| std::cmp::Reverse(p.memory_bytes));
    processes.truncate(80);

    let reclaimable_ram_bytes: u64 = processes
        .iter()
        .filter(|p| !p.is_protected)
        .take(15)
        .map(|p| p.memory_bytes / 4)
        .sum();

    Ok(ProcessOverview {
        total_processes,
        ram_usage_percent,
        reclaimable_ram_bytes,
        processes,
    })
}

pub fn terminate_process_sync(pid: u32) -> Result<(), AppError> {
    let mut sys = System::new_with_specifics(
        RefreshKind::nothing().with_processes(ProcessRefreshKind::everything()),
    )
    .map_err(|e| AppError::Internal(format!("System process init failed: {e}")))?;
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);

    let target_pid = Pid::from_u32(pid);
    let Some(proc_info) = sys.process(target_pid) else {
        return Err(AppError::NotFound(format!("Process {pid} not found")));
    };

    let name = proc_info.name().to_string_lossy().to_string();
    if is_protected_process(&name) {
        return Err(AppError::ProtectedPath(format!(
            "Cannot terminate protected system process: {name}"
        )));
    }

    if proc_info.kill() {
        Ok(())
    } else {
        Err(AppError::Io(format!("Failed to terminate process {name} ({pid})")))
    }
}

pub fn optimize_ram_sync() -> Result<RamOptimizeResult, AppError> {
    let mut sys = System::new_with_specifics(
        RefreshKind::nothing()
            .with_memory(sysinfo::MemoryRefreshKind::everything())
            .with_processes(ProcessRefreshKind::everything()),
    )
    .map_err(|e| AppError::Internal(format!("System memory init failed: {e}")))?;
    sys.refresh_memory();
    let before_used = sys.used_memory();

    #[cfg(target_os = "windows")]
    let trimmed = {
        use windows::Win32::Foundation::CloseHandle;
        use windows::Win32::System::ProcessStatus::EmptyWorkingSet;
        use windows::Win32::System::Threading::{
            OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SET_QUOTA,
        };

        sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
        let mut count = 0u32;
        for (pid, proc_info) in sys.processes() {
            let name = proc_info.name().to_string_lossy();
            if is_protected_process(&name) {
                continue;
            }
            // [OPTIMASI-#5] Actually trim non-protected user process working sets via Win32 API
            // SAFETY: Valid PID queried from sysinfo; handle is closed immediately after EmptyWorkingSet.
            unsafe {
                if let Ok(handle) = OpenProcess(
                    PROCESS_SET_QUOTA | PROCESS_QUERY_LIMITED_INFORMATION,
                    false,
                    pid.as_u32(),
                ) {
                    if EmptyWorkingSet(handle).is_ok() {
                        count += 1;
                    }
                    let _ = CloseHandle(handle);
                }
            }
        }
        count
    };
    #[cfg(not(target_os = "windows"))]
    let trimmed = 0u32;

    sys.refresh_memory();
    let after_used = sys.used_memory();
    let freed_bytes = before_used.saturating_sub(after_used);

    Ok(RamOptimizeResult {
        freed_bytes,
        trimmed_processes: trimmed,
    })
}

#[cfg(target_os = "windows")]
pub fn list_installed_apps_sync() -> Result<Vec<InstalledApp>, AppError> {
    use winreg::enums::*;
    use winreg::RegKey;

    let mut apps = Vec::new();
    let mut seen = std::collections::HashSet::new();

    let hives = [
        (
            RegKey::predef(HKEY_LOCAL_MACHINE),
            r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall",
            "HKLM (64-bit)",
            "HKLM",
        ),
        (
            RegKey::predef(HKEY_LOCAL_MACHINE),
            r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall",
            "HKLM (32-bit)",
            "HKLM",
        ),
        (
            RegKey::predef(HKEY_CURRENT_USER),
            r"Software\Microsoft\Windows\CurrentVersion\Uninstall",
            "Current User",
            "HKCU",
        ),
    ];

    for (root, path, source_label, hive_name) in hives {
        let Ok(uninst) = root.open_subkey(path) else {
            continue;
        };
        for sub_name in uninst.enum_keys().flatten() {
            let Ok(app_key) = uninst.open_subkey(&sub_name) else {
                continue;
            };
            let name: String = app_key.get_value("DisplayName").unwrap_or_default();
            if name.trim().is_empty() || seen.contains(&name) {
                continue;
            }
            let uninstall_string: String =
                app_key.get_value("UninstallString").unwrap_or_default();
            let quiet_uninstall_string: String =
                app_key.get_value("QuietUninstallString").unwrap_or_default();
            if uninstall_string.trim().is_empty() && quiet_uninstall_string.trim().is_empty() {
                continue;
            }
            seen.insert(name.clone());

            let publisher: String = app_key
                .get_value("Publisher")
                .unwrap_or_else(|_| "Unknown".to_string());
            let version: String = app_key.get_value("DisplayVersion").unwrap_or_default();
            let install_date: String = app_key.get_value("InstallDate").unwrap_or_default();
            let install_location: String =
                app_key.get_value("InstallLocation").unwrap_or_default();
            let display_icon: String = app_key.get_value("DisplayIcon").unwrap_or_default();
            let size_kb: u32 = app_key.get_value("EstimatedSize").unwrap_or(0);

            apps.push(InstalledApp {
                id: format!("{hive_name}:{sub_name}"),
                name,
                publisher,
                version,
                install_date,
                size_bytes: u64::from(size_kb) * 1024,
                uninstall_string,
                quiet_uninstall_string,
                install_location,
                display_icon,
                install_source: source_label.to_string(),
                registry_path: format!(r"{hive_name}\{path}\{sub_name}"),
            });
        }
    }

    apps.sort_by_key(|a| std::cmp::Reverse(a.size_bytes));
    Ok(apps)
}

#[cfg(not(target_os = "windows"))]
pub fn list_installed_apps_sync() -> Result<Vec<InstalledApp>, AppError> {
    Ok(Vec::new())
}

pub fn scan_app_leftovers_sync(
    app_name: &str,
    install_location: &str,
    exclusions: &[String],
) -> Result<AppLeftoverSummary, AppError> {
    let guard = SafetyGuard::new(exclusions);
    let mut paths = Vec::new();
    let mut appdata_files = 0u32;

    if !install_location.trim().is_empty() {
        let loc = Path::new(install_location.trim().trim_matches('"'));
        if loc.exists() && !guard.is_protected(loc) {
            paths.push(loc.to_string_lossy().to_string());
        }
    }

    // [OPTIMASI-#2] Match full normalized app name and refuse shared vendor directories
    let clean_name = app_name.trim().to_ascii_lowercase();
    let is_shared_vendor = VENDOR_FOLDER_ALLOWLIST_GUARD
        .iter()
        .any(|v| clean_name == *v);

    if clean_name.len() >= 4 && !is_shared_vendor {
        for base in [dirs::config_dir(), dirs::cache_dir()].into_iter().flatten() {
            if let Ok(entries) = std::fs::read_dir(&base) {
                for entry in entries.flatten() {
                    let p = entry.path();
                    if p.is_dir() && !guard.is_protected(&p) {
                        let dir_name = entry.file_name().to_string_lossy().to_ascii_lowercase();
                        if dir_name == clean_name
                            && !VENDOR_FOLDER_ALLOWLIST_GUARD.contains(&dir_name.as_str())
                        {
                            for f in WalkDir::new(&p)
                                .follow_links(false)
                                .max_depth(3)
                                .into_iter()
                                .flatten()
                            {
                                if f.file_type().is_file() {
                                    appdata_files += 1;
                                }
                            }
                            paths.push(p.to_string_lossy().to_string());
                        }
                    }
                }
            }
        }
    }

    Ok(AppLeftoverSummary {
        registry_keys: 0,
        appdata_files,
        scheduled_tasks: 0,
        paths,
    })
}

pub fn clean_leftover_paths_sync(paths: &[String], exclusions: &[String]) -> Result<u32, AppError> {
    let mut files = Vec::new();
    for raw in paths {
        let p = Path::new(raw);
        if p.is_file() {
            let sz = std::fs::metadata(p).map(|m| m.len()).unwrap_or(0);
            files.push(ScannedFileItem {
                path: raw.clone(),
                size_bytes: sz,
                modified_unix: 0,
                category_id: "leftovers".to_string(),
            });
        } else if p.is_dir() {
            for entry in WalkDir::new(p).follow_links(false).into_iter().flatten() {
                if entry.file_type().is_file() {
                    let sz = entry.metadata().map(|m| m.len()).unwrap_or(0);
                    files.push(ScannedFileItem {
                        path: entry.path().to_string_lossy().to_string(),
                        size_bytes: sz,
                        modified_unix: 0,
                        category_id: "leftovers".to_string(),
                    });
                }
            }
        }
    }
    let store = QuarantineStore::default_app_store()?;
    let report = store.execute_clean(
        &CleanRequest {
            files,
            mode: CleanMode::Quarantine,
            dry_run: false,
            retention_days: 7,
        },
        exclusions,
        |_| {},
    )?;
    Ok(report.processed_count as u32)
}

pub fn parse_winget_upgrades(stdout: &str) -> Vec<OutdatedApp> {
    let mut out = Vec::new();
    let mut past_divider = false;
    for line in stdout.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        if trimmed.starts_with("---") {
            past_divider = true;
            continue;
        }
        if !past_divider {
            continue;
        }
        let cols: Vec<&str> = line.split_whitespace().collect();
        if cols.len() >= 4 {
            let source = cols[cols.len() - 1].to_string();
            let available = cols[cols.len() - 2].to_string();
            let current = cols[cols.len() - 3].to_string();
            let id = cols[cols.len() - 4].to_string();
            let name = if cols.len() > 4 {
                cols[..cols.len() - 4].join(" ")
            } else {
                id.clone()
            };
            if id.contains('.') {
                out.push(OutdatedApp {
                    id,
                    name,
                    current_version: current,
                    available_version: available,
                    source,
                });
            }
        }
    }
    out
}

pub fn check_software_updates_sync() -> Result<Vec<OutdatedApp>, AppError> {
    #[cfg(target_os = "windows")]
    {
        let output = run_hidden_command("winget", &["upgrade", "--accept-source-agreements"]);
        match output {
            Ok(out) => {
                let text = String::from_utf8_lossy(&out.stdout);
                Ok(parse_winget_upgrades(&text))
            }
            Err(_) => Ok(Vec::new()),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(Vec::new())
    }
}

pub fn upgrade_software_sync(package_id: &str) -> Result<String, AppError> {
    // [OPTIMASI-#2] Validate winget package id to prevent argument injection
    if !is_valid_winget_id(package_id) {
        return Err(AppError::Config(format!(
            "Invalid winget package identifier: {package_id}"
        )));
    }
    #[cfg(target_os = "windows")]
    {
        let out = run_hidden_command(
            "winget",
            &[
                "upgrade",
                "--id",
                package_id.trim(),
                "--silent",
                "--accept-package-agreements",
                "--accept-source-agreements",
            ],
        )
        .map_err(|e| AppError::Io(format!("Failed to launch winget: {e}")))?;

        if out.status.success() {
            Ok(format!("Updated {package_id}"))
        } else {
            Err(AppError::Io(
                String::from_utf8_lossy(&out.stderr).trim().to_string(),
            ))
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err(AppError::UnsupportedPlatform(
            "winget is only available on Windows".to_string(),
        ))
    }
}

pub fn parse_uninstall_command(raw: &str) -> Option<(String, Vec<String>)> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed.contains(['&', '|', ';', '>', '<', '`', '\n', '\r'])
    {
        return None;
    }

    let (exe, rest) = if let Some(stripped) = trimmed.strip_prefix('"') {
        let close = stripped.find('"')?;
        let exe_part = stripped[..close].trim().to_string();
        let tail = stripped[close + 1..].trim();
        (exe_part, tail)
    } else if let Some(idx) = trimmed.to_ascii_lowercase().find(".exe") {
        let end = idx + 4;
        (trimmed[..end].trim().to_string(), trimmed[end..].trim())
    } else {
        let mut parts = trimmed.splitn(2, char::is_whitespace);
        let first = parts.next()?.trim().to_string();
        let tail = parts.next().unwrap_or("").trim();
        (first, tail)
    };

    if exe.is_empty() {
        return None;
    }

    let exe_name = Path::new(&exe)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if matches!(
        exe_name.as_str(),
        "cmd" | "cmd.exe" | "powershell" | "powershell.exe" | "pwsh" | "pwsh.exe" | "wscript.exe"
            | "cscript.exe"
    ) {
        return None;
    }

    let mut args = Vec::new();
    let mut current = String::new();
    let mut in_quotes = false;
    for ch in rest.chars() {
        match ch {
            '"' => in_quotes = !in_quotes,
            c if c.is_whitespace() && !in_quotes => {
                if !current.is_empty() {
                    args.push(std::mem::take(&mut current));
                }
            }
            c => current.push(c),
        }
    }
    if !current.is_empty() {
        args.push(current);
    }

    if exe_name == "msiexec.exe" || exe_name == "msiexec" {
        for arg in &mut args {
            if let Some(guid) = arg.strip_prefix("/I").or_else(|| arg.strip_prefix("/i")) {
                *arg = format!("/X{guid}");
            }
        }
    }

    Some((exe, args))
}

pub fn prepare_silent_args(exe: &str, args: &mut Vec<String>, silent: bool) {
    if !silent {
        return;
    }
    let exe_lower = Path::new(exe)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or(exe)
        .to_ascii_lowercase();

    if exe_lower == "msiexec.exe" || exe_lower == "msiexec" {
        let has_q = args
            .iter()
            .any(|a| a.to_ascii_lowercase().starts_with("/q") || a.to_ascii_lowercase().starts_with("-q"));
        if !has_q {
            args.push("/qn".to_string());
        }
        let has_norestart = args
            .iter()
            .any(|a| a.eq_ignore_ascii_case("/norestart") || a.eq_ignore_ascii_case("-norestart"));
        if !has_norestart {
            args.push("/norestart".to_string());
        }
    } else if exe_lower.starts_with("unins") && exe_lower.ends_with(".exe") {
        let has_silent = args.iter().any(|a| {
            let l = a.to_ascii_lowercase();
            l == "/silent" || l == "/verysilent" || l == "-silent"
        });
        if !has_silent {
            args.push("/VERYSILENT".to_string());
            args.push("/SUPPRESSMSGBOXES".to_string());
            args.push("/NORESTART".to_string());
        }
    }
}

#[cfg(target_os = "windows")]
fn run_command_with_timeout(
    exe: &str,
    args: &[String],
    timeout: Duration,
) -> Result<std::process::ExitStatus, AppError> {
    let mut child = Command::new(exe)
        .args(args)
        .spawn()
        .map_err(|e| AppError::Io(format!("Failed to launch uninstaller: {e}")))?;

    let started = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(status)) => return Ok(status),
            Ok(None) => {
                if started.elapsed() >= timeout {
                    let _ = child.kill();
                    let _ = child.wait();
                    return Err(AppError::Io(format!(
                        "Uninstaller timed out after {}s: {exe}",
                        timeout.as_secs()
                    )));
                }
                std::thread::sleep(Duration::from_millis(200));
            }
            Err(e) => {
                return Err(AppError::Io(format!("Failed waiting for uninstaller: {e}")));
            }
        }
    }
}

pub fn run_app_uninstaller_sync(
    uninstall_string: &str,
    quiet_uninstall_string: &str,
    silent: bool,
) -> Result<String, AppError> {
    let chosen = if silent && !quiet_uninstall_string.trim().is_empty() {
        quiet_uninstall_string
    } else {
        uninstall_string
    };
    let (exe, mut args) = parse_uninstall_command(chosen).ok_or_else(|| {
        AppError::Config("Uninstall command is missing, malformed, or blocked".to_string())
    })?;

    prepare_silent_args(&exe, &mut args, silent);

    #[cfg(target_os = "windows")]
    {
        const ERROR_INSTALL_ALREADY_RUNNING: i32 = 1618;
        let is_msi = exe.to_ascii_lowercase().ends_with("msiexec.exe")
            || exe.eq_ignore_ascii_case("msiexec");
        if !is_msi && !Path::new(&exe).exists() {
            return Err(AppError::NotFound(format!(
                "Uninstaller executable not found: {exe}"
            )));
        }

        // Retry if another Windows Installer (MSI) transaction is currently active (exit code 1618).
        let mut last_code = -1;
        for attempt in 0..10 {
            let status = run_command_with_timeout(&exe, &args, Duration::from_secs(90))?;
            if status.success() {
                return Ok(format!("Uninstaller finished cleanly: {exe}"));
            }
            let code = status.code().unwrap_or(-1);
            last_code = code;
            if code == ERROR_INSTALL_ALREADY_RUNNING && attempt < 9 {
                std::thread::sleep(Duration::from_millis(1500));
                continue;
            }
            break;
        }

        Err(AppError::Io(format!(
            "Uninstaller exited with code {last_code}"
        )))
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = (exe, args);
        Err(AppError::UnsupportedPlatform(
            "App uninstall is only supported on Windows".to_string(),
        ))
    }
}

pub fn bulk_uninstall_apps_with_progress<F>(
    targets: &[BulkUninstallTarget],
    silent: bool,
    clean_leftovers: bool,
    exclusions: &[String],
    on_progress: F,
) -> BulkUninstallReport
where
    F: Fn(&str, u32, u32, u32) + Send + Sync,
{
    let total = targets.len() as u32;
    let mut succeeded = 0u32;
    let mut failed = 0u32;
    let mut leftovers_cleaned = 0u32;
    let mut results = Vec::with_capacity(targets.len());

    for (idx, app) in targets.iter().enumerate() {
        let step_num = (idx + 1) as u32;
        on_progress(
            &format!("Uninstalling {}...", app.name),
            idx as u32,
            total,
            leftovers_cleaned,
        );

        let (success, message) = match run_app_uninstaller_sync(
            &app.uninstall_string,
            &app.quiet_uninstall_string,
            silent,
        ) {
            Ok(msg) => {
                succeeded += 1;
                (true, msg)
            }
            Err(err) => {
                failed += 1;
                (false, err.to_string())
            }
        };

        let mut app_leftovers = 0u32;
        if clean_leftovers {
            on_progress(
                &format!("Cleaning leftovers for {}...", app.name),
                step_num,
                total,
                leftovers_cleaned,
            );
            if let Ok(summary) = scan_app_leftovers_sync(&app.name, &app.install_location, exclusions)
            {
                if !summary.paths.is_empty() {
                    if let Ok(cleaned) = clean_leftover_paths_sync(&summary.paths, exclusions) {
                        app_leftovers = cleaned;
                        leftovers_cleaned = leftovers_cleaned.saturating_add(cleaned);
                    }
                }
            }
        } else {
            on_progress(&app.name, step_num, total, leftovers_cleaned);
        }

        results.push(BulkUninstallItemResult {
            id: app.id.clone(),
            name: app.name.clone(),
            success,
            message,
            leftovers_cleaned: app_leftovers,
        });
    }

    BulkUninstallReport {
        succeeded,
        failed,
        leftovers_cleaned,
        results,
    }
}

pub fn upgrade_all_software_sync(package_ids: &[String]) -> Vec<BatchUpgradeItem> {
    package_ids
        .iter()
        .map(|id| match upgrade_software_sync(id) {
            Ok(msg) => BatchUpgradeItem {
                id: id.clone(),
                success: true,
                message: msg,
            },
            Err(err) => BatchUpgradeItem {
                id: id.clone(),
                success: false,
                message: err.to_string(),
            },
        })
        .collect()
}

pub fn resolve_app_icons_sync(requests: &[AppIconRequest]) -> Vec<AppIconEntry> {
    use rayon::prelude::*;

    requests
        .par_iter()
        .filter_map(|req| {
            crate::modules::icons::extract_icon_data_url(
                &req.display_icon,
                &req.install_location,
                &req.uninstall_string,
            )
            .map(|data_url| AppIconEntry {
                id: req.id.clone(),
                data_url,
            })
        })
        .collect()
}

#[cfg(target_os = "windows")]
pub fn list_services_sync() -> Result<Vec<SystemServiceEntry>, AppError> {
    use winreg::enums::*;
    use winreg::RegKey;

    let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
    let services_root = hklm.open_subkey(r"SYSTEM\CurrentControlSet\Services")?;
    let mut list = Vec::new();

    for name in services_root.enum_keys().flatten().take(180) {
        let Ok(svc) = services_root.open_subkey(&name) else {
            continue;
        };
        let svc_type: u32 = svc.get_value("Type").unwrap_or(0);
        // Filter Win32 user-mode services (0x10 / 0x20)
        if svc_type != 0x10 && svc_type != 0x20 {
            continue;
        }
        let start_val: u32 = svc.get_value("Start").unwrap_or(3);
        let start_mode = match start_val {
            2 => "Automatic",
            3 => "Manual",
            4 => "Disabled",
            _ => "Other",
        }
        .to_string();
        let display_name: String = svc
            .get_value("DisplayName")
            .unwrap_or_else(|_| name.clone());

        list.push(SystemServiceEntry {
            is_protected: is_protected_service(&name),
            name,
            display_name,
            status: if start_val == 4 { "Disabled" } else { "Ready" }.to_string(),
            start_mode,
        });
    }

    list.sort_by(|a, b| a.display_name.cmp(&b.display_name));
    Ok(list)
}

#[cfg(not(target_os = "windows"))]
pub fn list_services_sync() -> Result<Vec<SystemServiceEntry>, AppError> {
    Ok(Vec::new())
}

pub fn set_service_start_mode_sync(name: &str, start_mode: &str) -> Result<(), AppError> {
    // [OPTIMASI-#2] Reject protected services and unsafe CLI service names
    if !is_valid_service_name(name) {
        return Err(AppError::Config(format!("Invalid service name: {name}")));
    }
    if is_protected_service(name) {
        return Err(AppError::ProtectedPath(format!(
            "Protected OS service cannot be modified: {name}"
        )));
    }
    #[cfg(target_os = "windows")]
    {
        let sc_mode = match start_mode.to_ascii_lowercase().as_str() {
            "automatic" | "auto" => "auto",
            "manual" | "demand" => "demand",
            "disabled" => "disabled",
            _ => return Err(AppError::Config(format!("Invalid start mode: {start_mode}"))),
        };
        let out = run_hidden_command("sc.exe", &["config", name.trim(), "start=", sc_mode])
            .map_err(|e| AppError::Io(e.to_string()))?;
        if out.status.success() {
            Ok(())
        } else {
            Err(AppError::Io(
                String::from_utf8_lossy(&out.stdout).trim().to_string(),
            ))
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = start_mode;
        Err(AppError::UnsupportedPlatform(
            "Windows Service configuration requires Windows".to_string(),
        ))
    }
}

pub fn list_scheduled_tasks_sync() -> Result<Vec<ScheduledTaskEntry>, AppError> {
    #[cfg(target_os = "windows")]
    {
        let out = run_hidden_command("schtasks.exe", &["/Query", "/FO", "CSV", "/NH"])
            .map_err(|e| AppError::Io(e.to_string()))?;
        let text = String::from_utf8_lossy(&out.stdout);
        let mut tasks = Vec::new();
        for line in text.lines().take(120) {
            let parts: Vec<&str> = line.split(',').collect();
            if parts.len() >= 3 {
                let path = parts[0].trim_matches('"').to_string();
                let state = parts[2].trim_matches('"').to_string();
                if path.is_empty() || path.starts_with(r"\Microsoft\") {
                    continue;
                }
                let name = path.rsplit('\\').next().unwrap_or(&path).to_string();
                tasks.push(ScheduledTaskEntry {
                    name,
                    path,
                    enabled: !state.eq_ignore_ascii_case("Disabled"),
                    state,
                });
            }
        }
        Ok(tasks)
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(Vec::new())
    }
}

#[cfg(target_os = "windows")]
pub fn list_context_menu_items_sync() -> Result<Vec<ContextMenuEntry>, AppError> {
    use winreg::enums::*;
    use winreg::RegKey;

    let hkcr = RegKey::predef(HKEY_CLASSES_ROOT);
    let scopes = [
        ("All files (*)", r"*\shellex\ContextMenuHandlers"),
        ("Folders", r"Directory\shellex\ContextMenuHandlers"),
        ("Desktop / Background", r"Directory\Background\shellex\ContextMenuHandlers"),
    ];

    let mut entries = Vec::new();
    for (scope, sub_path) in scopes {
        let Ok(key) = hkcr.open_subkey(sub_path) else {
            continue;
        };
        for name in key.enum_keys().flatten() {
            let reg_path = format!(r"HKCR\{sub_path}\{name}");
            let enabled = key
                .open_subkey(&name)
                .ok()
                .and_then(|sub| sub.get_value::<String, _>("").ok())
                .is_none_or(|val| !val.starts_with("---"));
            entries.push(ContextMenuEntry {
                id: format!("{sub_path}\\{name}"),
                name,
                scope: scope.to_string(),
                registry_path: reg_path,
                enabled,
            });
        }
    }
    Ok(entries)
}

#[cfg(not(target_os = "windows"))]
pub fn list_context_menu_items_sync() -> Result<Vec<ContextMenuEntry>, AppError> {
    Ok(Vec::new())
}

// Driver scanning and online updating live in `crate::modules::driver_updater`.

#[cfg(target_os = "windows")]
pub fn open_driver_update_settings_sync() -> Result<(), AppError> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    Command::new("cmd")
        .args(["/C", "start", "", "ms-settings:windowsupdate-optionalupdates"])
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|e| AppError::Io(format!("Failed to open Windows Update settings: {e}")))?;
    Ok(())
}

#[cfg(not(target_os = "windows"))]
pub fn open_driver_update_settings_sync() -> Result<(), AppError> {
    Err(AppError::UnsupportedPlatform(
        "Driver update settings is only supported on Windows".to_string(),
    ))
}

#[cfg(test)]
mod tests {
    use super::{
        estimate_startup_impact, is_protected_process, is_protected_service, is_valid_service_name,
        is_valid_winget_id, parse_uninstall_command, parse_winget_upgrades,
        scan_app_leftovers_sync,
    };
    use crate::models::optimizer::StartupImpact;

    #[test]
    fn argument_injection_guards_reject_unsafe_identifiers() {
        assert!(is_valid_winget_id("7zip.7zip"));
        assert!(is_valid_winget_id("Microsoft.VisualStudioCode"));
        assert!(!is_valid_winget_id("--source evil"));
        assert!(!is_valid_winget_id("foo bar"));
        assert!(!is_valid_winget_id(""));

        assert!(is_valid_service_name("Spooler"));
        assert!(!is_valid_service_name("Spooler obj= LocalSystem"));
        assert!(!is_valid_service_name("--help"));
    }

    #[test]
    fn leftover_scan_does_not_flag_shared_vendor_folders() {
        let res = scan_app_leftovers_sync("Microsoft", "", &[]).expect("leftover scan succeeds");
        assert!(res.paths.is_empty());
    }

    #[test]
    fn startup_impact_classifies_heavy_and_light_apps() {
        let (discord_imp, discord_sec) = estimate_startup_impact("Discord", "discord.exe");
        assert_eq!(discord_imp, StartupImpact::High);
        assert!(discord_sec >= 5);

        let (spotify_imp, _) = estimate_startup_impact("Spotify", "spotify.exe");
        assert_eq!(spotify_imp, StartupImpact::Medium);

        let (light_imp, _) = estimate_startup_impact("OneDrive", "onedrive.exe");
        assert_eq!(light_imp, StartupImpact::Low);
    }

    #[test]
    fn protected_process_and_service_guards_block_critical_names() {
        assert!(is_protected_process("csrss.exe"));
        assert!(is_protected_process("LSASS.EXE"));
        assert!(!is_protected_process("chrome.exe"));

        assert!(is_protected_service("WinDefend"));
        assert!(is_protected_service("EventLog"));
        assert!(!is_protected_service("Spooler"));
    }

    #[test]
    fn prepare_silent_args_injects_msi_and_inno_flags_without_duplicates() {
        let mut msi_args = vec!["/X{1234}".to_string()];
        super::prepare_silent_args("msiexec.exe", &mut msi_args, true);
        assert_eq!(msi_args, vec!["/X{1234}", "/qn", "/norestart"]);
        super::prepare_silent_args("msiexec.exe", &mut msi_args, true);
        assert_eq!(msi_args, vec!["/X{1234}", "/qn", "/norestart"]);

        let mut inno_args = Vec::new();
        super::prepare_silent_args(r"C:\Program Files\App\unins000.exe", &mut inno_args, true);
        assert!(inno_args.contains(&"/VERYSILENT".to_string()));
        assert!(inno_args.contains(&"/NORESTART".to_string()));
    }

    #[test]
    fn parses_winget_upgrade_table() {
        let sample = "\
Name               Id                         Version    Available  Source
---------------------------------------------------------------------------
7-Zip 24.08        7zip.7zip                  24.08      24.09      winget
Git                Git.Git                    2.45.1     2.47.0     winget
";
        let apps = parse_winget_upgrades(sample);
        assert_eq!(apps.len(), 2);
        assert_eq!(apps[0].id, "7zip.7zip");
        assert_eq!(apps[0].available_version, "24.09");
        assert_eq!(apps[1].name, "Git");
    }

    #[test]
    fn parses_quoted_unquoted_and_msiexec_uninstall_commands() {
        let (exe1, args1) =
            parse_uninstall_command(r#""C:\Program Files\Demo App\uninstall.exe" /S --all"#)
                .unwrap();
        assert_eq!(exe1, r"C:\Program Files\Demo App\uninstall.exe");
        assert_eq!(args1, vec!["/S", "--all"]);

        let (exe2, args2) =
            parse_uninstall_command(r"MsiExec.exe /I{12345678-1234-1234-1234-1234567890AB}")
                .unwrap();
        assert_eq!(exe2.to_ascii_lowercase(), "msiexec.exe");
        assert_eq!(args2, vec!["/X{12345678-1234-1234-1234-1234567890AB}"]);

        let (exe3, args3) =
            parse_uninstall_command(r"C:\Tools\App\uninst.exe /quiet").unwrap();
        assert_eq!(exe3, r"C:\Tools\App\uninst.exe");
        assert_eq!(args3, vec!["/quiet"]);

        assert!(parse_uninstall_command("").is_none());
        assert!(parse_uninstall_command(r"cmd.exe /c del C:\*").is_none());
    }
}
