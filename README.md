<div align="center">
  <img src="src-tauri/icons/128x128.png" alt="CleanerPeak App Icon" width="112" height="112" />
  <h1>CleanerPeak</h1>
  <p>
    <a href="https://github.com/zypherianastrid/CleanerPeak/releases/latest">
      <img src="https://img.shields.io/badge/Version-v0.2.0-2DD4A7?style=for-the-badge" alt="Version v0.2.0" />
    </a>
    <img src="https://img.shields.io/badge/Platform-Windows_10_%2F_11_(x64)-0078D4?style=for-the-badge" alt="Windows 10/11 x64" />
  </p>
  <p>
    <strong>Modern Windows System Cleaner, Disk &amp; Folder Size Analyzer, Online Driver Updater, App Manager, and Live Performance Optimizer</strong>
  </p>
  <p>
    Built with Tauri 2, Rust, React, and TypeScript — featuring safety-first 7-day Quarantine, SDIO + Windows Update Driver Updater, native Windows app icon extraction, and automatic Windows wallpaper accent theming.
  </p>
</div>

---

## Highlights & Features

- **Unified System Cleaning & Health Check** — Combined Health Check score and Junk Cleaner workflow with parallel `walkdir` + `rayon` scanning across Windows Temp, Shader/Thumbnail caches, Update leftovers, Crash dumps, and custom TOML/JSON rules, complete with **Dry-run** mode, live `OperationProgressBanner` (pause/resume/cancel), and 7-day Quarantine restore.
- **Online Driver Updater (SDIO + Windows Update)** — Enumerates local hardware IDs and checks for driver updates online using lightweight Snappy Driver Installer Origin (SDIO) indexes (~10–15 MB) with automatic Windows Update Agent (`Type='Driver'`) fallback, version comparison, download size preview, and one-click or batch driver installation.
- **Privacy & Registry Cleaner** — Clears browser caches, cookies (with domain whitelist), history, and sessions while warning about running browsers; scans invalid registry entries with automatic `.reg` backup before applying fixes.
- **Disk Optimizer & File/Folder Size Explorer** — Interactive D3 treemap for drives, parallel **File & Folder Size** explorer with file-type breakdown (`Video`, `Images`, `Archives`, `Documents`, `Audio`, `Apps & Code`), **Large & Old Files** finder, **Empty Folders** cleaner, Recycle Bin / **DoD 3-Pass Shredder**, **Free Space Wipe**, and CSV/JSON export.
- **Duplicate Finder** — Staged detection (file size → partial hash → full `BLAKE3` hash) with recommended keep targets and safe quarantine cleanup.
- **App Manager & Winget Updater** — Reads Windows HKLM (64-bit/32-bit) & HKCU installed software, extracts **native Windows EXE/ICO application icons** via Win32 Shell/GDI, offers pin/protect guards, an **App Inspector Drawer** (install path, uninstall command, registry key, leftover scan/clean), CSV/JSON inventory export, and batch `winget` upgrades.
- **Startup Manager & Live System Monitor** — Manages Registry Run items, startup folder entries, Windows Services, Scheduled Tasks, CPU/RAM/Disk/Network sparklines, GPU & SMART drive status, Power Plan switching, Gaming Mode, and a floating **Mini Widget**.
- **Automatic Windows Wallpaper Accent Color** — Uses Windows Imaging Component (WIC) to extract the dominant vibrant hue from the active desktop wallpaper (with Windows DWM registry fallback) and dynamically computes WCAG 2 AA contrast-safe palettes for both Dark and Light modes.
- **SafetyGuard Protection** — Hardcoded protection prevents scanning, cleaning, trashing, or shredding OS-critical paths (`C:\Windows\System32`, `WinSxS`, `Program Files`, user personal/credential directories, and custom exclusions).

### Keyboard Shortcuts

| Shortcut           | Action                                                         |
| ------------------ | -------------------------------------------------------------- |
| `Ctrl+K` / `Cmd+K` | Open Command Palette (jump to any tool, toggle theme/language) |
| `Ctrl+Alt+C`       | Quick Clean shortcut (opens Junk Cleaner)                      |

---

## Screenshots

<table>
  <tr>
    <td align="center" width="50%">
      <img src="qa/screenshots/web-fallback/health_dark.png" alt="Health Check Dashboard" width="100%" />
      <br /><sub><strong>Health Check</strong> — System score &amp; quick recommendations</sub>
    </td>
    <td align="center" width="50%">
      <img src="qa/screenshots/web-fallback/folder_size_dark.png" alt="File & Folder Size Explorer" width="100%" />
      <br /><sub><strong>File &amp; Folder Size</strong> — Parallel subfolder sizing &amp; file-type breakdown</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="qa/screenshots/web-fallback/apps_dark.png" alt="App Manager" width="100%" />
      <br /><sub><strong>App Manager</strong> — App inventory, pin protection &amp; winget updates</sub>
    </td>
    <td align="center" width="50%">
      <img src="qa/screenshots/web-fallback/apps_inspector.png" alt="App Inspector Drawer" width="100%" />
      <br /><sub><strong>App Inspector</strong> — Install folder, uninstall command &amp; leftover scanner</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="qa/screenshots/web-fallback/disk_dark.png" alt="Disk Analyzer Treemap" width="100%" />
      <br /><sub><strong>Disk Analyzer</strong> — Interactive storage treemap</sub>
    </td>
    <td align="center" width="50%">
      <img src="qa/screenshots/web-fallback/settings_light.png" alt="Settings & Dynamic Accent Color" width="100%" />
      <br /><sub><strong>Settings (Light Mode)</strong> — WCAG AA adaptive wallpaper/custom accent color</sub>
    </td>
  </tr>
</table>

---

## Installation & Building

### Download Ready-to-Use Installer

Grab the latest 64-bit Windows setup executable (`CleanerPeak-Setup-x64.exe`) from the [Releases](../../releases) page.

### Build from Source (Windows x64)

Prerequisites: **Node.js**, **pnpm**, **Rust (`x86_64-pc-windows-msvc`)**, and **NSIS** (for installer packaging).

```powershell
# Install frontend dependencies
pnpm install

# Run in development mode
pnpm tauri dev

# Build 64-bit Windows NSIS installer into dist-installer\CleanerPeak-Setup-x64.exe
.\build installer.bat
```

---

## Tech Stack

<p>
  <img src="src-tauri/icons/32x32.png" alt="CleanerPeak Icon" width="24" height="24" align="absmiddle" />
  <strong>Core Desktop &amp; Systems Architecture</strong>
</p>

### Desktop, Systems &amp; Storage

<p>
  <img src="https://img.shields.io/badge/Tauri_2-24C8D8?style=for-the-badge&logo=tauri&logoColor=white" alt="Tauri 2" />
  <img src="https://img.shields.io/badge/Rust-000000?style=for-the-badge&logo=rust&logoColor=white" alt="Rust" />
  <img src="https://img.shields.io/badge/SQLite_(rusqlite)-003B57?style=for-the-badge&logo=sqlite&logoColor=white" alt="SQLite" />
  <img src="https://img.shields.io/badge/Windows_Win32_%2F_WIC-0078D4?style=for-the-badge&logo=rust&logoColor=white" alt="Windows Win32 / WIC" />
  <img src="https://img.shields.io/badge/NSIS_x64-12161B?style=for-the-badge&logo=nsis&logoColor=white" alt="NSIS" />
</p>

### Frontend UI, State &amp; Visualization

<p>
  <img src="https://img.shields.io/badge/React_18-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React 18" />
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Vite_6-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite 6" />
  <img src="https://img.shields.io/badge/Tailwind_CSS_v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
  <img src="https://img.shields.io/badge/Radix_UI-161618?style=for-the-badge&logo=radixui&logoColor=white" alt="Radix UI" />
  <img src="https://img.shields.io/badge/Motion-0055FF?style=for-the-badge&logo=framer&logoColor=white" alt="Motion" />
  <img src="https://img.shields.io/badge/TanStack_Query-FF4154?style=for-the-badge&logo=reactquery&logoColor=white" alt="TanStack Query" />
  <img src="https://img.shields.io/badge/React_Router-CA4245?style=for-the-badge&logo=reactrouter&logoColor=white" alt="React Router" />
  <img src="https://img.shields.io/badge/i18next-26A69A?style=for-the-badge&logo=i18next&logoColor=white" alt="i18next" />
  <img src="https://img.shields.io/badge/D3_Hierarchy-F9A03C?style=for-the-badge&logo=d3&logoColor=white" alt="D3" />
</p>

### Tooling, Linting &amp; QA

<p>
  <img src="https://img.shields.io/badge/pnpm-F69220?style=for-the-badge&logo=pnpm&logoColor=white" alt="pnpm" />
  <img src="https://img.shields.io/badge/ESLint-4B32C3?style=for-the-badge&logo=eslint&logoColor=white" alt="ESLint" />
  <img src="https://img.shields.io/badge/Prettier-F7B93E?style=for-the-badge&logo=prettier&logoColor=1A202C" alt="Prettier" />
  <img src="https://img.shields.io/badge/Python_%2B_Playwright-2EAD33?style=for-the-badge&logo=python&logoColor=white" alt="Python + Playwright" />
</p>

| Layer                           | Technologies Used                                                                                                                                                                                                                       |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Desktop Runtime & IPC**       | [Tauri 2](https://v2.tauri.app/) (`tauri`, `tauri-plugin-dialog`, `tauri-plugin-store`, `tauri-specta`)                                                                                                                                 |
| **Backend (Systems / Windows)** | **Rust (Edition 2021)**, `windows` (`Win32` Shell, GDI icon extraction, WIC wallpaper decoding, Memory/Process APIs), `winreg`, `sysinfo`, `rayon`, `walkdir`, `blake3`, `rusqlite`, `trash`, `globset`, `tracing`                      |
| **Frontend UI**                 | **React 18**, **TypeScript**, **Vite 6**, **Tailwind CSS v4**, **Radix UI** (`dialog`, `tabs`, `select`, `slider`, `switch`, `checkbox`, `dropdown-menu`, `tooltip`, `scroll-area`), **Motion**, **Lucide Icons**, **Sonner**, **cmdk** |
| **State, Data & i18n**          | **Zustand**, **TanStack Query / Table / Virtual**, **d3-hierarchy**, **i18next** (English &amp; Bahasa Indonesia)                                                                                                                       |
| **Packaging & Quality**         | **NSIS** (64-bit Windows Setup), **ESLint**, **Prettier**, **Playwright**, **axe-core**, **Cargo Clippy &amp; Test**                                                                                                                    |
