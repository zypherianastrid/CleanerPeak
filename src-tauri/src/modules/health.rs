use std::time::{SystemTime, UNIX_EPOCH};

use sysinfo::{MemoryRefreshKind, RefreshKind, System};

use crate::error::AppError;
use crate::models::cleaner::CleanerScope;
use crate::models::health::{
    HealthCheckSummary, HealthRecommendation, RecommendationKind, RecycleBinStats,
};
use crate::modules::cleaner_defs::load_all_definitions;
use crate::modules::scanner::scan_stats_only_fast;

#[cfg(target_os = "windows")]
pub fn query_recycle_bin() -> RecycleBinStats {
    use windows::Win32::UI::Shell::{SHQueryRecycleBinW, SHQUERYRBINFO};

    let mut info = SHQUERYRBINFO {
        cbSize: std::mem::size_of::<SHQUERYRBINFO>() as u32,
        i64Size: 0,
        i64NumItems: 0,
    };

    // SAFETY: `info.cbSize` is initialized to the exact struct size and `None` queries all drives.
    let res = unsafe { SHQueryRecycleBinW(None, &mut info) };
    if res.is_ok() {
        RecycleBinStats {
            item_count: info.i64NumItems.max(0) as u64,
            total_bytes: info.i64Size.max(0) as u64,
        }
    } else {
        RecycleBinStats {
            item_count: 0,
            total_bytes: 0,
        }
    }
}

#[cfg(not(target_os = "windows"))]
pub fn query_recycle_bin() -> RecycleBinStats {
    RecycleBinStats {
        item_count: 0,
        total_bytes: 0,
    }
}

#[cfg(target_os = "windows")]
pub fn clear_recycle_bin() -> Result<(), AppError> {
    use windows::Win32::UI::Shell::{
        SHEmptyRecycleBinW, SHERB_NOCONFIRMATION, SHERB_NOPROGRESSUI, SHERB_NOSOUND,
    };

    let flags = SHERB_NOCONFIRMATION | SHERB_NOPROGRESSUI | SHERB_NOSOUND;
    // SAFETY: Passing `None` as root empties all fixed drives silently.
    let res = unsafe { SHEmptyRecycleBinW(None, None, flags) };
    res.map_err(|e| AppError::Io(format!("Failed to empty Recycle Bin: {e}")))
}

#[cfg(not(target_os = "windows"))]
pub fn clear_recycle_bin() -> Result<(), AppError> {
    Err(AppError::UnsupportedPlatform(
        "Recycle Bin emptying is only implemented on Windows".to_string(),
    ))
}

pub fn format_bytes_human(bytes: u64) -> String {
    const KB: f64 = 1024.0;
    const MB: f64 = KB * 1024.0;
    const GB: f64 = MB * 1024.0;

    let b = bytes as f64;
    if b >= GB {
        format!("{:.1} GB", b / GB)
    } else if b >= MB {
        format!("{:.0} MB", b / MB)
    } else if b >= KB {
        format!("{:.0} KB", b / KB)
    } else {
        format!("{bytes} B")
    }
}

pub fn compute_health_score(
    junk_bytes: u64,
    privacy_traces: u32,
    startup_apps: u32,
    ram_usage_percent: u32,
) -> (u32, u32, String) {
    let mut penalty: u32 = 0;

    // Junk penalty: up to 14 pts
    let junk_mb = junk_bytes / (1024 * 1024);
    if junk_mb >= 2048 {
        penalty += 12;
    } else if junk_mb >= 512 {
        penalty += 8;
    } else if junk_mb >= 64 {
        penalty += 4;
    }

    // Privacy penalty: up to 6 pts
    if privacy_traces >= 200 {
        penalty += 5;
    } else if privacy_traces >= 50 {
        penalty += 3;
    }

    // Startup penalty: up to 6 pts
    if startup_apps >= 10 {
        penalty += 5;
    } else if startup_apps >= 6 {
        penalty += 3;
    }

    // RAM penalty: up to 8 pts
    if ram_usage_percent >= 85 {
        penalty += 8;
    } else if ram_usage_percent >= 70 {
        penalty += 4;
    }

    let score = 100u32.saturating_sub(penalty).max(20);
    let fixable_gain = (penalty.saturating_sub(2)).min(100 - score);
    let potential_score = (score + fixable_gain).min(99);

    let status = if score >= 90 {
        "excellent"
    } else if score >= 70 {
        "good"
    } else {
        "needs_attention"
    };

    (score, potential_score, status.to_string())
}

pub fn run_health_check_sync(exclusions: &[String]) -> Result<HealthCheckSummary, AppError> {
    let mut sys = System::new_with_specifics(
        RefreshKind::nothing().with_memory(MemoryRefreshKind::everything()),
    )
    .map_err(|e| AppError::Internal(format!("System info init failed: {e}")))?;
    sys.refresh_memory();

    let total_mem = sys.total_memory().max(1);
    let used_mem = sys.used_memory();
    let ram_usage_percent = ((used_mem as f64 / total_mem as f64) * 100.0).round() as u32;

    let defs = load_all_definitions(None)?;
    let junk_defs: Vec<_> = defs
        .into_iter()
        .filter(|d| d.scope == CleanerScope::SystemJunk && d.enabled_by_default)
        .collect();

    // Run junk scan, recycle bin query, browser trace count, and startup scan concurrently.
    let ((scan_files, scan_bytes), (recycle, (privacy_traces, startup_apps))) = rayon::join(
        || scan_stats_only_fast(&junk_defs, exclusions),
        || {
            rayon::join(query_recycle_bin, || {
                rayon::join(
                    || crate::modules::privacy::count_browser_traces_fast(&[]),
                    || {
                        crate::modules::optimizer::list_startup_entries_sync()
                            .map(|s| s.items.iter().filter(|i| i.enabled).count() as u32)
                            .unwrap_or(0)
                    },
                )
            })
        },
    );

    let junk_bytes = scan_bytes.saturating_add(recycle.total_bytes);
    let junk_files = scan_files.saturating_add(recycle.item_count);

    let (score, potential_score, status) =
        compute_health_score(junk_bytes, privacy_traces, startup_apps, ram_usage_percent);

    let mut recommendations = Vec::new();
    if junk_bytes > 0 {
        recommendations.push(HealthRecommendation {
            id: "rec-junk".to_string(),
            kind: RecommendationKind::Junk,
            title: format!("Clean {} of junk files", format_bytes_human(junk_bytes)),
            description: "Temp, cache, logs and Windows Update leftovers".to_string(),
            target_route: "/junk".to_string(),
            impact_points: 8,
        });
    }
    recommendations.push(HealthRecommendation {
        id: "rec-privacy".to_string(),
        kind: RecommendationKind::Privacy,
        title: "Review browser privacy traces".to_string(),
        description: "Chrome, Edge and Firefox cache, cookies and history".to_string(),
        target_route: "/privacy".to_string(),
        impact_points: 3,
    });
    recommendations.push(HealthRecommendation {
        id: "rec-startup".to_string(),
        kind: RecommendationKind::Startup,
        title: "Inspect startup impact".to_string(),
        description: "Review apps that launch automatically on boot".to_string(),
        target_route: "/startup".to_string(),
        impact_points: 3,
    });

    let now_unix = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);

    Ok(HealthCheckSummary {
        score,
        potential_score,
        status,
        issue_count: recommendations.len() as u32,
        junk_bytes,
        junk_files,
        privacy_traces,
        startup_apps,
        ram_usage_percent,
        ram_used_bytes: used_mem,
        ram_total_bytes: total_mem,
        scanned_at_unix: now_unix,
        recommendations,
    })
}

#[cfg(test)]
mod tests {
    use super::{compute_health_score, format_bytes_human};

    #[test]
    fn health_score_scales_with_penalties() {
        let (clean_score, _, clean_status) = compute_health_score(0, 0, 2, 40);
        assert_eq!(clean_score, 100);
        assert_eq!(clean_status, "excellent");

        let (busy_score, potential, busy_status) =
            compute_health_score(4_500_000_000, 318, 12, 61);
        assert!(busy_score < 85);
        assert!(potential > busy_score);
        assert_eq!(busy_status, "good");
    }

    #[test]
    fn format_bytes_human_formats_units() {
        assert_eq!(format_bytes_human(512), "512 B");
        assert_eq!(format_bytes_human(2048), "2 KB");
        assert_eq!(format_bytes_human(5 * 1024 * 1024), "5 MB");
        assert_eq!(format_bytes_human(4_509_715_660), "4.2 GB");
    }
}
