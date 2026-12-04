import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";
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
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const listClasses = cn(
    variant === "segmented"
      ? "inline-flex w-fit items-center gap-0.5 rounded-[12px] border border-[var(--cp-border-strong)] bg-[var(--cp-bg-canvas)] p-[3px]"
      : "inline-flex items-center gap-1 border-b border-[var(--cp-border-subtle)]",
    listClassName,
  );

  const renderTabInner = (item: TabItem, isActive: boolean) => (
    <>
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
    </>
  );

  const tabClass = (isActive: boolean) =>
    cn(
      "relative inline-flex items-center justify-center gap-2 select-none cursor-pointer transition-colors duration-150",
      "disabled:opacity-40 disabled:pointer-events-none",
      variant === "segmented"
        ? "h-[34px] rounded-[9px] px-3.5 text-[13px] font-medium"
        : "h-10 px-3.5 text-sm font-medium",
      isActive
        ? "text-[var(--cp-accent)]"
        : "text-[var(--cp-text-muted)] hover:text-[var(--cp-text-primary)]",
    );

  // When callers manage tab bodies externally without <TabPanel>, emit standard
  // WAI-ARIA tabs without dangling aria-controls pointing to missing panel IDs.
  if (!children) {
    const enabledIndices = items
      .map((item, idx) => (item.disabled ? -1 : idx))
      .filter((idx) => idx !== -1);

    const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
      if (enabledIndices.length === 0) return;
      const pos = enabledIndices.indexOf(idx);
      let nextPos: number | null = null;
      if (e.key === "ArrowRight") {
        nextPos = (pos + 1) % enabledIndices.length;
      } else if (e.key === "ArrowLeft") {
        nextPos = (pos - 1 + enabledIndices.length) % enabledIndices.length;
      } else if (e.key === "Home") {
        nextPos = 0;
      } else if (e.key === "End") {
        nextPos = enabledIndices.length - 1;
      }
      if (nextPos === null) return;
      e.preventDefault();
      const targetIdx = enabledIndices[nextPos];
      if (targetIdx === undefined) return;
      const targetItem = items[targetIdx];
      if (targetItem) {
        onValueChange(targetItem.value);
        buttonRefs.current[targetIdx]?.focus();
      }
    };

    return (
      <div className={cn("flex flex-col gap-4", className)}>
        <div role="tablist" aria-orientation="horizontal" className={listClasses}>
          {items.map((item, idx) => {
            const isActive = item.value === value;
            return (
              <button
                key={item.value}
                ref={(el) => {
                  buttonRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                aria-selected={isActive}
                tabIndex={isActive ? 0 : -1}
                disabled={item.disabled}
                onClick={() => onValueChange(item.value)}
                onKeyDown={(e) => handleKeyDown(e, idx)}
                className={tabClass(isActive)}
              >
                {renderTabInner(item, isActive)}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <TabsPrimitive.Root
      value={value}
      onValueChange={onValueChange}
      className={cn("flex flex-col gap-4", className)}
    >
      <TabsPrimitive.List className={listClasses}>
        {items.map((item) => {
          const isActive = item.value === value;
          return (
            <TabsPrimitive.Trigger
              key={item.value}
              value={item.value}
              disabled={item.disabled}
              className={tabClass(isActive)}
            >
              {renderTabInner(item, isActive)}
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
