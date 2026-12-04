import type { ReactNode } from "react";
import * as DropdownMenuPrimitive from "@radix-ui/react-dropdown-menu";
import { cn } from "@/lib/cn";

export interface DropdownMenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

export interface DropdownProps {
  trigger: ReactNode;
  items: Array<DropdownMenuItem | "separator">;
  align?: "start" | "center" | "end";
  sideOffset?: number;
}

export function Dropdown({ trigger, items, align = "end", sideOffset = 6 }: DropdownProps) {
  return (
    <DropdownMenuPrimitive.Root>
      <DropdownMenuPrimitive.Trigger asChild>{trigger}</DropdownMenuPrimitive.Trigger>
      <DropdownMenuPrimitive.Portal>
        <DropdownMenuPrimitive.Content
          align={align}
          sideOffset={sideOffset}
          className="z-50 min-w-[196px] rounded-[12px] border border-[var(--cp-border-strong)] bg-[var(--cp-bg-surface)] p-1.5 shadow-[var(--cp-shadow-md)]"
        >
          {items.map((item, idx) => {
            if (item === "separator") {
              return (
                <DropdownMenuPrimitive.Separator
                  key={`sep-${idx}`}
                  className="my-1 h-px bg-[var(--cp-border-subtle)]"
                />
              );
            }
            return (
              <DropdownMenuPrimitive.Item
                key={item.id}
                disabled={item.disabled}
                onSelect={item.onSelect}
                className={cn(
                  "flex h-9 select-none items-center justify-between gap-3 rounded-[8px] px-2.5 text-[13px] font-medium outline-none cursor-pointer transition-colors duration-100",
                  item.danger
                    ? "text-[var(--cp-danger-fg)] data-[highlighted]:bg-[var(--cp-danger-bg)]"
                    : "text-[var(--cp-text-primary)] data-[highlighted]:bg-[var(--cp-bg-elevated)]",
                  "data-[disabled]:opacity-40 data-[disabled]:pointer-events-none",
                )}
              >
                <span className="inline-flex items-center gap-2.5">
                  {item.icon && (
                    <span className="inline-flex shrink-0 text-[var(--cp-text-muted)]">
                      {item.icon}
                    </span>
                  )}
                  <span>{item.label}</span>
                </span>
                {item.shortcut && (
                  <span className="text-[11px] text-[var(--cp-text-muted)]">{item.shortcut}</span>
                )}
              </DropdownMenuPrimitive.Item>
            );
          })}
        </DropdownMenuPrimitive.Content>
      </DropdownMenuPrimitive.Portal>
    </DropdownMenuPrimitive.Root>
  );
}
