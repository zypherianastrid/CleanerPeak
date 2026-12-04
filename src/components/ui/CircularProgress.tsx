import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/cn";
import { MOTION_DURATION, MOTION_EASING } from "@/lib/motion";
import { useAppStore } from "@/stores/appStore";
import { AnimatedCounter } from "./AnimatedCounter";

export interface CircularProgressProps {
  value: number;
  max?: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
  className?: string;
}

export function CircularProgress({
  value,
  max = 100,
  size = 200,
  strokeWidth = 12,
  label = "Health score",
  className,
}: CircularProgressProps) {
  const osReduced = useReducedMotion();
  const appReduced = useAppStore((state) => state.reduceMotion);
  const shouldReduce = Boolean(osReduced || appReduced);

  const clamped = Math.min(max, Math.max(0, value));
  const ratio = max > 0 ? clamped / max : 0;
  const center = size / 2;
  const radius = center - strokeWidth;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - ratio);

  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-label={label}
      className={cn("relative inline-flex items-center justify-center", className)}
      style={{ width: size, height: size }}
    >
      <svg
        viewBox={`0 0 ${size} ${size}`}
        width={size}
        height={size}
        aria-hidden="true"
        className="-rotate-90"
      >
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke="var(--cp-border-subtle)"
          strokeWidth={strokeWidth}
        />
        <motion.circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke="var(--cp-accent)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={
            shouldReduce ? { strokeDashoffset: dashOffset } : { strokeDashoffset: circumference }
          }
          animate={{ strokeDashoffset: dashOffset }}
          transition={
            shouldReduce
              ? { duration: 0 }
              : { duration: MOTION_DURATION.counter, ease: MOTION_EASING.standard }
          }
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-[56px] font-bold leading-none tracking-[-0.03em] text-[var(--cp-text-primary)]">
          <AnimatedCounter value={clamped} />
        </span>
        {label && <span className="mt-1.5 text-xs text-[var(--cp-text-muted)]">{label}</span>}
      </div>
    </div>
  );
}
