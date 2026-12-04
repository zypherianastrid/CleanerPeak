import type { ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "@/lib/cn";
import { FADE_VARIANTS, SCALE_POP_VARIANTS } from "@/lib/motion";

export interface ModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  maxWidthClass?: string;
}

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  maxWidthClass = "max-w-[480px]",
}: ModalProps) {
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
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
                <motion.div
                  variants={SCALE_POP_VARIANTS}
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                  className={cn(
                    "pointer-events-auto w-full rounded-[16px] border border-[var(--cp-border-strong)] bg-[var(--cp-bg-surface)] p-6 shadow-[var(--cp-shadow-lg)] cp-overlay-contain",
                    maxWidthClass,
                  )}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex flex-col gap-1">
                      <DialogPrimitive.Title className="text-lg font-semibold text-[var(--cp-text-primary)]">
                        {title}
                      </DialogPrimitive.Title>
                      {description && (
                        <DialogPrimitive.Description className="text-[13px] text-[var(--cp-text-muted)]">
                          {description}
                        </DialogPrimitive.Description>
                      )}
                    </div>
                    <DialogPrimitive.Close
                      aria-label="Close modal"
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-[var(--cp-text-muted)] hover:bg-[var(--cp-bg-elevated)] hover:text-[var(--cp-text-primary)] cursor-pointer transition-colors"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </DialogPrimitive.Close>
                  </div>

                  <div className="mt-4">{children}</div>

                  {footer && (
                    <div className="mt-6 flex items-center justify-end gap-3">{footer}</div>
                  )}
                </motion.div>
              </div>
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        )}
      </AnimatePresence>
    </DialogPrimitive.Root>
  );
}
