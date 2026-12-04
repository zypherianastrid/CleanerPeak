import { forwardRef, type ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { motion, type HTMLMotionProps } from "motion/react";
import { cn } from "@/lib/cn";
import { MOTION_SPRING } from "@/lib/motion";

const iconButtonVariants = cva(
  "inline-flex items-center justify-center shrink-0 select-none cursor-pointer transition-colors duration-150 disabled:opacity-50 disabled:pointer-events-none",
  {
    variants: {
      variant: {
        ghost:
          "bg-transparent text-[var(--cp-text-muted)] hover:bg-[var(--cp-bg-elevated)] hover:text-[var(--cp-text-primary)]",
        secondary:
          "bg-[var(--cp-bg-surface)] text-[var(--cp-text-primary)] border border-[var(--cp-border-strong)] hover:bg-[var(--cp-bg-elevated)]",
        accent:
          "bg-[var(--cp-accent-tint)] text-[var(--cp-accent)] hover:bg-[var(--cp-accent)] hover:text-[var(--cp-accent-fg)]",
        windowControl:
          "w-9 h-7 rounded-[8px] bg-transparent text-[var(--cp-text-muted)] hover:bg-[var(--cp-bg-elevated)] hover:text-[var(--cp-text-primary)]",
        windowClose:
          "w-9 h-7 rounded-[8px] bg-transparent text-[var(--cp-text-muted)] hover:bg-[var(--cp-danger-bg)] hover:text-[var(--cp-danger-fg)]",
      },
      size: {
        sm: "h-8 w-8 rounded-[8px]",
        md: "h-9 w-9 rounded-[10px]",
        lg: "h-10 w-10 rounded-[12px]",
        auto: "",
      },
    },
    defaultVariants: {
      variant: "ghost",
      size: "md",
    },
  },
);

export interface IconButtonProps
  extends Omit<HTMLMotionProps<"button">, "children">, VariantProps<typeof iconButtonVariants> {
  "aria-label": string;
  children: ReactNode;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ className, variant, size, disabled, children, type = "button", ...props }, ref) => {
    const resolvedSize = variant === "windowControl" || variant === "windowClose" ? "auto" : size;

    return (
      <motion.button
        ref={ref}
        type={type}
        disabled={disabled}
        whileTap={disabled ? undefined : { scale: 0.94 }}
        transition={MOTION_SPRING.snappy}
        className={cn(iconButtonVariants({ variant, size: resolvedSize }), className)}
        {...props}
      >
        {children}
      </motion.button>
    );
  },
);

IconButton.displayName = "IconButton";
