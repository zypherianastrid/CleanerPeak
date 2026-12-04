import type { ReactNode } from "react";
import { motion } from "motion/react";
import { cn } from "@/lib/cn";
import { SCALE_POP_VARIANTS } from "@/lib/motion";

export interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
  return (
    <motion.div
      variants={SCALE_POP_VARIANTS}
      initial="hidden"
      animate="visible"
      className={cn(
        "flex flex-col items-center justify-center rounded-[16px] border border-dashed border-[var(--cp-border-strong)] bg-[var(--cp-bg-surface)]/50 px-6 py-12 text-center",
        className,
      )}
    >
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-[12px] bg-[var(--cp-accent-tint)] text-[var(--cp-accent)]">
        {icon}
      </div>
      <h3 className="text-base font-semibold text-[var(--cp-text-primary)]">{title}</h3>
      <p className="mt-1.5 max-w-[340px] text-[13px] text-[var(--cp-text-muted)]">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </motion.div>
  );
}
