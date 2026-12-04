import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";

const skeletonVariants = cva("cp-skeleton-shimmer block", {
  variants: {
    shape: {
      text: "h-3.5 w-full rounded-[6px]",
      rect: "h-24 w-full rounded-[12px]",
      circle: "h-10 w-10 rounded-full",
    },
  },
  defaultVariants: {
    shape: "text",
  },
});

export interface SkeletonProps extends VariantProps<typeof skeletonVariants> {
  className?: string;
}

export function Skeleton({ shape, className }: SkeletonProps) {
  return <span aria-hidden="true" className={cn(skeletonVariants({ shape }), className)} />;
}
