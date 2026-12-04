import time
import urllib.request
from playwright.sync_api import Browser, Page, Playwright


def wait_cdp_ready(port: int = 9222, timeout: float = 35.0) -> None:
    url = f"http://127.0.0.1:{port}/json/version"
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=2) as resp:
                if resp.status == 200:
                    return
        except Exception:
            time.sleep(0.35)
    raise RuntimeError(f"WebView2 CDP endpoint not ready on {url} after {timeout}s")


def connect_tauri_cdp(playwright: Playwright, port: int = 9222) -> tuple[Browser, Page]:
    wait_cdp_ready(port=port)
    browser = playwright.chromium.connect_over_cdp(f"http://127.0.0.1:{port}")
    deadline = time.time() + 15.0
    page = None
    while time.time() < deadline:
        for ctx in browser.contexts:
            for p in ctx.pages:
                if "localhost" in p.url or "tauri.localhost" in p.url or p.url:
                    page = p
                    break
            if page is not None:
                break
        if page is not None:
            break
        time.sleep(0.25)

    if page is None:
        raise RuntimeError("Connected to CDP, but no WebView2 page found")

    page.wait_for_load_state("domcontentloaded")
    has_tauri = page.evaluate(
        "() => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window"
    )
    if not has_tauri:
        raise RuntimeError(
            "FATAL: window.__TAURI_INTERNALS__ missing! Target is NOT a genuine Tauri desktop window."
        )
    return browser, page
