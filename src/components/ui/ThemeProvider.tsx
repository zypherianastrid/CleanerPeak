import { useEffect, type ReactNode } from "react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { MotionConfig } from "motion/react";
import { useAppStore } from "@/stores/appStore";
import { Toaster } from "./Toast";

export interface ThemeProviderProps {
  children: ReactNode;
}

export function ThemeProvider({ children }: ThemeProviderProps) {
  const theme = useAppStore((state) => state.theme);
  const reduceMotion = useAppStore((state) => state.reduceMotion);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.reduceMotion = reduceMotion ? "true" : "false";

    const applyColorScheme = () => {
      if (theme === "dark" || theme === "light") {
        root.style.colorScheme = theme;
      } else {
        const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
        root.style.colorScheme = prefersDark ? "dark" : "light";
      }
    };

    applyColorScheme();

    const mql = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (useAppStore.getState().theme === "system") {
        applyColorScheme();
      }
    };
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [theme, reduceMotion]);

  return (
    <MotionConfig reducedMotion={reduceMotion ? "always" : "user"}>
      <TooltipPrimitive.Provider delayDuration={250}>
        {children}
        <Toaster />
      </TooltipPrimitive.Provider>
    </MotionConfig>
  );
}
