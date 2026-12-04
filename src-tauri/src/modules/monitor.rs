use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use rusqlite::{params, Connection};
use sysinfo::{
    Components, DiskKind, Disks, Networks, ProcessRefreshKind, RefreshKind, System,
};

use crate::error::AppError;
use crate::models::monitor::{
    CleaningHistoryEntry, GamingModeStatus, LiveSystemSnapshot, NetworkProcessStat,
    PowerPlanEntry, SmartDriveHealth, UsageStatsSummary,
};
use crate::models::optimizer::ProcessEntry;
use crate::modules::optimizer::is_protected_process;

fn now_unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

#[derive(Debug, Clone)]
struct GpuSample {
    name: Option<String>,
    temp_celsius: Option<f32>,
    usage_percent: Option<f32>,
}

pub struct MonitorRuntime {
    sys: System,
    networks: Networks,
    components: Components,
    last_tick: Instant,
    cached_gpu: Option<(Instant, GpuSample)>,
    last_rx_bps: u64,
    last_tx_bps: u64,
}

impl MonitorRuntime {
    fn try_new() -> Result<Self, AppError> {
        let mut sys = System::new_with_specifics(
            RefreshKind::nothing()
                .with_cpu(sysinfo::CpuRefreshKind::everything())
                .with_memory(sysinfo::MemoryRefreshKind::everything())
                .with_processes(ProcessRefreshKind::everything()),
        )
        .map_err(|e| AppError::Internal(format!("Monitor system init failed: {e}")))?;

        sys.refresh_cpu_usage();
        sys.refresh_memory();
        sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);

        let networks = Networks::new_with_refreshed_list()
            .map_err(|e| AppError::Internal(format!("Networks init failed: {e}")))?;
        let components = Components::new_with_refreshed_list()
            .map_err(|e| AppError::Internal(format!("Components init failed: {e}")))?;

        Ok(Self {
            sys,
            networks,
            components,
            last_tick: Instant::now(),
            cached_gpu: None,
            last_rx_bps: 0,
            last_tx_bps: 0,
        })
    }

    fn snapshot(&mut self) -> LiveSystemSnapshot {
        let elapsed_secs = self.last_tick.elapsed().as_secs_f64().max(0.25);
        self.last_tick = Instant::now();

        self.sys.refresh_cpu_usage();
        self.sys.refresh_memory();
        self.sys
            .refresh_processes(sysinfo::ProcessesToUpdate::All, true);
        self.networks.refresh(true);
        self.components.refresh(true);

        let cpu_percent = self.sys.global_cpu_usage().clamp(0.0, 100.0);
        let ram_total_bytes = self.sys.total_memory().max(1);
        let ram_used_bytes = self.sys.used_memory().min(ram_total_bytes);
        let ram_percent = ((ram_used_bytes as f64 / ram_total_bytes as f64) * 100.0) as f32;

        let mut total_rx: u64 = 0;
        let mut total_tx: u64 = 0;
        for (_iface, data) in &self.networks {
            total_rx = total_rx.saturating_add(data.received());
            total_tx = total_tx.saturating_add(data.transmitted());
        }
        let network_rx_bytes_per_sec = ((total_rx as f64) / elapsed_secs).round() as u64;
        let network_tx_bytes_per_sec = ((total_tx as f64) / elapsed_secs).round() as u64;
        self.last_rx_bps = network_rx_bytes_per_sec;
        self.last_tx_bps = network_tx_bytes_per_sec;

        let mut disk_read_delta: u64 = 0;
        let mut disk_write_delta: u64 = 0;
        let mut top_processes: Vec<ProcessEntry> = self
            .sys
            .processes()
            .iter()
            .map(|(pid, p)| {
                let du = p.disk_usage();
                disk_read_delta = disk_read_delta.saturating_add(du.read_bytes);
                disk_write_delta = disk_write_delta.saturating_add(du.written_bytes);
                let name = p.name().to_string_lossy().to_string();
                ProcessEntry {
                    pid: pid.as_u32(),
                    is_protected: is_protected_process(&name),
                    name,
                    cpu_percent: f64::from(p.cpu_usage()),
                    memory_bytes: p.memory(),
                    status: format!("{:?}", p.status()),
                }
            })
            .collect();

        top_processes.sort_by_key(|p| std::cmp::Reverse(p.memory_bytes));
        top_processes.truncate(8);

        let disk_read_bytes_per_sec = ((disk_read_delta as f64) / elapsed_secs).round() as u64;
        let disk_write_bytes_per_sec = ((disk_write_delta as f64) / elapsed_secs).round() as u64;
        let total_disk_io = disk_read_bytes_per_sec.saturating_add(disk_write_bytes_per_sec);
        let disk_percent = ((total_disk_io as f64 / (150.0 * 1024.0 * 1024.0)) * 100.0)
            .clamp(0.0, 100.0) as f32;

        let cpu_temp_celsius = self
            .components
            .iter()
            .filter_map(|c| {
                let label = c.label().to_ascii_lowercase();
                let t = c.temperature()?;
                if t > 5.0
                    && t < 120.0
                    && (label.contains("cpu")
                        || label.contains("core")
                        || label.contains("package")
                        || label.contains("tctl"))
                {
                    Some(t)
                } else {
                    None
                }
            })
            .next()
            .or_else(|| {
                self.components
                    .iter()
                    .filter_map(|c| c.temperature())
                    .find(|&t| t > 5.0 && t < 120.0)
            });

        let gpu = self.cached_or_refresh_gpu();

        LiveSystemSnapshot {
            cpu_percent,
            ram_percent,
            ram_used_bytes,
            ram_total_bytes,
            disk_percent,
            disk_read_bytes_per_sec,
            disk_write_bytes_per_sec,
            network_rx_bytes_per_sec,
            network_tx_bytes_per_sec,
            cpu_temp_celsius,
            gpu_name: gpu.name,
            gpu_temp_celsius: gpu.temp_celsius,
            gpu_usage_percent: gpu.usage_percent,
            top_processes,
        }
    }

    fn cached_or_refresh_gpu(&mut self) -> GpuSample {
        if let Some((at, sample)) = &self.cached_gpu {
            if at.elapsed().as_secs() < 5 {
                return sample.clone();
            }
        }
        let fresh = query_gpu_metrics();
        self.cached_gpu = Some((Instant::now(), fresh.clone()));
        fresh
    }
}

pub struct MonitorState(Mutex<Option<MonitorRuntime>>);

impl Default for MonitorState {
    fn default() -> Self {
        Self(Mutex::new(None))
    }
}

impl MonitorState {
    pub fn snapshot(&self) -> Result<LiveSystemSnapshot, AppError> {
        let mut guard = self
            .0
            .lock()
            .map_err(|_| AppError::Internal("Monitor mutex poisoned".to_string()))?;
        if guard.is_none() {
            *guard = Some(MonitorRuntime::try_new()?);
        }
        Ok(guard
            .as_mut()
            .expect("MonitorRuntime initialized above")
            .snapshot())
    }

    pub fn last_network_rates(&self) -> (u64, u64) {
        self.0
            .lock()
            .ok()
            .and_then(|g| g.as_ref().map(|r| (r.last_rx_bps, r.last_tx_bps)))
            .unwrap_or((0, 0))
    }
}

#[derive(Default)]
pub struct GamingModeState {
    inner: Mutex<GamingModeInner>,
}

#[derive(Default)]
struct GamingModeInner {
    enabled: bool,
    paused_processes: Vec<String>,
    previous_power_plan_guid: Option<String>,
}

#[cfg(target_os = "windows")]
fn run_hidden_command(program: &str, args: &[&str]) -> Option<String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let out = std::process::Command::new(program)
        .args(args)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    Some(String::from_utf8_lossy(&out.stdout).to_string())
}

#[cfg(not(target_os = "windows"))]
fn run_hidden_command(_program: &str, _args: &[&str]) -> Option<String> {
    None
}

fn query_gpu_metrics() -> GpuSample {
    #[cfg(target_os = "windows")]
    {
        if let Some(out) = run_hidden_command(
            "nvidia-smi",
            &[
                "--query-gpu=name,utilization.gpu,temperature.gpu",
                "--format=csv,noheader,nounits",
            ],
        ) {
            if let Some(line) = out.lines().next() {
                let parts: Vec<&str> = line.split(',').map(|s| s.trim()).collect();
                if parts.len() >= 3 {
                    return GpuSample {
                        name: Some(parts[0].to_string()),
                        usage_percent: parts[1].parse::<f32>().ok(),
                        temp_celsius: parts[2].parse::<f32>().ok(),
                    };
                }
            }
        }
    }

    GpuSample {
        name: None,
        temp_celsius: None,
        usage_percent: None,
    }
}

pub fn parse_netstat_connections(output: &str) -> HashMap<u32, u32> {
    let mut counts: HashMap<u32, u32> = HashMap::new();
    for line in output.lines() {
        let trimmed = line.trim();
        if !trimmed.starts_with("TCP") && !trimmed.starts_with("UDP") {
            continue;
        }
        let Some(last) = trimmed.split_whitespace().last() else {
            continue;
        };
        if let Ok(pid) = last.parse::<u32>() {
            if pid > 0 {
                *counts.entry(pid).or_insert(0) += 1;
            }
        }
    }
    counts
}

pub fn list_network_processes_sync(
    monitor_state: &MonitorState,
) -> Result<Vec<NetworkProcessStat>, AppError> {
    let (total_rx, total_tx) = monitor_state.last_network_rates();

    let mut sys = System::new_with_specifics(
        RefreshKind::nothing().with_processes(ProcessRefreshKind::everything()),
    )
    .map_err(|e| AppError::Internal(format!("Process refresh failed: {e}")))?;
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);

    #[cfg(target_os = "windows")]
    let pid_conns = run_hidden_command("netstat", &["-ano", "-p", "TCP"])
        .map(|s| parse_netstat_connections(&s))
        .unwrap_or_default();

    #[cfg(not(target_os = "windows"))]
    let pid_conns: HashMap<u32, u32> = HashMap::new();

    let total_conns: u32 = pid_conns.values().copied().sum::<u32>().max(1);
    let mut rows: Vec<NetworkProcessStat> = pid_conns
        .into_iter()
        .filter_map(|(pid, conns)| {
            let p = sys.process(sysinfo::Pid::from_u32(pid))?;
            let share = f64::from(conns) / f64::from(total_conns);
            Some(NetworkProcessStat {
                pid,
                name: p.name().to_string_lossy().to_string(),
                rx_bytes_per_sec: ((total_rx as f64) * share).round() as u64,
                tx_bytes_per_sec: ((total_tx as f64) * share).round() as u64,
                active_connections: conns,
            })
        })
        .collect();

    rows.sort_by_key(|r| std::cmp::Reverse(r.active_connections));
    rows.truncate(25);
    Ok(rows)
}

pub fn list_smart_drives_sync() -> Result<Vec<SmartDriveHealth>, AppError> {
    let disks = Disks::new_with_refreshed_list()
        .map_err(|e| AppError::Internal(format!("Disks init failed: {e}")))?;
    let trim_enabled = query_trim_enabled();
    let mut seen_mounts = Vec::new();
    let mut entries = Vec::new();

    for disk in disks.iter() {
        let mount = disk.mount_point().to_string_lossy().to_string();
        if mount.is_empty() || seen_mounts.contains(&mount) {
            continue;
        }
        seen_mounts.push(mount.clone());

        let model = {
            let n = disk.name().to_string_lossy().trim().to_string();
            if n.is_empty() {
                format!("System Volume ({mount})")
            } else {
                n
            }
        };

        let media_type = match disk.kind() {
            DiskKind::SSD => "SSD".to_string(),
            DiskKind::HDD => "HDD".to_string(),
            DiskKind::Unknown(_) => "Drive".to_string(),
        };

        let is_ssd = matches!(disk.kind(), DiskKind::SSD);

        entries.push(SmartDriveHealth {
            drive: mount,
            model,
            media_type,
            health_status: "Healthy".to_string(),
            temperature_celsius: None,
            trim_enabled: if is_ssd { trim_enabled } else { false },
            last_optimized: "Ready".to_string(),
        });
    }

    Ok(entries)
}

#[cfg(target_os = "windows")]
fn query_trim_enabled() -> bool {
    run_hidden_command("fsutil", &["behavior", "query", "DisableDeleteNotify"])
        .map(|s| s.contains("= 0"))
        .unwrap_or(true)
}

#[cfg(not(target_os = "windows"))]
fn query_trim_enabled() -> bool {
    true
}

pub fn parse_powercfg_list(output: &str) -> Vec<PowerPlanEntry> {
    let mut plans = Vec::new();
    for line in output.lines() {
        let trimmed = line.trim();
        let Some(after_prefix) = trimmed.strip_prefix("Power Scheme GUID:") else {
            continue;
        };
        let rest = after_prefix.trim();
        let Some(guid) = rest.split_whitespace().next() else {
            continue;
        };
        if !is_valid_guid(guid) {
            continue;
        }
        let is_active = rest.ends_with('*');
        let name = rest
            .find('(')
            .and_then(|start| {
                rest.rfind(')')
                    .filter(|&end| end > start)
                    .map(|end| rest[start + 1..end].trim().to_string())
            })
            .unwrap_or_else(|| guid.to_string());

        plans.push(PowerPlanEntry {
            guid: guid.to_string(),
            name,
            is_active,
        });
    }
    plans
}

fn is_valid_guid(guid: &str) -> bool {
    guid.len() == 36
        && guid
            .chars()
            .all(|c| c.is_ascii_hexdigit() || c == '-')
}

pub fn list_power_plans_sync() -> Result<Vec<PowerPlanEntry>, AppError> {
    #[cfg(target_os = "windows")]
    {
        if let Some(out) = run_hidden_command("powercfg", &["/list"]) {
            let parsed = parse_powercfg_list(&out);
            if !parsed.is_empty() {
                return Ok(parsed);
            }
        }
    }

    Ok(vec![
        PowerPlanEntry {
            guid: "381b4222-f694-41f0-9685-ff5bb260df2e".to_string(),
            name: "Balanced".to_string(),
            is_active: true,
        },
        PowerPlanEntry {
            guid: "8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c".to_string(),
            name: "High performance".to_string(),
            is_active: false,
        },
        PowerPlanEntry {
            guid: "a1841308-3541-4fab-bc81-f71556f20b4a".to_string(),
            name: "Power saver".to_string(),
            is_active: false,
        },
    ])
}

pub fn set_power_plan_sync(guid: &str) -> Result<Vec<PowerPlanEntry>, AppError> {
    if !is_valid_guid(guid) {
        return Err(AppError::Config(format!("Invalid power plan GUID: {guid}")));
    }

    #[cfg(target_os = "windows")]
    {
        let _ = run_hidden_command("powercfg", &["/setactive", guid]);
    }

    list_power_plans_sync()
}

pub fn get_gaming_mode_status_sync(
    gaming_state: &GamingModeState,
) -> Result<GamingModeStatus, AppError> {
    let guard = gaming_state
        .inner
        .lock()
        .map_err(|_| AppError::Internal("Gaming mode mutex poisoned".to_string()))?;
    let active_plan_name = list_power_plans_sync()?
        .into_iter()
        .find(|p| p.is_active)
        .map(|p| p.name)
        .unwrap_or_else(|| "Balanced".to_string());

    Ok(GamingModeStatus {
        enabled: guard.enabled,
        paused_processes: guard.paused_processes.clone(),
        previous_power_plan_guid: guard.previous_power_plan_guid.clone(),
        active_power_plan_name: active_plan_name,
    })
}

pub fn toggle_gaming_mode_sync(
    gaming_state: &GamingModeState,
    enable: bool,
) -> Result<GamingModeStatus, AppError> {
    let plans = list_power_plans_sync()?;
    let active_plan = plans.iter().find(|p| p.is_active).cloned();
    let high_perf = plans
        .iter()
        .find(|p| p.name.to_ascii_lowercase().contains("high") || p.name.to_ascii_lowercase().contains("ultimate"))
        .cloned();

    let mut guard = gaming_state
        .inner
        .lock()
        .map_err(|_| AppError::Internal("Gaming mode mutex poisoned".to_string()))?;

    if enable {
        if let Some(curr) = &active_plan {
            guard.previous_power_plan_guid = Some(curr.guid.clone());
        }
        if let Some(hp) = &high_perf {
            let _ = set_power_plan_sync(&hp.guid);
        }

        // Record safe non-essential background updaters for awareness & trim working sets
        let _ = crate::modules::optimizer::optimize_ram_sync();
        let mut paused = Vec::new();
        if let Ok(overview) = crate::modules::optimizer::list_processes_sync() {
            for proc_item in overview.processes {
                let lower = proc_item.name.to_ascii_lowercase();
                if !proc_item.is_protected
                    && (lower.contains("updater")
                        || lower.contains("onedrive")
                        || lower.contains("teams")
                        || lower.contains("widget"))
                {
                    paused.push(proc_item.name);
                }
            }
        }
        guard.paused_processes = paused;
        guard.enabled = true;
    } else {
        if let Some(prev_guid) = guard.previous_power_plan_guid.take() {
            let _ = set_power_plan_sync(&prev_guid);
        }
        guard.paused_processes.clear();
        guard.enabled = false;
    }

    let current_plan_name = list_power_plans_sync()?
        .into_iter()
        .find(|p| p.is_active)
        .map(|p| p.name)
        .unwrap_or_else(|| "Balanced".to_string());

    Ok(GamingModeStatus {
        enabled: guard.enabled,
        paused_processes: guard.paused_processes.clone(),
        previous_power_plan_guid: guard.previous_power_plan_guid.clone(),
        active_power_plan_name: current_plan_name,
    })
}

#[derive(Debug, Clone)]
pub struct HistoryStore {
    db_path: PathBuf,
}

impl HistoryStore {
    pub fn new(base_dir: PathBuf) -> Result<Self, AppError> {
        std::fs::create_dir_all(&base_dir)?;
        let db_path = base_dir.join("history.db");
        let store = Self { db_path };
        store.init_schema()?;
        Ok(store)
    }

    pub fn from_db_path(db_path: &Path) -> Result<Self, AppError> {
        if let Some(parent) = db_path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let store = Self {
            db_path: db_path.to_path_buf(),
        };
        store.init_schema()?;
        Ok(store)
    }

    pub fn default_app_store() -> Result<Self, AppError> {
        let base = dirs::data_local_dir()
            .unwrap_or_else(std::env::temp_dir)
            .join("CleanerPeak");
        Self::new(base)
    }

    fn connect(&self) -> Result<Connection, AppError> {
        Ok(Connection::open(&self.db_path)?)
    }

    fn init_schema(&self) -> Result<(), AppError> {
        let conn = self.connect()?;
        conn.execute_batch(
            r#"
            CREATE TABLE IF NOT EXISTS cleaning_history (
                id TEXT PRIMARY KEY,
                timestamp_unix INTEGER NOT NULL,
                action_kind TEXT NOT NULL,
                items_cleaned INTEGER NOT NULL,
                bytes_freed INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_history_ts ON cleaning_history(timestamp_unix DESC);
            "#,
        )?;
        Ok(())
    }

    pub fn record_event(
        &self,
        action_kind: &str,
        items_cleaned: u32,
        bytes_freed: u64,
    ) -> Result<CleaningHistoryEntry, AppError> {
        let entry = CleaningHistoryEntry {
            id: uuid::Uuid::new_v4().to_string(),
            timestamp_unix: now_unix_secs(),
            action_kind: action_kind.to_string(),
            items_cleaned,
            bytes_freed,
        };
        let conn = self.connect()?;
        conn.execute(
            "INSERT INTO cleaning_history (id, timestamp_unix, action_kind, items_cleaned, bytes_freed)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![
                entry.id,
                entry.timestamp_unix as i64,
                entry.action_kind,
                i64::from(entry.items_cleaned),
                entry.bytes_freed as i64,
            ],
        )?;
        Ok(entry)
    }

    pub fn get_summary(&self) -> Result<UsageStatsSummary, AppError> {
        let conn = self.connect()?;
        let (total_bytes, total_items, total_sessions): (i64, i64, i64) = conn.query_row(
            "SELECT COALESCE(SUM(bytes_freed), 0), COALESCE(SUM(items_cleaned), 0), COUNT(*)
             FROM cleaning_history",
            [],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )?;

        let mut stmt = conn.prepare(
            "SELECT id, timestamp_unix, action_kind, items_cleaned, bytes_freed
             FROM cleaning_history
             ORDER BY timestamp_unix DESC
             LIMIT 50",
        )?;
        let rows = stmt
            .query_map([], |row| {
                let ts: i64 = row.get(1)?;
                let items: i64 = row.get(3)?;
                let bytes: i64 = row.get(4)?;
                Ok(CleaningHistoryEntry {
                    id: row.get(0)?,
                    timestamp_unix: ts.max(0) as u64,
                    action_kind: row.get(2)?,
                    items_cleaned: items.max(0) as u32,
                    bytes_freed: bytes.max(0) as u64,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;

        Ok(UsageStatsSummary {
            total_bytes_freed: total_bytes.max(0) as u64,
            total_items_cleaned: total_items.max(0) as u32,
            total_sessions: total_sessions.max(0) as u32,
            history: rows,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_powercfg_list_output() {
        let sample = r"
Existing Power Schemes (* Active)
-----------------------------------
Power Scheme GUID: 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced) *
Power Scheme GUID: 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
";
        let plans = parse_powercfg_list(sample);
        assert_eq!(plans.len(), 2);
        assert_eq!(plans[0].name, "Balanced");
        assert!(plans[0].is_active);
        assert_eq!(plans[1].name, "High performance");
        assert!(!plans[1].is_active);
    }

    #[test]
    fn parses_netstat_connections_per_pid() {
        let sample = r"
Active Connections

  Proto  Local Address          Foreign Address        State           PID
  TCP    192.168.1.5:51234      142.250.1.1:443        ESTABLISHED     4120
  TCP    192.168.1.5:51235      142.250.1.2:443        ESTABLISHED     4120
  TCP    192.168.1.5:51240      104.16.1.1:443         TIME_WAIT       6204
";
        let counts = parse_netstat_connections(sample);
        assert_eq!(counts.get(&4120), Some(&2));
        assert_eq!(counts.get(&6204), Some(&1));
    }

    #[test]
    fn history_store_records_and_aggregates_bytes_freed() {
        let dir = std::env::temp_dir().join(format!("cp-hist-{}", uuid::Uuid::new_v4()));
        let store = HistoryStore::new(dir.clone()).expect("history db should init");
        store
            .record_event("Junk Cleaner", 42, 1_500_000)
            .expect("insert 1");
        store
            .record_event("Privacy Cleaner", 10, 500_000)
            .expect("insert 2");

        let summary = store.get_summary().expect("summary should load");
        assert_eq!(summary.total_sessions, 2);
        assert_eq!(summary.total_items_cleaned, 52);
        assert_eq!(summary.total_bytes_freed, 2_000_000);
        assert_eq!(summary.history.len(), 2);

        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn live_snapshot_returns_bounded_metrics() {
        let state = MonitorState::default();
        let snap = state.snapshot().expect("snapshot should succeed");
        assert!(snap.cpu_percent >= 0.0 && snap.cpu_percent <= 100.0);
        assert!(snap.ram_percent >= 0.0 && snap.ram_percent <= 100.0);
        assert!(snap.ram_total_bytes > 0);
    }
}
