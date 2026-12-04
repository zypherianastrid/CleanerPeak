import { formatDistanceToNow } from "date-fns";
import { enUS, id as idLocale } from "date-fns/locale";
import type { LanguageCode } from "./i18n";

export function formatBytes(bytes: number | null | undefined): string {
  const safe = Math.max(0, bytes ?? 0);
  if (safe >= 1024 ** 3) {
    return `${(safe / 1024 ** 3).toFixed(1)} GB`;
  }
  if (safe >= 1024 ** 2) {
    return `${Math.round(safe / 1024 ** 2)} MB`;
  }
  if (safe >= 1024) {
    return `${Math.round(safe / 1024)} KB`;
  }
  return `${Math.round(safe)} B`;
}

export function formatRelativeScanTime(unixSecs: number, language: LanguageCode): string {
  if (!unixSecs) return "";
  return formatDistanceToNow(new Date(unixSecs * 1000), {
    addSuffix: true,
    locale: language === "id" ? idLocale : enUS,
  });
}

export function getGreetingKey(hour = new Date().getHours()): "morning" | "afternoon" | "evening" {
  if (hour < 12) return "morning";
  if (hour < 18) return "afternoon";
  return "evening";
}

// [OPTIMASI-#14] Normalize structured Tauri AppError payloads and JS Errors for toasts
export function formatAppError(err: unknown): string {
  if (typeof err === "string" && err.trim()) return err;
  if (err && typeof err === "object") {
    const rec = err as Record<string, unknown>;
    if (typeof rec.message === "string" && rec.message.trim()) {
      return rec.message;
    }
    if (err instanceof Error && err.message) return err.message;
  }
  return "Operation could not be completed.";
}
