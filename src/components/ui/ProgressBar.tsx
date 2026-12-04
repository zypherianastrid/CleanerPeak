import * as ProgressPrimitive from "@radix-ui/react-progress";
import { cn } from "@/lib/cn";

export interface ProgressBarProps {
  value?: number;
  max?: number;
  indeterminate?: boolean;
  tone?: "accent" | "warning" | "danger";
  size?: "sm" | "md";
  "aria-label"?: string;
  className?: string;
}

const TONE_MAP = {
  accent: "bg-[var(--cp-accent)]",
  warning: "bg-[var(--cp-warning-fg)]",
  danger: "bg-[var(--cp-danger-fg)]",
} as const;

export function ProgressBar({
  value = 0,
  max = 100,
  indeterminate = false,
  tone = "accent",
  size = "sm",
  "aria-label": ariaLabel = "Progress",
  className,
}: ProgressBarProps) {
  const clamped = Math.min(100, Math.max(0, max > 0 ? (value / max) * 100 : 0));

  return (
    <ProgressPrimitive.Root
      value={indeterminate ? null : clamped}
      max={100}
      aria-label={ariaLabel}
      className={cn(
        "relative w-full overflow-hidden rounded-full bg-[var(--cp-border-subtle)]",
        size === "sm" ? "h-1.5" : "h-2.5",
        className,
      )}
    >
      <ProgressPrimitive.Indicator
        className={cn(
          "h-full rounded-full transition-[width] duration-300 ease-out",
          TONE_MAP[tone],
          indeterminate && "cp-indeterminate-bar w-2/5",
        )}
        style={indeterminate ? undefined : { width: `${clamped}%` }}
      />
    </ProgressPrimitive.Root>
  );
}
