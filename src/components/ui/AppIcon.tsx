import { useState } from "react";
import { cn } from "@/lib/cn";

const AVATAR_COLORS = [
  "bg-[var(--cp-accent-tint)] text-[var(--cp-accent)]",
  "bg-[var(--cp-warning-bg)] text-[var(--cp-warning-fg)]",
  "bg-[var(--cp-danger-bg)] text-[var(--cp-danger-fg)]",
  "bg-[var(--cp-bg-elevated)] text-[var(--cp-text-primary)]",
];

function pickColorClass(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length] ?? AVATAR_COLORS[0]!;
}

export interface AppIconProps {
  name: string;
  dataUrl?: string;
  size?: "sm" | "md";
  className?: string;
}

export function AppIcon({ name, dataUrl, size = "sm", className }: AppIconProps) {
  const [failed, setFailed] = useState(false);
  const initial = (name.trim().charAt(0) || "A").toUpperCase();
  const boxSize = size === "md" ? "h-11 w-11 rounded-[12px]" : "h-9 w-9 rounded-[10px]";
  const imgSize = size === "md" ? "h-7 w-7" : "h-6 w-6";

  if (dataUrl && !failed) {
    return (
      <div
        className={cn(
          "flex shrink-0 items-center justify-center bg-[var(--cp-bg-elevated)]",
          boxSize,
          className,
        )}
      >
        <img
          src={dataUrl}
          alt={`${name} icon`}
          onError={() => setFailed(true)}
          className={cn("object-contain", imgSize)}
        />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center font-semibold text-sm select-none",
        boxSize,
        pickColorClass(name),
        className,
      )}
    >
      {initial}
    </div>
  );
}
