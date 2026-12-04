import type { HTMLAttributes, ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-[3px] text-xs font-semibold leading-normal whitespace-nowrap transition-colors duration-150",
  {
    variants: {
      variant: {
        accent: "bg-[var(--cp-accent-tint)] text-[var(--cp-accent)]",
        success: "bg-[var(--cp-accent-tint)] text-[var(--cp-accent)]",
        warning: "bg-[var(--cp-warning-bg)] text-[var(--cp-warning-fg)]",
        danger: "bg-[var(--cp-danger-bg)] text-[var(--cp-danger-fg)]",
        neutral: "bg-[var(--cp-bg-elevated)] text-[var(--cp-text-muted)]",
        surface: "bg-[var(--cp-bg-elevated)] text-[var(--cp-text-primary)]",
      },
    },
    defaultVariants: {
      variant: "accent",
    },
  },
);

export interface BadgeProps
  extends HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {
  icon?: ReactNode;
  children: ReactNode;
}

export function Badge({ variant, icon, className, children, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props}>
      {icon && <span className="inline-flex shrink-0">{icon}</span>}
      {children}
    </span>
  );
}
