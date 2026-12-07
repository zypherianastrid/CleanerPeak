import { useCallback, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  commands,
  type BrowserId,
  type CleanPrivacyReport,
  type PrivacyScanResult,
  type RunningBrowserInfo,
} from "@/lib/bindings";
import { useAppStore } from "@/stores/appStore";

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

const PREVIEW_PRIVACY: PrivacyScanResult = {
  browsers_detected: 4,
  total_traces: 318,
  total_cache_bytes: 1_510_000_000,
  browsers: [
    {
      id: "chrome",
      name: "Google Chrome",
      detected: true,
      profile_count: 2,
      cache_bytes: 859_832_320,
      cookies_count: 214,
      history_count: 84,
      sessions_count: 4,
      autofill_count: 18,
      cache_files: [],
      trace_files: [],
    },
    {
      id: "edge",
      name: "Microsoft Edge",
      detected: true,
      profile_count: 1,
      cache_bytes: 429_916_160,
      cookies_count: 96,
      history_count: 35,
      sessions_count: 2,
      autofill_count: 6,
      cache_files: [],
      trace_files: [],
    },
    {
      id: "firefox",
      name: "Mozilla Firefox",
      detected: true,
      profile_count: 1,
      cache_bytes: 157_286_400,
      cookies_count: 42,
      history_count: 12,
      sessions_count: 1,
      autofill_count: 0,
      cache_files: [],
      trace_files: [],
    },
    {
      id: "brave",
      name: "Brave",
      detected: true,
      profile_count: 1,
      cache_bytes: 62_914_560,
      cookies_count: 12,
      history_count: 4,
      sessions_count: 0,
      autofill_count: 0,
      cache_files: [],
      trace_files: [],
    },
  ],
  app_caches: [
    {
      category_id: "app_discord_cache",
      name: "Discord cache",
      description: "Cached media, avatars, and GPU shader files from Discord",
      scope: "app_cache",
      risk: "safe",
      file_count: 1420,
      total_bytes: 412_000_000,
      sample_paths: ["AppData\\Roaming\\discord\\Cache\\data_1"],
      files: [],
    },
    {
      category_id: "app_vscode_cache",
      name: "VS Code cache",
      description: "Editor workspace cache, extension logs, and GPU cache",
      scope: "app_cache",
      risk: "safe",
      file_count: 860,
      total_bytes: 285_000_000,
      sample_paths: ["AppData\\Roaming\\Code\\Cache\\index"],
      files: [],
    },
    {
      category_id: "app_steam_cache",
      name: "Steam HTML & shader cache",
      description: "Steam embedded browser cache and temporary download logs",
      scope: "app_cache",
      risk: "safe",
      file_count: 540,
      total_bytes: 194_000_000,
      sample_paths: ["AppData\\Local\\Steam\\htmlcache\\Cache"],
      files: [],
    },
    {
      category_id: "app_adobe_cache",
      name: "Adobe media & app cache",
      description: "Adobe Media Cache Files and Creative Cloud temporary assets",
      scope: "app_cache",
      risk: "safe",
      file_count: 210,
      total_bytes: 620_000_000,
      sample_paths: ["AppData\\Roaming\\Adobe\\Common\\Media Cache Files"],
      files: [],
    },
  ],
};

const PREVIEW_RUNNING_BROWSERS: RunningBrowserInfo[] = [
  {
    id: "chrome",
    name: "Google Chrome",
    process_name: "chrome.exe",
    process_count: 4,
  },
];

export function usePrivacyCleaner() {
  const queryClient = useQueryClient();
  const cookieWhitelist = useAppStore((s) => s.cookieWhitelist);
  const protectedPaths = useAppStore((s) => s.protectedPaths);

  const [selectedBrowsers, setSelectedBrowsers] = useState<BrowserId[]>([
    "chrome",
    "edge",
    "firefox",
  ]);
  const [selectedAppIds, setSelectedAppIds] = useState<string[]>([
    "app_discord_cache",
    "app_vscode_cache",
    "app_steam_cache",
    "app_adobe_cache",
  ]);
  const [cleanCache, setCleanCache] = useState(true);
  const [cleanCookies, setCleanCookies] = useState(true);
  const [cleanHistory, setCleanHistory] = useState(true);
  const [cleanSessions, setCleanSessions] = useState(false);
  const [cleanAutofill, setCleanAutofill] = useState(false);

  const runningBrowsersQuery = useQuery({
    queryKey: ["runningBrowsers"],
    queryFn: async (): Promise<RunningBrowserInfo[]> =>
      isTauriRuntime() ? commands.detectRunningBrowsers() : PREVIEW_RUNNING_BROWSERS,
    refetchInterval: 5000,
  });

  const activeOperation = useAppStore((s) => s.activeOperation);
  const runExclusiveOperation = useAppStore((s) => s.runExclusiveOperation);

  const scanQuery = useQuery({
    queryKey: ["privacyScan", cookieWhitelist.length],
    enabled: false,
    queryFn: async (): Promise<PrivacyScanResult> => {
      if (!isTauriRuntime()) {
        return PREVIEW_PRIVACY;
      }
      return commands.scanPrivacy(cookieWhitelist, protectedPaths);
    },
  });

  const browsers = useMemo(() => scanQuery.data?.browsers ?? [], [scanQuery.data?.browsers]);
  const appCaches = useMemo(() => scanQuery.data?.app_caches ?? [], [scanQuery.data?.app_caches]);

  const toggleBrowser = useCallback((id: BrowserId) => {
    setSelectedBrowsers((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }, []);

  const toggleAppCache = useCallback((id: string) => {
    setSelectedAppIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }, []);

  const rescan = useCallback(async () => {
    await runExclusiveOperation(
      { id: "privacy_scan", label: "Privacy Scan", route: "/privacy" },
      async () => {
        if (!isTauriRuntime()) {
          await new Promise((r) => setTimeout(r, 300));
          queryClient.setQueryData(["privacyScan", cookieWhitelist.length], PREVIEW_PRIVACY);
          return;
        }
        const res = await commands.scanPrivacy(cookieWhitelist, protectedPaths);
        queryClient.setQueryData(["privacyScan", cookieWhitelist.length], res);
      },
    );
  }, [cookieWhitelist, protectedPaths, queryClient, runExclusiveOperation]);

  const cleanSelected = useCallback(async (): Promise<CleanPrivacyReport> => {
    const res = await runExclusiveOperation(
      { id: "privacy_clean", label: "Privacy Cleaner", route: "/privacy" },
      async () => {
        const appFiles = appCaches
          .filter((cat) => selectedAppIds.includes(cat.category_id))
          .flatMap((cat) => cat.files);

      if (!isTauriRuntime()) {
        await new Promise((r) => setTimeout(r, 300));
        const selectedCacheBytes = browsers
          .filter((b) => selectedBrowsers.includes(b.id))
          .reduce((sum, b) => sum + (b.cache_bytes ?? 0), 0);
        const clearedTraces = browsers
          .filter((b) => selectedBrowsers.includes(b.id))
          .reduce((sum, b) => sum + b.cookies_count + b.history_count, 0);

        const nextData: PrivacyScanResult = {
          browsers_detected: browsers.filter((b) => b.detected).length,
          total_traces: browsers
            .filter((b) => !selectedBrowsers.includes(b.id))
            .reduce((s, b) => s + b.cookies_count + b.history_count, 0),
          total_cache_bytes: 0,
          browsers: browsers.map((b) =>
            selectedBrowsers.includes(b.id)
              ? { ...b, cache_bytes: 0, cookies_count: 0, history_count: 0 }
              : b,
          ),
          app_caches: appCaches.map((cat) =>
            selectedAppIds.includes(cat.category_id)
              ? { ...cat, file_count: 0, total_bytes: 0 }
              : cat,
          ),
        };
        queryClient.setQueryData(["privacyScan", cookieWhitelist.length], nextData);

        return {
          dry_run: false,
          reclaimed_bytes: selectedCacheBytes,
          cleared_traces: clearedTraces,
          preserved_whitelisted_cookies: cookieWhitelist.length,
          batch_id: null,
        };
      }

      const report = await commands.cleanPrivacy(
        {
          browser_ids: selectedBrowsers,
          clean_cache: cleanCache,
          clean_cookies: cleanCookies,
          clean_history: cleanHistory,
          clean_sessions: cleanSessions,
          clean_autofill: cleanAutofill,
          cookie_whitelist: cookieWhitelist,
          app_cache_files: appFiles,
          dry_run: false,
        },
        protectedPaths,
      );
      const next = await commands.scanPrivacy(cookieWhitelist, protectedPaths);
      queryClient.setQueryData(["privacyScan", cookieWhitelist.length], next);
      return report;
      },
    );
    return (
      res ?? {
        dry_run: false,
        reclaimed_bytes: 0,
        cleared_traces: 0,
        preserved_whitelisted_cookies: 0,
        batch_id: null,
      }
    );
  }, [
    appCaches,
    browsers,
    cleanAutofill,
    cleanCache,
    cleanCookies,
    cleanHistory,
    cleanSessions,
    cookieWhitelist,
    protectedPaths,
    queryClient,
    runExclusiveOperation,
    selectedAppIds,
    selectedBrowsers,
  ]);

  const closeRunningBrowsers = useCallback(
    async (ids: BrowserId[]) => {
      if (!isTauriRuntime()) {
        const closedCount = (runningBrowsersQuery.data ?? []).reduce(
          (acc, b) => acc + b.process_count,
          0,
        );
        queryClient.setQueryData<RunningBrowserInfo[]>(["runningBrowsers"], []);
        return closedCount;
      }
      const killed = await commands.closeRunningBrowsers(ids);
      await queryClient.invalidateQueries({ queryKey: ["runningBrowsers"] });
      return killed;
    },
    [queryClient, runningBrowsersQuery.data],
  );

  return {
    scan: scanQuery.data,
    browsers,
    appCaches,
    runningBrowsers: runningBrowsersQuery.data ?? [],
    selectedBrowsers,
    selectedAppIds,
    toggleBrowser,
    toggleAppCache,
    cleanCache,
    setCleanCache,
    cleanCookies,
    setCleanCookies,
    cleanHistory,
    setCleanHistory,
    cleanSessions,
    setCleanSessions,
    cleanAutofill,
    setCleanAutofill,
    isScanning: activeOperation?.id === "privacy_scan",
    isCleaning: activeOperation?.id === "privacy_clean",
    rescan,
    cleanSelected,
    closeRunningBrowsers,
  };
}
