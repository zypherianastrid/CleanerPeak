from pathlib import Path
from playwright.sync_api import Page

AXE_PATH = Path(r"D:\CleanerPeak\node_modules\axe-core\axe.min.js")


def run_dom_audit(page: Page) -> dict:
    return page.evaluate(
        """() => {
        const ids = Array.from(document.querySelectorAll('[id]')).map((el) => el.id).filter(Boolean);
        const seen = new Set();
        const duplicateIds = [];
        for (const id of ids) {
            if (seen.has(id)) duplicateIds.push(id);
            seen.add(id);
        }

        const unlabeledInteractive = [];
        const tinyTargets = [];
        const interactive = document.querySelectorAll('button, a, input, select, textarea, [role="button"], [role="switch"], [role="tab"], [role="checkbox"]');
        for (const el of interactive) {
            const rect = el.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) continue;
            const style = window.getComputedStyle(el);
            if (style.visibility === 'hidden' || style.display === 'none') continue;

            const idVal = el.getAttribute('id');
            const linkedLabel = idVal ? document.querySelector(`label[for="${CSS.escape(idVal)}"]`) : null;
            const aria = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.getAttribute('title') || (linkedLabel ? (linkedLabel.innerText || linkedLabel.textContent || '').trim() : '');
            const txt = (el.innerText || el.textContent || '').trim();
            const isRadixHiddenInput = el.tagName === 'INPUT' && el.getAttribute('aria-hidden') === 'true';
            if (!isRadixHiddenInput && !aria && !txt) {
                unlabeledInteractive.push(el.outerHTML.slice(0, 120));
            }
            if (!isRadixHiddenInput && (rect.width < 20 || rect.height < 20)) {
                tinyTargets.push({ w: Math.round(rect.width), h: Math.round(rect.height), html: el.outerHTML.slice(0, 100) });
            }
        }

        const imgsWithoutAlt = Array.from(document.querySelectorAll('img')).filter((img) => !img.hasAttribute('alt')).length;
        const horizontalOverflow = document.documentElement.scrollWidth > window.innerWidth + 2;

        return {
            duplicateIds,
            unlabeledInteractive,
            tinyTargets,
            imgsWithoutAlt,
            horizontalOverflow,
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
        };
    }"""
    )


def run_axe_audit(page: Page) -> dict:
    if not AXE_PATH.exists():
        raise FileNotFoundError(f"axe-core bundle not found at {AXE_PATH}")
    axe_src = AXE_PATH.read_text(encoding="utf-8")
    has_axe = page.evaluate("() => typeof window.axe !== 'undefined'")
    if not has_axe:
        page.evaluate(axe_src)

    result = page.evaluate(
        """async () => {
        const res = await window.axe.run(document, {
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
            rules: { 'color-contrast': { enabled: true } }
        });
        return {
            violations: res.violations.map((v) => ({
                id: v.id,
                impact: v.impact,
                description: v.description,
                nodes: v.nodes.slice(0, 3).map((n) => ({ target: n.target, failureSummary: n.failureSummary }))
            }))
        };
    }"""
    )
    serious_or_critical = [
        v for v in result["violations"] if v.get("impact") in ("serious", "critical")
    ]
    return {
        "all_violations": result["violations"],
        "serious_or_critical": serious_or_critical,
    }
