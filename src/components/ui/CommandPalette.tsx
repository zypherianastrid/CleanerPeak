import type { ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Command } from "cmdk";
import { Search } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "@/lib/cn";
import { FADE_VARIANTS, SCALE_POP_VARIANTS } from "@/lib/motion";

export interface CommandItemEntry {
  id: string;
  label: string;
  group: string;
  icon?: ReactNode;
  shortcut?: string;
  keywords?: string[];
  onSelect: () => void;
}

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  placeholder?: string;
  emptyText?: string;
  items: CommandItemEntry[];
}

export function CommandPalette({
  open,
  onOpenChange,
  placeholder = "Search...",
  emptyText = "No results found.",
  items,
}: CommandPaletteProps) {
  const groups = Array.from(new Set(items.map((item) => item.group)));

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open && (
          <DialogPrimitive.Portal forceMount>
            <DialogPrimitive.Overlay asChild forceMount>
              <motion.div
                variants={FADE_VARIANTS}
                initial="hidden"
                animate="visible"
                exit="exit"
                className="fixed inset-0 z-50 bg-[var(--cp-bg-overlay)] backdrop-blur-[4px] cp-overlay-contain"
              />
            </DialogPrimitive.Overlay>

            <DialogPrimitive.Content asChild forceMount>
              <div className="fixed inset-0 z-50 flex items-start justify-center pt-[14vh] px-4 pointer-events-none">
                <motion.div
                  variants={SCALE_POP_VARIANTS}
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                  className="pointer-events-auto w-full max-w-[540px] overflow-hidden rounded-[16px] border border-[var(--cp-border-strong)] bg-[var(--cp-bg-surface)] shadow-[var(--cp-shadow-lg)]"
                >
                  <DialogPrimitive.Title className="sr-only">Command Palette</DialogPrimitive.Title>
                  <DialogPrimitive.Description className="sr-only">
                    Search CleanerPeak pages and quick actions
                  </DialogPrimitive.Description>

                  <Command label="Command Menu" className="flex flex-col">
                    <div className="flex items-center gap-3 border-b border-[var(--cp-border-subtle)] px-4">
                      <Search
                        className="h-4 w-4 shrink-0 text-[var(--cp-text-muted)]"
                        aria-hidden="true"
                      />
                      <Command.Input
                        autoFocus
                        placeholder={placeholder}
                        className="h-12 w-full bg-transparent text-sm text-[var(--cp-text-primary)] placeholder:text-[var(--cp-text-muted)] focus:outline-none"
                      />
                    </div>

                    <Command.List className="max-h-[340px] overflow-y-auto p-2">
                      <Command.Empty className="py-8 text-center text-[13px] text-[var(--cp-text-muted)]">
                        {emptyText}
                      </Command.Empty>

                      {groups.map((group) => (
                        <Command.Group
                          key={group}
                          heading={group}
                          className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-[var(--cp-text-muted)]"
                        >
                          {items
                            .filter((item) => item.group === group)
                            .map((item) => (
                              <Command.Item
                                key={item.id}
                                value={`${item.label} ${(item.keywords ?? []).join(" ")}`}
                                onSelect={() => {
                                  item.onSelect();
                                  onOpenChange(false);
                                }}
                                className={cn(
                                  "flex h-10 cursor-pointer select-none items-center justify-between gap-3 rounded-[10px] px-3 text-sm font-medium text-[var(--cp-text-primary)] outline-none transition-colors",
                                  "data-[selected=true]:bg-[var(--cp-accent-tint)] data-[selected=true]:text-[var(--cp-accent)]",
                                )}
                              >
                                <span className="inline-flex items-center gap-3">
                                  {item.icon && (
                                    <span className="inline-flex shrink-0">{item.icon}</span>
                                  )}
                                  <span>{item.label}</span>
                                </span>
                                {item.shortcut && (
                                  <span className="rounded-[6px] border border-[var(--cp-border-strong)] bg-[var(--cp-bg-canvas)] px-1.5 py-0.5 text-[11px] text-[var(--cp-text-muted)]">
                                    {item.shortcut}
                                  </span>
                                )}
                              </Command.Item>
                            ))}
                        </Command.Group>
                      ))}
                    </Command.List>
                  </Command>
                </motion.div>
              </div>
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        )}
      </AnimatePresence>
    </DialogPrimitive.Root>
  );
}
