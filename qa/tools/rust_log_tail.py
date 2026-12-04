from pathlib import Path

RUST_ERROR_MARKERS = ("panicked at", "panic!", "RUST_BACKTRACE", "Access is denied")


def scan_rust_log(log_path: Path) -> dict:
    if not log_path.exists():
        return {"exists": False, "panics": [], "errors": []}
    lines = log_path.read_text(encoding="utf-8", errors="replace").splitlines()
    panics = [ln for ln in lines if any(m in ln for m in RUST_ERROR_MARKERS)]
    errors = [ln for ln in lines if " ERROR " in ln]
    return {"exists": True, "line_count": len(lines), "panics": panics, "errors": errors}
