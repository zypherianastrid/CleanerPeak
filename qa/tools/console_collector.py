from dataclasses import dataclass, field
from playwright.sync_api import Page

SUSPICIOUS_TOKENS = (
    "content security policy",
    "csp",
    "not allowed",
    "permission denied",
    "capability",
    "unhandled",
)


@dataclass
class ConsoleCollector:
    errors: list[str] = field(default_factory=list)
    security_warnings: list[str] = field(default_factory=list)
    page_errors: list[str] = field(default_factory=list)

    def attach(self, page: Page) -> None:
        def on_console(msg):
            text = msg.text or ""
            lower = text.lower()
            if msg.type == "error":
                self.errors.append(text)
            elif any(tok in lower for tok in SUSPICIOUS_TOKENS):
                self.security_warnings.append(f"[{msg.type}] {text}")

        page.on("console", on_console)
        page.on("pageerror", lambda err: self.page_errors.append(str(err)))
        page.add_init_script(
            """
            window.__cpUnhandledRejections = [];
            window.addEventListener('unhandledrejection', (ev) => {
                window.__cpUnhandledRejections.push(String(ev.reason));
            });
            """
        )

    def collect_rejections(self, page: Page) -> list[str]:
        try:
            items = page.evaluate("() => window.__cpUnhandledRejections || []")
            return list(items)
        except Exception:
            return []

    def summary(self, page: Page) -> dict:
        rejections = self.collect_rejections(page)
        return {
            "console_errors": self.errors,
            "security_warnings": self.security_warnings,
            "page_errors": self.page_errors,
            "unhandled_rejections": rejections,
            "total_issues": len(self.errors)
            + len(self.security_warnings)
            + len(self.page_errors)
            + len(rejections),
        }
