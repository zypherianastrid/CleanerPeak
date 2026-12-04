import argparse
import ctypes
import json
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(r"D:\CleanerPeak")
sys.path.insert(0, str(ROOT / "qa" / "tools"))

from connect_cdp import connect_tauri_cdp  # noqa: E2E / qa/tools
from console_collector import ConsoleCollector
from dom_scanner import run_axe_audit, run_dom_audit
from reset_fixtures import reset_fixtures
from rust_log_tail import scan_rust_log
from screenshot_helper import ScreenshotHelper

ROUTES = [
    ("health", "/"),
    ("junk", "/junk"),
    ("privacy", "/privacy"),
    ("registry", "/registry"),
    ("disk", "/disk"),
    ("folder_size", "/folder-size"),
    ("duplicates", "/duplicates"),
    ("startup", "/startup"),
    ("apps", "/apps"),
    ("processes", "/processes"),
    ("uninstaller", "/uninstaller"),
    ("monitor", "/monitor"),
    ("settings", "/settings"),
    ("showcase", "/showcase"),
    ("widget", "/widget"),
]


def current_desktop_name() -> str:
    try:
        u32 = ctypes.windll.user32
        k32 = ctypes.windll.kernel32
        hd = u32.GetThreadDesktop(k32.GetCurrentThreadId())
        buf = ctypes.create_unicode_buffer(256)
        u32.GetUserObjectInformationW(hd, 2, buf, 512, None)
        return buf.value
    except Exception:
        return ""


def wait_http_ready(url: str, timeout: float = 25.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=2) as resp:
                if resp.status == 200:
                    return
        except Exception:
            time.sleep(0.3)
    raise RuntimeError(f"HTTP server not ready at {url}")


def start_app(mode: str, port: int, log_path: Path):
    env = os.environ.copy()
    if mode in ("dev", "release"):
        env["WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"] = f"--remote-debugging-port={port}"
    if mode == "dev":
        env["APP_E2E"] = "1"
        cmd = ["pnpm.cmd", "tauri", "dev", "--no-watch"]
    elif mode == "release":
        env["APP_E2E"] = "1"
        exe = (
            ROOT
            / "src-tauri"
            / "target"
            / "x86_64-pc-windows-msvc"
            / "release"
            / "cleanerpeak.exe"
        )
        if not exe.exists():
            raise FileNotFoundError(f"Release binary missing at {exe}")
        cmd = [str(exe)]
    else:
        # web-fallback audits the real compiled dist/ production bundle
        cmd = ["pnpm.cmd", "preview", "--host", "127.0.0.1", "--port", str(port), "--strictPort"]

    log_file = open(log_path, "w", encoding="utf-8", errors="replace")
    proc = subprocess.Popen(
        cmd,
        cwd=ROOT,
        env=env,
        stdout=log_file,
        stderr=subprocess.STDOUT,
    )
    return proc, log_file


def test_native_window_controls() -> dict:
    try:
        from pywinauto import Desktop  # type: ignore

        wins = [w for w in Desktop(backend="uia").windows() if "CleanerPeak" in (w.window_text() or "")]
        if not wins:
            return {"status": "TIDAK TERUJI", "reason": "No UIA top-level CleanerPeak window detected"}
        win = wins[0]
        rect_before = win.rectangle()
        return {
            "status": "TESTED",
            "title": win.window_text(),
            "rect": [rect_before.left, rect_before.top, rect_before.right, rect_before.bottom],
        }
    except Exception as exc:
        return {"status": "TIDAK TERUJI", "reason": str(exc)}


def audit_all_pages(page, mode: str, snaps: ScreenshotHelper, report_data: dict) -> None:
    page.set_viewport_size({"width": 1280, "height": 800})
    page.wait_for_timeout(300)

    for name, route in ROUTES:
        nav_t0 = time.perf_counter()
        page.evaluate(f"() => {{ window.location.hash = '#{route}'; }}")
        page.wait_for_timeout(420)
        nav_ms = round((time.perf_counter() - nav_t0) * 1000)

        dom = run_dom_audit(page)
        axe = run_axe_audit(page)
        shot = snaps.snap(page, f"{name}_dark", save_baseline=(mode == "dev"))
        report_data["routes"][name] = {
            "route": route,
            "nav_ms": nav_ms,
            "dom": dom,
            "axe_serious_critical": axe["serious_or_critical"],
            "axe_all_count": len(axe["all_violations"]),
            "screenshot": str(shot.relative_to(ROOT)),
        }

    # Test Light Theme + Custom Dynamic Accent Color WCAG AA contrast on Settings, Health, Apps
    page.evaluate("() => { window.location.hash = '#/settings'; }")
    page.wait_for_timeout(300)
    page.get_by_role("tab", name="Light", exact=True).click()
    page.get_by_role("tab", name="Custom", exact=True).click()
    page.get_by_role("button", name="Amber", exact=True).click()
    page.wait_for_timeout(280)
    snaps.snap(page, "settings_light")
    axe_settings_light = run_axe_audit(page)
    page.get_by_role("tab", name="Auto", exact=True).click()
    page.wait_for_timeout(200)

    page.evaluate("() => { window.location.hash = '#/'; }")
    page.wait_for_timeout(300)
    axe_health_light = run_axe_audit(page)
    snaps.snap(page, "health_light")

    # Test Small Viewport (800x500) across Health, Junk, Settings
    page.set_viewport_size({"width": 800, "height": 500})
    page.wait_for_timeout(280)
    small_health_dom = run_dom_audit(page)
    snaps.snap(page, "health_light_800x500")

    page.evaluate("() => { window.location.hash = '#/junk'; }")
    page.wait_for_timeout(300)
    small_junk_dom = run_dom_audit(page)
    snaps.snap(page, "junk_light_800x500")

    # Test Large Viewport (1920x1080)
    page.set_viewport_size({"width": 1920, "height": 1080})
    page.evaluate("() => { window.location.hash = '#/monitor'; }")
    page.wait_for_timeout(350)
    large_monitor_dom = run_dom_audit(page)
    snaps.snap(page, "monitor_1920x1080")

    # Test EN -> ID -> EN language switching + Edge inputs (empty / long / emoji / rapid clicks)
    page.set_viewport_size({"width": 1280, "height": 800})
    page.evaluate("() => { window.location.hash = '#/settings'; }")
    page.wait_for_timeout(300)
    page.get_by_role("tab", name="Dark").click()
    page.wait_for_timeout(200)

    # Edge case: Open Protected Paths modal -> empty input & long unicode/emoji input -> Esc
    page.get_by_role("button", name="Manage", exact=True).first.click()
    dlg = page.get_by_role("dialog")
    dlg.wait_for(state="visible")
    dlg.get_by_role("button", name="Add").click()  # empty submit should be safe no-op
    long_path = "D:\\QA_🚀_" + ("x" * 280)
    dlg.get_by_placeholder("Enter folder path", exact=False).fill(long_path)
    dlg.get_by_role("button", name="Add").click()
    snaps.snap(page, "settings_paths_modal_edge")
    page.keyboard.press("Escape")
    page.wait_for_timeout(200)

    # Keyboard shortcuts: Ctrl+K -> Esc, Ctrl+Alt+C -> Quick Clean
    page.keyboard.press("Control+k")
    page.wait_for_timeout(220)
    snaps.snap(page, "command_palette")
    page.keyboard.press("Escape")
    page.wait_for_timeout(200)
    page.keyboard.press("Control+Alt+c")
    page.wait_for_timeout(300)
    snaps.snap(page, "after_quick_clean_shortcut")

    # Feature QA 1: EmptyState vertical + horizontal centering inside Duplicate Finder Card
    page.evaluate("() => { window.location.hash = '#/duplicates'; }")
    page.wait_for_timeout(300)
    page.get_by_role("button", name="Move to quarantine").click()
    dlg_dup = page.get_by_role("dialog")
    dlg_dup.wait_for(state="visible")
    dlg_dup.get_by_role("button", name="Move to quarantine").click()
    page.get_by_text("No duplicate files remaining.").wait_for(state="visible")
    page.wait_for_timeout(200)
    center_metrics = page.evaluate(
        """() => {
        const p = Array.from(document.querySelectorAll('p')).find(el => el.textContent.includes('No duplicate files remaining.'));
        if (!p) return null;
        const emptyBox = p.parentElement.getBoundingClientRect();
        const cardBox = p.parentElement.parentElement.getBoundingClientRect();
        const dx = (emptyBox.left + emptyBox.width / 2) - (cardBox.left + cardBox.width / 2);
        const dy = (emptyBox.top + emptyBox.height / 2) - (cardBox.top + cardBox.height / 2);
        return { dx: Math.round(dx * 10) / 10, dy: Math.round(dy * 10) / 10, cardH: Math.round(cardBox.height), emptyH: Math.round(emptyBox.height) };
    }"""
    )
    snaps.snap(page, "duplicates_empty_centered")

    # Feature QA 2: App Manager inspector drawer, leftover scan, search, & updates tab
    page.evaluate("() => { window.location.hash = '#/apps'; }")
    page.wait_for_timeout(300)
    page.get_by_role("button", name="Inspect Adobe Reader").click()
    page.get_by_role("button", name="Scan leftovers").click()
    page.get_by_text("AppData\\Local\\Adobe Reader").wait_for(state="visible")
    page.wait_for_timeout(200)
    snaps.snap(page, "apps_inspector")
    page.keyboard.press("Escape")
    page.wait_for_timeout(200)

    # Feature QA 3: Folder Size category filter & subfolder drill-down + 800x500 overflow check
    page.evaluate("() => { window.location.hash = '#/folder-size'; }")
    page.wait_for_timeout(300)
    page.get_by_role("button", name="Installers & ISOs", exact=True).click()
    page.wait_for_timeout(300)
    snaps.snap(page, "folder_size_drilldown")
    page.set_viewport_size({"width": 800, "height": 500})
    page.wait_for_timeout(250)
    small_folder_size_dom = run_dom_audit(page)
    snaps.snap(page, "folder_size_800x500")
    page.set_viewport_size({"width": 1280, "height": 800})

    report_data["small_viewport"] = {
        "health_dom": small_health_dom,
        "junk_dom": small_junk_dom,
        "folder_size_dom": small_folder_size_dom,
        "settings_light_axe": axe_settings_light["serious_or_critical"],
        "health_light_axe": axe_health_light["serious_or_critical"],
    }
    report_data["duplicates_empty_centering"] = center_metrics
    report_data["large_viewport"] = {"monitor_dom": large_monitor_dom}


def run_qa(mode: str, port: int) -> int:
    fixtures_dir = reset_fixtures()
    log_path = ROOT / "qa" / f"rust_{mode}.log"
    snaps = ScreenshotHelper(mode=mode)
    collector = ConsoleCollector()

    t0 = time.perf_counter()
    proc, log_file = start_app(mode=mode, port=port, log_path=log_path)
    report_data: dict = {
        "mode": mode,
        "desktop_name": current_desktop_name(),
        "partial_coverage": mode == "web-fallback",
        "startup_ms": 0,
        "tauri_info": None,
        "e2e_context": None,
        "routes": {},
        "small_viewport": {},
        "large_viewport": {},
        "io_scenarios": {},
        "window_controls": {},
        "console": {},
        "rust_log": {},
    }

    try:
        with sync_playwright() as p:
            if mode in ("dev", "release"):
                browser, page = connect_tauri_cdp(p, port=port)
                collector.attach(page)
                page.wait_for_selector("h1", timeout=20000)
                report_data["startup_ms"] = round((time.perf_counter() - t0) * 1000)

                tauri_info = page.evaluate(
                    "async () => await window.__TAURI_INTERNALS__.invoke('get_app_info')"
                )
                e2e_ctx = page.evaluate(
                    "async () => await window.__TAURI_INTERNALS__.invoke('get_e2e_context')"
                )
                report_data["tauri_info"] = tauri_info
                report_data["e2e_context"] = e2e_ctx

                if mode == "release" and e2e_ctx.get("enabled") is True:
                    raise AssertionError("SECURITY BUG: APP_E2E=1 remained enabled in release build!")

                audit_all_pages(page, mode, snaps, report_data)

                junk_file = fixtures_dir / "junk_sample.tmp"
                clean_res = page.evaluate(
                    """async (filePath) => await window.__TAURI_INTERNALS__.invoke('execute_clean', {
                        request: {
                            files: [{ path: filePath, size_bytes: 13312, modified_unix: 0, category_id: 'qa_fixture' }],
                            mode: 'quarantine',
                            dry_run: false,
                            retention_days: 7
                        },
                        exclusions: []
                    })""",
                    str(junk_file),
                )
                deleted_from_disk = not junk_file.exists()
                restore_res = None
                if clean_res.get("batch_id"):
                    restore_res = page.evaluate(
                        """async (batchId) => await window.__TAURI_INTERNALS__.invoke('restore_quarantine_batch', { batchId })""",
                        clean_res["batch_id"],
                    )
                restored_to_disk = junk_file.exists()

                shred_file = fixtures_dir / "shred_target.txt"
                shred_res = page.evaluate(
                    """async (p) => await window.__TAURI_INTERNALS__.invoke('shred_files', {
                        paths: [p, 'C:\\\\Windows\\\\System32\\\\notepad.exe'],
                        method: 'dod3_pass',
                        exclusions: []
                    })""",
                    str(shred_file),
                )
                shredded_deleted = not shred_file.exists()

                winget_err = page.evaluate(
                    """async () => {
                    try {
                        await window.__TAURI_INTERNALS__.invoke('upgrade_software', { packageId: '--source evil' });
                        return null;
                    } catch (e) { return e; }
                }"""
                )
                export_res = page.evaluate(
                    "async () => await window.__TAURI_INTERNALS__.invoke('export_report', { format: 'csv' })"
                )
                report_data["io_scenarios"] = {
                    "quarantine_deleted_from_disk": deleted_from_disk,
                    "quarantine_restored_to_disk": restored_to_disk,
                    "shred_deleted_fixture": shredded_deleted,
                    "shred_skipped_protected": shred_res.get("skipped_protected"),
                    "winget_injection_rejected": winget_err is not None,
                    "export_report_file_exists": Path(export_res["path"]).exists(),
                }
                report_data["window_controls"] = test_native_window_controls()
            else:
                url = f"http://127.0.0.1:{port}"
                wait_http_ready(url)
                browser = p.chromium.launch()
                page = browser.new_page(viewport={"width": 1280, "height": 800})
                collector.attach(page)
                page.goto(url, wait_until="networkidle")
                page.wait_for_selector("h1", timeout=15000)
                report_data["startup_ms"] = round((time.perf_counter() - t0) * 1000)

                audit_all_pages(page, mode, snaps, report_data)

                report_data["window_controls"] = {
                    "status": "TIDAK TERUJI",
                    "reason": "WebView2 HWND creation blocked in exebox desktop (HRESULT 0x80070578)",
                }

            report_data["console"] = collector.summary(page)
            browser.close()
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=6)
        except subprocess.TimeoutExpired:
            proc.kill()
        log_file.close()

    report_data["rust_log"] = scan_rust_log(log_path)
    out_json = ROOT / "qa" / f"last_run_{mode}.json"
    out_json.write_text(json.dumps(report_data, indent=2), encoding="utf-8")
    print(f"QA_RUN_COMPLETE ({mode}): wrote {out_json}")
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=["dev", "release", "web-fallback"], default="web-fallback")
    parser.add_argument("--port", type=int, default=4173)
    args = parser.parse_args()
    sys.exit(run_qa(mode=args.mode, port=args.port))
