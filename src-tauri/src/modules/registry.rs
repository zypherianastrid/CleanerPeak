use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::error::AppError;
use crate::models::registry::{
    FixRegistryReport, RegistryBackupSummary, RegistryCategory, RegistryIssue, RegistryScanResult,
    RegistrySeverity, RestoreRegistryReport,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
struct RegistryBackupManifest {
    backup_id: String,
    created_unix: u64,
    reg_file_path: String,
    restored: bool,
    issues: Vec<RegistryIssue>,
}

fn now_unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn backup_dir() -> PathBuf {
    dirs::data_local_dir()
        .unwrap_or_else(std::env::temp_dir)
        .join("CleanerPeak")
        .join("registry_backups")
}

/// Extracts an explicit executable file path from a Windows command string.
pub fn extract_executable_path(raw_command: &str) -> Option<PathBuf> {
    let trimmed = raw_command.trim();
    if trimmed.is_empty() {
        return None;
    }

    let candidate = if let Some(after_quote) = trimmed.strip_prefix('"') {
        after_quote.split('"').next()?.trim()
    } else if let Some(idx) = trimmed.to_ascii_lowercase().find(".exe") {
        trimmed[..idx + 4].trim()
    } else {
        trimmed.split_whitespace().next()?
    };

    // Only validate absolute local paths (e.g. "C:\..." or "D:\...")
    if candidate.len() >= 3
        && candidate.as_bytes()[0].is_ascii_alphabetic()
        && &candidate[1..3] == ":\\"
    {
        Some(PathBuf::from(candidate))
    } else {
        None
    }
}

pub fn format_reg_file_content(issues: &[RegistryIssue]) -> String {
    let mut lines = vec!["Windows Registry Editor Version 5.00".to_string(), String::new()];
    for issue in issues {
        let hive_full = match issue.hive.as_str() {
            "HKCU" => "HKEY_CURRENT_USER",
            "HKLM" => "HKEY_LOCAL_MACHINE",
            "HKCR" => "HKEY_CLASSES_ROOT",
            other => other,
        };
        lines.push(format!("[{hive_full}\\{}]", issue.key_path));
        if let Some(ref val_name) = issue.value_name {
            let escaped_name = val_name.replace('\\', "\\\\").replace('"', "\\\"");
            let escaped_data = issue.value_data.replace('\\', "\\\\").replace('"', "\\\"");
            if escaped_name.is_empty() {
                lines.push(format!("@=\"{escaped_data}\""));
            } else {
                lines.push(format!("\"{escaped_name}\"=\"{escaped_data}\""));
            }
        }
        lines.push(String::new());
    }
    lines.join("\r\n")
}

#[cfg(target_os = "windows")]
pub fn scan_registry_issues_sync() -> Result<RegistryScanResult, AppError> {
    use winreg::enums::*;
    use winreg::RegKey;

    let mut issues = Vec::new();
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);

    // 1. Broken startup references in HKCU\...\Run
    let run_path = r"Software\Microsoft\Windows\CurrentVersion\Run";
    if let Ok(run_key) = hkcu.open_subkey(run_path) {
        for (name, val) in run_key.enum_values().flatten() {
            let raw = val.to_string();
            if let Some(exe) = extract_executable_path(&raw) {
                if !exe.exists() {
                    issues.push(RegistryIssue {
                        id: format!("run:{name}"),
                        title: "Broken startup reference".to_string(),
                        category: RegistryCategory::StartupReference,
                        severity: RegistrySeverity::Medium,
                        hive: "HKCU".to_string(),
                        key_path: run_path.to_string(),
                        value_name: Some(name.clone()),
                        value_data: raw,
                        display_path: format!(r"HKCU\...\Run\{name}"),
                        reason: format!("Target executable missing: {}", exe.display()),
                    });
                }
            }
        }
    }

    // 2. Obsolete uninstall entries in HKCU\...\Uninstall
    let uninstall_path = r"Software\Microsoft\Windows\CurrentVersion\Uninstall";
    if let Ok(uninst_key) = hkcu.open_subkey(uninstall_path) {
        for sub_name in uninst_key.enum_keys().flatten() {
            if let Ok(app_key) = uninst_key.open_subkey(&sub_name) {
                let install_loc: String = app_key.get_value("InstallLocation").unwrap_or_default();
                let clean_loc = install_loc.trim().trim_matches('"');
                if !clean_loc.is_empty() && !Path::new(clean_loc).exists() {
                    let display_name: String = app_key
                        .get_value("DisplayName")
                        .unwrap_or_else(|_| sub_name.clone());
                    issues.push(RegistryIssue {
                        id: format!("uninst:{sub_name}"),
                        title: format!("Obsolete uninstall entry ({display_name})"),
                        category: RegistryCategory::UninstallEntry,
                        severity: RegistrySeverity::Medium,
                        hive: "HKCU".to_string(),
                        key_path: format!(r"{uninstall_path}\{sub_name}"),
                        value_name: Some("InstallLocation".to_string()),
                        value_data: install_loc.clone(),
                        display_path: format!(r"HKCU\...\Uninstall\{sub_name}"),
                        reason: format!("Install folder missing: {clean_loc}"),
                    });
                }
            }
        }
    }

    // 3. Orphaned App Paths in HKLM\...\App Paths
    let app_paths = r"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths";
    if let Ok(ap_key) = hklm.open_subkey(app_paths) {
        for sub_name in ap_key.enum_keys().flatten().take(120) {
            if let Ok(item) = ap_key.open_subkey(&sub_name) {
                let target: String = item.get_value("").unwrap_or_default();
                if let Some(exe) = extract_executable_path(&target) {
                    if !exe.exists() {
                        issues.push(RegistryIssue {
                            id: format!("apppath:{sub_name}"),
                            title: "Orphaned app path".to_string(),
                            category: RegistryCategory::AppPath,
                            severity: RegistrySeverity::Low,
                            hive: "HKLM".to_string(),
                            key_path: format!(r"{app_paths}\{sub_name}"),
                            value_name: Some(String::new()),
                            value_data: target,
                            display_path: format!(r"HKLM\...\App Paths\{sub_name}"),
                            reason: format!("Executable missing: {}", exe.display()),
                        });
                    }
                }
            }
        }
    }

    Ok(RegistryScanResult {
        issue_count: issues.len() as u32,
        issues,
        backup_ready: true,
    })
}

#[cfg(not(target_os = "windows"))]
pub fn scan_registry_issues_sync() -> Result<RegistryScanResult, AppError> {
    Ok(RegistryScanResult {
        issue_count: 0,
        issues: Vec::new(),
        backup_ready: true,
    })
}

pub fn create_backup_in_dir(dir: &Path, issues: &[RegistryIssue]) -> Result<RegistryBackupSummary, AppError> {
    std::fs::create_dir_all(dir)?;
    let backup_id = uuid::Uuid::new_v4().to_string();
    let created_unix = now_unix_secs();

    let reg_path = dir.join(format!("{backup_id}.reg"));
    let json_path = dir.join(format!("{backup_id}.json"));

    let reg_content = format_reg_file_content(issues);
    std::fs::write(&reg_path, reg_content)?;

    let manifest = RegistryBackupManifest {
        backup_id: backup_id.clone(),
        created_unix,
        reg_file_path: reg_path.to_string_lossy().to_string(),
        restored: false,
        issues: issues.to_vec(),
    };
    std::fs::write(&json_path, serde_json::to_string_pretty(&manifest).unwrap_or_default())?;

    Ok(RegistryBackupSummary {
        backup_id,
        created_unix,
        entry_count: issues.len() as u32,
        reg_file_path: reg_path.to_string_lossy().to_string(),
        restored: false,
    })
}

pub fn list_backups_in_dir(dir: &Path) -> Result<Vec<RegistryBackupSummary>, AppError> {
    if !dir.exists() {
        return Ok(Vec::new());
    }
    let mut out = Vec::new();
    for entry in std::fs::read_dir(dir)?.flatten() {
        let p = entry.path();
        if p.extension().and_then(|s| s.to_str()) == Some("json") {
            if let Ok(raw) = std::fs::read_to_string(&p) {
                if let Ok(m) = serde_json::from_str::<RegistryBackupManifest>(&raw) {
                    out.push(RegistryBackupSummary {
                        backup_id: m.backup_id,
                        created_unix: m.created_unix,
                        entry_count: m.issues.len() as u32,
                        reg_file_path: m.reg_file_path,
                        restored: m.restored,
                    });
                }
            }
        }
    }
    out.sort_by_key(|a| std::cmp::Reverse(a.created_unix));
    Ok(out)
}

#[cfg(target_os = "windows")]
fn apply_registry_deletion(issue: &RegistryIssue) -> Result<(), AppError> {
    use winreg::enums::*;
    use winreg::RegKey;

    let root = match issue.hive.as_str() {
        "HKCU" => RegKey::predef(HKEY_CURRENT_USER),
        "HKLM" => RegKey::predef(HKEY_LOCAL_MACHINE),
        other => {
            return Err(AppError::Config(format!("Unsupported hive: {other}")));
        }
    };

    let (key, _disp) = root.create_subkey(&issue.key_path)?;
    if let Some(ref val_name) = issue.value_name {
        key.delete_value(val_name)?;
    }
    Ok(())
}

#[cfg(not(target_os = "windows"))]
fn apply_registry_deletion(_issue: &RegistryIssue) -> Result<(), AppError> {
    Err(AppError::UnsupportedPlatform(
        "Registry modifications are only available on Windows".to_string(),
    ))
}

#[cfg(target_os = "windows")]
fn apply_registry_restore(issue: &RegistryIssue) -> Result<(), AppError> {
    use winreg::enums::*;
    use winreg::RegKey;

    let root = match issue.hive.as_str() {
        "HKCU" => RegKey::predef(HKEY_CURRENT_USER),
        "HKLM" => RegKey::predef(HKEY_LOCAL_MACHINE),
        other => {
            return Err(AppError::Config(format!("Unsupported hive: {other}")));
        }
    };

    let (key, _disp) = root.create_subkey(&issue.key_path)?;
    if let Some(ref val_name) = issue.value_name {
        key.set_value(val_name, &issue.value_data)?;
    }
    Ok(())
}

#[cfg(not(target_os = "windows"))]
fn apply_registry_restore(_issue: &RegistryIssue) -> Result<(), AppError> {
    Err(AppError::UnsupportedPlatform(
        "Registry restore is only available on Windows".to_string(),
    ))
}

pub fn fix_registry_issues_sync(
    issues: &[RegistryIssue],
    dry_run: bool,
) -> Result<FixRegistryReport, AppError> {
    if issues.is_empty() || dry_run {
        return Ok(FixRegistryReport {
            backup_id: None,
            dry_run,
            fixed_count: issues.len() as u32,
            failed_count: 0,
        });
    }

    // MANDATORY: Always create full backup BEFORE touching any registry value
    let backup = create_backup_in_dir(&backup_dir(), issues)?;
    let mut fixed_count = 0u32;
    let mut failed_count = 0u32;

    for issue in issues {
        match apply_registry_deletion(issue) {
            Ok(()) => fixed_count += 1,
            Err(err) => {
                tracing::warn!(error = %err, key = %issue.display_path, "Registry fix failed");
                failed_count += 1;
            }
        }
    }

    Ok(FixRegistryReport {
        backup_id: Some(backup.backup_id),
        dry_run: false,
        fixed_count,
        failed_count,
    })
}

pub fn restore_registry_backup_sync(backup_id: &str) -> Result<RestoreRegistryReport, AppError> {
    let dir = backup_dir();
    let json_path = dir.join(format!("{backup_id}.json"));
    if !json_path.exists() {
        return Err(AppError::NotFound(format!(
            "Registry backup '{backup_id}' not found"
        )));
    }
    let raw = std::fs::read_to_string(&json_path)?;
    let mut manifest: RegistryBackupManifest = serde_json::from_str(&raw)
        .map_err(|e| AppError::Config(format!("Corrupt backup manifest: {e}")))?;

    let mut restored_count = 0u32;
    let mut failed_count = 0u32;
    for issue in &manifest.issues {
        match apply_registry_restore(issue) {
            Ok(()) => restored_count += 1,
            Err(err) => {
                tracing::warn!(error = %err, key = %issue.display_path, "Registry restore failed");
                failed_count += 1;
            }
        }
    }

    manifest.restored = true;
    std::fs::write(&json_path, serde_json::to_string_pretty(&manifest).unwrap_or_default())?;

    Ok(RestoreRegistryReport {
        backup_id: backup_id.to_string(),
        restored_count,
        failed_count,
    })
}

pub fn list_registry_backups_sync() -> Result<Vec<RegistryBackupSummary>, AppError> {
    list_backups_in_dir(&backup_dir())
}

#[cfg(test)]
mod tests {
    use super::{
        create_backup_in_dir, extract_executable_path, fix_registry_issues_sync,
        format_reg_file_content, list_backups_in_dir,
    };
    use crate::models::registry::{RegistryCategory, RegistryIssue, RegistrySeverity};
    use std::path::PathBuf;

    fn sample_issue() -> RegistryIssue {
        RegistryIssue {
            id: "run:Updater".to_string(),
            title: "Broken startup reference".to_string(),
            category: RegistryCategory::StartupReference,
            severity: RegistrySeverity::Medium,
            hive: "HKCU".to_string(),
            key_path: r"Software\Microsoft\Windows\CurrentVersion\Run".to_string(),
            value_name: Some("Updater".to_string()),
            value_data: r#""C:\Program Files\Missing\updater.exe" --silent"#.to_string(),
            display_path: r"HKCU\...\Run\Updater".to_string(),
            reason: "Missing target".to_string(),
        }
    }

    #[test]
    fn extracts_quoted_and_unquoted_windows_executables() {
        assert_eq!(
            extract_executable_path(r#""C:\Tools\app.exe" --minimized"#),
            Some(PathBuf::from(r"C:\Tools\app.exe"))
        );
        assert_eq!(
            extract_executable_path(r"D:\Games\launcher.exe -no-gui"),
            Some(PathBuf::from(r"D:\Games\launcher.exe"))
        );
        assert_eq!(extract_executable_path("rundll32.exe shell32.dll"), None);
    }

    #[test]
    fn formats_valid_reg_backup_and_persists_manifest() {
        let dir = std::env::temp_dir().join(format!("cp_reg_bk_{}", uuid::Uuid::new_v4()));
        let issues = vec![sample_issue()];
        let reg_text = format_reg_file_content(&issues);
        assert!(reg_text.starts_with("Windows Registry Editor Version 5.00"));
        assert!(reg_text.contains(r"[HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Run]"));

        let summary = create_backup_in_dir(&dir, &issues).unwrap();
        assert_eq!(summary.entry_count, 1);

        let listed = list_backups_in_dir(&dir).unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].backup_id, summary.backup_id);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn dry_run_fix_creates_no_backup_and_modifies_nothing() {
        let res = fix_registry_issues_sync(&[sample_issue()], true).unwrap();
        assert!(res.dry_run);
        assert_eq!(res.backup_id, None);
        assert_eq!(res.fixed_count, 1);
    }
}
