from pathlib import Path
from playwright.sync_api import Page


class ScreenshotHelper:
    def __init__(self, mode: str = "dev") -> None:
        self.dir = Path(r"D:\CleanerPeak\qa\screenshots") / mode
        self.baseline_dir = Path(r"D:\CleanerPeak\qa\baseline")
        self.dir.mkdir(parents=True, exist_ok=True)
        self.baseline_dir.mkdir(parents=True, exist_ok=True)
        self.captured: list[Path] = []

    def snap(self, page: Page, name: str, save_baseline: bool = False) -> Path:
        out = self.dir / f"{name}.png"
        page.screenshot(path=str(out), full_page=False)
        self.captured.append(out)
        if save_baseline:
            base = self.baseline_dir / f"{name}.png"
            if not base.exists():
                base.write_bytes(out.read_bytes())
        return out
