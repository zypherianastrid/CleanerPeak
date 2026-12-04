import { forwardRef, type ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { motion, type HTMLMotionProps } from "motion/react";
import { cn } from "@/lib/cn";
import { MOTION_SPRING } from "@/lib/motion";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 font-semibold select-none cursor-pointer transition-[background-color,border-color,color,box-shadow,opacity] duration-150 disabled:opacity-50 disabled:pointer-events-none",
  {
    variants: {
      variant: {
        primary:
          "bg-[var(--cp-accent)] text-[var(--cp-accent-fg)] hover:bg-[var(--cp-accent-hover)] hover:shadow-[var(--cp-shadow-accent)]",
        secondary:
          "bg-[var(--cp-bg-surface)] text-[var(--cp-text-primary)] border border-[var(--cp-border-strong)] hover:bg-[var(--cp-bg-elevated)]",
        ghost:
          "bg-transparent text-[var(--cp-text-muted)] hover:bg-[var(--cp-bg-elevated)] hover:text-[var(--cp-text-primary)]",
        danger: "bg-[var(--cp-danger-solid)] text-[var(--cp-danger-solid-fg)] hover:opacity-90",
      },
      size: {
        xs: "h-[30px] px-3.5 text-xs rounded-[10px]",
        sm: "h-[36px] px-4 text-[13px] rounded-[10px]",
        md: "h-[44px] px-[22px] text-sm rounded-[12px]",
        lg: "h-[48px] px-6 text-[15px] rounded-[12px]",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

export interface ButtonProps
  extends Omit<HTMLMotionProps<"button">, "children">, VariantProps<typeof buttonVariants> {
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  children?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      loading = false,
      disabled,
      leftIcon,
      rightIcon,
      children,
      type = "button",
      ...props
    },
    ref,
  ) => {
    const isDisabled = Boolean(disabled || loading);

    return (
      <motion.button
        ref={ref}
        type={type}
        disabled={isDisabled}
        whileHover={isDisabled ? undefined : { y: variant === "primary" ? -1 : 0 }}
        whileTap={isDisabled ? undefined : { scale: 0.98 }}
        transition={MOTION_SPRING.snappy}
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          leftIcon && <span className="inline-flex shrink-0">{leftIcon}</span>
        )}
        {children}
        {!loading && rightIcon && <span className="inline-flex shrink-0">{rightIcon}</span>}
      </motion.button>
    );
  },
);

Button.displayName = "Button";
