import { useEffect, type ReactNode } from "react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { MotionConfig } from "motion/react";
import { buildAccessibleAccentTokens } from "@/lib/accentColor";
import { useAppStore } from "@/stores/appStore";
import { Toaster } from "./Toast";

export interface ThemeProviderProps {
  children: ReactNode;
}

const ACCENT_CSS_KEYS = [
  "--cp-accent",
  "--cp-accent-hover",
  "--cp-accent-fg",
  "--cp-accent-tint",
  "--cp-accent-glow",
] as const;

export function ThemeProvider({ children }: ThemeProviderProps) {
  const theme = useAppStore((state) => state.theme);
  const accentMode = useAppStore((state) => state.accentMode);
  const customAccentHex = useAppStore((state) => state.customAccentHex);
  const systemAccent = useAppStore((state) => state.systemAccent);
  const syncSystemAccent = useAppStore((state) => state.syncSystemAccent);
  const reduceMotion = useAppStore((state) => state.reduceMotion);

  // Periodically sync Windows wallpaper/DWM color when Auto accent is active
  useEffect(() => {
    if (accentMode !== "auto") return;
    void syncSystemAccent();

    const onFocus = () => {
      void syncSystemAccent();
    };
    window.addEventListener("focus", onFocus);
    const interval = window.setInterval(() => {
      void syncSystemAccent();
    }, 30_000);

    return () => {
      window.removeEventListener("focus", onFocus);
      window.clearInterval(interval);
    };
  }, [accentMode, syncSystemAccent]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.reduceMotion = reduceMotion ? "true" : "false";

    const getResolvedTheme = (): "dark" | "light" => {
      if (theme === "dark" || theme === "light") return theme;
      return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    };

    const applyThemeAndAccent = () => {
      const resolved = getResolvedTheme();
      root.style.colorScheme = resolved;

      const shouldOverride =
        accentMode === "custom" || (accentMode === "auto" && systemAccent.source !== "default");

      if (!shouldOverride) {
        for (const key of ACCENT_CSS_KEYS) {
          root.style.removeProperty(key);
        }
        return;
      }

      const sourceHex = accentMode === "custom" ? customAccentHex : systemAccent.hex;
      const tokens = buildAccessibleAccentTokens(sourceHex, resolved);
      root.style.setProperty("--cp-accent", tokens.accent);
      root.style.setProperty("--cp-accent-hover", tokens.accentHover);
      root.style.setProperty("--cp-accent-fg", tokens.accentFg);
      root.style.setProperty("--cp-accent-tint", tokens.accentTint);
      root.style.setProperty("--cp-accent-glow", tokens.accentGlow);
    };

    applyThemeAndAccent();

    const mql = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (useAppStore.getState().theme === "system") {
        applyThemeAndAccent();
      }
    };
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [theme, accentMode, customAccentHex, systemAccent.hex, systemAccent.source, reduceMotion]);

  return (
    <MotionConfig reducedMotion={reduceMotion ? "always" : "user"}>
      <TooltipPrimitive.Provider delayDuration={250}>
        {children}
        <Toaster />
      </TooltipPrimitive.Provider>
    </MotionConfig>
  );
}
