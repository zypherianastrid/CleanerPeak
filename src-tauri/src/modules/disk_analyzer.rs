use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use rayon::prelude::*;
use sysinfo::Disks;
use walkdir::WalkDir;

use crate::error::AppError;
use crate::models::disk::{
    CommonFolderPreset, DiskAnalysisResult, DiskTreeNode, DriveInfo, EmptyBrokenKind,
    EmptyOrBrokenItem, FileTypeBreakdown, FolderSizeItem, FolderSizeReport, LargeOldFileItem,
    LargestFolderEntry,
};
use crate::modules::safety::{normalize_lexical, SafetyGuard};

fn now_unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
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

fn dir_size_recursive(root: &Path, max_walk_depth: usize) -> (u64, u32) {
    let mut size = 0u64;
    let mut files = 0u32;
    for entry in WalkDir::new(root)
        .max_depth(max_walk_depth)
        .follow_links(false)
        .into_iter()
        .flatten()
    {
        if entry.file_type().is_file() {
            if let Ok(meta) = entry.metadata() {
                size = size.saturating_add(meta.len());
                files = files.saturating_add(1);
            }
        }
    }
    (size, files)
}

fn build_tree_level(dir: &Path, depth_remaining: u32) -> DiskTreeNode {
    let name = dir
        .file_name()
        .and_then(|s| s.to_str())
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
        .unwrap_or_else(|| dir.to_string_lossy().to_string());

    if depth_remaining == 0 {
        let (sz, fc) = dir_size_recursive(dir, 8);
        return DiskTreeNode {
            name,
            path: dir.to_string_lossy().to_string(),
            size_bytes: sz,
            file_count: fc,
            children: Vec::new(),
        };
    }

    let entries: Vec<PathBuf> = std::fs::read_dir(dir)
        .ok()
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
        .collect();

    let (sub_dirs, direct_files): (Vec<PathBuf>, Vec<PathBuf>) =
        entries.into_iter().partition(|p| p.is_dir());

    let mut children: Vec<DiskTreeNode> = sub_dirs
        .par_iter()
        .map(|sub| build_tree_level(sub, depth_remaining - 1))
        .filter(|node| node.size_bytes > 0)
        .collect();

    let mut direct_bytes = 0u64;
    let mut direct_count = 0u32;
    for f in direct_files {
        if let Ok(meta) = std::fs::metadata(&f) {
            direct_bytes = direct_bytes.saturating_add(meta.len());
            direct_count = direct_count.saturating_add(1);
        }
    }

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
    let root = Path::new(root_path);
    if !root.exists() {
        return Err(AppError::NotFound(format!("Path does not exist: {root_path}")));
    }

    let tree = build_tree_level(root, max_depth.clamp(1, 3));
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

pub fn find_large_and_old_files_sync(
    root_path: &str,
    min_size_mb: u64,
    min_age_days: u32,
    exclusions: &[String],
) -> Result<Vec<LargeOldFileItem>, AppError> {
    let root = Path::new(root_path);
    if !root.exists() {
        return Err(AppError::NotFound(format!("Path does not exist: {root_path}")));
    }
    let guard = SafetyGuard::new(exclusions);
    let min_bytes = min_size_mb.saturating_mul(1024 * 1024);
    let now = now_unix_secs();

    let mut results = Vec::new();
    for entry in WalkDir::new(root)
        .follow_links(false)
        .into_iter()
        .filter_entry(|e| !guard.is_protected(e.path()))
        .flatten()
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        if guard.is_protected(path) {
            continue;
        }
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        let size = meta.len();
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
        // [OPTIMASI-#8] Keep vector bounded during huge drive walks to cap peak RAM usage
        if results.len() >= 1000 {
            results.sort_by_key(|f| std::cmp::Reverse(f.size_bytes));
            results.truncate(250);
        }
    }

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

pub fn find_empty_and_broken_sync(
    root_path: &str,
    exclusions: &[String],
) -> Result<Vec<EmptyOrBrokenItem>, AppError> {
    let root = Path::new(root_path);
    if !root.exists() {
        return Err(AppError::NotFound(format!("Path does not exist: {root_path}")));
    }
    let guard = SafetyGuard::new(exclusions);
    let mut items = Vec::new();

    for entry in WalkDir::new(root)
        .follow_links(false)
        .into_iter()
        .filter_entry(|e| !guard.is_protected(e.path()))
        .flatten()
    {
        let p = entry.path();
        if p == root || guard.is_protected(p) {
            continue;
        }
        if entry.file_type().is_dir() {
            if let Ok(mut rd) = std::fs::read_dir(p) {
                if rd.next().is_none() {
                    items.push(EmptyOrBrokenItem {
                        path: p.to_string_lossy().to_string(),
                        kind: EmptyBrokenKind::EmptyFolder,
                        reason: "Directory contains 0 files or subfolders".to_string(),
                    });
                }
            }
        } else if entry.file_type().is_file()
            && p.extension()
                .and_then(|s| s.to_str())
                .is_some_and(|ext| ext.eq_ignore_ascii_case("lnk"))
        {
            #[cfg(target_os = "windows")]
            if let Ok(bytes) = std::fs::read(p) {
                if let Some(target) = extract_lnk_target_ascii(&bytes) {
                    if !Path::new(&target).exists() {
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

    items.truncate(300);
    Ok(items)
}

pub fn delete_empty_folders_sync(
    paths: &[String],
    exclusions: &[String],
) -> Result<u32, AppError> {
    let guard = SafetyGuard::new(exclusions);
    let mut removed = 0u32;
    for raw in paths {
        let p = Path::new(raw);
        if guard.is_protected(p) || !p.exists() {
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

pub fn classify_extension_category(ext: &str) -> &'static str {
    match ext.to_ascii_lowercase().as_str() {
        "mp4" | "mkv" | "avi" | "mov" | "wmv" | "webm" | "flv" | "m4v" => "Video",
        "jpg" | "jpeg" | "png" | "gif" | "webp" | "svg" | "bmp" | "ico" | "raw" | "heic" => {
            "Images"
        }
        "zip" | "rar" | "7z" | "tar" | "gz" | "bz2" | "xz" | "iso" => "Archives",
        "pdf" | "doc" | "docx" | "xls" | "xlsx" | "ppt" | "pptx" | "txt" | "md" | "csv" | "rtf" => {
            "Documents"
        }
        "mp3" | "wav" | "flac" | "aac" | "ogg" | "m4a" => "Audio",
        "exe" | "msi" | "dll" | "js" | "ts" | "tsx" | "rs" | "py" | "json" | "toml" | "yaml"
        | "yml" | "html" | "css" | "pdb" | "lib" | "apk" => "Apps & Code",
        _ => "Other",
    }
}

fn modified_unix_from_meta(meta: &std::fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn inspect_subtree_stats(root: &Path) -> (u64, u32, u32, HashMap<&'static str, (u64, u32)>) {
    let mut size_bytes = 0u64;
    let mut file_count = 0u32;
    let mut folder_count = 0u32;
    let mut cats: HashMap<&'static str, (u64, u32)> = HashMap::new();

    for entry in WalkDir::new(root)
        .follow_links(false)
        .into_iter()
        .flatten()
    {
        if entry.depth() == 0 {
            continue;
        }
        let ft = entry.file_type();
        if ft.is_dir() {
            folder_count = folder_count.saturating_add(1);
        } else if ft.is_file() {
            let sz = entry.metadata().map(|m| m.len()).unwrap_or(0);
            size_bytes = size_bytes.saturating_add(sz);
            file_count = file_count.saturating_add(1);
            let ext = entry
                .path()
                .extension()
                .and_then(|s| s.to_str())
                .unwrap_or("");
            let cat = classify_extension_category(ext);
            let entry_stat = cats.entry(cat).or_insert((0, 0));
            entry_stat.0 = entry_stat.0.saturating_add(sz);
            entry_stat.1 = entry_stat.1.saturating_add(1);
        }
    }

    (size_bytes, file_count, folder_count, cats)
}

pub fn inspect_folder_size_sync(
    root_path: &str,
    exclusions: &[String],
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
    let guard = SafetyGuard::new(exclusions);
    let is_protected = guard.is_protected(&clean_root);

    let parent_path = clean_root
        .parent()
        .map(|p| p.to_string_lossy().to_string())
        .filter(|s| !s.is_empty());

    let dir_entries: Vec<PathBuf> = std::fs::read_dir(&clean_root)
        .map_err(|e| AppError::Io(format!("Failed to read folder: {e}")))?
        .flatten()
        .map(|e| e.path())
        .collect();

    struct ChildEval {
        item: FolderSizeItem,
        cats: HashMap<&'static str, (u64, u32)>,
    }

    let mut evaluated: Vec<ChildEval> = dir_entries
        .par_iter()
        .filter_map(|child| {
            let meta = std::fs::symlink_metadata(child).ok()?;
            let is_symlink = meta.file_type().is_symlink();
            let is_dir = meta.is_dir() && !is_symlink;
            let name = child
                .file_name()
                .and_then(|s| s.to_str())
                .filter(|s| !s.is_empty())
                .map(ToString::to_string)
                .unwrap_or_else(|| child.to_string_lossy().to_string());
            let modified_unix = modified_unix_from_meta(&meta);

            if is_dir {
                let (sz, fc, dc, cats) = inspect_subtree_stats(child);
                Some(ChildEval {
                    item: FolderSizeItem {
                        name,
                        path: child.to_string_lossy().to_string(),
                        is_dir: true,
                        size_bytes: sz,
                        percentage: 0.0,
                        file_count: fc,
                        folder_count: dc,
                        modified_unix,
                        extension: String::new(),
                        category: "Folder".to_string(),
                    },
                    cats,
                })
            } else {
                let sz = if meta.is_file() { meta.len() } else { 0 };
                let ext = child
                    .extension()
                    .and_then(|s| s.to_str())
                    .map(|s| s.to_ascii_lowercase())
                    .unwrap_or_default();
                let cat = classify_extension_category(&ext);
                let mut cats = HashMap::new();
                cats.insert(cat, (sz, 1));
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
                        category: cat.to_string(),
                    },
                    cats,
                })
            }
        })
        .collect();

    evaluated.sort_by_key(|c| std::cmp::Reverse(c.item.size_bytes));

    let mut total_size_bytes = 0u64;
    let mut total_files = 0u32;
    let mut total_folders = 0u32;
    let mut combined_cats: HashMap<&'static str, (u64, u32)> = HashMap::new();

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
        for (cat, (b, f)) in &ev.cats {
            let entry = combined_cats.entry(*cat).or_insert((0, 0));
            entry.0 = entry.0.saturating_add(*b);
            entry.1 = entry.1.saturating_add(*f);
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

    let mut breakdown: Vec<FileTypeBreakdown> = combined_cats
        .into_iter()
        .map(|(cat, (sz, fc))| FileTypeBreakdown {
            category: cat.to_string(),
            size_bytes: sz,
            file_count: fc,
            percentage: ((sz as f64 / denom) * 1000.0).round() / 10.0,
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
    let guard = SafetyGuard::new(exclusions);
    let mut moved = 0u32;
    for raw in paths {
        let p = Path::new(raw.trim());
        if !p.exists() || guard.is_protected(p) {
            continue;
        }
        if trash::delete(p).is_ok() {
            moved += 1;
        }
    }
    Ok(moved)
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
}
