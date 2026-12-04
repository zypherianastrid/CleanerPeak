import { useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { cn } from "@/lib/cn";
import { formatBytes } from "@/lib/format";

export interface VirtualFileEntry {
  path: string;
  sizeBytes: number;
}

export interface VirtualFileListProps {
  items: VirtualFileEntry[];
  heightClass?: string;
  emptyText?: string;
  className?: string;
}

export function VirtualFileList({
  items,
  heightClass = "h-[460px]",
  emptyText = "No files in this category.",
  className,
}: VirtualFileListProps) {
  const parentRef = useRef<HTMLDivElement>(null);

  const rowVirtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 44,
    overscan: 10,
  });

  if (items.length === 0) {
    return (
      <div className="py-10 text-center text-[13px] text-[var(--cp-text-muted)]">{emptyText}</div>
    );
  }

  return (
    <div
      ref={parentRef}
      className={cn(
        "w-full overflow-y-auto rounded-[12px] border border-[var(--cp-border-subtle)] bg-[var(--cp-bg-canvas)]",
        heightClass,
        className,
      )}
    >
      <div className="relative w-full" style={{ height: `${rowVirtualizer.getTotalSize()}px` }}>
        {rowVirtualizer.getVirtualItems().map((virtualRow) => {
          const item = items[virtualRow.index];
          if (!item) return null;
          return (
            <div
              key={item.path}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: "100%",
                height: `${virtualRow.size}px`,
                transform: `translateY(${virtualRow.start}px)`,
              }}
              className="flex items-center justify-between gap-3 border-b border-[var(--cp-border-subtle)] px-3.5 text-xs"
            >
              <span className="truncate font-mono text-[var(--cp-text-muted)]" title={item.path}>
                {item.path}
              </span>
              <span className="shrink-0 font-semibold text-[var(--cp-text-primary)] tabular-nums">
                {formatBytes(item.sizeBytes)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
