use std::fs::{File, OpenOptions};
use std::io::{Seek, SeekFrom, Write};
use std::path::Path;
use std::sync::atomic::{AtomicU32, AtomicU64, Ordering};

use rayon::prelude::*;

use crate::error::AppError;
use crate::models::disk::{ShredMethod, ShredReport, WipeFreeSpaceReport};
use crate::modules::safety::SafetyGuard;

const WIPE_BUF_SIZE: usize = 256 * 1024;

fn fill_pattern(buf: &mut [u8], pass_byte: Option<u8>, seed: &mut u64) {
    match pass_byte {
        Some(b) => buf.fill(b),
        None => {
            // Fast deterministic-free xorshift64* PRNG for overwrite scrubbing
            for byte in buf.iter_mut() {
                *seed ^= *seed >> 12;
                *seed ^= *seed << 25;
                *seed ^= *seed >> 27;
                *seed = seed.wrapping_mul(0x2545_F491_4F6C_DD1D);
                *byte = (*seed >> 56) as u8;
            }
        }
    }
}

fn overwrite_passes(method: ShredMethod) -> &'static [Option<u8>] {
    match method {
        ShredMethod::ZeroPass => &[Some(0x00)],
        ShredMethod::RandomPass => &[None],
        ShredMethod::Dod3Pass => &[Some(0x00), Some(0xFF), None],
    }
}

fn shred_single_file(path: &Path, method: ShredMethod) -> Result<u64, AppError> {
    let meta = std::fs::metadata(path)?;
    let size = meta.len();

    {
        let mut file = OpenOptions::new().write(true).open(path)?;
        let mut buf = vec![0u8; WIPE_BUF_SIZE];
        let mut seed: u64 = 0x9E37_79B9_7F4A_7C15 ^ size.max(1);

        for &pattern in overwrite_passes(method) {
            file.seek(SeekFrom::Start(0))?;
            let mut remaining = size;
            while remaining > 0 {
                let chunk = (remaining as usize).min(WIPE_BUF_SIZE);
                fill_pattern(&mut buf[..chunk], pattern, &mut seed);
                file.write_all(&buf[..chunk])?;
                remaining -= chunk as u64;
            }
            file.flush()?;
        }
        file.sync_all()?;
    }

    // Rename to random obfuscated name before unlinking
    if let Some(parent) = path.parent() {
        let renamed = parent.join(format!(".cp_shred_{}", uuid::Uuid::new_v4()));
        if std::fs::rename(path, &renamed).is_ok() {
            std::fs::remove_file(&renamed)?;
            return Ok(size);
        }
    }

    std::fs::remove_file(path)?;
    Ok(size)
}

pub fn shred_files_sync(
    paths: &[String],
    method: ShredMethod,
    exclusions: &[String],
) -> Result<ShredReport, AppError> {
    shred_files_with_progress(paths, method, exclusions, |_, _, _| {})
}

pub fn shred_files_with_progress<F>(
    paths: &[String],
    method: ShredMethod,
    exclusions: &[String],
    on_progress: F,
) -> Result<ShredReport, AppError>
where
    F: Fn(&str, u32, u64) + Send + Sync,
{
    let guard = SafetyGuard::new(exclusions);
    let shredded_count = AtomicU32::new(0);
    let skipped_protected = AtomicU32::new(0);
    let failed_count = AtomicU32::new(0);
    let shredded_bytes = AtomicU64::new(0);
    let done_count = AtomicU32::new(0);

    paths.par_iter().for_each(|raw| {
        let path = Path::new(raw);
        if guard.is_user_excluded(path) {
            skipped_protected.fetch_add(1, Ordering::Relaxed);
            let done = done_count.fetch_add(1, Ordering::Relaxed) + 1;
            on_progress(raw, done, shredded_bytes.load(Ordering::Relaxed));
            return;
        }
        if !path.is_file() {
            failed_count.fetch_add(1, Ordering::Relaxed);
            let done = done_count.fetch_add(1, Ordering::Relaxed) + 1;
            on_progress(raw, done, shredded_bytes.load(Ordering::Relaxed));
            return;
        }
        match shred_single_file(path, method) {
            Ok(sz) => {
                shredded_count.fetch_add(1, Ordering::Relaxed);
                let total_b = shredded_bytes.fetch_add(sz, Ordering::Relaxed) + sz;
                let done = done_count.fetch_add(1, Ordering::Relaxed) + 1;
                on_progress(raw, done, total_b);
            }
            Err(err) => {
                tracing::warn!(error = %err, path = %raw, "File shred failed");
                failed_count.fetch_add(1, Ordering::Relaxed);
                let done = done_count.fetch_add(1, Ordering::Relaxed) + 1;
                on_progress(raw, done, shredded_bytes.load(Ordering::Relaxed));
            }
        }
    });

    Ok(ShredReport {
        shredded_count: shredded_count.load(Ordering::Relaxed),
        skipped_protected: skipped_protected.load(Ordering::Relaxed),
        failed_count: failed_count.load(Ordering::Relaxed),
        shredded_bytes: shredded_bytes.load(Ordering::Relaxed),
    })
}

pub fn wipe_free_space_sync(
    drive_root: &str,
    max_bytes_mb: u64,
    method: ShredMethod,
    dry_run: bool,
) -> Result<WipeFreeSpaceReport, AppError> {
    let root = Path::new(drive_root);
    if !root.exists() {
        return Err(AppError::NotFound(format!("Drive root not found: {drive_root}")));
    }

    let tmp_file = root.join(format!(".cleanerpeak_wipe_{}.tmp", uuid::Uuid::new_v4()));
    // [OPTIMASI-#1] Prevent wiping inside OS/system-critical directories
    let guard = SafetyGuard::default();
    if guard.is_protected(&tmp_file) {
        return Err(AppError::ProtectedPath(format!(
            "Refusing to wipe free space inside protected path: {drive_root}"
        )));
    }

    let target_bytes = max_bytes_mb.clamp(1, 2048).saturating_mul(1024 * 1024);
    if dry_run {
        return Ok(WipeFreeSpaceReport {
            drive_root: drive_root.to_string(),
            method,
            wiped_bytes: target_bytes,
            dry_run: true,
        });
    }
    let mut buf = vec![0u8; WIPE_BUF_SIZE];
    let mut seed: u64 = 0xA5A5_5A5A_1234_5678;
    let pattern = overwrite_passes(method)[0];

    let mut written = 0u64;
    let write_res = (|| -> std::io::Result<()> {
        let mut f = File::create(&tmp_file)?;
        while written < target_bytes {
            let chunk = ((target_bytes - written) as usize).min(WIPE_BUF_SIZE);
            fill_pattern(&mut buf[..chunk], pattern, &mut seed);
            f.write_all(&buf[..chunk])?;
            written += chunk as u64;
        }
        f.flush()?;
        f.sync_all()?;
        Ok(())
    })();

    if tmp_file.exists() {
        let _ = std::fs::remove_file(&tmp_file);
    }

    write_res?;

    Ok(WipeFreeSpaceReport {
        drive_root: drive_root.to_string(),
        method,
        wiped_bytes: written,
        dry_run: false,
    })
}

#[cfg(test)]
mod tests {
    use super::{shred_files_sync, wipe_free_space_sync};
    use crate::models::disk::ShredMethod;

    #[test]
    fn free_space_wiper_blocks_protected_system_directories() {
        #[cfg(target_os = "windows")]
        let res = wipe_free_space_sync(r"C:\Windows\System32", 1, ShredMethod::ZeroPass, true);
        #[cfg(not(target_os = "windows"))]
        let res = wipe_free_space_sync("/etc", 1, ShredMethod::ZeroPass, true);
        assert!(res.is_err());
    }

    #[test]
    fn shred_overwrites_and_deletes_file_and_blocks_protected() {
        let dir = std::env::temp_dir().join(format!("cp_shred_test_{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let target = dir.join("secret.txt");
        let protected = dir.join("protected.txt");
        std::fs::write(&target, b"TOP_SECRET_DATA").unwrap();
        std::fs::write(&protected, b"KEEP_ME").unwrap();

        let report = shred_files_sync(
            &[
                target.to_string_lossy().to_string(),
                protected.to_string_lossy().to_string(),
            ],
            ShredMethod::Dod3Pass,
            &[protected.to_string_lossy().to_string()],
        )
        .unwrap();

        assert_eq!(report.shredded_count, 1);
        assert_eq!(report.skipped_protected, 1);
        assert!(!target.exists());
        assert!(protected.exists());

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn free_space_wiper_scrubs_bounded_chunk_and_cleans_up_temp() {
        let dir = std::env::temp_dir().join(format!("cp_wipe_test_{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();

        let report =
            wipe_free_space_sync(&dir.to_string_lossy(), 1, ShredMethod::ZeroPass, false).unwrap();
        assert_eq!(report.wiped_bytes, 1024 * 1024);
        assert!(!report.dry_run);
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 0);

        let _ = std::fs::remove_dir_all(&dir);
    }
}
