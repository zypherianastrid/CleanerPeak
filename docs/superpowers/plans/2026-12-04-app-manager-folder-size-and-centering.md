# CleanerPeak Centering Fix, App Manager & File/Folder Size Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans and superpowers:test-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix vertical+horizontal centering of `EmptyState` inside tall cards, promote `/uninstaller` into a full-featured Sidebar `App Manager` (`/apps`), and implement a comprehensive `File & Folder Size` analyzer (`/folder-size`) backed by parallel Rust I/O commands.

**Architecture:** Precomputed/parallel Rust `walkdir + rayon` backend (`disk_analyzer.rs` & `optimizer.rs`) exposed via `tauri-specta` typed commands, paired with React Query hooks, full EN/ID translations, WCAG AA accessible UI primitives, and native Tauri folder dialog / Explorer integration.

**Tech Stack:** Rust (`walkdir`, `rayon`, `winreg`, `tauri-plugin-dialog`, `tauri-specta`), React 19, TypeScript, Tailwind CSS v4, Radix UI, Lucide Icons, Playwright + `axe-core`.

## Global Constraints

- `SafetyGuard` must block OS-critical prefixes and protected paths before any delete/quarantine/shred operation.
- All interactive UI controls must pass `axe-core` (`0` serious/critical violations), `dom_scanner` (`0` unlabeled controls, `0` tiny targets `<20px`, `0` horizontal overflow), and `console.total_issues == 0` in both Dark and Light themes at `800x500`, `1280x800`, and `1920x1080`.
- Existing routes (`/uninstaller`) and public bindings must remain backward-compatible.

## Review Focus

- Empty state inside stretched grid cards must center vertically and horizontally (`DuplicatesPage`, `RegistryPage`, `UninstallerPage`, `DiskAnalyzerPage`).
- Nonexistent or protected folder paths passed to `inspect_folder_size` or `open_path_in_explorer` must return crisp errors without panicking or launching arbitrary processes.
- Malformed `UninstallString` values (unquoted spaces, `msiexec /I{GUID}`, missing exe) must parse safely without injection or crashes.
- Sidebar with 9 top items + pinned bottom `Settings` must remain scrollable and never overflow/clip at `800x500`.
- Folder scanning of folders with 0 files or deep permission-denied subfolders must gracefully report accessible sizes without aborting the entire report.

---

- [ ] **Task 1:** Fix `EmptyState` vertical/horizontal centering across cards + scrollable `Sidebar` on short viewports (`800x500`).
- [ ] **Task 2:** Implement Rust backend for `File & Folder Size` (`inspect_folder_size`, `get_common_folder_paths`, `open_path_in_explorer`) via TDD + export Specta TypeScript bindings.
- [ ] **Task 3:** Implement Rust backend enhancements for `App Manager` (uninstall command parser, real registry + AppData leftover detection, batch `winget` upgrade) via TDD + export Specta bindings.
- [ ] **Task 4:** Build `useFolderSize`, rich `AppManagerPage` (`/apps` + `/uninstaller`), `FolderSizePage` (`/folder-size`), `Sidebar` + `CommandPalette` + `i18n` (`en`/`id`).
- [ ] **Task 5:** Extend Playwright QA suite (`qa/e2e/run_real_app_qa.py`, `qa/SCENARIOS.md`) & Rust E2E (`qa_backend_e2e.rs`), verify centering visually + `bash qa/verify.sh`, and run `build installer.bat --nopause`.
