# Auto Wallpaper/Windows Accent Color & App Manager Icons Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans and superpowers:test-driven-development to implement this plan task-by-task.

**Goal:** Automatically adapt CleanerPeak's accent palette to the active Windows wallpaper (falling back to Windows DWM accent color) while maintaining WCAG 2 AA contrast in Dark and Light modes, and display real native Windows application icons in App Manager.

**Architecture:** Extract dominant wallpaper hues natively via Windows Imaging Component (WIC) + DWM registry fallback in `src-tauri/src/modules/theme.rs`, extract HICON bitmaps into base64 PNGs via Win32 GDI/Shell in `src-tauri/src/modules/icons.rs`, and apply runtime contrast-guaranteed CSS variables via `ThemeProvider` + `src/lib/accentColor.ts`.

**Tech Stack:** Rust (`windows 0.62` WIC/GDI/Shell, `winreg`, `rayon`), `tauri-specta`, TypeScript/React, Zustand, Tailwind CSS v4.

---

- [ ] **Task 1 (TDD):** Native icon parser + pure-Rust PNG encoder + `resolve_app_icons` command (`src-tauri/src/modules/icons.rs`, `optimizer.rs`).
- [ ] **Task 2 (TDD):** Wallpaper dominant color + Windows DWM reader (`src-tauri/src/modules/theme.rs`, `commands/app.rs`, `lib.rs`).
- [ ] **Task 3 (TDD):** WCAG AA dynamic accent palette generator (`src/lib/accentColor.ts`), store settings (`accentMode`, `customAccentHex`), `ThemeProvider`, and Settings UI controls.
- [ ] **Task 4:** Real app icons & initial-avatar fallback in App Manager list + Inspector drawer (`UninstallerPage.tsx`, `useOptimizer.ts`), EN/ID translations.
- [ ] **Task 5:** Extend Playwright (`axe-core` contrast test in Auto mode + App Manager icons check) & Rust E2E tests, run `qa/verify.sh` (`exit 0`), and rebuild installer via `build installer.bat --nopause`.
