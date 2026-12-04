import { useId } from "react";
import { cn } from "@/lib/cn";

export interface SparklineProps {
  data: number[];
  max?: number;
  height?: number;
  strokeColor?: string;
  className?: string;
  "aria-label"?: string;
}

export function Sparkline({
  data,
  max = 100,
  height = 64,
  strokeColor = "var(--cp-accent)",
  className,
  "aria-label": ariaLabel,
}: SparklineProps) {
  const gradId = useId();
  const width = 300;
  const padY = 6;
  const usableH = height - padY * 2;
  const safeMax = Math.max(max, 1);

  const series = data.length >= 2 ? data : [0, ...data];
  const stepX = width / Math.max(series.length - 1, 1);

  const points = series.map((val, idx) => {
    const x = Number((idx * stepX).toFixed(1));
    const ratio = Math.min(1, Math.max(0, val / safeMax));
    const y = Number((padY + usableH * (1 - ratio)).toFixed(1));
    return `${x},${y}`;
  });

  const linePoints = points.join(" ");
  const areaPoints = `0,${height} ${linePoints} ${width},${height}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      height={height}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
      className={cn("block overflow-visible", className)}
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={strokeColor} stopOpacity="0.22" />
          <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={areaPoints} fill={`url(#${gradId})`} />
      <polyline
        points={linePoints}
        fill="none"
        stroke={strokeColor}
        strokeWidth="2.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
