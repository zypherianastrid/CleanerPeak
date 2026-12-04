import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface BoxProps extends HTMLAttributes<HTMLDivElement> {
  children?: ReactNode;
}

export function Box({ className, children, ...props }: BoxProps) {
  return (
    <div className={cn(className)} {...props}>
      {children}
    </div>
  );
}
