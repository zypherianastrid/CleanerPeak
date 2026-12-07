use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use rusqlite::{params, Connection};

use crate::error::AppError;
use crate::models::cleaner::{
    CleanFileOutcome, CleanMode, CleanProgressEvent, CleanReport, CleanRequest, QuarantineBatch,
    QuarantineEntry, RestoreReport, TaskPhase,
};
use crate::modules::safety::SafetyGuard;

fn now_unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

#[derive(Debug, Clone)]
pub struct QuarantineStore {
    db_path: PathBuf,
    vault_dir: PathBuf,
}

impl QuarantineStore {
    pub fn new(base_dir: PathBuf) -> Result<Self, AppError> {
        let vault_dir = base_dir.join("vault");
        std::fs::create_dir_all(&vault_dir)?;
        let db_path = base_dir.join("quarantine.db");

        let store = Self { db_path, vault_dir };
        store.init_schema()?;
        Ok(store)
    }

    pub fn default_app_store() -> Result<Self, AppError> {
        let base = crate::modules::e2e::resolve_app_data_dir().join("quarantine");
        Self::new(base)
    }

    fn connect(&self) -> Result<Connection, AppError> {
        Ok(Connection::open(&self.db_path)?)
    }

    fn init_schema(&self) -> Result<(), AppError> {
        let conn = self.connect()?;
        conn.execute_batch(
            r#"
            CREATE TABLE IF NOT EXISTS quarantine_entries (
                id TEXT PRIMARY KEY,
                batch_id TEXT NOT NULL,
                original_path TEXT NOT NULL,
                vault_path TEXT NOT NULL,
                size_bytes INTEGER NOT NULL,
                category_id TEXT NOT NULL,
                quarantined_unix INTEGER NOT NULL,
                expires_unix INTEGER NOT NULL,
                restored INTEGER NOT NULL DEFAULT 0
            );
            CREATE INDEX IF NOT EXISTS idx_quarantine_batch ON quarantine_entries(batch_id);
            CREATE INDEX IF NOT EXISTS idx_quarantine_expires ON quarantine_entries(expires_unix);
            "#,
        )?;
        Ok(())
    }

    fn move_file_to_vault(src: &Path, dst: &Path) -> Result<(), AppError> {
        if let Some(parent) = dst.parent() {
            std::fs::create_dir_all(parent)?;
        }
        if std::fs::rename(src, dst).is_ok() {
            return Ok(());
        }
        // Fallback across volumes/drives: copy then remove
        let opts = fs_extra::file::CopyOptions::new().overwrite(true);
        fs_extra::file::move_file(src, dst, &opts)
            .map(|_| ())
            .map_err(|e| AppError::Io(e.to_string()))
    }

    pub fn execute_clean<F>(
        &self,
        request: &CleanRequest,
        exclusions: &[String],
        on_progress: F,
    ) -> Result<CleanReport, AppError>
    where
        F: Fn(CleanProgressEvent),
    {
        let guard = SafetyGuard::new(exclusions);
        let batch_id = uuid::Uuid::new_v4().to_string();
        let now = now_unix_secs();
        let expires = now.saturating_add(u64::from(request.retention_days.max(1)) * 86_400);
        let total_files = request.files.len() as u64;

        let mut processed_count: u64 = 0;
        let mut skipped_count: u64 = 0;
        let mut failed_count: u64 = 0;
        let mut reclaimed_bytes: u64 = 0;
        let mut outcomes = Vec::with_capacity(request.files.len());

        let mut conn = if !request.dry_run && request.mode == CleanMode::Quarantine {
            Some(self.connect()?)
        } else {
            None
        };

        let tx = conn.as_mut().map(|c| c.transaction()).transpose()?;
        let mut last_progress = Instant::now();
        let mut pending_recycle: Vec<(usize, PathBuf, u64)> = Vec::with_capacity(64);

        let flush_recycle = |pending: &mut Vec<(usize, PathBuf, u64)>,
                             outcomes: &mut Vec<CleanFileOutcome>,
                             processed_count: &mut u64,
                             failed_count: &mut u64,
                             reclaimed_bytes: &mut u64| {
            if pending.is_empty() {
                return;
            }
            let batch_paths: Vec<&Path> = pending.iter().map(|(_, p, _)| p.as_path()).collect();
            if trash::delete_all(&batch_paths).is_ok() {
                for (orig_idx, _, actual_size) in pending.drain(..) {
                    *processed_count += 1;
                    *reclaimed_bytes = reclaimed_bytes.saturating_add(actual_size);
                    outcomes.push(CleanFileOutcome {
                        path: request.files[orig_idx].path.clone(),
                        size_bytes: actual_size,
                        status: "recycled".to_string(),
                        reason: None,
                    });
                }
            } else {
                for (orig_idx, path, actual_size) in pending.drain(..) {
                    match trash::delete(&path) {
                        Ok(()) => {
                            *processed_count += 1;
                            *reclaimed_bytes = reclaimed_bytes.saturating_add(actual_size);
                            outcomes.push(CleanFileOutcome {
                                path: request.files[orig_idx].path.clone(),
                                size_bytes: actual_size,
                                status: "recycled".to_string(),
                                reason: None,
                            });
                        }
                        Err(err) => {
                            *failed_count += 1;
                            outcomes.push(CleanFileOutcome {
                                path: request.files[orig_idx].path.clone(),
                                size_bytes: actual_size,
                                status: "failed".to_string(),
                                reason: Some(err.to_string()),
                            });
                        }
                    }
                }
            }
        };

        for (idx, item) in request.files.iter().enumerate() {
            let src = Path::new(&item.path);
            let Ok(meta) = std::fs::symlink_metadata(src) else {
                if guard.is_protected_walk_entry(src, false) {
                    skipped_count += 1;
                    outcomes.push(CleanFileOutcome {
                        path: item.path.clone(),
                        size_bytes: item.size_bytes,
                        status: "skipped_protected".to_string(),
                        reason: Some("Protected system or excluded path".to_string()),
                    });
                } else {
                    skipped_count += 1;
                    outcomes.push(CleanFileOutcome {
                        path: item.path.clone(),
                        size_bytes: item.size_bytes,
                        status: "skipped_missing".to_string(),
                        reason: Some("File no longer exists".to_string()),
                    });
                }
                continue;
            };

            if guard.is_protected_walk_entry(src, meta.file_type().is_symlink()) {
                skipped_count += 1;
                outcomes.push(CleanFileOutcome {
                    path: item.path.clone(),
                    size_bytes: item.size_bytes,
                    status: "skipped_protected".to_string(),
                    reason: Some("Protected system or excluded path".to_string()),
                });
                continue;
            }

            let actual_size = meta.len();

            if request.dry_run {
                processed_count += 1;
                reclaimed_bytes = reclaimed_bytes.saturating_add(actual_size);
                outcomes.push(CleanFileOutcome {
                    path: item.path.clone(),
                    size_bytes: actual_size,
                    status: "dry_run".to_string(),
                    reason: None,
                });
            } else {
                match request.mode {
                    CleanMode::Quarantine => {
                        let entry_id = uuid::Uuid::new_v4().to_string();
                        let file_name = src
                            .file_name()
                            .and_then(|s| s.to_str())
                            .unwrap_or("file.bin");
                        let vault_path = self
                            .vault_dir
                            .join(&batch_id)
                            .join(format!("{entry_id}_{file_name}"));

                        match Self::move_file_to_vault(src, &vault_path) {
                            Ok(()) => {
                                if let Some(ref transaction) = tx {
                                    transaction.execute(
                                        r#"
                                        INSERT INTO quarantine_entries
                                        (id, batch_id, original_path, vault_path, size_bytes, category_id, quarantined_unix, expires_unix, restored)
                                        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 0)
                                        "#,
                                        params![
                                            entry_id,
                                            batch_id,
                                            item.path,
                                            vault_path.to_string_lossy().to_string(),
                                            actual_size as i64,
                                            item.category_id,
                                            now as i64,
                                            expires as i64,
                                        ],
                                    )?;
                                }
                                processed_count += 1;
                                reclaimed_bytes = reclaimed_bytes.saturating_add(actual_size);
                                outcomes.push(CleanFileOutcome {
                                    path: item.path.clone(),
                                    size_bytes: actual_size,
                                    status: "quarantined".to_string(),
                                    reason: None,
                                });
                            }
                            Err(err) => {
                                failed_count += 1;
                                outcomes.push(CleanFileOutcome {
                                    path: item.path.clone(),
                                    size_bytes: actual_size,
                                    status: "failed".to_string(),
                                    reason: Some(err.to_string()),
                                });
                            }
                        }
                    }
                    CleanMode::RecycleBin => {
                        pending_recycle.push((idx, src.to_path_buf(), actual_size));
                        if pending_recycle.len() >= 64 {
                            flush_recycle(
                                &mut pending_recycle,
                                &mut outcomes,
                                &mut processed_count,
                                &mut failed_count,
                                &mut reclaimed_bytes,
                            );
                        }
                    }
                }
            }

            if (idx + 1) % 50 == 0 || last_progress.elapsed() >= Duration::from_millis(60) {
                last_progress = Instant::now();
                let pct = if total_files > 0 {
                    (((idx + 1) as f64 / total_files as f64) * 100.0).min(100.0)
                } else {
                    100.0
                };

                on_progress(CleanProgressEvent {
                    batch_id: batch_id.clone(),
                    phase: TaskPhase::Running,
                    dry_run: request.dry_run,
                    current_path: item.path.clone(),
                    processed_files: processed_count,
                    total_files,
                    reclaimed_bytes,
                    progress_percent: pct,
                });
            }
        }

        flush_recycle(
            &mut pending_recycle,
            &mut outcomes,
            &mut processed_count,
            &mut failed_count,
            &mut reclaimed_bytes,
        );

        if let Some(transaction) = tx {
            transaction.commit()?;
        }

        on_progress(CleanProgressEvent {
            batch_id: batch_id.clone(),
            phase: TaskPhase::Completed,
            dry_run: request.dry_run,
            current_path: String::new(),
            processed_files: processed_count,
            total_files,
            reclaimed_bytes,
            progress_percent: 100.0,
        });

        Ok(CleanReport {
            batch_id: if request.dry_run || request.mode != CleanMode::Quarantine {
                None
            } else {
                Some(batch_id)
            },
            dry_run: request.dry_run,
            mode: request.mode,
            processed_count,
            skipped_count,
            failed_count,
            reclaimed_bytes,
            outcomes,
        })
    }

    pub fn list_batches(&self) -> Result<Vec<QuarantineBatch>, AppError> {
        let conn = self.connect()?;
        let mut stmt = conn.prepare(
            r#"
            SELECT
                batch_id,
                MIN(quarantined_unix) AS created_unix,
                MAX(expires_unix) AS expires_unix,
                COUNT(*) AS item_count,
                SUM(size_bytes) AS total_bytes,
                MIN(restored) AS all_restored
            FROM quarantine_entries
            GROUP BY batch_id
            ORDER BY created_unix DESC
            "#,
        )?;

        let rows = stmt.query_map([], |row| {
            Ok(QuarantineBatch {
                batch_id: row.get(0)?,
                created_unix: row.get::<_, i64>(1)? as u64,
                expires_unix: row.get::<_, i64>(2)? as u64,
                item_count: row.get::<_, i64>(3)? as u64,
                total_bytes: row.get::<_, i64>(4)? as u64,
                restored: row.get::<_, i64>(5)? == 1,
            })
        })?;

        let mut batches = Vec::new();
        for row in rows {
            batches.push(row?);
        }
        Ok(batches)
    }

    pub fn list_entries_for_batch(&self, batch_id: &str) -> Result<Vec<QuarantineEntry>, AppError> {
        let conn = self.connect()?;
        let mut stmt = conn.prepare(
            r#"
            SELECT id, batch_id, original_path, vault_path, size_bytes, category_id, quarantined_unix, expires_unix, restored
            FROM quarantine_entries
            WHERE batch_id = ?1
            ORDER BY original_path ASC
            "#,
        )?;

        let rows = stmt.query_map(params![batch_id], |row| {
            Ok(QuarantineEntry {
                id: row.get(0)?,
                batch_id: row.get(1)?,
                original_path: row.get(2)?,
                vault_path: row.get(3)?,
                size_bytes: row.get::<_, i64>(4)? as u64,
                category_id: row.get(5)?,
                quarantined_unix: row.get::<_, i64>(6)? as u64,
                expires_unix: row.get::<_, i64>(7)? as u64,
                restored: row.get::<_, i64>(8)? == 1,
            })
        })?;

        let mut entries = Vec::new();
        for row in rows {
            entries.push(row?);
        }
        Ok(entries)
    }

    pub fn restore_batch(&self, batch_id: &str) -> Result<RestoreReport, AppError> {
        let entries = self.list_entries_for_batch(batch_id)?;
        if entries.is_empty() {
            return Err(AppError::NotFound(format!(
                "Quarantine batch '{batch_id}' not found"
            )));
        }

        let mut restored_count = 0;
        let mut failed_count = 0;
        let mut restored_bytes = 0;
        let mut conn = self.connect()?;
        let tx = conn.transaction()?;

        for entry in entries {
            if entry.restored {
                continue;
            }
            let vault = Path::new(&entry.vault_path);
            let original = Path::new(&entry.original_path);
            if !vault.exists() {
                failed_count += 1;
                continue;
            }
            match Self::move_file_to_vault(vault, original) {
                Ok(()) => {
                    tx.execute(
                        "UPDATE quarantine_entries SET restored = 1 WHERE id = ?1",
                        params![entry.id],
                    )?;
                    restored_count += 1;
                    restored_bytes += entry.size_bytes;
                }
                Err(err) => {
                    tracing::warn!(error = %err, path = %entry.original_path, "Restore failed");
                    failed_count += 1;
                }
            }
        }

        tx.commit()?;

        let batch_vault_dir = self.vault_dir.join(batch_id);
        if batch_vault_dir.exists() {
            let _ = std::fs::remove_dir(&batch_vault_dir);
        }

        Ok(RestoreReport {
            batch_id: batch_id.to_string(),
            restored_count,
            failed_count,
            restored_bytes,
        })
    }

    pub fn purge_expired(&self, now_override: Option<u64>) -> Result<u64, AppError> {
        let now = now_override.unwrap_or_else(now_unix_secs);
        let mut conn = self.connect()?;

        let expired: Vec<(String, String)> = {
            let mut stmt = conn.prepare(
                "SELECT id, vault_path FROM quarantine_entries WHERE expires_unix <= ?1",
            )?;
            let rows = stmt.query_map(params![now as i64], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })?;
            rows.collect::<Result<Vec<_>, _>>()?
        };

        let tx = conn.transaction()?;
        let mut purged: u64 = 0;
        for (id, vault_path) in expired {
            let path = Path::new(&vault_path);
            if path.exists() {
                let _ = std::fs::remove_file(path);
            }
            tx.execute("DELETE FROM quarantine_entries WHERE id = ?1", params![id])?;
            purged += 1;
        }
        tx.commit()?;
        Ok(purged)
    }
}

#[cfg(test)]
mod tests {
    use super::QuarantineStore;
    use crate::models::cleaner::{CleanMode, CleanRequest, ScannedFileItem};
    use std::path::PathBuf;

    fn temp_workspace(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("cp_quarantine_{tag}_{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn dry_run_reports_bytes_without_touching_files() {
        let work = temp_workspace("dry");
        let file = work.join("junk.tmp");
        std::fs::write(&file, b"1234567890").unwrap();

        let store = QuarantineStore::new(work.join("qstore")).unwrap();
        let req = CleanRequest {
            files: vec![ScannedFileItem {
                path: file.to_string_lossy().to_string(),
                size_bytes: 10,
                modified_unix: 0,
                category_id: "win_temp".to_string(),
            }],
            mode: CleanMode::Quarantine,
            dry_run: true,
            retention_days: 7,
        };

        let report = store.execute_clean(&req, &[], |_| {}).unwrap();
        assert!(report.dry_run);
        assert_eq!(report.batch_id, None);
        assert_eq!(report.processed_count, 1);
        assert_eq!(report.reclaimed_bytes, 10);
        assert!(file.exists(), "Dry run must not delete or move source file");

        let _ = std::fs::remove_dir_all(&work);
    }

    #[test]
    fn quarantine_clean_and_restore_roundtrip() {
        let work = temp_workspace("restore");
        let file = work.join("sample.log");
        std::fs::write(&file, b"hello-cleanerpeak").unwrap();

        let store = QuarantineStore::new(work.join("qstore")).unwrap();
        let req = CleanRequest {
            files: vec![ScannedFileItem {
                path: file.to_string_lossy().to_string(),
                size_bytes: 17,
                modified_unix: 0,
                category_id: "logs_dumps".to_string(),
            }],
            mode: CleanMode::Quarantine,
            dry_run: false,
            retention_days: 7,
        };

        let report = store.execute_clean(&req, &[], |_| {}).unwrap();
        let batch_id = report.batch_id.expect("Quarantine should return batch_id");
        assert!(!file.exists(), "Quarantined file should be moved to vault");

        let batches = store.list_batches().unwrap();
        assert_eq!(batches.len(), 1);
        assert!(!batches[0].restored);

        let restore = store.restore_batch(&batch_id).unwrap();
        assert_eq!(restore.restored_count, 1);
        assert_eq!(restore.failed_count, 0);
        assert!(file.exists(), "Restored file must return to original path");
        assert_eq!(std::fs::read(&file).unwrap(), b"hello-cleanerpeak");

        let _ = std::fs::remove_dir_all(&work);
    }

    #[test]
    fn clean_refuses_protected_system_paths() {
        let work = temp_workspace("protect");
        let protected_file = work.join("protected.tmp");
        std::fs::write(&protected_file, b"keep").unwrap();

        let store = QuarantineStore::new(work.join("qstore")).unwrap();
        let req = CleanRequest {
            files: vec![ScannedFileItem {
                path: protected_file.to_string_lossy().to_string(),
                size_bytes: 4,
                modified_unix: 0,
                category_id: "win_temp".to_string(),
            }],
            mode: CleanMode::Quarantine,
            dry_run: false,
            retention_days: 7,
        };

        let report = store
            .execute_clean(&req, &[work.to_string_lossy().to_string()], |_| {})
            .unwrap();
        assert_eq!(report.skipped_count, 1);
        assert_eq!(report.processed_count, 0);
        assert!(protected_file.exists());

        let _ = std::fs::remove_dir_all(&work);
    }

    #[test]
    fn purge_expired_deletes_old_vault_items() {
        let work = temp_workspace("purge");
        let file = work.join("old.tmp");
        std::fs::write(&file, b"expired").unwrap();

        let store = QuarantineStore::new(work.join("qstore")).unwrap();
        let req = CleanRequest {
            files: vec![ScannedFileItem {
                path: file.to_string_lossy().to_string(),
                size_bytes: 7,
                modified_unix: 0,
                category_id: "win_temp".to_string(),
            }],
            mode: CleanMode::Quarantine,
            dry_run: false,
            retention_days: 1,
        };
        store.execute_clean(&req, &[], |_| {}).unwrap();

        // Future timestamp past 1 day retention
        let far_future = u64::MAX / 2;
        let purged = store.purge_expired(Some(far_future)).unwrap();
        assert_eq!(purged, 1);
        assert!(store.list_batches().unwrap().is_empty());

        let _ = std::fs::remove_dir_all(&work);
    }
}
