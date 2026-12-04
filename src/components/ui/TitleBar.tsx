import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { cn } from "@/lib/cn";
import { IconButton } from "./IconButton";

export interface TitleBarProps {
  title?: string;
  hintText?: string;
  minimizeLabel?: string;
  maximizeLabel?: string;
  restoreLabel?: string;
  closeLabel?: string;
  onOpenCommandPalette?: () => void;
  className?: string;
}

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function TitleBar({
  title = "CleanerPeak",
  hintText = "Ctrl+K to search",
  minimizeLabel = "Minimize",
  maximizeLabel = "Maximize",
  restoreLabel = "Restore",
  closeLabel = "Close",
  onOpenCommandPalette,
  className,
}: TitleBarProps) {
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    const win = getCurrentWindow();
    let unlisten: (() => void) | undefined;

    void win
      .isMaximized()
      .then(setIsMaximized)
      .catch(() => {});
    void win
      .onResized(async () => {
        try {
          setIsMaximized(await win.isMaximized());
        } catch {
          // ignore
        }
      })
      .then((fn) => {
        unlisten = fn;
      });

    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  const handleMinimize = () => {
    if (isTauriRuntime()) {
      void getCurrentWindow().minimize();
    }
  };

  const handleToggleMaximize = () => {
    if (isTauriRuntime()) {
      void getCurrentWindow().toggleMaximize();
    }
  };

  const handleClose = () => {
    if (isTauriRuntime()) {
      void getCurrentWindow().close();
    }
  };

  return (
    <header
      data-tauri-drag-region
      className={cn(
        "flex h-10 shrink-0 select-none items-center justify-between border-b border-[var(--cp-border-subtle)] pl-4 pr-2 text-xs text-[var(--cp-text-muted)]",
        className,
      )}
    >
      <div data-tauri-drag-region className="flex flex-1 items-center gap-2">
        <span data-tauri-drag-region className="font-semibold text-[var(--cp-text-primary)]">
          {title}
        </span>
        <span aria-hidden="true">·</span>
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="min-h-[26px] rounded-[6px] px-2.5 py-1 text-xs text-[var(--cp-text-muted)] hover:bg-[var(--cp-bg-elevated)] hover:text-[var(--cp-text-primary)] cursor-pointer transition-colors"
        >
          {hintText}
        </button>
      </div>

      <div className="flex items-center gap-0.5">
        <IconButton variant="windowControl" aria-label={minimizeLabel} onClick={handleMinimize}>
          <span aria-hidden="true">–</span>
        </IconButton>
        <IconButton
          variant="windowControl"
          aria-label={isMaximized ? restoreLabel : maximizeLabel}
          onClick={handleToggleMaximize}
        >
          <span aria-hidden="true">{isMaximized ? "❐" : "▢"}</span>
        </IconButton>
        <IconButton variant="windowClose" aria-label={closeLabel} onClick={handleClose}>
          <span aria-hidden="true">✕</span>
        </IconButton>
      </div>
    </header>
  );
}
