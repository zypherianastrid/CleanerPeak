import { forwardRef, type HTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface BoxProps extends HTMLAttributes<HTMLDivElement> {
  children?: ReactNode;
}

export const Box = forwardRef<HTMLDivElement, BoxProps>(function Box(
  { className, children, ...props },
  ref,
) {
  return (
    <div ref={ref} className={cn(className)} {...props}>
      {children}
    </div>
  );
});
