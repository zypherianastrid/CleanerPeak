import { useEffect, useMemo, useRef, useState } from "react";
import { hierarchy, treemap, treemapSquarify } from "d3-hierarchy";
import { motion } from "motion/react";
import { cn } from "@/lib/cn";
import { formatBytes } from "@/lib/format";
import { MOTION_SPRING } from "@/lib/motion";

export interface TreemapItem {
  name: string;
  path: string;
  sizeBytes: number;
  hasChildren?: boolean;
}

export interface DiskTreemapProps {
  items: TreemapItem[];
  onDrillDown?: (item: TreemapItem) => void;
  className?: string;
}

const TILE_PALETTE = [
  { bg: "#2DD4A7", fg: "#04201A" },
  { bg: "#2A3A45", fg: "#E8EDF2" },
  { bg: "#1F8F74", fg: "#E8EDF2" },
  { bg: "#34505C", fg: "#E8EDF2" },
  { bg: "#1E252D", fg: "#8A96A3" },
] as const;

export function DiskTreemap({ items, onDrillDown, className }: DiskTreemapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 640, height: 420 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 40 && rect.height > 40) {
        setSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const leaves = useMemo(() => {
    const valid = items.filter((i) => i.sizeBytes > 0);
    if (valid.length === 0) return [];

    const root = hierarchy<{ children?: TreemapItem[]; item?: TreemapItem }>({
      children: valid,
    })
      .sum((d) => ("sizeBytes" in d ? (d as unknown as TreemapItem).sizeBytes : 0))
      .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));

    const layout = treemap<{ children?: TreemapItem[]; item?: TreemapItem }>()
      .tile(treemapSquarify)
      .size([size.width, size.height])
      .padding(6)
      .round(true);

    return layout(root).leaves();
  }, [items, size.height, size.width]);

  return (
    <div
      ref={containerRef}
      className={cn("relative h-full min-h-[360px] w-full select-none", className)}
    >
      {leaves.map((leaf, index) => {
        const item = leaf.data as unknown as TreemapItem;
        const width = Math.max(0, leaf.x1 - leaf.x0);
        const height = Math.max(0, leaf.y1 - leaf.y0);
        const palette =
          item.name === "Other" || item.name === "Other files"
            ? TILE_PALETTE[4]
            : TILE_PALETTE[index % TILE_PALETTE.length]!;
        const canDrill = Boolean(item.hasChildren && onDrillDown);

        return (
          <motion.button
            key={`${item.path}-${item.name}-${index}`}
            type="button"
            disabled={!canDrill}
            onClick={() => canDrill && onDrillDown?.(item)}
            whileHover={canDrill ? { scale: 0.985 } : undefined}
            whileTap={canDrill ? { scale: 0.97 } : undefined}
            transition={MOTION_SPRING.snappy}
            style={{
              left: leaf.x0,
              top: leaf.y0,
              width,
              height,
              backgroundColor: palette.bg,
              color: palette.fg,
            }}
            className={cn(
              "absolute flex flex-col items-start justify-start overflow-hidden rounded-[12px] p-3.5 text-left transition-opacity",
              canDrill ? "cursor-pointer hover:opacity-95" : "cursor-default",
            )}
          >
            {width > 64 && height > 44 && (
              <>
                <span className="w-full truncate text-sm font-semibold">{item.name}</span>
                {height > 62 && (
                  <span className="mt-0.5 text-[13px] font-normal opacity-80 tabular-nums">
                    {formatBytes(item.sizeBytes)}
                  </span>
                )}
              </>
            )}
          </motion.button>
        );
      })}
    </div>
  );
}
