use std::cmp::Ordering;
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::process::Command;

use serde::Deserialize;
use tauri::AppHandle;
use tauri_specta::Event;

use crate::error::AppError;
use crate::models::disk::OperationProgressEvent;
use crate::models::optimizer::{
    DriverEntry, DriverInstallItemResult, DriverInstallReport, DriverUpdateTarget,
};
use crate::modules::driver_sources::{
    load_provenance_map, resolve_vendor_portal, save_provenance_record, DriverProvenanceRecord,
};
#[cfg(target_os = "windows")]
use crate::modules::driver_sources::inspect_file_sha256_and_signature;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedOnlineDriverUpdate {
    pub device_name: String,
    pub hardware_id: String,
    pub available_version: Option<String>,
    pub available_date: Option<String>,
    pub download_size_bytes: Option<u64>,
    pub update_source: String,
    pub update_id: String,
    pub driver_class: Option<String>,
    pub provider: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct DirectCatalogRawItem {
    hardware_id: Option<String>,
    title: Option<String>,
    version: Option<String>,
    date: Option<String>,
    size_bytes: Option<u64>,
    update_id: Option<String>,
    classification: Option<String>,
}

fn emit_progress(
    app: &AppHandle,
    operation: &str,
    phase: &str,
    current_path: impl Into<String>,
    processed: u64,
    total: u64,
    progress_percent: f64,
) {
    let _ = OperationProgressEvent {
        operation: operation.to_string(),
        phase: phase.to_string(),
        current_path: current_path.into(),
        processed,
        total,
        bytes_processed: 0,
        progress_percent,
    }
    .emit(app);
}

pub fn normalize_hw_id(raw: &str) -> String {
    let upper = raw.trim().to_ascii_uppercase();
    if let (Some(ven_idx), Some(dev_idx)) = (upper.find("VEN_"), upper.find("DEV_")) {
        let ven = upper.get(ven_idx..ven_idx + 8).unwrap_or("");
        let dev = upper.get(dev_idx..dev_idx + 8).unwrap_or("");
        if !ven.is_empty() && !dev.is_empty() {
            return format!("{ven}&{dev}");
        }
    }
    if let (Some(vid_idx), Some(pid_idx)) = (upper.find("VID_"), upper.find("PID_")) {
        let vid = upper.get(vid_idx..vid_idx + 8).unwrap_or("");
        let pid = upper.get(pid_idx..pid_idx + 8).unwrap_or("");
        if !vid.is_empty() && !pid.is_empty() {
            return format!("{vid}&{pid}");
        }
    }
    upper
}

pub fn compare_versions(a: &str, b: &str) -> Ordering {
    let parse = |s: &str| -> Vec<u64> {
        s.trim()
            .split('.')
            .map(|p| p.trim().parse::<u64>().unwrap_or(0))
            .collect()
    };
    let va = parse(a);
    let vb = parse(b);
    let len = va.len().max(vb.len());
    for i in 0..len {
        let xa = *va.get(i).unwrap_or(&0);
        let xb = *vb.get(i).unwrap_or(&0);
        match xa.cmp(&xb) {
            Ordering::Equal => continue,
            non_eq => return non_eq,
        }
    }
    Ordering::Equal
}

pub fn parse_sdio_log_updates(log_text: &str) -> Vec<ParsedOnlineDriverUpdate> {
    let mut updates = Vec::new();
    let mut seen = HashSet::new();

    for line in log_text.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let lower = trimmed.to_ascii_lowercase();
        if !lower.contains("driverpack") && !lower.contains("update") && !lower.contains(".inf") {
            continue;
        }
        if let Some(rest) = trimmed
            .strip_prefix("Update:")
            .or_else(|| trimmed.strip_prefix("Match:"))
        {
            let parts: Vec<&str> = rest.split('|').map(|p| p.trim()).collect();
            if parts.len() >= 2 {
                let device_name = parts[0].to_string();
                let hardware_id = parts[1].to_string();
                let available_version = parts
                    .get(2)
                    .filter(|s| !s.is_empty())
                    .map(|s| s.to_string());
                let available_date = parts
                    .get(3)
                    .filter(|s| !s.is_empty())
                    .map(|s| s.to_string());
                let update_id = parts
                    .get(4)
                    .filter(|s| !s.is_empty())
                    .map(|s| s.to_string())
                    .unwrap_or_else(|| hardware_id.clone());
                let download_size_bytes = parts.get(5).and_then(|s| s.parse::<u64>().ok());

                let dedup = format!("{device_name}|{update_id}");
                if seen.insert(dedup) {
                    updates.push(ParsedOnlineDriverUpdate {
                        device_name,
                        hardware_id,
                        available_version,
                        available_date,
                        download_size_bytes,
                        update_source: "sdio".to_string(),
                        update_id,
                        driver_class: None,
                        provider: None,
                    });
                }
            }
        }
    }

    updates
}

pub fn parse_direct_catalog_updates(json_text: &str) -> Vec<ParsedOnlineDriverUpdate> {
    let trimmed = json_text.trim();
    if trimmed.is_empty() || trimmed == "null" {
        return Vec::new();
    }

    let raw_items: Vec<DirectCatalogRawItem> = if trimmed.starts_with('[') {
        serde_json::from_str(trimmed).unwrap_or_default()
    } else if trimmed.starts_with('{') {
        serde_json::from_str::<DirectCatalogRawItem>(trimmed)
            .map(|item| vec![item])
            .unwrap_or_default()
    } else {
        Vec::new()
    };

    raw_items
        .into_iter()
        .filter_map(|item| {
            let update_id = item.update_id?.trim().to_string();
            let hardware_id = item.hardware_id?.trim().to_string();
            if update_id.is_empty() || hardware_id.is_empty() {
                return None;
            }
            let title = item.title.unwrap_or_default().trim().to_string();
            let version = item.version.filter(|s| !s.trim().is_empty())?;

            Some(ParsedOnlineDriverUpdate {
                device_name: if title.is_empty() {
                    hardware_id.clone()
                } else {
                    title
                },
                hardware_id,
                available_version: Some(version),
                available_date: item.date.filter(|s| !s.trim().is_empty()),
                download_size_bytes: item.size_bytes.filter(|&b| b > 0),
                update_source: "direct_catalog".to_string(),
                update_id,
                driver_class: item.classification.filter(|s| !s.trim().is_empty()),
                provider: None,
            })
        })
        .collect()
}

#[cfg(target_os = "windows")]
pub fn scan_local_drivers() -> Result<Vec<DriverEntry>, AppError> {
    use winreg::enums::*;
    use winreg::RegKey;

    let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
    let class_root = hklm.open_subkey(r"SYSTEM\CurrentControlSet\Control\Class")?;
    let mut drivers = Vec::new();
    let mut seen = HashSet::new();

    for class_guid in class_root.enum_keys().flatten() {
        let Ok(class_key) = class_root.open_subkey(&class_guid) else {
            continue;
        };
        let class_name: String = class_key
            .get_value("Class")
            .unwrap_or_else(|_| "System Device".to_string());

        for instance in class_key.enum_keys().flatten() {
            if !instance.chars().all(|c| c.is_ascii_digit()) {
                continue;
            }
            let Ok(dev_key) = class_key.open_subkey(&instance) else {
                continue;
            };
            let device_name: String = dev_key.get_value("DriverDesc").unwrap_or_default();
            if device_name.trim().is_empty() {
                continue;
            }
            let provider: String = dev_key
                .get_value("ProviderName")
                .unwrap_or_else(|_| "Unknown".to_string());
            let driver_version: String = dev_key
                .get_value("DriverVersion")
                .unwrap_or_else(|_| "—".to_string());
            let driver_date: String = dev_key
                .get_value("DriverDate")
                .unwrap_or_else(|_| "—".to_string());
            let inf_name: String = dev_key.get_value("InfPath").unwrap_or_default();
            let hardware_id: String = dev_key.get_value("MatchingDeviceId").unwrap_or_default();

            let dedup_key = format!("{device_name}|{driver_version}");
            if !seen.insert(dedup_key) {
                continue;
            }

            let status = if provider.eq_ignore_ascii_case("Unknown") || inf_name.is_empty() {
                "unsigned".to_string()
            } else {
                "up_to_date".to_string()
            };

            let vendor_match = resolve_vendor_portal(&hardware_id, &provider, &device_name);
            drivers.push(DriverEntry {
                id: format!("{class_guid}\\{instance}"),
                device_name,
                provider,
                driver_version,
                driver_date,
                device_class: class_name.clone(),
                inf_name,
                status,
                hardware_id,
                available_version: None,
                available_date: None,
                download_size_bytes: None,
                update_source: None,
                update_id: None,
                source_priority: None,
                source_url: None,
                vendor_portal_url: vendor_match.map(|(_, url)| url),
                supported_os: Some("Windows 10 / 11 x64".to_string()),
                validation_status: None,
                sha256: None,
                signature_status: None,
            });
        }
    }

    drivers.sort_by(|a, b| {
        a.device_name
            .to_lowercase()
            .cmp(&b.device_name.to_lowercase())
    });
    Ok(drivers)
}

#[cfg(not(target_os = "windows"))]
pub fn scan_local_drivers() -> Result<Vec<DriverEntry>, AppError> {
    Ok(Vec::new())
}

#[cfg(target_os = "windows")]
fn sdio_base_dir() -> PathBuf {
    dirs::data_local_dir()
        .unwrap_or_else(|| PathBuf::from(r"C:\ProgramData"))
        .join("CleanerPeak")
        .join("sdio")
}

#[cfg(target_os = "windows")]
fn find_sdio_executable(sdio_dir: &Path) -> Option<PathBuf> {
    for candidate in ["SDIO_x64.exe", "SDIO.exe"] {
        let p = sdio_dir.join(candidate);
        if p.is_file() {
            return Some(p);
        }
    }
    if let Ok(entries) = std::fs::read_dir(sdio_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                let lower = name.to_ascii_lowercase();
                if lower.starts_with("sdio") && lower.ends_with(".exe") {
                    return Some(path);
                }
            }
        }
    }
    None
}

#[cfg(target_os = "windows")]
fn ensure_sdio_executable(app: &AppHandle, sdio_dir: &Path) -> Option<PathBuf> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    if let Some(existing) = find_sdio_executable(sdio_dir) {
        return Some(existing);
    }

    let _ = std::fs::create_dir_all(sdio_dir);
    emit_progress(
        app,
        "driver_scan",
        "running",
        "Checking SDIO online index engine...",
        0,
        0,
        30.0,
    );

    let zip_path = sdio_dir.join("sdio_portable.zip");
    let ps_script = format!(
        "$ProgressPreference='SilentlyContinue'; \
        $ErrorActionPreference='Stop'; \
        $dir='{dir}'; \
        $zip='{zip}'; \
        $urls=@('https://sourceforge.net/projects/snappy-driver-installer-origin/files/latest/download'); \
        try {{ \
          $page=(Invoke-WebRequest -UseBasicParsing -TimeoutSec 6 'https://www.glenn.delahoy.com/snappy-driver-installer-origin/').Content; \
          $m=[regex]::Match($page,'https://[^\"'']+SDIO[^\"'']+\\.zip'); \
          if($m.Success){{ $urls=@($m.Value)+$urls }} \
        }} catch {{}}; \
        foreach($u in $urls){{ \
          try {{ \
            Invoke-WebRequest -UseBasicParsing -TimeoutSec 12 -Uri $u -OutFile $zip; \
            if((Get-Item $zip).Length -gt 500000){{ \
              Expand-Archive -Path $zip -DestinationPath $dir -Force; \
              Remove-Item $zip -Force -ErrorAction SilentlyContinue; \
              break \
            }} \
          }} catch {{}} \
        }}",
        dir = sdio_dir.to_string_lossy().replace('\'', "''"),
        zip = zip_path.to_string_lossy().replace('\'', "''"),
    );

    let _ = Command::new("powershell")
        .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &ps_script])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    find_sdio_executable(sdio_dir)
}

#[cfg(target_os = "windows")]
fn run_sdio_index_scan(app: &AppHandle, sdio_dir: &Path, exe: &Path) -> Vec<ParsedOnlineDriverUpdate> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let drivers_dir = sdio_dir.join("drivers");
    let index_dir = sdio_dir.join("indexes");
    let log_dir = sdio_dir.join("logs");
    let tmp_dir = sdio_dir.join("tmp");
    for d in [&drivers_dir, &index_dir, &log_dir, &tmp_dir] {
        let _ = std::fs::create_dir_all(d);
    }

    emit_progress(
        app,
        "driver_scan",
        "running",
        "Fetching SDIO lightweight online driver indexes (~10 MB)...",
        0,
        0,
        50.0,
    );

    let script_path = tmp_dir.join("scan_indexes.txt");
    let script_body = format!(
        "drpdir \"{}\"\nindexdir \"{}\"\nlogdir \"{}\"\nextractdir \"{}\"\nlogging on\nverbose 8192\ninit\ncheckupdates\nend\n",
        drivers_dir.display(),
        index_dir.display(),
        log_dir.display(),
        tmp_dir.display()
    );
    if std::fs::write(&script_path, script_body).is_err() {
        return Vec::new();
    }

    let arg = format!("-script:\"{}\"", script_path.display());
    let ps_cmd = format!(
        "$p = Start-Process -FilePath '{}' -ArgumentList '{}' -PassThru -WindowStyle Hidden; \
         if (-not $p.WaitForExit(35000)) {{ try {{ $p.Kill() }} catch {{}} }}",
        exe.to_string_lossy().replace('\'', "''"),
        arg.replace('\'', "''"),
    );
    let _ = Command::new("powershell")
        .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &ps_cmd])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    let mut latest_log: Option<(std::time::SystemTime, PathBuf)> = None;
    if let Ok(entries) = std::fs::read_dir(&log_dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.extension().and_then(|e| e.to_str()) == Some("log") {
                if let Ok(meta) = entry.metadata() {
                    if let Ok(mtime) = meta.modified() {
                        if latest_log.as_ref().map_or(true, |(t, _)| mtime > *t) {
                            latest_log = Some((mtime, p));
                        }
                    }
                }
            }
        }
    }

    latest_log
        .and_then(|(_, path)| std::fs::read_to_string(path).ok())
        .map(|content| parse_sdio_log_updates(&content))
        .unwrap_or_default()
}

/// Queries the public HTTPS Driver Catalog directly (does NOT use Windows Update service / wuauserv).
/// Works even when Windows Update is paused or completely disabled on the PC.
#[cfg(target_os = "windows")]
fn query_direct_catalog_updates(
    app: &AppHandle,
    local_drivers: &[DriverEntry],
) -> Vec<ParsedOnlineDriverUpdate> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let mut hw_queries: Vec<(String, String)> = Vec::new();
    let mut seen_norm = HashSet::new();

    for d in local_drivers {
        let norm = normalize_hw_id(&d.hardware_id);
        let upper = d.hardware_id.trim().to_ascii_uppercase();
        if (upper.starts_with("PCI\\") || upper.starts_with("USB\\") || upper.starts_with("HDAUDIO\\"))
            && !norm.is_empty()
            && seen_norm.insert(norm.clone())
        {
            // Prefer VEN_xxxx&DEV_xxxx or full short hardware id for accurate catalog search
            let query_token = if upper.starts_with("PCI\\") && upper.len() >= 21 {
                upper[..21].to_string()
            } else {
                d.hardware_id.trim().to_string()
            };
            hw_queries.push((d.hardware_id.clone(), query_token));
        }
    }

    // Cap to top 20 hardware devices for fast online response
    hw_queries.truncate(20);
    if hw_queries.is_empty() {
        return Vec::new();
    }

    emit_progress(
        app,
        "driver_scan",
        "running",
        format!(
            "Checking {} hardware IDs via Direct HTTPS Driver Catalog...",
            hw_queries.len()
        ),
        0,
        hw_queries.len() as u64,
        72.0,
    );

    let pairs_json = serde_json::to_string(
        &hw_queries
            .iter()
            .map(|(hw, q)| serde_json::json!({ "hw": hw, "q": q }))
            .collect::<Vec<_>>(),
    )
    .unwrap_or_else(|_| "[]".to_string());

    let ps_script = format!(
        "$ProgressPreference='SilentlyContinue'\n\
        $ErrorActionPreference='SilentlyContinue'\n\
        $queries = '{json}' | ConvertFrom-Json\n\
        $results = @()\n\
        foreach ($item in $queries) {{\n\
          $enc = [uri]::EscapeDataString($item.q)\n\
          $url = \"https://www.catalog.update.microsoft.com/Search.aspx?q=$enc\"\n\
          try {{\n\
            $resp = Invoke-WebRequest -UseBasicParsing -TimeoutSec 8 -Uri $url\n\
            $rows = [regex]::Matches($resp.Content, '<tr[^>]+id=\"([0-9a-fA-F-]{{36}})_R(\\d+)\"[\\s\\S]*?</tr>')\n\
            foreach ($m in $rows) {{\n\
              $uid = $m.Groups[1].Value\n\
              $rIdx = $m.Groups[2].Value\n\
              $row = $m.Value\n\
              $osM    = [regex]::Match($row, \"id=\"\"$uid`_C2_R$rIdx\"\"[^>]*>([\\s\\S]*?)</td>\")\n\
              $osText = ($osM.Groups[1].Value -replace '<[^>]+>','').Trim()\n\
              if ($osText -match 'Server|ARM64|Itanium|X86' -and $osText -notmatch 'Windows 10|Windows 11') {{ continue }}\n\
              if ($osText -and ($osText -notmatch 'Windows 10|Windows 11')) {{ continue }}\n\
              $titleM = [regex]::Match($row, \"id='$uid`_link'[^>]*>([\\s\\S]*?)</a>\")\n\
              $classM = [regex]::Match($row, \"id=\"\"$uid`_C3_R$rIdx\"\"[^>]*>([\\s\\S]*?)</td>\")\n\
              $dateM  = [regex]::Match($row, \"id=\"\"$uid`_C4_R$rIdx\"\"[^>]*>([\\s\\S]*?)</td>\")\n\
              $verM   = [regex]::Match($row, \"id=\"\"$uid`_C5_R$rIdx\"\"[^>]*>([\\s\\S]*?)</td>\")\n\
              $sizeM  = [regex]::Match($row, \"id=\"\"$uid`_originalSize\"\"[^>]*>(\\d+)</span>\")\n\
              $results += [PSCustomObject]@{{ \n\
                HardwareId = [string]$item.hw\n\
                Title = ($titleM.Groups[1].Value -replace '<[^>]+>','').Trim()\n\
                Classification = ($classM.Groups[1].Value -replace '<[^>]+>','').Trim()\n\
                Date = ($dateM.Groups[1].Value -replace '<[^>]+>','').Trim()\n\
                Version = ($verM.Groups[1].Value -replace '<[^>]+>','').Trim()\n\
                SizeBytes = if ($sizeM.Success) {{ [uint64]$sizeM.Groups[1].Value }} else {{ 0 }}\n\
                UpdateId = $uid\n\
              }}\n\
              break\n\
            }}\n\
          }} catch {{}}\n\
        }}\n\
        $results | ConvertTo-Json -Depth 3 -Compress",
        json = pairs_json.replace('\'', "''")
    );

    let output = Command::new("powershell")
        .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &ps_script])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    match output {
        Ok(out) if out.status.success() => {
            let stdout = String::from_utf8_lossy(&out.stdout);
            parse_direct_catalog_updates(&stdout)
        }
        _ => Vec::new(),
    }
}

fn merge_online_updates(
    mut drivers: Vec<DriverEntry>,
    online_updates: Vec<ParsedOnlineDriverUpdate>,
) -> Vec<DriverEntry> {
    let mut by_hw: HashMap<String, usize> = HashMap::new();
    let mut by_name: HashMap<String, usize> = HashMap::new();

    for (idx, d) in drivers.iter().enumerate() {
        let norm_hw = normalize_hw_id(&d.hardware_id);
        if !norm_hw.is_empty() {
            by_hw.entry(norm_hw).or_insert(idx);
        }
        by_name
            .entry(d.device_name.trim().to_ascii_lowercase())
            .or_insert(idx);
    }

    for upd in online_updates {
        let norm_hw = normalize_hw_id(&upd.hardware_id);
        let matched_idx = (!norm_hw.is_empty())
            .then(|| by_hw.get(&norm_hw).copied())
            .flatten()
            .or_else(|| {
                by_name
                    .get(&upd.device_name.trim().to_ascii_lowercase())
                    .copied()
            });

        if let Some(idx) = matched_idx {
            let entry = &mut drivers[idx];
            let is_newer = match (&upd.available_version, entry.driver_version.as_str()) {
                (Some(avail), cur) if !cur.is_empty() && cur != "—" => {
                    compare_versions(avail, cur) == Ordering::Greater
                }
                (Some(_), _) => true,
                _ => upd.update_source == "sdio",
            };
            if is_newer && entry.status != "update_available" {
                let is_sdio = upd.update_source == "sdio";
                entry.status = "update_available".to_string();
                entry.available_version = upd.available_version;
                entry.available_date = upd.available_date;
                entry.download_size_bytes = upd.download_size_bytes;
                entry.source_priority = Some(if is_sdio { 4 } else { 1 });
                entry.source_url = Some(if is_sdio {
                    "https://www.glenn.delahoy.com/snappy-driver-installer-origin/".to_string()
                } else {
                    format!(
                        "https://www.catalog.update.microsoft.com/ScopedViewInline.aspx?updateid={}",
                        upd.update_id
                    )
                });
                entry.validation_status = Some(if is_sdio {
                    "whql_or_sdio_index".to_string()
                } else {
                    "catalog_whql_signed".to_string()
                });
                entry.update_source = Some(upd.update_source);
                entry.update_id = Some(upd.update_id);
            }
        }
    }

    let prov_map = load_provenance_map();
    for entry in &mut drivers {
        let norm = normalize_hw_id(&entry.hardware_id);
        if let Some(rec) = prov_map.get(&norm) {
            entry.sha256 = Some(rec.sha256.clone());
            entry.signature_status = Some(rec.signature_status.clone());
            if entry.source_url.is_none() {
                entry.source_url = Some(rec.original_url.clone());
            }
        }
    }

    drivers.sort_by(|a, b| {
        let rank = |s: &str| match s {
            "update_available" => 0,
            "unsigned" => 1,
            _ => 2,
        };
        rank(&a.status)
            .cmp(&rank(&b.status))
            .then_with(|| a.device_name.to_lowercase().cmp(&b.device_name.to_lowercase()))
    });

    drivers
}

#[cfg(target_os = "windows")]
pub fn scan_drivers_online_sync(app: &AppHandle) -> Result<Vec<DriverEntry>, AppError> {
    emit_progress(
        app,
        "driver_scan",
        "running",
        "Scanning installed hardware drivers & Hardware IDs...",
        0,
        0,
        15.0,
    );

    let local_drivers = scan_local_drivers()?;
    let sdio_dir = sdio_base_dir();

    let mut online_updates = if let Some(exe) = ensure_sdio_executable(app, &sdio_dir) {
        run_sdio_index_scan(app, &sdio_dir, &exe)
    } else {
        Vec::new()
    };

    if online_updates.is_empty() {
        online_updates = query_direct_catalog_updates(app, &local_drivers);
    }

    let merged = merge_online_updates(local_drivers, online_updates);
    let count = merged.len() as u64;
    emit_progress(app, "driver_scan", "completed", "", count, count, 100.0);
    Ok(merged)
}

#[cfg(not(target_os = "windows"))]
pub fn scan_drivers_online_sync(app: &AppHandle) -> Result<Vec<DriverEntry>, AppError> {
    emit_progress(app, "driver_scan", "completed", "", 0, 0, 100.0);
    Ok(Vec::new())
}

#[cfg(target_os = "windows")]
pub fn install_driver_updates_sync(
    app: &AppHandle,
    targets: Vec<DriverUpdateTarget>,
) -> Result<DriverInstallReport, AppError> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    if targets.is_empty() {
        return Err(AppError::Config(
            "Select at least one driver update to install.".to_string(),
        ));
    }

    let total = targets.len() as u64;
    emit_progress(
        app,
        "driver_update",
        "running",
        format!("Preparing direct download for {total} driver update(s)..."),
        0,
        total,
        10.0,
    );

    let mut results = Vec::new();
    let mut reboot_required = false;

    let sdio_targets: Vec<&DriverUpdateTarget> = targets
        .iter()
        .filter(|t| t.update_source.eq_ignore_ascii_case("sdio"))
        .collect();
    let catalog_targets: Vec<&DriverUpdateTarget> = targets
        .iter()
        .filter(|t| !t.update_source.eq_ignore_ascii_case("sdio"))
        .collect();

    if !sdio_targets.is_empty() {
        let sdio_dir = sdio_base_dir();
        if let Some(exe) = find_sdio_executable(&sdio_dir) {
            emit_progress(
                app,
                "driver_update",
                "running",
                "Downloading & installing selected driver pack(s) via SDIO...",
                0,
                total,
                40.0,
            );
            let tmp_dir = sdio_dir.join("tmp");
            let _ = std::fs::create_dir_all(&tmp_dir);
            let script_path = tmp_dir.join("install_selected.txt");
            let script_body = format!(
                "drpdir \"{}\"\nindexdir \"{}\"\nlogdir \"{}\"\nextractdir \"{}\"\nlogging on\ninit\nget driverpacks updates\ninstall\nend\n",
                sdio_dir.join("drivers").display(),
                sdio_dir.join("indexes").display(),
                sdio_dir.join("logs").display(),
                tmp_dir.display()
            );
            let _ = std::fs::write(&script_path, script_body);

            let arg = format!("-script:\"{}\"", script_path.display());
            let ps_cmd = format!(
                "$p = Start-Process -FilePath '{}' -ArgumentList '{}' -Verb RunAs -WindowStyle Hidden -PassThru -Wait; exit $p.ExitCode",
                exe.to_string_lossy().replace('\'', "''"),
                arg.replace('\'', "''"),
            );
            let status = Command::new("powershell")
                .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &ps_cmd])
                .creation_flags(CREATE_NO_WINDOW)
                .status();

            let ok = status.map(|s| s.success()).unwrap_or(false);
            for t in sdio_targets {
                results.push(DriverInstallItemResult {
                    id: t.id.clone(),
                    device_name: t.device_name.clone(),
                    success: ok,
                    reboot_required: ok,
                    message: if ok {
                        "Downloaded and installed via SDIO".to_string()
                    } else {
                        "SDIO installation cancelled or failed (Admin privileges required)".to_string()
                    },
                });
                if ok {
                    reboot_required = true;
                }
            }
        } else {
            for t in sdio_targets {
                results.push(DriverInstallItemResult {
                    id: t.id.clone(),
                    device_name: t.device_name.clone(),
                    success: false,
                    reboot_required: false,
                    message: "SDIO executable not found; run Scan Drivers first.".to_string(),
                });
            }
        }
    }

    if !catalog_targets.is_empty() {
        let cache_dir = sdio_base_dir().join("cab_cache");
        let _ = std::fs::create_dir_all(&cache_dir);

        for (idx, t) in catalog_targets.iter().enumerate() {
            emit_progress(
                app,
                "driver_update",
                "running",
                format!("Downloading & installing {}...", t.device_name),
                (results.len() + idx) as u64,
                total,
                50.0 + (45.0 * ((idx + 1) as f64 / catalog_targets.len() as f64)),
            );

            let work_dir = cache_dir.join(t.update_id.replace(['\\', '/', ':'], "_"));
            let cab_path = work_dir.join("driver.cab");
            let ext_dir = work_dir.join("extracted");

            let ps_install = format!(
                "$ProgressPreference='SilentlyContinue'\n\
                $ErrorActionPreference='Stop'\n\
                $uid='{uid}'\n\
                $work='{work}'\n\
                $cab='{cab}'\n\
                $ext='{ext}'\n\
                New-Item -ItemType Directory -Force -Path $ext | Out-Null\n\
                try {{\n\
                  $body = @{{ updateIDs = \"[{{`\"size`\":0,`\"languages`\":`\"`\",`\"uidInfo`\":`\"$uid`\",`\"updateID`\":`\"$uid`\"}}]\" }}\n\
                  $dl = Invoke-WebRequest -UseBasicParsing -TimeoutSec 15 -Method Post -Uri 'https://www.catalog.update.microsoft.com/DownloadDialog.aspx' -Body $body\n\
                  $cabM = [regex]::Match($dl.Content, 'https?://[^\"''\\s<>]+\\.cab')\n\
                  if (-not $cabM.Success) {{ @{{ ok=$false; reboot=$false; msg='Direct CAB link not found for update' }} | ConvertTo-Json -Compress; exit 0 }}\n\
                  Invoke-WebRequest -UseBasicParsing -TimeoutSec 60 -Uri $cabM.Value -OutFile $cab\n\
                  & expand.exe -F:* $cab $ext | Out-Null\n\
                  $isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)\n\
                  if ($isAdmin) {{\n\
                    $pnpOut = (& pnputil.exe /add-driver \"$ext\\*.inf\" /subdirs /install 2>&1 | Out-String).Trim()\n\
                    $code = $LASTEXITCODE\n\
                  }} else {{\n\
                    $p = Start-Process -FilePath 'pnputil.exe' -ArgumentList \"/add-driver `\"$ext\\*.inf`\" /subdirs /install\" -Verb RunAs -WindowStyle Hidden -PassThru -Wait\n\
                    $code = $p.ExitCode\n\
                    $pnpOut = ''\n\
                  }}\n\
                  $ok = ($code -eq 0 -or $code -eq 3010)\n\
                  $rb = ($code -eq 3010)\n\
                  $msg = if ($ok) {{ 'Installed successfully' }} elseif ($code -eq 259) {{ 'Driver package added to Driver Store, but Windows kept existing driver as best match (exit 259)' }} else {{ if ($pnpOut) {{ $pnpOut }} else {{ \"pnputil exit=$code\" }} }}\n\
                  @{{ ok=$ok; reboot=$rb; msg=$msg }} | ConvertTo-Json -Compress\n\
                }} catch {{\n\
                  @{{ ok=$false; reboot=$false; msg=$_.Exception.Message }} | ConvertTo-Json -Compress\n\
                }}",
                uid = t.update_id.replace('\'', "''"),
                work = work_dir.to_string_lossy().replace('\'', "''"),
                cab = cab_path.to_string_lossy().replace('\'', "''"),
                ext = ext_dir.to_string_lossy().replace('\'', "''"),
            );

            let out = Command::new("powershell")
                .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &ps_install])
                .creation_flags(CREATE_NO_WINDOW)
                .output();

            let (ok, rb, msg) = match out {
                Ok(o) => {
                    let text = String::from_utf8_lossy(&o.stdout);
                    if let Ok(val) = serde_json::from_str::<serde_json::Value>(text.trim()) {
                        (
                            val.get("ok").and_then(|v| v.as_bool()).unwrap_or(false),
                            val.get("reboot").and_then(|v| v.as_bool()).unwrap_or(false),
                            val.get("msg")
                                .and_then(|v| v.as_str())
                                .unwrap_or("Driver update finished")
                                .to_string(),
                        )
                    } else {
                        (
                            o.status.success(),
                            false,
                            String::from_utf8_lossy(&o.stderr).trim().to_string(),
                        )
                    }
                }
                Err(e) => (false, false, e.to_string()),
            };

            if cab_path.is_file() {
                let (sha256, sig) = inspect_file_sha256_and_signature(&cab_path);
                let norm = normalize_hw_id(&t.hardware_id);
                if !norm.is_empty() {
                    save_provenance_record(
                        &norm,
                        DriverProvenanceRecord {
                            hardware_id: t.hardware_id.clone(),
                            device_name: t.device_name.clone(),
                            source_name: "Microsoft Update Catalog".to_string(),
                            source_priority: 1,
                            original_url: format!(
                                "https://www.catalog.update.microsoft.com/ScopedViewInline.aspx?updateid={}",
                                t.update_id
                            ),
                            sha256,
                            signature_status: sig,
                            version: String::new(),
                            release_date: String::new(),
                            supported_os: "Windows 10 / 11 x64".to_string(),
                            validation_status: if ok {
                                "verified_installed".to_string()
                            } else {
                                "downloaded".to_string()
                            },
                            recorded_at: format!("{:?}", std::time::SystemTime::now()),
                        },
                    );
                }
            }

            if rb {
                reboot_required = true;
            }
            results.push(DriverInstallItemResult {
                id: t.id.clone(),
                device_name: t.device_name.clone(),
                success: ok,
                reboot_required: rb,
                message: if ok {
                    "Downloaded CAB and installed via pnputil".to_string()
                } else if msg.is_empty() {
                    "Driver installation failed (Administrator privileges may be required)".to_string()
                } else {
                    msg
                },
            });
        }
    }

    let succeeded = results.iter().filter(|r| r.success).count() as u32;
    let failed = results.len() as u32 - succeeded;
    emit_progress(app, "driver_update", "completed", "", total, total, 100.0);

    Ok(DriverInstallReport {
        succeeded,
        failed,
        reboot_required,
        results,
    })
}

#[cfg(not(target_os = "windows"))]
pub fn install_driver_updates_sync(
    _app: &AppHandle,
    _targets: Vec<DriverUpdateTarget>,
) -> Result<DriverInstallReport, AppError> {
    Err(AppError::UnsupportedPlatform(
        "Driver installation is only supported on Windows".to_string(),
    ))
}

#[cfg(test)]
mod tests {
    use std::cmp::Ordering;

    use super::{
        compare_versions, normalize_hw_id, parse_direct_catalog_updates, parse_sdio_log_updates,
    };

    #[test]
    fn parses_sdio_log_update_lines() {
        let log = "\
Info: Starting scan
Update: NVIDIA GeForce RTX 4070 | PCI\\VEN_10DE&DEV_2786 | 32.0.15.6636 | 2025-12-03 | DP_Video_nVIDIA-NT.7z | 645000000
Update: Realtek PCIe GbE | PCI\\VEN_10EC&DEV_8168 | 10.68.815.2023 | 2023-08-15 | DP_LAN_Realtek-NT.7z | 12400000
";
        let parsed = parse_sdio_log_updates(log);
        assert_eq!(parsed.len(), 2);
        assert_eq!(parsed[0].device_name, "NVIDIA GeForce RTX 4070");
        assert_eq!(parsed[0].available_version.as_deref(), Some("32.0.15.6636"));
        assert_eq!(parsed[0].download_size_bytes, Some(645000000));
        assert_eq!(parsed[0].update_source, "sdio");
        assert_eq!(parsed[1].update_id, "DP_LAN_Realtek-NT.7z");
    }

    #[test]
    fn parses_direct_catalog_json_driver_updates() {
        let json = r#"[{"HardwareId":"PCI\\VEN_10EC&DEV_8168","Title":"Realtek Driver Update (10.79.50.1003)","Classification":"Drivers (Networking)","Date":"10/2/2025","Version":"10.79.50.1003","SizeBytes":598115,"UpdateId":"55e4c288-1590-4fed-b4c1-248ebd64da45"}]"#;
        let parsed = parse_direct_catalog_updates(json);
        assert_eq!(parsed.len(), 1);
        assert_eq!(parsed[0].available_version.as_deref(), Some("10.79.50.1003"));
        assert_eq!(parsed[0].download_size_bytes, Some(598115));
        assert_eq!(parsed[0].update_source, "direct_catalog");
        assert_eq!(normalize_hw_id(&parsed[0].hardware_id), "VEN_10EC&DEV_8168");
        assert_eq!(compare_versions("10.79.50.1003", "10.39.212.2020"), Ordering::Greater);
        assert_eq!(compare_versions("10.39.212.2020", "10.79.50.1003"), Ordering::Less);
    }
}
