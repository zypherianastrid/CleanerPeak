use std::collections::HashMap;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use rayon::prelude::*;
use walkdir::WalkDir;

use crate::error::AppError;
use crate::models::disk::{
    DuplicateCopy, DuplicateGroup, DuplicateScanProgressEvent, DuplicateScanResult, DuplicateStage,
};
use crate::modules::safety::SafetyGuard;

const PARTIAL_CHUNK: usize = 4096;

#[derive(Debug, Clone)]
struct CandidateFile {
    path: PathBuf,
    size_bytes: u64,
    modified_unix: u64,
}

fn partial_blake3(path: &Path, size_bytes: u64) -> Option<String> {
    let mut file = File::open(path).ok()?;
    let mut hasher = blake3::Hasher::new();
    let mut buf = vec![0u8; PARTIAL_CHUNK];

    let head_read = file.read(&mut buf).ok()?;
    hasher.update(&buf[..head_read]);

    if size_bytes > (PARTIAL_CHUNK as u64) * 2 {
        let tail_offset = size_bytes.saturating_sub(PARTIAL_CHUNK as u64);
        if file.seek(SeekFrom::Start(tail_offset)).is_ok() {
            let tail_read = file.read(&mut buf).ok()?;
            hasher.update(&buf[..tail_read]);
        }
    }

    Some(hasher.finalize().to_hex().to_string())
}

fn full_blake3(path: &Path) -> Option<String> {
    let mut file = File::open(path).ok()?;
    let mut hasher = blake3::Hasher::new();
    let mut buf = [0u8; 65_536];
    loop {
        let n = file.read(&mut buf).ok()?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Some(hasher.finalize().to_hex().to_string())
}

pub fn scan_duplicates_sync<F>(
    root_path: &str,
    min_size_bytes: u64,
    exclusions: &[String],
    on_progress: F,
) -> Result<DuplicateScanResult, AppError>
where
    F: Fn(DuplicateScanProgressEvent),
{
    let root = Path::new(root_path);
    if !root.exists() {
        return Err(AppError::NotFound(format!("Path does not exist: {root_path}")));
    }

    let guard = SafetyGuard::new(exclusions);

    // Stage 1: Group by file size
    let mut by_size: HashMap<u64, Vec<CandidateFile>> = HashMap::new();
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
        let sz = meta.len();
        if sz == 0 || sz < min_size_bytes {
            continue;
        }
        let modified_unix = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_secs())
            .unwrap_or(0);

        by_size.entry(sz).or_default().push(CandidateFile {
            path: path.to_path_buf(),
            size_bytes: sz,
            modified_unix,
        });
    }

    let size_candidates: Vec<CandidateFile> = by_size
        .into_values()
        .filter(|list| list.len() > 1)
        .flatten()
        .collect();

    on_progress(DuplicateScanProgressEvent {
        stage: DuplicateStage::SizeGroup,
        candidates: size_candidates.len() as u32,
        groups_found: 0,
    });

    // Stage 2: Partial BLAKE3 hash (first 4KB + last 4KB)
    let partial_hashed: Vec<(String, CandidateFile)> = size_candidates
        .par_iter()
        .filter_map(|c| {
            partial_blake3(&c.path, c.size_bytes).map(|h| (format!("{}:{}", c.size_bytes, h), c.clone()))
        })
        .collect();

    let mut by_partial: HashMap<String, Vec<CandidateFile>> = HashMap::new();
    for (key, item) in partial_hashed {
        by_partial.entry(key).or_default().push(item);
    }

    let partial_candidates: Vec<CandidateFile> = by_partial
        .into_values()
        .filter(|list| list.len() > 1)
        .flatten()
        .collect();

    on_progress(DuplicateScanProgressEvent {
        stage: DuplicateStage::PartialHash,
        candidates: partial_candidates.len() as u32,
        groups_found: 0,
    });

    // Stage 3: Full BLAKE3 hash
    let full_hashed: Vec<(String, CandidateFile)> = partial_candidates
        .par_iter()
        .filter_map(|c| full_blake3(&c.path).map(|h| (h, c.clone())))
        .collect();

    let mut by_full: HashMap<String, Vec<CandidateFile>> = HashMap::new();
    for (hash, item) in full_hashed {
        by_full.entry(hash).or_default().push(item);
    }

    let mut groups: Vec<DuplicateGroup> = by_full
        .into_iter()
        .filter(|(_, list)| list.len() > 1)
        .map(|(hash, mut list)| {
            list.sort_by_key(|c| std::cmp::Reverse(c.modified_unix));
            let size_bytes = list[0].size_bytes;
            let file_name = list[0]
                .path
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("duplicate")
                .to_string();
            let reclaimable = size_bytes.saturating_mul((list.len().saturating_sub(1)) as u64);
            let copies = list
                .into_iter()
                .enumerate()
                .map(|(idx, item)| DuplicateCopy {
                    path: item.path.to_string_lossy().to_string(),
                    modified_unix: item.modified_unix,
                    keep_recommended: idx == 0,
                })
                .collect();

            DuplicateGroup {
                hash,
                file_name,
                size_bytes,
                reclaimable_bytes: reclaimable,
                copies,
            }
        })
        .collect();

    groups.sort_by_key(|g| std::cmp::Reverse(g.reclaimable_bytes));

    let total_duplicate_files: u32 = groups
        .iter()
        .map(|g| g.copies.len().saturating_sub(1) as u32)
        .sum();
    let reclaimable_bytes: u64 = groups.iter().map(|g| g.reclaimable_bytes).sum();

    on_progress(DuplicateScanProgressEvent {
        stage: DuplicateStage::Completed,
        candidates: total_duplicate_files,
        groups_found: groups.len() as u32,
    });

    Ok(DuplicateScanResult {
        total_duplicate_files,
        reclaimable_bytes,
        groups,
    })
}

#[cfg(test)]
mod tests {
    use super::scan_duplicates_sync;

    #[test]
    fn three_stage_blake3_separates_collisions_and_finds_true_duplicates() {
        let root = std::env::temp_dir().join(format!("cp_dups_{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();

        // Two identical 16KB files (head + mid + tail match)
        let mut content_a = vec![0xAAu8; 16_384];
        content_a[8_000] = 0x11;
        std::fs::write(root.join("dup1.bin"), &content_a).unwrap();
        std::fs::write(root.join("dup2.bin"), &content_a).unwrap();

        // Same size + same head/tail, different middle -> caught at Stage 3 (Full BLAKE3)!
        let mut content_b = content_a.clone();
        content_b[8_000] = 0x99;
        std::fs::write(root.join("not_dup.bin"), &content_b).unwrap();

        // Unique size
        std::fs::write(root.join("unique.bin"), vec![0xBBu8; 512]).unwrap();

        let res = scan_duplicates_sync(&root.to_string_lossy(), 1, &[], |_| {}).unwrap();
        assert_eq!(res.groups.len(), 1);
        assert_eq!(res.total_duplicate_files, 1);
        assert_eq!(res.reclaimable_bytes, 16_384);
        assert_eq!(res.groups[0].copies.len(), 2);

        let _ = std::fs::remove_dir_all(&root);
    }
}
