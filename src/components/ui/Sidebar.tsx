import type { ReactNode } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { motion } from "motion/react";
import { cn } from "@/lib/cn";
import { MOTION_SPRING } from "@/lib/motion";
import { IconButton } from "./IconButton";
import { Logo } from "./Logo";
import { Tooltip } from "./Tooltip";

export interface SidebarNavItem {
  id: string;
  label: string;
  path: string;
  icon: ReactNode;
  pinnedBottom?: boolean;
}

export interface SidebarProps {
  items: SidebarNavItem[];
  activePath: string;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onNavigate: (path: string) => void;
  collapseLabel?: string;
  expandLabel?: string;
  className?: string;
}

export function Sidebar({
  items,
  activePath,
  collapsed,
  onToggleCollapse,
  onNavigate,
  collapseLabel = "Collapse sidebar",
  expandLabel = "Expand sidebar",
  className,
}: SidebarProps) {
  const topItems = items.filter((item) => !item.pinnedBottom);
  const bottomItems = items.filter((item) => item.pinnedBottom);

  const renderItem = (item: SidebarNavItem) => {
    const isActive = activePath === item.path;

    const button = (
      <button
        key={item.id}
        type="button"
        onClick={() => onNavigate(item.path)}
        aria-current={isActive ? "page" : undefined}
        aria-label={collapsed ? item.label : undefined}
        className={cn(
          "relative flex h-10 w-full shrink-0 items-center gap-3 rounded-[10px] px-3 text-left text-sm font-medium cursor-pointer select-none transition-colors duration-150",
          collapsed && "justify-center px-0",
          isActive
            ? "text-[var(--cp-accent)]"
            : "text-[var(--cp-text-muted)] hover:bg-[var(--cp-bg-surface)] hover:text-[var(--cp-text-primary)]",
        )}
      >
        {isActive && (
          <motion.span
            layoutId="cp-sidebar-active-pill"
            transition={MOTION_SPRING.snappy}
            className="absolute inset-0 rounded-[10px] bg-[var(--cp-accent-tint)]"
          />
        )}
        <span className="relative z-10 inline-flex shrink-0">{item.icon}</span>
        {!collapsed && <span className="relative z-10 truncate">{item.label}</span>}
      </button>
    );

    if (collapsed) {
      return (
        <Tooltip key={item.id} content={item.label} side="right">
          {button}
        </Tooltip>
      );
    }

    return button;
  };

  return (
    <motion.aside
      initial={false}
      animate={{ width: collapsed ? 68 : 224 }}
      transition={MOTION_SPRING.gentle}
      className={cn(
        "flex h-full shrink-0 flex-col border-r border-[var(--cp-border-subtle)] px-3 py-4 overflow-hidden",
        className,
      )}
    >
      <div
        className={cn(
          "flex items-center pb-[18px]",
          collapsed ? "justify-center px-0" : "justify-between px-2.5",
        )}
      >
        {!collapsed && <Logo size={28} showWordmark />}
        <Tooltip content={collapsed ? expandLabel : collapseLabel} side="right">
          <IconButton
            size="sm"
            variant="ghost"
            aria-label={collapsed ? expandLabel : collapseLabel}
            onClick={onToggleCollapse}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            )}
          </IconButton>
        </Tooltip>
      </div>

      <nav aria-label="Primary" className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
        {topItems.map(renderItem)}
        <div className="flex-1" />
        {bottomItems.map(renderItem)}
      </nav>
    </motion.aside>
  );
}
