import { cn } from "@/lib/cn";

export interface LogoProps {
  size?: number;
  showWordmark?: boolean;
  className?: string;
}

export function Logo({ size = 28, showWordmark = true, className }: LogoProps) {
  return (
    <div className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <svg
        viewBox="0 0 48 48"
        width={size}
        height={size}
        role="img"
        aria-label="CleanerPeak logo"
        className="shrink-0"
      >
        <rect width="48" height="48" rx="13" fill="#2DD4A7" />
        <path
          d="M8 36L20.5 12.5 26.5 23 30.5 17 40 36z"
          fill="#04201A"
          stroke="#04201A"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <path
          d="M35 6.5l1.4 3.6 3.6 1.4-3.6 1.4L35 16.5l-1.4-3.6L30 11.5l3.6-1.4z"
          fill="#04201A"
        />
      </svg>
      {showWordmark && (
        <span className="text-base font-bold tracking-[-0.02em] text-[var(--cp-text-primary)]">
          Cleaner<span className="text-[var(--cp-accent)]">Peak</span>
        </span>
      )}
    </div>
  );
}
