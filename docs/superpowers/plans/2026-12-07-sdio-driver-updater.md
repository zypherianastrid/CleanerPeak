# Online Driver Updater (SDIO-Style) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Upgrade the Driver Updater tab to check for driver updates online via Snappy Driver Installer Origin (SDIO) lightweight indexes (~10–15 MB) with Windows Update Agent (`Type='Driver'`) fallback, and download & install selected driver updates on demand inside CleanerPeak.

**Architecture:** A dedicated Rust module `src-tauri/src/modules/driver_updater.rs` handles local registry + Hardware ID enumeration, on-demand SDIO portable provisioning in `%LOCALAPPDATA%\CleanerPeak\sdio\`, scripted SDIO online index scanning, WUA COM fallback, and targeted driver download/install with `OperationProgressEvent` emissions. The React frontend (`useDrivers.ts` and `DriverUpdaterPage.tsx`) displays current vs. available versions, download sizes, checkboxes, per-row **Update**, and **Update Selected / Update All**.

**Tech Stack:** Rust (`winreg`, `serde_json`, `tokio`, `tauri-specta`), PowerShell (`Microsoft.Update.Session`, `Invoke-WebRequest`, `pnputil`), React + TypeScript + Tailwind + TanStack Query.

**Spec:** `docs/superpowers/specs/2026-12-07-sdio-driver-updater-design.md`

## Global Constraints
- Never bundle multi-GB offline driverpacks; fetch only lightweight SDIO indexes (~10–15 MB) on scan and download only selected drivers on update.
- Keep all operations manual (triggered by user button click) and guarded by `runExclusiveOperation`.
- Follow `unslop` design rules: quiet dark graphite chrome, 4px spacing scale, `tabular-nums`, one accent, no gradients/glows/emojis.

## Review Focus
- SDIO download or BitTorrent ports blocked by ISP/firewall -> automatically fall back to Windows Update Agent (`IsInstalled=0 and Type='Driver'`) without crashing scan.
- Malformed or empty SDIO log / WUA JSON output -> gracefully return local drivers without panicking.
- Non-elevated process attempting driver installation -> handle UAC elevation cleanly or report clear error per driver.
- Duplicate driver entries across registry subkeys -> deduplicate cleanly while preserving Hardware ID and update metadata.
- Unselected or empty update target list -> return early with clear validation error.

---

### Task 1: Driver Models & Rust Online Driver Engine (`driver_updater.rs`)
**Files:**
- Modify: `src-tauri/src/models/optimizer.rs:174-184`
- Create: `src-tauri/src/modules/driver_updater.rs`
- Modify: `src-tauri/src/modules/mod.rs`

- [ ] **Step 1:** Extend `DriverEntry` and add `DriverUpdateTarget`, `DriverInstallItemResult`, and `DriverInstallReport` in `src-tauri/src/models/optimizer.rs`.
- [ ] **Step 2:** Create `src-tauri/src/modules/driver_updater.rs` with unit tests for `parse_sdio_log_updates` and `parse_wua_driver_updates`, local registry + Hardware ID scan, SDIO portable provisioning & scripted index scan, WUA fallback, and `install_driver_updates_sync`.
- [ ] **Step 3:** Export `pub mod driver_updater;` in `src-tauri/src/modules/mod.rs` and run `cargo test driver_updater` in `src-tauri` to verify unit tests pass.

### Task 2: Tauri Commands & TypeScript Bindings
**Files:**
- Modify: `src-tauri/src/commands/optimizer.rs:238-276`
- Modify: `src-tauri/src/lib.rs:70-74`
- Auto-updated: `src/lib/bindings.ts`

- [ ] **Step 1:** Update `scan_drivers` in `src-tauri/src/commands/optimizer.rs` to call `driver_updater::scan_drivers_online_sync(&app)`.
- [ ] **Step 2:** Add `install_driver_updates(app: AppHandle, targets: Vec<DriverUpdateTarget>) -> Result<DriverInstallReport, AppError>` in `src-tauri/src/commands/optimizer.rs` and register it in `src-tauri/src/lib.rs`.
- [ ] **Step 3:** Run `cargo test` in `src-tauri` to verify compilation, unit tests, and automatic `src/lib/bindings.ts` export.

### Task 3: Frontend Hook & Driver Updater UI
**Files:**
- Modify: `src/hooks/useDrivers.ts`
- Modify: `src/features/drivers/DriverUpdaterPage.tsx`

- [ ] **Step 1:** Update `src/hooks/useDrivers.ts` to expose `selectedIds`, `toggleSelect`, `selectAllUpdates`, `clearSelection`, `updateDrivers`, `isUpdating`, `updateProgress`, `installReport`, and enriched `PREVIEW_DRIVERS`.
- [ ] **Step 2:** Update `src/features/drivers/DriverUpdaterPage.tsx` with `Update Selected` / `Update All` header button, `isUpdating` progress banner, reboot notice banner, `Updates Available` filter & stat card, checkboxes, `Current -> Available` version comparison, download size, source badge, and per-row **Update** button.
- [ ] **Step 3:** Run `pnpm build` and verify zero TypeScript / Vite build errors.

### Task 4: Verification (Syntax Check + Playwright UI Verification)
**Files:**
- Test via existing Playwright verification script (or dedicated check)

- [ ] **Step 1:** Run `python -m py_compile` on verification script.
- [ ] **Step 2:** Run Playwright UI verification against Vite preview to verify empty state, online scan, update selection, and update progress UI.
