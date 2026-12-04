import type { HTMLAttributes, ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";

const textVariants = cva("", {
  variants: {
    variant: {
      h1: "text-[26px] font-bold leading-tight tracking-[-0.02em] text-[var(--cp-text-primary)]",
      h2: "text-lg font-semibold leading-snug tracking-[-0.01em] text-[var(--cp-text-primary)]",
      h3: "text-[15px] font-semibold leading-snug text-[var(--cp-text-primary)]",
      body: "text-sm font-normal text-[var(--cp-text-primary)]",
      label: "text-sm font-medium text-[var(--cp-text-primary)]",
      muted: "text-[13px] font-normal text-[var(--cp-text-muted)]",
      caption: "text-xs font-medium text-[var(--cp-text-muted)]",
      accent: "text-sm font-semibold text-[var(--cp-accent)]",
      mono: "font-mono text-[13px] text-[var(--cp-text-muted)]",
      stat: "text-2xl font-bold tracking-[-0.02em] text-[var(--cp-text-primary)] tabular-nums",
      statLg: "text-4xl font-bold tracking-[-0.03em] text-[var(--cp-text-primary)] tabular-nums",
      score:
        "text-[56px] font-bold leading-none tracking-[-0.03em] text-[var(--cp-text-primary)] tabular-nums",
    },
  },
  defaultVariants: {
    variant: "body",
  },
});

export interface TextProps extends HTMLAttributes<HTMLElement>, VariantProps<typeof textVariants> {
  as?: "span" | "p" | "h1" | "h2" | "h3" | "h4" | "div" | "label";
  htmlFor?: string;
  children?: ReactNode;
}

export function Text({ as = "span", variant, className, children, ...props }: TextProps) {
  const Component = as;
  return (
    <Component className={cn(textVariants({ variant }), className)} {...props}>
      {children}
    </Component>
  );
}
