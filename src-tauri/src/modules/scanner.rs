use std::path::Path;
use std::sync::{
    atomic::{AtomicBool, AtomicU64, Ordering},
    Arc, Mutex,
};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use rayon::prelude::*;
use walkdir::WalkDir;

use crate::error::AppError;
use crate::models::cleaner::{
    CategoryScanSummary, CleanerDefinition, ScanProgressEvent, ScanResult, ScannedFileItem,
    TaskPhase,
};
use crate::modules::cleaner_defs::{build_glob_set, expand_target_path, matches_rule_filters};
use crate::modules::safety::SafetyGuard;

#[derive(Debug, Clone)]
pub struct TaskControl {
    paused: Arc<AtomicBool>,
    cancelled: Arc<AtomicBool>,
}

impl Default for TaskControl {
    fn default() -> Self {
        Self::new()
    }
}

impl TaskControl {
    pub fn new() -> Self {
        Self {
            paused: Arc::new(AtomicBool::new(false)),
            cancelled: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn pause(&self) {
        self.paused.store(true, Ordering::SeqCst);
    }

    pub fn resume(&self) {
        self.paused.store(false, Ordering::SeqCst);
    }

    pub fn cancel(&self) {
        self.cancelled.store(true, Ordering::SeqCst);
        self.paused.store(false, Ordering::SeqCst);
    }

    pub fn is_paused(&self) -> bool {
        self.paused.load(Ordering::SeqCst)
    }

    pub fn is_cancelled(&self) -> bool {
        self.cancelled.load(Ordering::SeqCst)
    }

    /// Blocks while paused; returns `true` if cancelled.
    pub fn wait_or_cancelled(&self) -> bool {
        while self.is_paused() {
            if self.is_cancelled() {
                return true;
            }
            std::thread::sleep(Duration::from_millis(25));
        }
        self.is_cancelled()
    }
}

fn current_unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn run_parallel_scan<F>(
    scan_id: String,
    definitions: &[CleanerDefinition],
    exclusions: &[String],
    control: &TaskControl,
    on_progress: F,
) -> Result<ScanResult, AppError>
where
    F: Fn(ScanProgressEvent) + Send + Sync,
{
    let started = Instant::now();
    let now_unix = current_unix_secs();
    let guard = SafetyGuard::new(exclusions);

    let total_cats = definitions.len().max(1);
    let completed_cats = Arc::new(AtomicU64::new(0));
    let files_found = Arc::new(AtomicU64::new(0));
    let bytes_found = Arc::new(AtomicU64::new(0));
    let skipped_protected = Arc::new(AtomicU64::new(0));
    let progress_lock = Arc::new(Mutex::new(()));

    let summaries: Vec<CategoryScanSummary> = definitions
        .par_iter()
        .filter_map(|def| {
            if control.wait_or_cancelled() {
                return None;
            }

            let mut matched_files = Vec::new();
            let mut cat_bytes: u64 = 0;

            for rule in &def.targets {
                if control.wait_or_cancelled() {
                    break;
                }

                let Some(raw_root) = expand_target_path(&rule.path) else {
                    continue;
                };
                if !raw_root.exists() {
                    continue;
                }
                let root_path = std::fs::canonicalize(&raw_root)
                    .map(|p| crate::modules::safety::normalize_lexical(&p))
                    .unwrap_or(raw_root);
                if guard.is_protected(&root_path) {
                    skipped_protected.fetch_add(1, Ordering::Relaxed);
                    continue;
                }

                let Ok(glob_set) = build_glob_set(rule) else {
                    continue;
                };

                let max_depth = if rule.recursive {
                    rule.max_depth.map(|d| d as usize).unwrap_or(usize::MAX)
                } else {
                    1
                };

                for entry in WalkDir::new(&root_path)
                    .max_depth(max_depth)
                    .follow_links(false)
                    .into_iter()
                    .filter_entry(|e| {
                        let protected = guard
                            .is_protected_walk_entry(e.path(), e.file_type().is_symlink());
                        if protected {
                            skipped_protected.fetch_add(1, Ordering::Relaxed);
                        }
                        !protected
                    })
                {
                    if control.wait_or_cancelled() {
                        break;
                    }

                    let Ok(entry) = entry else {
                        continue;
                    };
                    if !entry.file_type().is_file() {
                        continue;
                    }

                    let path = entry.path();
                    let Ok(meta) = entry.metadata() else {
                        continue;
                    };
                    let modified_unix = meta
                        .modified()
                        .ok()
                        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                        .map(|d| d.as_secs())
                        .unwrap_or(0);

                    if !matches_rule_filters(
                        path,
                        rule,
                        glob_set.as_ref(),
                        modified_unix,
                        now_unix,
                    ) {
                        continue;
                    }

                    let size = meta.len();
                    cat_bytes = cat_bytes.saturating_add(size);
                    files_found.fetch_add(1, Ordering::Relaxed);
                    bytes_found.fetch_add(size, Ordering::Relaxed);

                    matched_files.push(ScannedFileItem {
                        path: path.to_string_lossy().to_string(),
                        size_bytes: size,
                        modified_unix,
                        category_id: def.id.clone(),
                    });
                }
            }

            let done = completed_cats.fetch_add(1, Ordering::SeqCst) + 1;
            let pct = ((done as f64 / total_cats as f64) * 100.0).min(99.0);
            let sample_paths = matched_files
                .iter()
                .take(6)
                .map(|f| f.path.clone())
                .collect::<Vec<_>>();

            if let Ok(_guard) = progress_lock.lock() {
                on_progress(ScanProgressEvent {
                    scan_id: scan_id.clone(),
                    phase: if control.is_cancelled() {
                        TaskPhase::Cancelled
                    } else if control.is_paused() {
                        TaskPhase::Paused
                    } else {
                        TaskPhase::Running
                    },
                    current_category: def.name.clone(),
                    current_path: sample_paths.first().cloned().unwrap_or_default(),
                    files_found: files_found.load(Ordering::Relaxed),
                    bytes_found: bytes_found.load(Ordering::Relaxed),
                    progress_percent: pct,
                });
            }

            Some(CategoryScanSummary {
                category_id: def.id.clone(),
                name: def.name.clone(),
                description: def.description.clone(),
                scope: def.scope,
                risk: def.risk,
                file_count: matched_files.len() as u64,
                total_bytes: cat_bytes,
                sample_paths,
                files: matched_files,
            })
        })
        .collect();

    let cancelled = control.is_cancelled();
    let total_files: u64 = summaries.iter().map(|c| c.file_count).sum();
    let total_bytes: u64 = summaries.iter().map(|c| c.total_bytes).sum();

    on_progress(ScanProgressEvent {
        scan_id: scan_id.clone(),
        phase: if cancelled {
            TaskPhase::Cancelled
        } else {
            TaskPhase::Completed
        },
        current_category: String::new(),
        current_path: String::new(),
        files_found: total_files,
        bytes_found: total_bytes,
        progress_percent: 100.0,
    });

    Ok(ScanResult {
        scan_id,
        duration_ms: started.elapsed().as_millis() as u64,
        total_files,
        total_bytes,
        skipped_protected: skipped_protected.load(Ordering::Relaxed),
        cancelled,
        categories: summaries,
    })
}

fn walk_target_stats_parallel(
    dir: &Path,
    depth_remaining: usize,
    rule: &crate::models::cleaner::CleanerTargetRule,
    glob_set: Option<&globset::GlobSet>,
    guard: &SafetyGuard,
    now_unix: u64,
    need_mtime: bool,
) -> (u64, u64) {
    let Ok(rd) = std::fs::read_dir(dir) else {
        return (0, 0);
    };

    let mut files = 0u64;
    let mut bytes = 0u64;
    let mut subdirs = Vec::new();

    for entry in rd.flatten() {
        let Ok(ft) = entry.file_type() else {
            continue;
        };
        if ft.is_symlink() {
            continue;
        }
        let path = entry.path();
        if ft.is_dir() {
            if depth_remaining > 1 && !guard.is_protected_walk_entry(&path, false) {
                subdirs.push(path);
            }
            continue;
        }
        if !ft.is_file() {
            continue;
        }
        if guard.is_protected_walk_entry(&path, false) {
            continue;
        }

        // Check extension & glob filters BEFORE reading metadata/mtime.
        if !rule.extensions.is_empty() {
            let Some(ext) = path.extension().and_then(|s| s.to_str()) else {
                continue;
            };
            if !rule
                .extensions
                .iter()
                .any(|allowed| allowed.eq_ignore_ascii_case(ext))
            {
                continue;
            }
        }
        if let Some(set) = glob_set {
            let file_name = path.file_name().and_then(|s| s.to_str()).unwrap_or_default();
            if !set.is_match(file_name) && !set.is_match(&path) {
                continue;
            }
        }

        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if need_mtime {
            let min_days = rule.min_age_days.unwrap_or(0);
            let modified_unix = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_secs())
                .unwrap_or(0);
            if now_unix.saturating_sub(modified_unix) < u64::from(min_days) * 86_400 {
                continue;
            }
        }

        files = files.saturating_add(1);
        bytes = bytes.saturating_add(meta.len());
    }

    if !subdirs.is_empty() {
        let (sub_files, sub_bytes) = subdirs
            .into_par_iter()
            .map(|sub| {
                walk_target_stats_parallel(
                    &sub,
                    depth_remaining.saturating_sub(1),
                    rule,
                    glob_set,
                    guard,
                    now_unix,
                    need_mtime,
                )
            })
            .reduce(|| (0, 0), |a, b| (a.0.saturating_add(b.0), a.1.saturating_add(b.1)));
        files = files.saturating_add(sub_files);
        bytes = bytes.saturating_add(sub_bytes);
    }

    (files, bytes)
}

/// Fast zero-allocation stats scan for Health Check (totals only, no per-file Vec).
pub fn scan_stats_only_fast(
    definitions: &[CleanerDefinition],
    exclusions: &[String],
) -> (u64, u64) {
    let now_unix = current_unix_secs();
    let guard = SafetyGuard::new(exclusions);

    let targets: Vec<_> = definitions
        .iter()
        .flat_map(|def| def.targets.iter())
        .collect();

    targets
        .into_par_iter()
        .map(|rule| {
            let Some(raw_root) = expand_target_path(&rule.path) else {
                return (0, 0);
            };
            if !raw_root.exists() {
                return (0, 0);
            }
            let root_path = std::fs::canonicalize(&raw_root)
                .map(|p| crate::modules::safety::normalize_lexical(&p))
                .unwrap_or(raw_root);
            if guard.is_protected(&root_path) {
                return (0, 0);
            }
            let Ok(glob_set) = build_glob_set(rule) else {
                return (0, 0);
            };
            let max_depth = if rule.recursive {
                rule.max_depth.map(|d| d as usize).unwrap_or(usize::MAX)
            } else {
                1
            };
            let need_mtime = rule.min_age_days.is_some_and(|d| d > 0);
            walk_target_stats_parallel(
                &root_path,
                max_depth,
                rule,
                glob_set.as_ref(),
                &guard,
                now_unix,
                need_mtime,
            )
        })
        .reduce(|| (0, 0), |a, b| (a.0.saturating_add(b.0), a.1.saturating_add(b.1)))
}

#[cfg(test)]
mod tests {
    use super::{run_parallel_scan, TaskControl};
    use crate::models::cleaner::{
        CleanerDefinition, CleanerScope, CleanerTargetRule, RiskLevel, TaskPhase,
    };
    use std::sync::{Arc, Mutex};

    fn make_temp_dir(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("cp_scan_{name}_{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn parallel_scan_finds_matching_files_and_skips_excluded() {
        let root = make_temp_dir("basic");
        let protected = root.join("keep_me");
        std::fs::create_dir_all(&protected).unwrap();

        std::fs::write(root.join("a.tmp"), vec![b'x'; 128]).unwrap();
        std::fs::write(root.join("b.log"), vec![b'y'; 64]).unwrap();
        std::fs::write(protected.join("secret.tmp"), vec![b'z'; 256]).unwrap();

        let defs = vec![CleanerDefinition {
            id: "test_tmp".to_string(),
            name: "Test Temp".to_string(),
            description: "desc".to_string(),
            scope: CleanerScope::SystemJunk,
            risk: RiskLevel::Safe,
            platforms: vec![],
            enabled_by_default: true,
            targets: vec![CleanerTargetRule {
                path: root.to_string_lossy().to_string(),
                extensions: vec!["tmp".to_string()],
                globs: vec![],
                min_age_days: None,
                max_depth: None,
                recursive: true,
            }],
        }];

        let events = Arc::new(Mutex::new(Vec::new()));
        let events_clone = Arc::clone(&events);
        let control = TaskControl::new();

        let res = run_parallel_scan(
            "scan-1".to_string(),
            &defs,
            &[protected.to_string_lossy().to_string()],
            &control,
            move |ev| {
                events_clone.lock().unwrap().push(ev);
            },
        )
        .unwrap();

        assert!(!res.cancelled);
        assert_eq!(res.total_files, 1);
        assert_eq!(res.total_bytes, 128);
        assert_eq!(res.categories[0].files[0].size_bytes, 128);

        let recorded = events.lock().unwrap();
        assert!(recorded
            .last()
            .is_some_and(|ev| ev.phase == TaskPhase::Completed));

        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn parallel_scan_honors_cancellation() {
        let root = make_temp_dir("cancel");
        std::fs::write(root.join("a.tmp"), b"hello").unwrap();

        let defs = vec![CleanerDefinition {
            id: "test_cancel".to_string(),
            name: "Cancel".to_string(),
            description: "desc".to_string(),
            scope: CleanerScope::SystemJunk,
            risk: RiskLevel::Safe,
            platforms: vec![],
            enabled_by_default: true,
            targets: vec![CleanerTargetRule {
                path: root.to_string_lossy().to_string(),
                extensions: vec![],
                globs: vec![],
                min_age_days: None,
                max_depth: None,
                recursive: true,
            }],
        }];

        let control = TaskControl::new();
        control.cancel();

        let res = run_parallel_scan("scan-2".to_string(), &defs, &[], &control, |_| {}).unwrap();
        assert!(res.cancelled);
        assert_eq!(res.total_files, 0);

        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn fast_stats_scan_matches_full_scan_and_respects_exclusions() {
        let root = make_temp_dir("fast_stats");
        let sub = root.join("nested");
        let protected = root.join("excluded");
        std::fs::create_dir_all(&sub).unwrap();
        std::fs::create_dir_all(&protected).unwrap();

        std::fs::write(root.join("a.tmp"), vec![b'x'; 128]).unwrap();
        std::fs::write(sub.join("b.tmp"), vec![b'y'; 256]).unwrap();
        std::fs::write(sub.join("ignore.log"), vec![b'z'; 512]).unwrap();
        std::fs::write(protected.join("secret.tmp"), vec![b'k'; 1024]).unwrap();

        let defs = vec![CleanerDefinition {
            id: "test_fast".to_string(),
            name: "Test Fast".to_string(),
            description: "desc".to_string(),
            scope: CleanerScope::SystemJunk,
            risk: RiskLevel::Safe,
            platforms: vec![],
            enabled_by_default: true,
            targets: vec![CleanerTargetRule {
                path: root.to_string_lossy().to_string(),
                extensions: vec!["tmp".to_string()],
                globs: vec![],
                min_age_days: None,
                max_depth: None,
                recursive: true,
            }],
        }];

        let (files, bytes) = super::scan_stats_only_fast(&defs, &[protected.to_string_lossy().to_string()]);
        assert_eq!(files, 2);
        assert_eq!(bytes, 384);

        let _ = std::fs::remove_dir_all(&root);
    }
}
