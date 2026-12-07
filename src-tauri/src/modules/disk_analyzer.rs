use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use rayon::prelude::*;
use sysinfo::Disks;

use crate::error::AppError;
use crate::models::disk::{
    CommonFolderPreset, DiskAnalysisResult, DiskOptimizeReport, DiskTreeNode, DriveInfo,
    EmptyBrokenKind, EmptyOrBrokenItem, FileTypeBreakdown, FolderSizeItem, FolderSizeReport,
    LargeOldFileItem, LargestFolderEntry,
};
use crate::modules::safety::{normalize_lexical, SafetyGuard};

fn now_unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

struct OpProgressTracker<'a, F>
where
    F: Fn(&str, u64, u64) + Send + Sync,
{
    processed: AtomicU64,
    bytes: AtomicU64,
    last_emit: Mutex<Instant>,
    on_progress: &'a F,
}

impl<'a, F> OpProgressTracker<'a, F>
where
    F: Fn(&str, u64, u64) + Send + Sync,
{
    fn new(on_progress: &'a F) -> Self {
        Self {
            processed: AtomicU64::new(0),
            bytes: AtomicU64::new(0),
            last_emit: Mutex::new(Instant::now() - Duration::from_secs(1)),
            on_progress,
        }
    }

    fn record(&self, path: &Path, add_files: u64, add_bytes: u64) {
        let p = self.processed.fetch_add(add_files, Ordering::Relaxed) + add_files;
        let b = self.bytes.fetch_add(add_bytes, Ordering::Relaxed) + add_bytes;
        if let Ok(mut last) = self.last_emit.try_lock() {
            if last.elapsed() >= Duration::from_millis(60) {
                *last = Instant::now();
                (self.on_progress)(&path.to_string_lossy(), p, b);
            }
        }
    }
}

pub fn list_drives_sync() -> Vec<DriveInfo> {
    let Ok(disks) = Disks::new_with_refreshed_list() else {
        return Vec::new();
    };
    disks
        .iter()
        .map(|disk| {
            let total = disk.total_space();
            let avail = disk.available_space();
            let used = total.saturating_sub(avail);
            let mount = disk.mount_point().to_string_lossy().to_string();
            let name = disk.name().to_string_lossy().trim().to_string();
            DriveInfo {
                name: if name.is_empty() {
                    mount.clone()
                } else {
                    format!("{mount} ({name})")
                },
                mount_point: mount,
                file_system: disk.file_system().to_string_lossy().to_string(),
                total_bytes: total,
                available_bytes: avail,
                used_bytes: used,
            }
        })
        .collect()
}

fn dir_size_recursive_parallel<F: Fn(&str, u64, u64) + Send + Sync>(
    root: &Path,
    max_walk_depth: usize,
    tracker: &OpProgressTracker<'_, F>,
) -> (u64, u32) {
    if max_walk_depth == 0 {
        return (0, 0);
    }
    let Ok(rd) = std::fs::read_dir(root) else {
        return (0, 0);
    };

    let mut size = 0u64;
    let mut files = 0u32;
    let mut subdirs = Vec::new();

    for entry in rd.flatten() {
        let Ok(ft) = entry.file_type() else {
            continue;
        };
        if ft.is_symlink() {
            continue;
        }
        if ft.is_dir() {
            if max_walk_depth > 1 {
                subdirs.push(entry.path());
            }
        } else if ft.is_file() {
            if let Ok(meta) = entry.metadata() {
                size = size.saturating_add(meta.len());
                files = files.saturating_add(1);
            }
        }
    }

    tracker.record(root, u64::from(files), size);

    if !subdirs.is_empty() {
        let (sub_sz, sub_fc) = subdirs
            .into_par_iter()
            .map(|sub| dir_size_recursive_parallel(&sub, max_walk_depth - 1, tracker))
            .reduce(|| (0, 0), |a, b| (a.0.saturating_add(b.0), a.1.saturating_add(b.1)));
        size = size.saturating_add(sub_sz);
        files = files.saturating_add(sub_fc);
    }

    (size, files)
}

fn build_tree_level<F: Fn(&str, u64, u64) + Send + Sync>(
    dir: &Path,
    depth_remaining: u32,
    tracker: &OpProgressTracker<'_, F>,
) -> DiskTreeNode {
    let name = dir
        .file_name()
        .and_then(|s| s.to_str())
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
        .unwrap_or_else(|| dir.to_string_lossy().to_string());

    if depth_remaining == 0 {
        let (sz, fc) = dir_size_recursive_parallel(dir, 8, tracker);
        return DiskTreeNode {
            name,
            path: dir.to_string_lossy().to_string(),
            size_bytes: sz,
            file_count: fc,
            children: Vec::new(),
        };
    }

    let mut sub_dirs = Vec::new();
    let mut direct_bytes = 0u64;
    let mut direct_count = 0u32;

    if let Ok(rd) = std::fs::read_dir(dir) {
        for entry in rd.flatten() {
            let Ok(ft) = entry.file_type() else {
                continue;
            };
            if ft.is_symlink() {
                continue;
            }
            if ft.is_dir() {
                sub_dirs.push(entry.path());
            } else if ft.is_file() {
                if let Ok(meta) = entry.metadata() {
                    direct_bytes = direct_bytes.saturating_add(meta.len());
                    direct_count = direct_count.saturating_add(1);
                }
            }
        }
    }

    tracker.record(dir, u64::from(direct_count), direct_bytes);

    let mut children: Vec<DiskTreeNode> = sub_dirs
        .par_iter()
        .map(|sub| build_tree_level(sub, depth_remaining - 1, tracker))
        .filter(|node| node.size_bytes > 0)
        .collect();

    if direct_bytes > 0 {
        children.push(DiskTreeNode {
            name: "Other files".to_string(),
            path: dir.to_string_lossy().to_string(),
            size_bytes: direct_bytes,
            file_count: direct_count,
            children: Vec::new(),
        });
    }

    children.sort_by_key(|c| std::cmp::Reverse(c.size_bytes));
    if children.len() > 16 {
        let kept = children.drain(..15).collect::<Vec<_>>();
        let other_bytes: u64 = children.iter().map(|c| c.size_bytes).sum();
        let other_files: u32 = children.iter().map(|c| c.file_count).sum();
        children = kept;
        children.push(DiskTreeNode {
            name: "Other".to_string(),
            path: dir.to_string_lossy().to_string(),
            size_bytes: other_bytes,
            file_count: other_files,
            children: Vec::new(),
        });
    }

    let total_bytes: u64 = children.iter().map(|c| c.size_bytes).sum();
    let total_files: u32 = children.iter().map(|c| c.file_count).sum();

    DiskTreeNode {
        name,
        path: dir.to_string_lossy().to_string(),
        size_bytes: total_bytes,
        file_count: total_files,
        children,
    }
}

pub fn analyze_disk_sync(root_path: &str, max_depth: u32) -> Result<DiskAnalysisResult, AppError> {
    analyze_disk_with_progress(root_path, max_depth, |_, _, _| {})
}

pub fn analyze_disk_with_progress<F: Fn(&str, u64, u64) + Send + Sync>(
    root_path: &str,
    max_depth: u32,
    on_progress: F,
) -> Result<DiskAnalysisResult, AppError> {
    let root = Path::new(root_path);
    if !root.exists() {
        return Err(AppError::NotFound(format!("Path does not exist: {root_path}")));
    }

    let tracker = OpProgressTracker::new(&on_progress);
    let tree = build_tree_level(root, max_depth.clamp(1, 3), &tracker);
    let mut folder_sizes: HashMap<String, LargestFolderEntry> = HashMap::new();

    for child in &tree.children {
        if child.name == "Other" || child.name == "Other files" {
            continue;
        }
        folder_sizes.insert(
            child.path.clone(),
            LargestFolderEntry {
                name: child.name.clone(),
                path: child.path.clone(),
                size_bytes: child.size_bytes,
            },
        );
        for grand in &child.children {
            if grand.name == "Other" || grand.name == "Other files" {
                continue;
            }
            folder_sizes.insert(
                grand.path.clone(),
                LargestFolderEntry {
                    name: grand.path.clone(),
                    path: grand.path.clone(),
                    size_bytes: grand.size_bytes,
                },
            );
        }
    }

    let mut largest_folders: Vec<LargestFolderEntry> = folder_sizes.into_values().collect();
    largest_folders.sort_by_key(|f| std::cmp::Reverse(f.size_bytes));
    largest_folders.truncate(6);

    Ok(DiskAnalysisResult {
        root_path: root_path.to_string(),
        total_scanned_bytes: tree.size_bytes,
        tree,
        largest_folders,
    })
}

fn walk_large_old_parallel<F: Fn(&str, u64, u64) + Send + Sync>(
    dir: &Path,
    min_bytes: u64,
    min_age_days: u32,
    now: u64,
    guard: &SafetyGuard,
    tracker: &OpProgressTracker<'_, F>,
) -> Vec<LargeOldFileItem> {
    let Ok(rd) = std::fs::read_dir(dir) else {
        return Vec::new();
    };

    let mut results = Vec::new();
    let mut subdirs = Vec::new();
    let mut dir_files = 0u64;
    let mut dir_bytes = 0u64;

    for entry in rd.flatten() {
        let Ok(ft) = entry.file_type() else {
            continue;
        };
        if ft.is_symlink() {
            continue;
        }
        let path = entry.path();
        if guard.is_protected_walk_entry(&path, false) {
            continue;
        }
        if ft.is_dir() {
            subdirs.push(path);
            continue;
        }
        if !ft.is_file() {
            continue;
        }
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        let size = meta.len();
        dir_files += 1;
        dir_bytes = dir_bytes.saturating_add(size);
        if size < min_bytes {
            continue;
        }
        let modified = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_secs())
            .unwrap_or(now);
        let age_days = (now.saturating_sub(modified) / 86_400) as u32;
        if age_days < min_age_days {
            continue;
        }

        results.push(LargeOldFileItem {
            path: path.to_string_lossy().to_string(),
            name: path
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or_default()
                .to_string(),
            size_bytes: size,
            modified_unix: modified,
            age_days,
        });
        if results.len() >= 1000 {
            results.sort_by_key(|f| std::cmp::Reverse(f.size_bytes));
            results.truncate(250);
        }
    }

    tracker.record(dir, dir_files, dir_bytes);

    if !subdirs.is_empty() {
        let sub_results: Vec<Vec<LargeOldFileItem>> = subdirs
            .into_par_iter()
            .map(|sub| walk_large_old_parallel(&sub, min_bytes, min_age_days, now, guard, tracker))
            .collect();
        for mut sub_vec in sub_results {
            results.append(&mut sub_vec);
            if results.len() >= 1000 {
                results.sort_by_key(|f| std::cmp::Reverse(f.size_bytes));
                results.truncate(250);
            }
        }
    }

    results
}

pub fn find_large_and_old_files_sync(
    root_path: &str,
    min_size_mb: u64,
    min_age_days: u32,
    exclusions: &[String],
) -> Result<Vec<LargeOldFileItem>, AppError> {
    find_large_and_old_files_with_progress(root_path, min_size_mb, min_age_days, exclusions, |_, _, _| {})
}

pub fn find_large_and_old_files_with_progress<F: Fn(&str, u64, u64) + Send + Sync>(
    root_path: &str,
    min_size_mb: u64,
    min_age_days: u32,
    exclusions: &[String],
    on_progress: F,
) -> Result<Vec<LargeOldFileItem>, AppError> {
    let root = Path::new(root_path);
    if !root.exists() {
        return Err(AppError::NotFound(format!("Path does not exist: {root_path}")));
    }
    let guard = SafetyGuard::new(exclusions);
    let min_bytes = min_size_mb.saturating_mul(1024 * 1024);
    let now = now_unix_secs();
    let tracker = OpProgressTracker::new(&on_progress);

    let mut results = walk_large_old_parallel(root, min_bytes, min_age_days, now, &guard, &tracker);
    results.sort_by_key(|f| std::cmp::Reverse(f.size_bytes));
    results.truncate(250);
    Ok(results)
}

#[cfg(target_os = "windows")]
fn extract_lnk_target_ascii(bytes: &[u8]) -> Option<String> {
    // [OPTIMASI-#8] Zero-allocation byte-slice search for local drive path targets inside .lnk
    for idx in 0..bytes.len().saturating_sub(4) {
        let slice = &bytes[idx..];
        if slice.len() >= 4
            && slice[0].is_ascii_alphabetic()
            && slice[1] == b':'
            && slice[2] == b'\\'
        {
            let end = slice
                .iter()
                .position(|&b| b == 0 || b < 0x20 || b == b'"' || b == b'<' || b == b'>')
                .unwrap_or(slice.len());
            if end > 4 {
                let candidate = String::from_utf8_lossy(&slice[..end]).trim().to_string();
                if candidate.len() > 4 {
                    return Some(candidate);
                }
            }
        }
    }
    None
}

const EMPTY_BROKEN_CAP: usize = 300;

fn walk_empty_broken_parallel<F: Fn(&str, u64, u64) + Send + Sync>(
    dir: &Path,
    guard: &SafetyGuard,
    found_count: &AtomicUsize,
    tracker: &OpProgressTracker<'_, F>,
) -> Vec<EmptyOrBrokenItem> {
    if found_count.load(Ordering::Relaxed) >= EMPTY_BROKEN_CAP {
        return Vec::new();
    }
    let Ok(rd) = std::fs::read_dir(dir) else {
        return Vec::new();
    };

    let mut items = Vec::new();
    let mut subdirs = Vec::new();
    let mut scanned = 0u64;

    for entry in rd.flatten() {
        if found_count.load(Ordering::Relaxed) >= EMPTY_BROKEN_CAP {
            break;
        }
        let Ok(ft) = entry.file_type() else {
            continue;
        };
        if ft.is_symlink() {
            continue;
        }
        let p = entry.path();
        if guard.is_protected_walk_entry(&p, false) {
            continue;
        }
        scanned += 1;
        if ft.is_dir() {
            if let Ok(mut sub_rd) = std::fs::read_dir(&p) {
                if sub_rd.next().is_none() {
                    if found_count.fetch_add(1, Ordering::Relaxed) < EMPTY_BROKEN_CAP {
                        items.push(EmptyOrBrokenItem {
                            path: p.to_string_lossy().to_string(),
                            kind: EmptyBrokenKind::EmptyFolder,
                            reason: "Directory contains 0 files or subfolders".to_string(),
                        });
                    }
                } else {
                    subdirs.push(p);
                }
            }
        } else if ft.is_file()
            && p.extension()
                .and_then(|s| s.to_str())
                .is_some_and(|ext| ext.eq_ignore_ascii_case("lnk"))
        {
            #[cfg(target_os = "windows")]
            if let Ok(bytes) = std::fs::read(&p) {
                if let Some(target) = extract_lnk_target_ascii(&bytes) {
                    if !Path::new(&target).exists()
                        && found_count.fetch_add(1, Ordering::Relaxed) < EMPTY_BROKEN_CAP
                    {
                        items.push(EmptyOrBrokenItem {
                            path: p.to_string_lossy().to_string(),
                            kind: EmptyBrokenKind::BrokenShortcut,
                            reason: format!("Target not found: {target}"),
                        });
                    }
                }
            }
        }
    }

    tracker.record(dir, scanned, 0);

    if !subdirs.is_empty() && found_count.load(Ordering::Relaxed) < EMPTY_BROKEN_CAP {
        let sub_items: Vec<Vec<EmptyOrBrokenItem>> = subdirs
            .into_par_iter()
            .map(|sub| walk_empty_broken_parallel(&sub, guard, found_count, tracker))
            .collect();
        for mut sub_vec in sub_items {
            items.append(&mut sub_vec);
        }
    }

    items
}

pub fn find_empty_and_broken_sync(
    root_path: &str,
    exclusions: &[String],
) -> Result<Vec<EmptyOrBrokenItem>, AppError> {
    find_empty_and_broken_with_progress(root_path, exclusions, |_, _, _| {})
}

pub fn find_empty_and_broken_with_progress<F: Fn(&str, u64, u64) + Send + Sync>(
    root_path: &str,
    exclusions: &[String],
    on_progress: F,
) -> Result<Vec<EmptyOrBrokenItem>, AppError> {
    let root = Path::new(root_path);
    if !root.exists() {
        return Err(AppError::NotFound(format!("Path does not exist: {root_path}")));
    }
    let guard = SafetyGuard::new(exclusions);
    let found_count = AtomicUsize::new(0);
    let tracker = OpProgressTracker::new(&on_progress);
    let mut items = walk_empty_broken_parallel(root, &guard, &found_count, &tracker);
    items.truncate(EMPTY_BROKEN_CAP);
    Ok(items)
}

pub fn delete_empty_folders_sync(
    paths: &[String],
    exclusions: &[String],
) -> Result<u32, AppError> {
    delete_empty_folders_with_progress(paths, exclusions, |_, _| {})
}

pub fn delete_empty_folders_with_progress<F: Fn(&str, u32) + Send + Sync>(
    paths: &[String],
    exclusions: &[String],
    on_progress: F,
) -> Result<u32, AppError> {
    let guard = SafetyGuard::new(exclusions);
    let mut removed = 0u32;
    for (idx, raw) in paths.iter().enumerate() {
        let p = Path::new(raw);
        on_progress(raw, (idx + 1) as u32);
        if guard.is_user_excluded(p) || !p.exists() {
            continue;
        }
        if p.is_dir() {
            if std::fs::remove_dir(p).is_ok() {
                removed += 1;
            }
        } else if p.is_file() && trash::delete(p).is_ok() {
            removed += 1;
        }
    }
    Ok(removed)
}

const CATEGORY_NAMES: [&str; 7] = [
    "Video",
    "Images",
    "Archives",
    "Documents",
    "Audio",
    "Apps & Code",
    "Other",
];

fn classify_extension_idx(ext: &str) -> usize {
    if ext.is_empty() || ext.len() > 8 {
        return 6;
    }
    let mut buf = [0u8; 8];
    let bytes = ext.as_bytes();
    for (i, &b) in bytes.iter().enumerate() {
        buf[i] = b.to_ascii_lowercase();
    }
    match &buf[..bytes.len()] {
        b"mp4" | b"mkv" | b"avi" | b"mov" | b"wmv" | b"webm" | b"flv" | b"m4v" => 0,
        b"jpg" | b"jpeg" | b"png" | b"gif" | b"webp" | b"svg" | b"bmp" | b"ico" | b"raw"
        | b"heic" => 1,
        b"zip" | b"rar" | b"7z" | b"tar" | b"gz" | b"bz2" | b"xz" | b"iso" => 2,
        b"pdf" | b"doc" | b"docx" | b"xls" | b"xlsx" | b"ppt" | b"pptx" | b"txt" | b"md"
        | b"csv" | b"rtf" => 3,
        b"mp3" | b"wav" | b"flac" | b"aac" | b"ogg" | b"m4a" => 4,
        b"exe" | b"msi" | b"dll" | b"js" | b"ts" | b"tsx" | b"rs" | b"py" | b"json" | b"toml"
        | b"yaml" | b"yml" | b"html" | b"css" | b"pdb" | b"lib" | b"apk" => 5,
        _ => 6,
    }
}

pub fn classify_extension_category(ext: &str) -> &'static str {
    CATEGORY_NAMES[classify_extension_idx(ext)]
}

fn modified_unix_from_meta(meta: &std::fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

#[derive(Default)]
struct SubtreeAccum {
    size_bytes: u64,
    file_count: u32,
    folder_count: u32,
    cat_bytes: [u64; 7],
    cat_files: [u32; 7],
}

impl SubtreeAccum {
    fn merge(&mut self, other: Self) {
        self.size_bytes = self.size_bytes.saturating_add(other.size_bytes);
        self.file_count = self.file_count.saturating_add(other.file_count);
        self.folder_count = self.folder_count.saturating_add(other.folder_count);
        for i in 0..7 {
            self.cat_bytes[i] = self.cat_bytes[i].saturating_add(other.cat_bytes[i]);
            self.cat_files[i] = self.cat_files[i].saturating_add(other.cat_files[i]);
        }
    }
}

fn inspect_subtree_stats_parallel<F: Fn(&str, u64, u64) + Send + Sync>(
    root: &Path,
    tracker: &OpProgressTracker<'_, F>,
) -> SubtreeAccum {
    let Ok(rd) = std::fs::read_dir(root) else {
        return SubtreeAccum::default();
    };

    let mut acc = SubtreeAccum::default();
    let mut subdirs = Vec::new();

    for entry in rd.flatten() {
        let Ok(ft) = entry.file_type() else {
            continue;
        };
        if ft.is_symlink() {
            continue;
        }
        if ft.is_dir() {
            acc.folder_count = acc.folder_count.saturating_add(1);
            subdirs.push(entry.path());
        } else if ft.is_file() {
            let sz = entry.metadata().map(|m| m.len()).unwrap_or(0);
            acc.size_bytes = acc.size_bytes.saturating_add(sz);
            acc.file_count = acc.file_count.saturating_add(1);
            let path = entry.path();
            let ext = path.extension().and_then(|s| s.to_str()).unwrap_or("");
            let idx = classify_extension_idx(ext);
            acc.cat_bytes[idx] = acc.cat_bytes[idx].saturating_add(sz);
            acc.cat_files[idx] = acc.cat_files[idx].saturating_add(1);
        }
    }

    tracker.record(root, u64::from(acc.file_count), acc.size_bytes);

    if !subdirs.is_empty() {
        let sub_acc = subdirs
            .into_par_iter()
            .map(|sub| inspect_subtree_stats_parallel(&sub, tracker))
            .reduce(SubtreeAccum::default, |mut a, b| {
                a.merge(b);
                a
            });
        acc.merge(sub_acc);
    }

    acc
}

pub fn inspect_folder_size_sync(
    root_path: &str,
    exclusions: &[String],
) -> Result<FolderSizeReport, AppError> {
    inspect_folder_size_with_progress(root_path, exclusions, |_, _, _| {})
}

pub fn inspect_folder_size_with_progress<F: Fn(&str, u64, u64) + Send + Sync>(
    root_path: &str,
    _exclusions: &[String],
    on_progress: F,
) -> Result<FolderSizeReport, AppError> {
    let started = std::time::Instant::now();
    let raw = Path::new(root_path.trim());
    if !raw.exists() || !raw.is_dir() {
        return Err(AppError::NotFound(format!(
            "Folder does not exist: {root_path}"
        )));
    }

    let clean_root = std::fs::canonicalize(raw)
        .map(|p| normalize_lexical(&p))
        .unwrap_or_else(|_| normalize_lexical(raw));
    // Destructive actions are enabled across all browsed folders.
    let is_protected = false;
    let tracker = OpProgressTracker::new(&on_progress);

    let parent_path = clean_root
        .parent()
        .map(|p| p.to_string_lossy().to_string())
        .filter(|s| !s.is_empty());

    let dir_entries: Vec<std::fs::DirEntry> = std::fs::read_dir(&clean_root)
        .map_err(|e| AppError::Io(format!("Failed to read folder: {e}")))?
        .flatten()
        .collect();

    struct ChildEval {
        item: FolderSizeItem,
        cat_bytes: [u64; 7],
        cat_files: [u32; 7],
    }

    let mut evaluated: Vec<ChildEval> = dir_entries
        .into_par_iter()
        .filter_map(|entry| {
            let ft = entry.file_type().ok()?;
            let child = entry.path();
            let is_symlink = ft.is_symlink();
            let is_dir = ft.is_dir() && !is_symlink;
            let name = child
                .file_name()
                .and_then(|s| s.to_str())
                .filter(|s| !s.is_empty())
                .map(ToString::to_string)
                .unwrap_or_else(|| child.to_string_lossy().to_string());
            let meta = entry.metadata().ok()?;
            let modified_unix = modified_unix_from_meta(&meta);

            if is_dir {
                let acc = inspect_subtree_stats_parallel(&child, &tracker);
                Some(ChildEval {
                    item: FolderSizeItem {
                        name,
                        path: child.to_string_lossy().to_string(),
                        is_dir: true,
                        size_bytes: acc.size_bytes,
                        percentage: 0.0,
                        file_count: acc.file_count,
                        folder_count: acc.folder_count,
                        modified_unix,
                        extension: String::new(),
                        category: "Folder".to_string(),
                    },
                    cat_bytes: acc.cat_bytes,
                    cat_files: acc.cat_files,
                })
            } else {
                let sz = if ft.is_file() { meta.len() } else { 0 };
                let ext = child
                    .extension()
                    .and_then(|s| s.to_str())
                    .map(|s| s.to_ascii_lowercase())
                    .unwrap_or_default();
                let idx = classify_extension_idx(&ext);
                let mut cat_bytes = [0u64; 7];
                let mut cat_files = [0u32; 7];
                cat_bytes[idx] = sz;
                cat_files[idx] = 1;
                Some(ChildEval {
                    item: FolderSizeItem {
                        name,
                        path: child.to_string_lossy().to_string(),
                        is_dir: false,
                        size_bytes: sz,
                        percentage: 0.0,
                        file_count: 1,
                        folder_count: 0,
                        modified_unix,
                        extension: ext,
                        category: CATEGORY_NAMES[idx].to_string(),
                    },
                    cat_bytes,
                    cat_files,
                })
            }
        })
        .collect();

    evaluated.sort_by_key(|c| std::cmp::Reverse(c.item.size_bytes));

    let mut total_size_bytes = 0u64;
    let mut total_files = 0u32;
    let mut total_folders = 0u32;
    let mut combined_bytes = [0u64; 7];
    let mut combined_files = [0u32; 7];

    for ev in &evaluated {
        total_size_bytes = total_size_bytes.saturating_add(ev.item.size_bytes);
        if ev.item.is_dir {
            total_folders = total_folders
                .saturating_add(1)
                .saturating_add(ev.item.folder_count);
            total_files = total_files.saturating_add(ev.item.file_count);
        } else {
            total_files = total_files.saturating_add(1);
        }
        for i in 0..7 {
            combined_bytes[i] = combined_bytes[i].saturating_add(ev.cat_bytes[i]);
            combined_files[i] = combined_files[i].saturating_add(ev.cat_files[i]);
        }
    }

    let truncated = evaluated.len() > 500;
    let denom = total_size_bytes.max(1) as f64;
    let items: Vec<FolderSizeItem> = evaluated
        .into_iter()
        .take(500)
        .map(|mut ev| {
            ev.item.percentage = ((ev.item.size_bytes as f64 / denom) * 1000.0).round() / 10.0;
            ev.item
        })
        .collect();

    let mut breakdown: Vec<FileTypeBreakdown> = (0..7)
        .filter(|&i| combined_files[i] > 0 || combined_bytes[i] > 0)
        .map(|i| FileTypeBreakdown {
            category: CATEGORY_NAMES[i].to_string(),
            size_bytes: combined_bytes[i],
            file_count: combined_files[i],
            percentage: ((combined_bytes[i] as f64 / denom) * 1000.0).round() / 10.0,
        })
        .collect();
    breakdown.sort_by_key(|b| std::cmp::Reverse(b.size_bytes));

    Ok(FolderSizeReport {
        root_path: clean_root.to_string_lossy().to_string(),
        parent_path,
        total_size_bytes,
        total_files,
        total_folders,
        scan_ms: started.elapsed().as_millis() as u64,
        truncated,
        is_protected,
        items,
        breakdown,
    })
}

pub fn get_common_folder_presets_sync() -> Vec<CommonFolderPreset> {
    let mut presets = Vec::new();
    let candidates = [
        ("desktop", "Desktop", dirs::desktop_dir()),
        ("downloads", "Downloads", dirs::download_dir()),
        ("documents", "Documents", dirs::document_dir()),
        ("pictures", "Pictures", dirs::picture_dir()),
        ("videos", "Videos", dirs::video_dir()),
        ("appdata_local", "AppData Local", dirs::cache_dir()),
        ("user_home", "User Profile", dirs::home_dir()),
        ("temp", "Temp Folder", Some(std::env::temp_dir())),
    ];
    for (id, label, maybe_path) in candidates {
        if let Some(p) = maybe_path {
            if p.exists() {
                presets.push(CommonFolderPreset {
                    id: id.to_string(),
                    label: label.to_string(),
                    path: normalize_lexical(&p).to_string_lossy().to_string(),
                });
            }
        }
    }
    presets
}

pub fn open_path_in_explorer_sync(raw_path: &str) -> Result<(), AppError> {
    let trimmed = raw_path.trim();
    if trimmed.is_empty() {
        return Err(AppError::Config("Path is empty".to_string()));
    }
    let path = Path::new(trimmed);
    if !path.exists() {
        return Err(AppError::NotFound(format!("Path does not exist: {trimmed}")));
    }
    let normalized = std::fs::canonicalize(path)
        .map(|p| normalize_lexical(&p))
        .unwrap_or_else(|_| normalize_lexical(path));

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let target_str = normalized.to_string_lossy().to_string();
        let mut cmd = std::process::Command::new("explorer.exe");
        if normalized.is_file() {
            cmd.arg(format!("/select,{target_str}"));
        } else {
            cmd.arg(&target_str);
        }
        cmd.creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| AppError::Io(format!("Failed to launch Explorer: {e}")))?;
        Ok(())
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = normalized;
        Err(AppError::UnsupportedPlatform(
            "Explorer integration is only supported on Windows".to_string(),
        ))
    }
}

pub fn move_items_to_trash_sync(
    paths: &[String],
    exclusions: &[String],
) -> Result<u32, AppError> {
    move_items_to_trash_with_progress(paths, exclusions, |_, _| {})
}

pub fn move_items_to_trash_with_progress<F: Fn(&str, u32) + Send + Sync>(
    paths: &[String],
    exclusions: &[String],
    on_progress: F,
) -> Result<u32, AppError> {
    let guard = SafetyGuard::new(exclusions);
    let valid_paths: Vec<PathBuf> = paths
        .iter()
        .map(|raw| PathBuf::from(raw.trim()))
        .filter(|p| p.exists() && !guard.is_user_excluded(p))
        .collect();

    if valid_paths.is_empty() {
        return Ok(0);
    }

    if let Some(first) = valid_paths.first() {
        on_progress(&first.to_string_lossy(), 0);
    }

    // Batch all deletions in a single OS Trash / IFileOperation call.
    if trash::delete_all(&valid_paths).is_ok() {
        if let Some(last) = valid_paths.last() {
            on_progress(&last.to_string_lossy(), valid_paths.len() as u32);
        }
        return Ok(valid_paths.len() as u32);
    }

    // Fallback to per-item deletion if batch fails partially (e.g., one locked file).
    let mut moved = 0u32;
    for (idx, p) in valid_paths.iter().enumerate() {
        on_progress(&p.to_string_lossy(), (idx + 1) as u32);
        if trash::delete(p).is_ok() {
            moved += 1;
        }
    }
    Ok(moved)
}

pub fn permanent_delete_items_with_progress<F: Fn(&str, u32) + Send + Sync>(
    paths: &[String],
    exclusions: &[String],
    on_progress: F,
) -> Result<u32, AppError> {
    use std::sync::atomic::AtomicU32;
    let guard = SafetyGuard::new(exclusions);
    let valid_paths: Vec<PathBuf> = paths
        .iter()
        .map(|raw| PathBuf::from(raw.trim()))
        .filter(|p| p.exists() && !guard.is_user_excluded(p))
        .collect();

    if valid_paths.is_empty() {
        return Ok(0);
    }

    let deleted = AtomicU32::new(0);
    let done = AtomicU32::new(0);

    valid_paths.par_iter().for_each(|p| {
        let ok = if p.is_dir() {
            std::fs::remove_dir_all(p).is_ok()
        } else {
            std::fs::remove_file(p).is_ok()
        };
        if ok {
            deleted.fetch_add(1, Ordering::Relaxed);
        }
        let d = done.fetch_add(1, Ordering::Relaxed) + 1;
        on_progress(&p.to_string_lossy(), d);
    });

    Ok(deleted.load(Ordering::Relaxed))
}

#[derive(Clone)]
pub struct CachedDirStats {
    pub name: String,
    pub path: String,
    pub size_bytes: u64,
    pub file_count: u32,
    pub folder_count: u32,
    pub direct_bytes: u64,
    pub direct_files: u32,
    pub modified_unix: u64,
    pub cat_bytes: [u64; 7],
    pub cat_files: [u32; 7],
    pub subdirs: Vec<String>,
}

pub struct CachedDiskTree {
    pub dirs: HashMap<String, CachedDirStats>,
}

#[derive(Default)]
pub struct DiskScanCacheState(pub Mutex<Option<CachedDiskTree>>);

fn cache_key(path: &Path) -> String {
    let clean = normalize_lexical(path);
    let raw = clean.to_string_lossy().replace('/', "\\");
    #[cfg(target_os = "windows")]
    {
        let lower = raw.to_ascii_lowercase();
        if lower.len() == 3 && lower.ends_with(":\\") {
            lower
        } else {
            lower.trim_end_matches('\\').to_string()
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        if raw == "/" {
            "/".to_string()
        } else {
            raw.trim_end_matches('/').to_string()
        }
    }
}

fn walk_disk_tree_single_pass<F: Fn(&str, u64, u64) + Send + Sync>(
    dir: &Path,
    modified_unix: u64,
    tracker: &OpProgressTracker<'_, F>,
) -> (CachedDirStats, Vec<(String, CachedDirStats)>) {
    let name = dir
        .file_name()
        .and_then(|s| s.to_str())
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
        .unwrap_or_else(|| dir.to_string_lossy().to_string());
    let path_str = dir.to_string_lossy().to_string();

    let mut direct_bytes = 0u64;
    let mut direct_files = 0u32;
    let mut cat_bytes = [0u64; 7];
    let mut cat_files = [0u32; 7];
    let mut child_dirs: Vec<(PathBuf, u64)> = Vec::new();

    if let Ok(rd) = std::fs::read_dir(dir) {
        for entry in rd.flatten() {
            let Ok(ft) = entry.file_type() else {
                continue;
            };
            if ft.is_symlink() {
                continue;
            }
            let p = entry.path();
            if ft.is_dir() {
                let mtime = entry
                    .metadata()
                    .ok()
                    .map(|m| modified_unix_from_meta(&m))
                    .unwrap_or(0);
                child_dirs.push((p, mtime));
            } else if ft.is_file() {
                let sz = entry.metadata().map(|m| m.len()).unwrap_or(0);
                direct_bytes = direct_bytes.saturating_add(sz);
                direct_files = direct_files.saturating_add(1);
                let ext = p.extension().and_then(|s| s.to_str()).unwrap_or("");
                let idx = classify_extension_idx(ext);
                cat_bytes[idx] = cat_bytes[idx].saturating_add(sz);
                cat_files[idx] = cat_files[idx].saturating_add(1);
            }
        }
    }

    tracker.record(dir, u64::from(direct_files), direct_bytes);

    let sub_results: Vec<(CachedDirStats, Vec<(String, CachedDirStats)>)> = child_dirs
        .into_par_iter()
        .map(|(sub, mtime)| walk_disk_tree_single_pass(&sub, mtime, tracker))
        .collect();

    let mut size_bytes = direct_bytes;
    let mut file_count = direct_files;
    let mut folder_count = 0u32;
    let mut subdir_keys = Vec::with_capacity(sub_results.len());
    let mut collected = Vec::new();

    for (sub_stat, mut sub_vec) in sub_results {
        let sub_key = cache_key(Path::new(&sub_stat.path));
        subdir_keys.push(sub_key.clone());
        size_bytes = size_bytes.saturating_add(sub_stat.size_bytes);
        file_count = file_count.saturating_add(sub_stat.file_count);
        folder_count = folder_count
            .saturating_add(1)
            .saturating_add(sub_stat.folder_count);
        for i in 0..7 {
            cat_bytes[i] = cat_bytes[i].saturating_add(sub_stat.cat_bytes[i]);
            cat_files[i] = cat_files[i].saturating_add(sub_stat.cat_files[i]);
        }
        collected.push((sub_key, sub_stat));
        collected.append(&mut sub_vec);
    }

    let stats = CachedDirStats {
        name,
        path: path_str,
        size_bytes,
        file_count,
        folder_count,
        direct_bytes,
        direct_files,
        modified_unix,
        cat_bytes,
        cat_files,
        subdirs: subdir_keys,
    };

    (stats, collected)
}

fn build_tree_from_cache(
    dirs: &HashMap<String, CachedDirStats>,
    key: &str,
    depth_remaining: u32,
) -> Option<DiskTreeNode> {
    let stat = dirs.get(key)?;
    if depth_remaining == 0 {
        return Some(DiskTreeNode {
            name: stat.name.clone(),
            path: stat.path.clone(),
            size_bytes: stat.size_bytes,
            file_count: stat.file_count,
            children: Vec::new(),
        });
    }

    let mut children: Vec<DiskTreeNode> = stat
        .subdirs
        .iter()
        .filter_map(|sub_k| build_tree_from_cache(dirs, sub_k, depth_remaining - 1))
        .filter(|n| n.size_bytes > 0)
        .collect();

    if stat.direct_bytes > 0 {
        children.push(DiskTreeNode {
            name: "Other files".to_string(),
            path: stat.path.clone(),
            size_bytes: stat.direct_bytes,
            file_count: stat.direct_files,
            children: Vec::new(),
        });
    }

    children.sort_by_key(|c| std::cmp::Reverse(c.size_bytes));
    if children.len() > 16 {
        let kept = children.drain(..15).collect::<Vec<_>>();
        let other_bytes: u64 = children.iter().map(|c| c.size_bytes).sum();
        let other_files: u32 = children.iter().map(|c| c.file_count).sum();
        children = kept;
        children.push(DiskTreeNode {
            name: "Other".to_string(),
            path: stat.path.clone(),
            size_bytes: other_bytes,
            file_count: other_files,
            children: Vec::new(),
        });
    }

    Some(DiskTreeNode {
        name: stat.name.clone(),
        path: stat.path.clone(),
        size_bytes: stat.size_bytes,
        file_count: stat.file_count,
        children,
    })
}

fn build_reports_from_cache(
    dirs: &HashMap<String, CachedDirStats>,
    clean_root: &Path,
    key: &str,
    scan_ms: u64,
    from_cache: bool,
) -> Option<DiskOptimizeReport> {
    let root_stat = dirs.get(key)?;
    let tree = build_tree_from_cache(dirs, key, 2)?;

    let mut folder_sizes: HashMap<String, LargestFolderEntry> = HashMap::new();
    for child in &tree.children {
        if child.name == "Other" || child.name == "Other files" {
            continue;
        }
        folder_sizes.insert(
            child.path.clone(),
            LargestFolderEntry {
                name: child.name.clone(),
                path: child.path.clone(),
                size_bytes: child.size_bytes,
            },
        );
        for grand in &child.children {
            if grand.name == "Other" || grand.name == "Other files" {
                continue;
            }
            folder_sizes.insert(
                grand.path.clone(),
                LargestFolderEntry {
                    name: grand.path.clone(),
                    path: grand.path.clone(),
                    size_bytes: grand.size_bytes,
                },
            );
        }
    }
    let mut largest_folders: Vec<LargestFolderEntry> = folder_sizes.into_values().collect();
    largest_folders.sort_by_key(|f| std::cmp::Reverse(f.size_bytes));
    largest_folders.truncate(6);

    let analysis = DiskAnalysisResult {
        root_path: root_stat.path.clone(),
        total_scanned_bytes: tree.size_bytes,
        tree,
        largest_folders,
    };

    // Build FolderSizeReport: subdirs from cache + direct files from fast 1-level read_dir.
    let mut items: Vec<FolderSizeItem> = Vec::new();
    for sub_key in &root_stat.subdirs {
        if let Some(sub) = dirs.get(sub_key) {
            items.push(FolderSizeItem {
                name: sub.name.clone(),
                path: sub.path.clone(),
                is_dir: true,
                size_bytes: sub.size_bytes,
                percentage: 0.0,
                file_count: sub.file_count,
                folder_count: sub.folder_count,
                modified_unix: sub.modified_unix,
                extension: String::new(),
                category: "Folder".to_string(),
            });
        }
    }

    if let Ok(rd) = std::fs::read_dir(clean_root) {
        for entry in rd.flatten() {
            let Ok(ft) = entry.file_type() else {
                continue;
            };
            if ft.is_symlink() || !ft.is_file() {
                continue;
            }
            let p = entry.path();
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            let name = p
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or_default()
                .to_string();
            let ext = p
                .extension()
                .and_then(|s| s.to_str())
                .map(|s| s.to_ascii_lowercase())
                .unwrap_or_default();
            let idx = classify_extension_idx(&ext);
            items.push(FolderSizeItem {
                name,
                path: p.to_string_lossy().to_string(),
                is_dir: false,
                size_bytes: meta.len(),
                percentage: 0.0,
                file_count: 1,
                folder_count: 0,
                modified_unix: modified_unix_from_meta(&meta),
                extension: ext,
                category: CATEGORY_NAMES[idx].to_string(),
            });
        }
    }

    items.sort_by_key(|i| std::cmp::Reverse(i.size_bytes));
    let truncated = items.len() > 500;
    items.truncate(500);
    let denom = root_stat.size_bytes.max(1) as f64;
    for item in &mut items {
        item.percentage = ((item.size_bytes as f64 / denom) * 1000.0).round() / 10.0;
    }

    let mut breakdown: Vec<FileTypeBreakdown> = (0..7)
        .filter(|&i| root_stat.cat_files[i] > 0 || root_stat.cat_bytes[i] > 0)
        .map(|i| FileTypeBreakdown {
            category: CATEGORY_NAMES[i].to_string(),
            size_bytes: root_stat.cat_bytes[i],
            file_count: root_stat.cat_files[i],
            percentage: ((root_stat.cat_bytes[i] as f64 / denom) * 1000.0).round() / 10.0,
        })
        .collect();
    breakdown.sort_by_key(|b| std::cmp::Reverse(b.size_bytes));

    let parent_path = clean_root
        .parent()
        .map(|p| p.to_string_lossy().to_string())
        .filter(|s| !s.is_empty());

    let folder = FolderSizeReport {
        root_path: root_stat.path.clone(),
        parent_path,
        total_size_bytes: root_stat.size_bytes,
        total_files: root_stat.file_count,
        total_folders: root_stat.folder_count,
        scan_ms,
        truncated,
        is_protected: false,
        items,
        breakdown,
    };

    Some(DiskOptimizeReport {
        analysis,
        folder,
        from_cache,
    })
}

pub fn scan_disk_optimize_with_progress<F: Fn(&str, u64, u64) + Send + Sync>(
    cache: &DiskScanCacheState,
    root_path: &str,
    force_rescan: bool,
    on_progress: F,
) -> Result<DiskOptimizeReport, AppError> {
    let started = std::time::Instant::now();
    let raw = Path::new(root_path.trim());
    if !raw.exists() || !raw.is_dir() {
        return Err(AppError::NotFound(format!(
            "Folder does not exist: {root_path}"
        )));
    }
    let clean_root = std::fs::canonicalize(raw)
        .map(|p| normalize_lexical(&p))
        .unwrap_or_else(|_| normalize_lexical(raw));
    let key = cache_key(&clean_root);

    if !force_rescan {
        if let Ok(guard) = cache.0.lock() {
            if let Some(ref cached) = *guard {
                if let Some(report) = build_reports_from_cache(
                    &cached.dirs,
                    &clean_root,
                    &key,
                    started.elapsed().as_millis() as u64,
                    true,
                ) {
                    return Ok(report);
                }
            }
        }
    }

    let tracker = OpProgressTracker::new(&on_progress);
    let mtime = std::fs::metadata(&clean_root)
        .ok()
        .map(|m| modified_unix_from_meta(&m))
        .unwrap_or(0);
    let (root_stat, collected) = walk_disk_tree_single_pass(&clean_root, mtime, &tracker);

    let mut dirs = HashMap::with_capacity(collected.len() + 1);
    for (k, v) in collected {
        dirs.insert(k, v);
    }
    dirs.insert(key.clone(), root_stat);

    let report = build_reports_from_cache(
        &dirs,
        &clean_root,
        &key,
        started.elapsed().as_millis() as u64,
        false,
    )
    .ok_or_else(|| AppError::Internal("Failed to build disk optimize report".to_string()))?;

    if let Ok(mut guard) = cache.0.lock() {
        *guard = Some(CachedDiskTree { dirs });
    }

    Ok(report)
}

#[cfg(test)]
mod tests {
    use super::{
        analyze_disk_sync, find_empty_and_broken_sync, find_large_and_old_files_sync,
        get_common_folder_presets_sync, inspect_folder_size_sync, list_drives_sync,
        open_path_in_explorer_sync,
    };
    use crate::models::disk::EmptyBrokenKind;

    #[test]
    fn lists_at_least_one_system_drive() {
        let drives = list_drives_sync();
        assert!(!drives.is_empty());
    }

    #[test]
    fn analyzes_directory_tree_and_large_empty_items() {
        let root = std::env::temp_dir().join(format!("cp_disk_{}", uuid::Uuid::new_v4()));
        let sub = root.join("videos");
        let empty = root.join("empty_dir");
        std::fs::create_dir_all(&sub).unwrap();
        std::fs::create_dir_all(&empty).unwrap();
        std::fs::write(sub.join("big.bin"), vec![0u8; 4096]).unwrap();

        let analysis = analyze_disk_sync(&root.to_string_lossy(), 2).unwrap();
        assert_eq!(analysis.total_scanned_bytes, 4096);
        assert!(!analysis.largest_folders.is_empty());

        let large = find_large_and_old_files_sync(&root.to_string_lossy(), 0, 0, &[]).unwrap();
        assert_eq!(large.len(), 1);
        assert_eq!(large[0].size_bytes, 4096);

        let empty_items = find_empty_and_broken_sync(&root.to_string_lossy(), &[]).unwrap();
        assert_eq!(empty_items.len(), 1);
        assert_eq!(empty_items[0].kind, EmptyBrokenKind::EmptyFolder);

        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn inspect_folder_size_calculates_subfolders_files_and_breakdown() {
        let root = std::env::temp_dir().join(format!("cp_fsize_{}", uuid::Uuid::new_v4()));
        let media = root.join("Media");
        let nested = media.join("Clips");
        std::fs::create_dir_all(&nested).unwrap();
        std::fs::write(nested.join("clip.mp4"), vec![1u8; 2048]).unwrap();
        std::fs::write(media.join("cover.png"), vec![2u8; 512]).unwrap();
        std::fs::write(root.join("notes.pdf"), vec![3u8; 1024]).unwrap();

        let report = inspect_folder_size_sync(&root.to_string_lossy(), &[]).unwrap();
        assert_eq!(report.total_size_bytes, 3584);
        assert_eq!(report.total_files, 3);
        assert_eq!(report.total_folders, 2);
        assert_eq!(report.items.len(), 2);
        assert_eq!(report.items[0].name, "Media");
        assert!(report.items[0].is_dir);
        assert_eq!(report.items[0].size_bytes, 2560);
        assert_eq!(report.items[0].file_count, 2);
        assert_eq!(report.items[0].folder_count, 1);
        assert_eq!(report.items[1].name, "notes.pdf");
        assert!(!report.items[1].is_dir);
        assert_eq!(report.items[1].extension, "pdf");
        assert_eq!(report.items[1].category, "Documents");

        assert!(report.breakdown.iter().any(|b| b.category == "Video" && b.size_bytes == 2048));
        assert!(report.breakdown.iter().any(|b| b.category == "Documents" && b.size_bytes == 1024));
        assert!(report.breakdown.iter().any(|b| b.category == "Images" && b.size_bytes == 512));

        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn inspect_folder_size_and_explorer_reject_missing_paths() {
        let missing = std::env::temp_dir().join(format!("cp_missing_{}", uuid::Uuid::new_v4()));
        assert!(inspect_folder_size_sync(&missing.to_string_lossy(), &[]).is_err());
        assert!(open_path_in_explorer_sync(&missing.to_string_lossy()).is_err());
        assert!(!get_common_folder_presets_sync().is_empty());
    }

    #[test]
    fn scan_disk_optimize_caches_subfolders_for_instant_drilldown() {
        let root = std::env::temp_dir().join(format!("cp_dopt_{}", uuid::Uuid::new_v4()));
        let sub = root.join("123");
        std::fs::create_dir_all(&sub).unwrap();
        std::fs::write(sub.join("data.bin"), vec![7u8; 4096]).unwrap();

        let cache = super::DiskScanCacheState::default();
        let first = super::scan_disk_optimize_with_progress(
            &cache,
            &root.to_string_lossy(),
            false,
            |_, _, _| {},
        )
        .unwrap();
        assert!(!first.from_cache);
        assert_eq!(first.folder.total_size_bytes, 4096);

        let drill = super::scan_disk_optimize_with_progress(
            &cache,
            &sub.to_string_lossy(),
            false,
            |_, _, _| {},
        )
        .unwrap();
        assert!(drill.from_cache);
        assert_eq!(drill.folder.total_size_bytes, 4096);
        assert_eq!(drill.folder.items.len(), 1);
        assert_eq!(drill.folder.items[0].name, "data.bin");

        let _ = std::fs::remove_dir_all(&root);
    }
}
