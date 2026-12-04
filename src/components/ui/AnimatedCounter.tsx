import { useEffect, useState } from "react";
import { animate, useReducedMotion } from "motion/react";
import { MOTION_DURATION, MOTION_EASING } from "@/lib/motion";
import { cn } from "@/lib/cn";
import { useAppStore } from "@/stores/appStore";

export interface AnimatedCounterProps {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  duration?: number;
  className?: string;
}

export function AnimatedCounter({
  value,
  decimals = 0,
  prefix = "",
  suffix = "",
  duration = MOTION_DURATION.counter,
  className,
}: AnimatedCounterProps) {
  const osReduced = useReducedMotion();
  const appReduced = useAppStore((state) => state.reduceMotion);
  const shouldReduce = Boolean(osReduced || appReduced);
  const [displayValue, setDisplayValue] = useState<number>(value);

  useEffect(() => {
    if (shouldReduce) {
      setDisplayValue(value);
      return;
    }
    const controls = animate(displayValue, value, {
      duration,
      ease: MOTION_EASING.standard,
      onUpdate: (latest) => setDisplayValue(latest),
    });
    return () => controls.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, duration, shouldReduce]);

  const formatted =
    decimals > 0 ? displayValue.toFixed(decimals) : Math.round(displayValue).toLocaleString();

  return (
    <span className={cn("tabular-nums", className)}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}
