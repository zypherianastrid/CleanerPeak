use std::path::{Path, PathBuf};

use rusqlite::Connection;
use walkdir::WalkDir;

use crate::error::AppError;
use crate::models::cleaner::{CleanMode, CleanRequest, CleanerScope, ScannedFileItem};
use crate::models::privacy::{
    BrowserId, BrowserScanSummary, CleanPrivacyReport, CleanPrivacyRequest, PrivacyScanResult,
};
use crate::modules::cleaner_defs::load_all_definitions;
use crate::modules::quarantine::QuarantineStore;
use crate::modules::safety::SafetyGuard;
use crate::modules::scanner::{run_parallel_scan, TaskControl};

struct BrowserSpec {
    id: BrowserId,
    name: &'static str,
    is_firefox: bool,
}

const BROWSER_SPECS: &[BrowserSpec] = &[
    BrowserSpec {
        id: BrowserId::Chrome,
        name: "Google Chrome",
        is_firefox: false,
    },
    BrowserSpec {
        id: BrowserId::Edge,
        name: "Microsoft Edge",
        is_firefox: false,
    },
    BrowserSpec {
        id: BrowserId::Firefox,
        name: "Mozilla Firefox",
        is_firefox: true,
    },
    BrowserSpec {
        id: BrowserId::Brave,
        name: "Brave",
        is_firefox: false,
    },
    BrowserSpec {
        id: BrowserId::Opera,
        name: "Opera",
        is_firefox: false,
    },
];

fn browser_root_dir(id: BrowserId) -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        let local = dirs::cache_dir().or_else(|| std::env::var_os("LOCALAPPDATA").map(PathBuf::from))?;
        let roaming = dirs::config_dir().or_else(|| std::env::var_os("APPDATA").map(PathBuf::from))?;
        Some(match id {
            BrowserId::Chrome => local.join("Google").join("Chrome").join("User Data"),
            BrowserId::Edge => local.join("Microsoft").join("Edge").join("User Data"),
            BrowserId::Firefox => roaming.join("Mozilla").join("Firefox").join("Profiles"),
            BrowserId::Brave => local
                .join("BraveSoftware")
                .join("Brave-Browser")
                .join("User Data"),
            BrowserId::Opera => roaming.join("Opera Software").join("Opera Stable"),
        })
    }
    #[cfg(target_os = "macos")]
    {
        let app_support = dirs::data_dir()?;
        Some(match id {
            BrowserId::Chrome => app_support.join("Google/Chrome"),
            BrowserId::Edge => app_support.join("Microsoft Edge"),
            BrowserId::Firefox => app_support.join("Firefox/Profiles"),
            BrowserId::Brave => app_support.join("BraveSoftware/Brave-Browser"),
            BrowserId::Opera => app_support.join("com.operasoftware.Opera"),
        })
    }
    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    {
        let cfg = dirs::config_dir()?;
        Some(match id {
            BrowserId::Chrome => cfg.join("google-chrome"),
            BrowserId::Edge => cfg.join("microsoft-edge"),
            BrowserId::Firefox => dirs::home_dir()?.join(".mozilla/firefox"),
            BrowserId::Brave => cfg.join("BraveSoftware/Brave-Browser"),
            BrowserId::Opera => cfg.join("opera"),
        })
    }
}

pub fn is_cookie_whitelisted(host: &str, whitelist: &[String]) -> bool {
    let normalized_host = host.trim().trim_start_matches('.').to_ascii_lowercase();
    if normalized_host.is_empty() {
        return false;
    }
    whitelist.iter().any(|entry| {
        let domain = entry.trim().trim_start_matches('.').to_ascii_lowercase();
        !domain.is_empty()
            && (normalized_host == domain || normalized_host.ends_with(&format!(".{domain}")))
    })
}

fn collect_files_in_dir(dir: &Path, category_id: &str) -> (u64, Vec<ScannedFileItem>) {
    if !dir.exists() {
        return (0, Vec::new());
    }
    let mut total = 0u64;
    let mut files = Vec::new();
    for entry in WalkDir::new(dir).follow_links(false).into_iter().flatten() {
        if entry.file_type().is_file() {
            if let Ok(meta) = entry.metadata() {
                let sz = meta.len();
                total = total.saturating_add(sz);
                files.push(ScannedFileItem {
                    path: entry.path().to_string_lossy().to_string(),
                    size_bytes: sz,
                    modified_unix: 0,
                    category_id: category_id.to_string(),
                });
            }
        }
    }
    (total, files)
}

fn count_sqlite_rows_readonly(db_path: &Path, sql: &str) -> u32 {
    if !db_path.exists() {
        return 0;
    }
    // Copy to temporary file to avoid lock contention with running browsers
    let tmp = std::env::temp_dir().join(format!("cp_db_{}.sqlite", uuid::Uuid::new_v4()));
    let opened = if std::fs::copy(db_path, &tmp).is_ok() {
        Connection::open(&tmp).ok()
    } else {
        Connection::open(db_path).ok()
    };

    let count = opened
        .and_then(|conn| conn.query_row(sql, [], |row| row.get::<_, i64>(0)).ok())
        .unwrap_or(0)
        .max(0) as u32;

    let _ = std::fs::remove_file(&tmp);
    count
}

fn find_chromium_profiles(root: &Path) -> Vec<PathBuf> {
    if !root.exists() {
        return Vec::new();
    }
    let mut profiles = Vec::new();
    if root.join("Preferences").exists() || root.join("Cache").exists() {
        profiles.push(root.to_path_buf());
    }
    if let Ok(entries) = std::fs::read_dir(root) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                let name = entry.file_name().to_string_lossy().to_string();
                if name == "Default" || name.starts_with("Profile ") {
                    profiles.push(p);
                }
            }
        }
    }
    profiles
}

fn scan_single_browser(spec: &BrowserSpec, cookie_whitelist: &[String]) -> BrowserScanSummary {
    let Some(root) = browser_root_dir(spec.id) else {
        return BrowserScanSummary {
            id: spec.id,
            name: spec.name.to_string(),
            detected: false,
            profile_count: 0,
            cache_bytes: 0,
            cookies_count: 0,
            history_count: 0,
            sessions_count: 0,
            autofill_count: 0,
            cache_files: Vec::new(),
            trace_files: Vec::new(),
        };
    };

    if !root.exists() {
        return BrowserScanSummary {
            id: spec.id,
            name: spec.name.to_string(),
            detected: false,
            profile_count: 0,
            cache_bytes: 0,
            cookies_count: 0,
            history_count: 0,
            sessions_count: 0,
            autofill_count: 0,
            cache_files: Vec::new(),
            trace_files: Vec::new(),
        };
    }

    let profiles: Vec<PathBuf> = if spec.is_firefox {
        std::fs::read_dir(&root)
            .ok()
            .into_iter()
            .flatten()
            .flatten()
            .map(|e| e.path())
            .filter(|p| p.is_dir())
            .collect()
    } else {
        find_chromium_profiles(&root)
    };

    let cat_id = format!("browser_{:?}", spec.id).to_ascii_lowercase();
    let mut cache_bytes = 0u64;
    let mut cache_files = Vec::new();
    let mut trace_files = Vec::new();
    let mut cookies_count = 0u32;
    let mut history_count = 0u32;
    let mut sessions_count = 0u32;
    let mut autofill_count = 0u32;

    for profile in &profiles {
        if spec.is_firefox {
            let (b, f) = collect_files_in_dir(&profile.join("cache2"), &cat_id);
            cache_bytes = cache_bytes.saturating_add(b);
            cache_files.extend(f);

            let cookie_db = profile.join("cookies.sqlite");
            cookies_count += count_non_whitelisted_cookies(&cookie_db, "moz_cookies", "host", cookie_whitelist);
            history_count += count_sqlite_rows_readonly(&profile.join("places.sqlite"), "SELECT COUNT(*) FROM moz_places");

            let session_dir = profile.join("sessionstore-backups");
            if session_dir.exists() {
                let (_, sf) = collect_files_in_dir(&session_dir, &cat_id);
                sessions_count += sf.len() as u32;
                trace_files.extend(sf);
            }
        } else {
            for cache_sub in ["Cache", "Code Cache", "GPUCache"] {
                let (b, f) = collect_files_in_dir(&profile.join(cache_sub), &cat_id);
                cache_bytes = cache_bytes.saturating_add(b);
                cache_files.extend(f);
            }
            let cookie_db = profile.join("Network").join("Cookies");
            let alt_cookie_db = profile.join("Cookies");
            let active_cookie_db = if cookie_db.exists() {
                cookie_db
            } else {
                alt_cookie_db
            };
            cookies_count +=
                count_non_whitelisted_cookies(&active_cookie_db, "cookies", "host_key", cookie_whitelist);
            history_count +=
                count_sqlite_rows_readonly(&profile.join("History"), "SELECT COUNT(*) FROM urls");
            autofill_count +=
                count_sqlite_rows_readonly(&profile.join("Web Data"), "SELECT COUNT(*) FROM autofill");

            let (_, sf) = collect_files_in_dir(&profile.join("Sessions"), &cat_id);
            sessions_count += sf.len() as u32;
            trace_files.extend(sf);
        }
    }

    BrowserScanSummary {
        id: spec.id,
        name: spec.name.to_string(),
        detected: !profiles.is_empty(),
        profile_count: profiles.len() as u32,
        cache_bytes,
        cookies_count,
        history_count,
        sessions_count,
        autofill_count,
        cache_files,
        trace_files,
    }
}

fn count_non_whitelisted_cookies(
    db_path: &Path,
    table: &str,
    col: &str,
    whitelist: &[String],
) -> u32 {
    if !db_path.exists() {
        return 0;
    }
    let tmp = std::env::temp_dir().join(format!("cp_cookies_{}.sqlite", uuid::Uuid::new_v4()));
    let opened = if std::fs::copy(db_path, &tmp).is_ok() {
        Connection::open(&tmp).ok()
    } else {
        Connection::open(db_path).ok()
    };

    let count = opened
        .and_then(|conn| {
            let query = format!("SELECT {col} FROM {table}");
            let mut stmt = conn.prepare(&query).ok()?;
            let rows = stmt.query_map([], |row| row.get::<_, String>(0)).ok()?;
            let mut total = 0u32;
            for host in rows.flatten() {
                if !is_cookie_whitelisted(&host, whitelist) {
                    total += 1;
                }
            }
            Some(total)
        })
        .unwrap_or(0);

    let _ = std::fs::remove_file(&tmp);
    count
}

pub fn scan_privacy_sync(
    cookie_whitelist: &[String],
    exclusions: &[String],
) -> Result<PrivacyScanResult, AppError> {
    let browsers: Vec<BrowserScanSummary> = BROWSER_SPECS
        .iter()
        .map(|spec| scan_single_browser(spec, cookie_whitelist))
        .collect();

    let defs = load_all_definitions(None)?;
    let app_defs: Vec<_> = defs
        .into_iter()
        .filter(|d| d.scope == CleanerScope::AppCache)
        .collect();

    let app_scan = run_parallel_scan(
        format!("apps-{}", uuid::Uuid::new_v4()),
        &app_defs,
        exclusions,
        &TaskControl::new(),
        |_| {},
    )?;

    let browsers_detected = browsers.iter().filter(|b| b.detected).count() as u32;
    let total_traces = browsers
        .iter()
        .map(|b| b.cookies_count + b.history_count + b.sessions_count + b.autofill_count)
        .sum();
    let total_cache_bytes = browsers.iter().map(|b| b.cache_bytes).sum::<u64>()
        + app_scan.total_bytes;

    Ok(PrivacyScanResult {
        browsers_detected,
        total_traces,
        total_cache_bytes,
        browsers,
        app_caches: app_scan.categories,
    })
}

pub fn clean_cookies_db_with_whitelist(
    db_path: &Path,
    table: &str,
    host_col: &str,
    whitelist: &[String],
    dry_run: bool,
) -> Result<(u32, u32), AppError> {
    if !db_path.exists() {
        return Ok((0, 0));
    }
    let conn = Connection::open(db_path)?;
    let hosts: Vec<String> = {
        let query = format!("SELECT DISTINCT {host_col} FROM {table}");
        let mut stmt = conn.prepare(&query)?;
        let rows = stmt.query_map([], |r| r.get::<_, String>(0))?;
        rows.filter_map(Result::ok).collect()
    };

    let mut removed = 0u32;
    let mut preserved = 0u32;
    for host in hosts {
        if is_cookie_whitelisted(&host, whitelist) {
            preserved += 1;
        } else {
            if !dry_run {
                let del_sql = format!("DELETE FROM {table} WHERE {host_col} = ?1");
                let affected = conn.execute(&del_sql, [&host]).unwrap_or(0);
                removed += affected as u32;
            } else {
                let cnt_sql = format!("SELECT COUNT(*) FROM {table} WHERE {host_col} = ?1");
                let c = conn
                    .query_row(&cnt_sql, [&host], |r| r.get::<_, i64>(0))
                    .unwrap_or(0)
                    .max(0) as u32;
                removed += c;
            }
        }
    }
    Ok((removed, preserved))
}

pub fn clean_privacy_sync(
    req: &CleanPrivacyRequest,
    exclusions: &[String],
) -> Result<CleanPrivacyReport, AppError> {
    let mut files_to_clean: Vec<ScannedFileItem> = req.app_cache_files.clone();
    let mut cleared_traces = 0u32;
    let mut preserved_whitelisted_cookies = 0u32;
    let guard = SafetyGuard::new(exclusions);

    for spec in BROWSER_SPECS {
        if !req.browser_ids.contains(&spec.id) {
            continue;
        }
        let summary = scan_single_browser(spec, &req.cookie_whitelist);
        if req.clean_cache {
            files_to_clean.extend(summary.cache_files);
        }
        if req.clean_sessions {
            files_to_clean.extend(summary.trace_files);
            cleared_traces += summary.sessions_count;
        }

        if let Some(root) = browser_root_dir(spec.id) {
            let profiles = if spec.is_firefox {
                std::fs::read_dir(&root)
                    .ok()
                    .into_iter()
                    .flatten()
                    .flatten()
                    .map(|e| e.path())
                    .filter(|p| p.is_dir())
                    .collect()
            } else {
                find_chromium_profiles(&root)
            };

            for profile in profiles {
                if req.clean_cookies {
                    let (db, table, col) = if spec.is_firefox {
                        (profile.join("cookies.sqlite"), "moz_cookies", "host")
                    } else {
                        let net = profile.join("Network").join("Cookies");
                        (
                            if net.exists() {
                                net
                            } else {
                                profile.join("Cookies")
                            },
                            "cookies",
                            "host_key",
                        )
                    };
                    if let Ok((rem, pres)) = clean_cookies_db_with_whitelist(
                        &db,
                        table,
                        col,
                        &req.cookie_whitelist,
                        req.dry_run,
                    ) {
                        cleared_traces += rem;
                        preserved_whitelisted_cookies += pres;
                    }
                }
                if req.clean_history {
                    let hist_path = if spec.is_firefox {
                        profile.join("places.sqlite")
                    } else {
                        profile.join("History")
                    };
                    if hist_path.exists() && !guard.is_protected(&hist_path) {
                        let size = std::fs::metadata(&hist_path).map(|m| m.len()).unwrap_or(0);
                        files_to_clean.push(ScannedFileItem {
                            path: hist_path.to_string_lossy().to_string(),
                            size_bytes: size,
                            modified_unix: 0,
                            category_id: "browser_history".to_string(),
                        });
                        cleared_traces += summary.history_count;
                    }
                }
                if req.clean_autofill && !spec.is_firefox {
                    let web_data = profile.join("Web Data");
                    if web_data.exists() && !guard.is_protected(&web_data) {
                        let size = std::fs::metadata(&web_data).map(|m| m.len()).unwrap_or(0);
                        files_to_clean.push(ScannedFileItem {
                            path: web_data.to_string_lossy().to_string(),
                            size_bytes: size,
                            modified_unix: 0,
                            category_id: "browser_autofill".to_string(),
                        });
                        cleared_traces += summary.autofill_count;
                    }
                }
            }
        }
    }

    let store = QuarantineStore::default_app_store()?;
    let clean_report = store.execute_clean(
        &CleanRequest {
            files: files_to_clean,
            mode: CleanMode::Quarantine,
            dry_run: req.dry_run,
            retention_days: 7,
        },
        exclusions,
        |_| {},
    )?;

    Ok(CleanPrivacyReport {
        dry_run: req.dry_run,
        reclaimed_bytes: clean_report.reclaimed_bytes,
        cleared_traces,
        preserved_whitelisted_cookies,
        batch_id: clean_report.batch_id,
    })
}

#[cfg(test)]
mod tests {
    use super::{clean_cookies_db_with_whitelist, is_cookie_whitelisted};
    use rusqlite::Connection;

    #[test]
    fn cookie_whitelist_matches_exact_and_subdomains() {
        let whitelist = vec!["github.com".to_string(), "google.com".to_string()];
        assert!(is_cookie_whitelisted("github.com", &whitelist));
        assert!(is_cookie_whitelisted(".github.com", &whitelist));
        assert!(is_cookie_whitelisted("gist.github.com", &whitelist));
        assert!(!is_cookie_whitelisted("evilgithub.com", &whitelist));
        assert!(!is_cookie_whitelisted("ads.tracker.net", &whitelist));
    }

    #[test]
    fn clean_cookies_db_preserves_whitelisted_domains() {
        let db = std::env::temp_dir().join(format!("cp_cookie_test_{}.sqlite", uuid::Uuid::new_v4()));
        {
            let conn = Connection::open(&db).unwrap();
            conn.execute_batch(
                "CREATE TABLE cookies (host_key TEXT NOT NULL, name TEXT NOT NULL);
                 INSERT INTO cookies VALUES ('.github.com', 'session');
                 INSERT INTO cookies VALUES ('.tracker.net', 'ad_id');
                 INSERT INTO cookies VALUES ('ads.example.com', 'uid');",
            )
            .unwrap();
        }

        let whitelist = vec!["github.com".to_string()];
        let (dry_rem, dry_pres) =
            clean_cookies_db_with_whitelist(&db, "cookies", "host_key", &whitelist, true).unwrap();
        assert_eq!(dry_rem, 2);
        assert_eq!(dry_pres, 1);

        let (removed, preserved) =
            clean_cookies_db_with_whitelist(&db, "cookies", "host_key", &whitelist, false).unwrap();
        assert_eq!(removed, 2);
        assert_eq!(preserved, 1);

        let conn = Connection::open(&db).unwrap();
        let remaining: i64 = conn
            .query_row("SELECT COUNT(*) FROM cookies", [], |r| r.get(0))
            .unwrap();
        assert_eq!(remaining, 1);

        let _ = std::fs::remove_file(&db);
    }
}
