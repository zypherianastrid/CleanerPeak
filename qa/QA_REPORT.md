# CleanerPeak QA & UX Audit Report

- **Branch:** `qa/full-audit` (baseline commit `fa647fd`)
- **Scope Teruji:**
  1. **Backend Rust Nyata (`APP_E2E=1`):** `src-tauri/tests/qa_backend_e2e.rs` + 49 unit test (`cargo test --manifest-path src-tauri/Cargo.toml`) menguji karantina/restore nyata (Unicode/spasi/read-only), definisi pembersih TOML CRLF, penganalisis disk, pencarian duplikat BLAKE3, DoD shredder & proteksi `C:\Windows\System32`, Health Check, Monitor/SMART/Power Plan, History SQLite, ekspor laporan CSV, serta ekspor/impor profil pengaturan.
  2. **Frontend Produksi (`dist/` via `vite preview` + Playwright + `axe-core 4.14.1` + `dom_scanner` + `ConsoleCollector`):** Menguji 13 rute (`/` s.d. `/widget` & `/showcase`), mode Dark/Light, serta viewport `800x500`, `1280x800`, dan `1920x1080`.
- **Batasan Sandbox (`TIDAK TERUJI`):** Eksekusi biner Tauri (`cleanerpeak.exe` debug/release, termasuk `--remote-debugging-port=9222`) panik di inisialisasi WebView2 (`tauri-2.13.0/src/app.rs:1534:11`) dengan galat `WindowsError(Error { code: HRESULT(0x80070578), message: "Invalid window handle." })` karena agent sandbox berjalan di desktop Win32 terisolasi `exebox-*`. Detail dicatat pada bagian **Tidak Teruji**.

---

## Ringkasan Temuan & Status

| ID      | Severity | Area                      | Status | Ringkasan                                                                                                                                                                                                                    | Bukti Verifikasi (Before -> After)                                                                                                                                                                                                  |
| ------- | -------- | ------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `QA-01` | High     | Accessibility (ARIA)      | Fixed  | Atribut `aria-controls` Radix `<Tabs>` menunjuk ID panel yang tidak ada di DOM pada 7 rute                                                                                                                                   | Before: `axe-core` `aria-valid-attr-value` di 7 rute (`f24d96f` pre); After: `qa/last_run_web-fallback.json` `0` pelanggaran `axe-core` (`f24d96f`)                                                                                 |
| `QA-02` | High     | Accessibility (Contrast)  | Fixed  | Warna `--cp-accent` tema Light (`#2dd4a7`/`#32d5a9`) hanya kontras `1.62–1.75 : 1` pada latar terang                                                                                                                         | Before: kontras `1.62–1.75:1`; After: `--cp-accent: #0a6c52` di Light/System -> `>= 5.6:1`, `qa/screenshots/web-fallback/settings_light.png` & `qa/last_run_web-fallback.json` (`40512f7`)                                          |
| `QA-03` | High     | Accessibility (Contrast)  | Fixed  | Tombol solid `danger` Dark Mode (`#ef4444` + `#ffffff`) kontras `3.76 : 1 < 4.5 : 1`                                                                                                                                         | Before: `3.76:1` di `/showcase`; After: `--cp-danger-solid: #c92121` (`~5.65:1`), `qa/screenshots/web-fallback/showcase_dark.png` (`40512f7`)                                                                                       |
| `QA-04` | High     | Accessibility (Labels)    | Fixed  | `SliderPrimitive.Thumb` (`.border-2`) tidak punya `aria-label`; `Switch`/`Checkbox` tidak terhubung langsung via `aria-labelledby` & `dom_scanner` belum membaca `<label for>`                                               | Before: `aria-input-field-name` di `.border-2` + 15 kontrol `unlabeledInteractive`; After: `SliderPrimitive.Thumb` `aria-label` + `aria-labelledby` + `dom_scanner.py`, `qa/last_run_web-fallback.json` `unlabeled: {}` (`faa3557`) |
| `QA-08` | High     | Performance (Rust I/O)    | Fixed  | `run_health_check_sync` memakan >90 detik / hang di host Windows (~83.610 file di `%TEMP%` & `SoftwareDistribution\Download`) akibat ratusan ribu syscall `std::fs::canonicalize()` & `env::var()` di hot loop `SafetyGuard` | Before: >90s timeout di `qa_backend_e2e`; After: `SafetyGuard` prekomputasi prefix + `is_protected_walk_entry`, `cargo test --test qa_backend_e2e` lulus **4.56s** (`fb89be5`)                                                      |
| `QA-05` | Medium   | Usability (Hit Target)    | Fixed  | Tombol `Ctrl+K` titlebar (`91x18px`), header sort `DataTable` (`h: 14px`), dan `Checkbox` (`18x18px`) di bawah `20px`                                                                                                        | After: `TitleBar` `26px`, `DataTable` `28px`, `Checkbox` `20x20px`; `qa/last_run_web-fallback.json` `tinyTargets: {}` (`faa3557`)                                                                                                   |
| `QA-06` | Medium   | Responsive UI (`800x500`) | Fixed  | Pada `800x500`, 4 KPI card Health Check dipaksa `grid-cols-4` sehingga angka `4.2 GB` terpotong ke 2 baris                                                                                                                   | After: `Grid cols={2} className="xl:grid-cols-4"` rapi 2x2 di `qa/screenshots/web-fallback/health_light_800x500.png` (`faa3557`)                                                                                                    |
| `QA-07` | Medium   | UX & Data Consistency     | Fixed  | Subjudul fallback Duplicate Finder menampilkan `6.8 GB` berbeda dari kartu `Reclaimable: 2.5 GB`; query scan berat memicu ulang saat window focus                                                                            | After: disinkronkan ke `2_639_894_944` (`2.5 GB`) dan `refetchOnWindowFocus: false`, terlihat di `qa/screenshots/web-fallback/duplicates_dark.png` (`faa3557`)                                                                      |

---

## Detail Temuan & Bukti Perbaikan

### [QA-01] Invalid `aria-controls` pada seluruh `<Tabs>` (`High`) — **Fixed** (`f24d96f`)

- **Akar Masalah:** `src/components/ui/Tabs.tsx` membungkus `TabsPrimitive.Trigger` yang menyuntikkan `aria-controls="radix-...-content-..."` meskipun 6 halaman pemakai `<Tabs>` (`/privacy`, `/disk`, `/startup`, `/uninstaller`, `/monitor`, `/settings`) plus pemilih tema `/showcase` merender kontennya di luar `<Tabs>` tanpa `<TabPanel>`.
- **Perbaikan:** Ketika `children` tidak diberikan, `Tabs.tsx` merender WAI-ARIA `role="tablist"` + `role="tab"` + `aria-selected` dengan navigasi keyboard `ArrowLeft`/`ArrowRight`/`Home`/`End`, tanpa `aria-controls` yatim.
- **Verifikasi:** `axe-core` menghasilkan `0` pelanggaran `aria-valid-attr-value` di seluruh 13 rute (`qa/last_run_web-fallback.json`).

### [QA-02] Kontras Light Mode `--cp-accent` (`High`) — **Fixed** (`40512f7`)

- **Akar Masalah:** Token `--cp-accent: #2dd4a7` pada `:root[data-theme="light"]` dan `@media (prefers-color-scheme: light)` terlalu terang untuk teks di atas `#f4f7f6` / `#daf5ec` (`1.62–1.75 : 1`).
- **Perbaikan:** Diubah ke emerald pekat `--cp-accent: #0a6c52`, `--cp-accent-hover: #085742`, `--cp-accent-fg: #ffffff`, `--cp-accent-tint: #dcf6ed` (`>= 5.6:1`).
- **Verifikasi:** `axe-core` Light Mode pada `/` dan `/settings` (`800x500`) turun dari beberapa pelanggaran kontras menjadi `0` (`qa/screenshots/web-fallback/settings_light.png`, `qa/screenshots/web-fallback/health_light_800x500.png`).

### [QA-03] Kontras Tombol `danger` Dark Mode (`High`) — **Fixed** (`40512f7`)

- **Akar Masalah:** `--cp-danger-solid: #ef4444` dengan teks putih menghasilkan `3.76 : 1`.
- **Perbaikan:** Diperbarui menjadi `#c92121` (`~5.65 : 1`) di `src/index.css`.
- **Verifikasi:** Tombol `Shred` pada `qa/screenshots/web-fallback/showcase_dark.png` lulus audit kontras `axe-core`.

### [QA-04] Accessible Name `Slider.Thumb`, `Switch`, dan `Checkbox` (`High`) — **Fixed** (`faa3557`)

- **Akar Masalah:** `Slider.tsx` meletakkan `aria-label` pada container `Root` alih-alih `SliderPrimitive.Thumb` (`role="slider"` / `.border-2`); `Switch` & `Checkbox` belum meneruskan `aria-labelledby`; `dom_scanner.py` belum mengenali `<label for="...">`.
- **Perbaikan:** Menambahkan `aria-label` pada `SliderPrimitive.Thumb`, `aria-labelledby` pada `SwitchPrimitive.Root` & `CheckboxPrimitive.Root`, serta pengecekan `label[for]` pada `qa/tools/dom_scanner.py`.
- **Verifikasi:** `axe_serious_critical` = `{}` dan `unlabeledInteractive` = `{}` pada semua 13 rute (`qa/last_run_web-fallback.json`).

### [QA-08] Latensi & Bottleneck Syscall `SafetyGuard` + `scanner.rs` (`High`) — **Fixed** (`fb89be5`)

- **Akar Masalah:** Di setiap entry hasil `WalkDir` (teruji >83.600 file pada `%TEMP%` + `SoftwareDistribution\Download`), `scanner.rs` memanggil `guard.is_protected()` dua kali yang berulang kali memanggil `env::var()`, `dirs::home_dir()`, dan `std::fs::canonicalize()` (~10+ syscall Windows per file).
- **Perbaikan:** `SafetyGuard::new()` sekarang melakukan prekomputasi `protected_prefixes`, `system_root_key`, dan `home_key` satu kali saat inisialisasi; `scanner.rs` melakukan kanonikalisasi akar target sekali (`normalize_lexical(&canonicalize(...))` agar aman dari jalur 8.3 `ADMINI~1`) dan memanggil `guard.is_protected_walk_entry(path, is_symlink)` tanpa syscall per file biasa. Ditambahkan pula unit test `walk_entry_matches_full_protection_rules`.
- **Verifikasi:** `APP_E2E=1 cargo test --manifest-path src-tauri/Cargo.toml --test qa_backend_e2e` lulus semua 3 skenario E2E dalam **4.56 detik** dan seluruh 49 unit test `lib` lulus dalam **0.53 detik**.

### [QA-05], [QA-06], [QA-07] Target Klik, Layout `800x500`, & Konsistensi Duplicate Finder (`Medium`) — **Fixed**

- **Perbaikan:** Target klik `TitleBar` (`min-h-[26px]`), header sort `DataTable` (`min-h-[28px]`), dan `Checkbox` (`20x20px`); grid KPI `HealthCheckPage` responsif 2 kolom di lebar sempit (`xl:grid-cols-4`); `PREVIEW_DUPLICATES.reclaimable_bytes` disinkronkan menjadi `2_639_894_944` (`2.5 GB`) dengan `refetchOnWindowFocus: false`.
- **Verifikasi:** `horizontalOverflow: false` dan `tinyTargets: []` di seluruh 13 rute (`qa/screenshots/web-fallback/health_light_800x500.png`, `qa/screenshots/web-fallback/duplicates_dark.png`).

---

## Fitur / Area TIDAK TERUJI & Alasannya

| Area / Fitur                                                                                                                       | Status           | Alasan Teknis                                                                                                                                                                                                                                                                                                                                   |
| ---------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Live WebView2 CDP (`npm run tauri dev` & release binary `cleanerpeak.exe`)                                                         | **TIDAK TERUJI** | Agent sandbox berjalan pada Win32 desktop terisolasi `exebox-*`. Semua eksekusi `cleanerpeak.exe` panik pada inisialisasi WebView2 dengan `HRESULT 0x80070578: Invalid window handle`. Cakupan digantikan secara terpisah oleh `qa_backend_e2e.rs` (backend Rust nyata) dan Playwright + `vite preview` pada `dist/` (frontend produksi nyata). |
| Kontrol Jendela OS Native (drag titlebar, minimize/maximize/close HWND, drag-drop file dari Explorer)                              | **TIDAK TERUJI** | Bergantung pada HWND Tauri aktif yang gagal dibuat akibat pembatasan desktop `exebox-*`.                                                                                                                                                                                                                                                        |
| Multi-monitor, DPI scaling ekstrem (`150%`/`200%`), dialog UAC/SmartScreen, Clean VM tanpa WebView2, GUI NSIS Installer interaktif | **TIDAK TERUJI** | Sandbox tidak menyediakan sesi display ganda, prompt UAC interaktif terpisah, atau VM bersih.                                                                                                                                                                                                                                                   |
| `cargo audit`                                                                                                                      | **TIDAK TERUJI** | `cargo-audit` tidak terpasang di toolchain (`CARGO_AUDIT_MISSING`); `pnpm audit --prod` dijalankan dan lulus (`0` kerentanan).                                                                                                                                                                                                                  |
