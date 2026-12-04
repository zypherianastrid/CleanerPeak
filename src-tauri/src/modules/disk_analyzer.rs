use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use rayon::prelude::*;
use sysinfo::Disks;
use walkdir::WalkDir;

use crate::error::AppError;
use crate::models::disk::{
    DiskAnalysisResult, DiskTreeNode, DriveInfo, EmptyBrokenKind, EmptyOrBrokenItem,
    LargeOldFileItem, LargestFolderEntry,
};
use crate::modules::safety::SafetyGuard;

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

#[cfg(test)]
mod tests {
    use super::{
        analyze_disk_sync, find_empty_and_broken_sync, find_large_and_old_files_sync,
        list_drives_sync,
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
}
