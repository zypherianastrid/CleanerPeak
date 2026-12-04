import { useId, type ReactNode } from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { motion } from "motion/react";
import { cn } from "@/lib/cn";
import { MOTION_SPRING } from "@/lib/motion";

export interface TabItem {
  value: string;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
}

export interface TabsProps {
  value: string;
  onValueChange: (value: string) => void;
  items: TabItem[];
  variant?: "segmented" | "underline";
  children?: ReactNode;
  className?: string;
  listClassName?: string;
}

export function Tabs({
  value,
  onValueChange,
  items,
  variant = "segmented",
  children,
  className,
  listClassName,
}: TabsProps) {
  const indicatorId = useId();

  return (
    <TabsPrimitive.Root
      value={value}
      onValueChange={onValueChange}
      className={cn("flex flex-col gap-4", className)}
    >
      <TabsPrimitive.List
        className={cn(
          variant === "segmented"
            ? "inline-flex w-fit items-center gap-0.5 rounded-[12px] border border-[var(--cp-border-strong)] bg-[var(--cp-bg-canvas)] p-[3px]"
            : "inline-flex items-center gap-1 border-b border-[var(--cp-border-subtle)]",
          listClassName,
        )}
      >
        {items.map((item) => {
          const isActive = item.value === value;
          return (
            <TabsPrimitive.Trigger
              key={item.value}
              value={item.value}
              disabled={item.disabled}
              className={cn(
                "relative inline-flex items-center justify-center gap-2 select-none cursor-pointer transition-colors duration-150",
                "disabled:opacity-40 disabled:pointer-events-none",
                variant === "segmented"
                  ? "h-[34px] rounded-[9px] px-3.5 text-[13px] font-medium"
                  : "h-10 px-3.5 text-sm font-medium",
                isActive
                  ? "text-[var(--cp-accent)]"
                  : "text-[var(--cp-text-muted)] hover:text-[var(--cp-text-primary)]",
              )}
            >
              {isActive && variant === "segmented" && (
                <motion.span
                  layoutId={`tabs-pill-${indicatorId}`}
                  transition={MOTION_SPRING.snappy}
                  className="absolute inset-0 rounded-[9px] bg-[var(--cp-accent-tint)]"
                />
              )}
              {isActive && variant === "underline" && (
                <motion.span
                  layoutId={`tabs-line-${indicatorId}`}
                  transition={MOTION_SPRING.snappy}
                  className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-[var(--cp-accent)]"
                />
              )}
              {item.icon && <span className="relative z-10 inline-flex">{item.icon}</span>}
              <span className="relative z-10">{item.label}</span>
            </TabsPrimitive.Trigger>
          );
        })}
      </TabsPrimitive.List>
      {children}
    </TabsPrimitive.Root>
  );
}

export interface TabPanelProps {
  value: string;
  children: ReactNode;
  className?: string;
}

export function TabPanel({ value, children, className }: TabPanelProps) {
  return (
    <TabsPrimitive.Content value={value} className={cn("outline-none", className)}>
      {children}
    </TabsPrimitive.Content>
  );
}
