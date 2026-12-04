import type { ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "@/lib/cn";
import { MOTION_TRANSITION } from "@/lib/motion";
import { ScrollArea } from "./ScrollArea";

export interface PageTransitionProps {
  routeKey: string;
  children: ReactNode;
  className?: string;
}

export function PageTransition({ routeKey, children, className }: PageTransitionProps) {
  return (
    <main id="main-content" className={cn("relative min-h-0 flex-1 overflow-hidden", className)}>
      <ScrollArea className="h-full w-full">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={routeKey}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={MOTION_TRANSITION.fast}
            className="flex min-h-full flex-col gap-6 px-10 py-8"
          >
            {children}
          </motion.div>
        </AnimatePresence>
      </ScrollArea>
    </main>
  );
}
