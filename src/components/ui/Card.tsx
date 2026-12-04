import { forwardRef, type ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { motion, type HTMLMotionProps } from "motion/react";
import { cn } from "@/lib/cn";
import { MOTION_TRANSITION, STAGGER_ITEM_VARIANTS } from "@/lib/motion";

const cardVariants = cva(
  "rounded-[16px] border border-[var(--cp-border-subtle)] bg-[var(--cp-bg-surface)] transition-colors duration-150",
  {
    variants: {
      padding: {
        none: "p-0",
        sm: "p-4",
        md: "p-5",
        lg: "p-6",
      },
      interactive: {
        true: "cursor-pointer hover:border-[var(--cp-border-strong)] hover:bg-[var(--cp-bg-elevated)]/40",
        false: "",
      },
    },
    defaultVariants: {
      padding: "md",
      interactive: false,
    },
  },
);

export interface CardProps
  extends Omit<HTMLMotionProps<"div">, "children">, VariantProps<typeof cardVariants> {
  animateEntry?: boolean;
  children?: ReactNode;
}

export const Card = forwardRef<HTMLDivElement, CardProps>(
  ({ className, padding, interactive, animateEntry = false, children, ...props }, ref) => {
    return (
      <motion.div
        ref={ref}
        variants={animateEntry ? STAGGER_ITEM_VARIANTS : undefined}
        initial={animateEntry ? "hidden" : false}
        animate={animateEntry ? "visible" : undefined}
        transition={MOTION_TRANSITION.normal}
        whileHover={interactive ? { y: -1 } : undefined}
        className={cn(cardVariants({ padding, interactive }), className)}
        {...props}
      >
        {children}
      </motion.div>
    );
  },
);

Card.displayName = "Card";
