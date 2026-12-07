import type { OperationProgressEvent } from "@/lib/bindings";
import { formatBytes } from "@/lib/format";
import { useAppStore } from "@/stores/appStore";

export function useOperationProgress(operations: string[]) {
  const opProgress = useAppStore((s) => s.opProgress);
  const progress = opProgress && operations.includes(opProgress.operation) ? opProgress : null;
  return { progress };
}

export function formatOperationStats(ev: OperationProgressEvent | null): string | undefined {
  if (!ev) return undefined;
  const processed = ev.processed ?? 0;
  const total = ev.total ?? 0;
  const bytes = ev.bytes_processed ?? 0;
  const pct = ev.progress_percent ?? 0;
  const parts: string[] = [];
  if (total > 0) {
    parts.push(`${processed.toLocaleString()} / ${total.toLocaleString()}`);
  } else if (processed > 0) {
    parts.push(`${processed.toLocaleString()} items`);
  }
  if (bytes > 0) {
    parts.push(formatBytes(bytes));
  }
  if (pct > 0 && total > 0) {
    parts.push(`${Math.round(pct)}%`);
  }
  return parts.length > 0 ? parts.join(" · ") : undefined;
}
