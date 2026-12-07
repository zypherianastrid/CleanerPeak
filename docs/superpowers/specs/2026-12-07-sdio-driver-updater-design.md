# Design: Online Driver Updater (SDIO-Style Selective Index & Install)

## 1. Intent & Why
Replace the current local-only heuristic in the **Driver Updater** tab (`DriverDate < 2021`) with a real online driver update engine modeled after **Snappy Driver Installer Origin (SDIO)**:
- Fetch lightweight online driver indexes (~10–15 MB) rather than multi-gigabyte offline driver packs.
- Match the PC's actual hardware IDs against the online index to detect drivers that genuinely have newer versions available.
- Allow the user to download and install updates **on demand** (per driver or "Update All") directly inside CleanerPeak.

## 2. Goals, Non-Goals, and Anti-Goals
- **Goals:**
  - Scan local installed drivers with their Hardware IDs (`VEN_xxxx&DEV_xxxx` / PnP IDs).
  - Auto-provision the lightweight portable **SDIO** engine (`SDIO_x64.exe`, ~5 MB) on demand into `%LOCALAPPDATA%\CleanerPeak\sdio\` (if not already present) without bloating the CleanerPeak installer.
  - Fetch only the SDIO online **indexes** (`indexes/`) during scan, parse matched driver updates, and display current version vs. available online version, driver date, and estimated download size.
  - Download **only the specific driver pack/update needed** and install it immediately when the user clicks **Update** or **Update All**, reporting live progress and reboot requirement.
  - Include **Windows Update Agent (`Microsoft.Update.Session`, `Type='Driver'`)** as an automatic fallback if BitTorrent/SDIO index servers are blocked by a firewall/ISP.
- **Non-Goals:**
  - Bundling 20–40 GB offline DriverPacks inside the CleanerPeak installer.
  - Running automatic background scans on tab open (must remain manual via **Scan Drivers**, respecting CleanerPeak's `runExclusiveOperation` lock).
- **Anti-Goals:**
  - Fake/mocked online version numbers or opening external browser tabs as the primary update flow.

## 3. Architecture & Approaches Considered
1. **Selected — On-Demand SDIO Portable Engine + Scripted CLI + WUA Fallback:**
   - CleanerPeak downloads the official portable SDIO executable once into `%LOCALAPPDATA%\CleanerPeak\sdio\` (or uses an existing local copy).
   - **Scan:** Runs SDIO in headless/script mode (`-script:...`) to download/update only `indexes/` and write a verbose hardware-match log, parsed by Rust (`src-tauri/src/modules/optimizer.rs`) into `DriverEntry` items (`available_version`, `available_date`, `download_size_bytes`, `source: "sdio" | "windows_update"`, `update_id` / `pack_name`). If SDIO index fetch fails (e.g., torrent blocked), falls back to WUA `IsInstalled=0 and Type='Driver'`.
   - **Install:** Runs SDIO scripted install (`get driverpacks` / targeted install for selected device/pack) or WUA `Downloader` + `Installer` (with UAC elevation prompt if CleanerPeak is not already elevated), emitting `OperationProgressEvent` (`driver_scan` / `driver_update`).
2. **Rejected — Reimplementing BitTorrent + SDIO `.bin` binary parser in pure Rust:**
   - High complexity, fragile against SDIO index format changes, and requires maintaining a custom libtorrent stack.

## 4. UI & UX (`DriverUpdaterPage.tsx` & `useDrivers.ts`)
- Follow `unslop` design standards consistent with the existing CleanerPeak dark UI:
  - Header actions: **Scan Online** (`Rescan Drivers`), **Update Selected / Update All** (when updates exist), and secondary **Windows Driver Updates** shortcut.
  - Summary stat cards: **Installed Drivers**, **Updates Available**, **Up to Date**.
  - Filter tabs/select: **All**, **Updates Available**, **Up to Date**, **Review**.
  - Driver rows: checkbox for updates, Device Name + Class badge + Source badge (`SDIO` / `Windows Update`), Provider + INF + Hardware ID, Current Version -> Available Version, and per-row **Update** button.
  - Live `OperationProgressBanner` for both scanning (`driver_scan`) and downloading/installing (`driver_update`), plus a clear reboot banner/toast if an installed driver requires a restart.

## 5. Verification Plan
- `cargo check` / `cargo test` in `src-tauri` for Rust SDIO log/index parser and command signatures.
- `pnpm build` (TypeScript + Vite) for zero type/build errors.
- Python syntax check + Playwright UI verification (`verify_ui.py`) covering empty state, online scan state, update selection, and progress UI.
