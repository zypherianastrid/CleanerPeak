import type { ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "@/lib/cn";
import { FADE_VARIANTS, MOTION_SPRING } from "@/lib/motion";

export interface DrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  side?: "right" | "left";
  widthClass?: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function Drawer({
  open,
  onOpenChange,
  title,
  description,
  side = "right",
  widthClass = "w-[400px] max-w-[92vw]",
  children,
  footer,
}: DrawerProps) {
  const offset = side === "right" ? "100%" : "-100%";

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
                className="fixed inset-0 z-50 bg-[var(--cp-bg-overlay)] backdrop-blur-[3px] cp-overlay-contain"
              />
            </DialogPrimitive.Overlay>

            <DialogPrimitive.Content asChild forceMount>
              <motion.div
                initial={{ x: offset }}
                animate={{ x: 0 }}
                exit={{ x: offset }}
                transition={MOTION_SPRING.drawer}
                className={cn(
                  "fixed top-0 bottom-0 z-50 flex flex-col border-[var(--cp-border-subtle)] bg-[var(--cp-bg-surface)] shadow-[var(--cp-shadow-lg)] cp-overlay-contain",
                  side === "right" ? "right-0 border-l" : "left-0 border-r",
                  widthClass,
                )}
              >
                <div className="flex items-start justify-between gap-4 border-b border-[var(--cp-border-subtle)] px-6 py-5">
                  <div className="flex flex-col gap-1">
                    <DialogPrimitive.Title className="text-base font-semibold text-[var(--cp-text-primary)]">
                      {title}
                    </DialogPrimitive.Title>
                    {description && (
                      <DialogPrimitive.Description className="text-[13px] text-[var(--cp-text-muted)]">
                        {description}
                      </DialogPrimitive.Description>
                    )}
                  </div>
                  <DialogPrimitive.Close
                    aria-label="Close drawer"
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-[var(--cp-text-muted)] hover:bg-[var(--cp-bg-elevated)] hover:text-[var(--cp-text-primary)] cursor-pointer transition-colors"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </DialogPrimitive.Close>
                </div>

                <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>

                {footer && (
                  <div className="flex items-center justify-end gap-3 border-t border-[var(--cp-border-subtle)] px-6 py-4">
                    {footer}
                  </div>
                )}
              </motion.div>
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        )}
      </AnimatePresence>
    </DialogPrimitive.Root>
  );
}
