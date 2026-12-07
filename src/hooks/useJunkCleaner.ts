import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  commands,
  type CategoryScanSummary,
  type CleanReport_Serialize,
  type QuarantineBatch,
  type ScanResult,
  type ScannedFileItem,
} from "@/lib/bindings";
import { useAppStore } from "@/stores/appStore";

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

const PREVIEW_CATEGORIES: CategoryScanSummary[] = [
  {
    category_id: "win_temp",
    name: "Windows temp files",
    description: "Temporary files created by Windows and installers",
    scope: "system_junk",
    risk: "safe",
    file_count: 18420,
    total_bytes: 2_040_109_465,
    sample_paths: [
      "AppData\\Local\\Temp\\tmp8a2f.tmp",
      "AppData\\Local\\Temp\\install.log",
      "Windows\\Temp\\cab_4412.tmp",
    ],
    files: [
      {
        path: "C:\\Users\\User\\AppData\\Local\\Temp\\tmp8a2f.tmp",
        size_bytes: 1_040_109_465,
        modified_unix: 1_764_800_000,
        category_id: "win_temp",
      },
      {
        path: "C:\\Users\\User\\AppData\\Local\\Temp\\install.log",
        size_bytes: 500_000_000,
        modified_unix: 1_764_800_000,
        category_id: "win_temp",
      },
      {
        path: "C:\\Windows\\Temp\\cab_4412.tmp",
        size_bytes: 500_000_000,
        modified_unix: 1_764_800_000,
        category_id: "win_temp",
      },
    ],
  },
  {
    category_id: "sys_cache",
    name: "System cache",
    description: "Thumbnail caches, shader caches, and font caches",
    scope: "system_junk",
    risk: "safe",
    file_count: 14210,
    total_bytes: 1_288_490_188,
    sample_paths: [
      "AppData\\Local\\Microsoft\\Windows\\Explorer\\thumbcache_256.db",
      "AppData\\Local\\D3DSCache\\shader_09a.bin",
    ],
    files: [
      {
        path: "C:\\Users\\User\\AppData\\Local\\Microsoft\\Windows\\Explorer\\thumbcache_256.db",
        size_bytes: 788_490_188,
        modified_unix: 1_764_800_000,
        category_id: "sys_cache",
      },
      {
        path: "C:\\Users\\User\\AppData\\Local\\D3DSCache\\shader_09a.bin",
        size_bytes: 500_000_000,
        modified_unix: 1_764_800_000,
        category_id: "sys_cache",
      },
    ],
  },
  {
    category_id: "win_update",
    name: "Windows Update cache",
    description: "Downloaded Windows Update installation packages",
    scope: "system_junk",
    risk: "moderate",
    file_count: 4120,
    total_bytes: 671_088_640,
    sample_paths: ["SoftwareDistribution\\Download\\update_kb504.cab"],
    files: [
      {
        path: "C:\\Windows\\SoftwareDistribution\\Download\\update_kb504.cab",
        size_bytes: 671_088_640,
        modified_unix: 1_764_800_000,
        category_id: "win_update",
      },
    ],
  },
  {
    category_id: "logs_dumps",
    name: "Log files and memory dumps",
    description: "Crash minidumps, diagnostic reports, and system logs",
    scope: "system_junk",
    risk: "safe",
    file_count: 3918,
    total_bytes: 325_058_560,
    sample_paths: ["Windows\\Logs\\CBS\\CBS.log", "AppData\\Local\\CrashDumps\\app.dmp"],
    files: [
      {
        path: "C:\\Windows\\Logs\\CBS\\CBS.log",
        size_bytes: 200_000_000,
        modified_unix: 1_764_800_000,
        category_id: "logs_dumps",
      },
      {
        path: "C:\\Users\\User\\AppData\\Local\\CrashDumps\\app.dmp",
        size_bytes: 125_058_560,
        modified_unix: 1_764_800_000,
        category_id: "logs_dumps",
      },
    ],
  },
  {
    category_id: "recycle_bin",
    name: "Recycle Bin",
    description: "Deleted items currently waiting in Windows Recycle Bin",
    scope: "system_junk",
    risk: "moderate",
    file_count: 540,
    total_bytes: 188_743_680,
    sample_paths: ["$Recycle.Bin\\S-1-5-21\\$R81A2.zip"],
    files: [],
  },
];

function buildPreviewScan(categories: CategoryScanSummary[]): ScanResult {
  const totalFiles = categories.reduce((s, c) => s + (c.file_count ?? 0), 0);
  const totalBytes = categories.reduce((s, c) => s + (c.total_bytes ?? 0), 0);
  return {
    scan_id: "preview-scan",
    duration_ms: 240,
    total_files: totalFiles,
    total_bytes: totalBytes,
    skipped_protected: 0,
    cancelled: false,
    categories,
  };
}

export function useJunkCleaner() {
  const queryClient = useQueryClient();
  const protectedPaths = useAppStore((s) => s.protectedPaths);
  const quarantineEnabled = useAppStore((s) => s.quarantineFiles);

  const [dryRun, setDryRun] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([
    "win_temp",
    "sys_cache",
    "win_update",
    "logs_dumps",
  ]);
  const [activeCategoryId, setActiveCategoryId] = useState<string>("win_temp");
  const [isPaused, setIsPaused] = useState(false);
  const [activeScanId, setActiveScanId] = useState<string | null>(null);
  const activeOperation = useAppStore((s) => s.activeOperation);
  const runExclusiveOperation = useAppStore((s) => s.runExclusiveOperation);
  const progress = useAppStore((s) => s.scanProgress);
  const cleanProgress = useAppStore((s) => s.cleanProgress);

  useEffect(() => {
    if (progress) {
      setActiveScanId(progress.scan_id);
      setIsPaused(progress.phase === "paused");
    }
  }, [progress]);

  const scanQuery = useQuery({
    queryKey: ["junkScan"],
    enabled: false,
    queryFn: async (): Promise<ScanResult> => {
      if (!isTauriRuntime()) {
        return buildPreviewScan(PREVIEW_CATEGORIES);
      }
      const [scan, recycle] = await Promise.all([
        commands.startScan(null, protectedPaths),
        commands.getRecycleBinStats(),
      ]);
      const junkOnly = scan.categories.filter((c) => c.scope === "system_junk");
      const recycleCat: CategoryScanSummary = {
        category_id: "recycle_bin",
        name: "Recycle Bin",
        description: "Deleted items currently in Windows Recycle Bin",
        scope: "system_junk",
        risk: "moderate",
        file_count: recycle.item_count,
        total_bytes: recycle.total_bytes,
        sample_paths: (recycle.item_count ?? 0) > 0 ? ["$Recycle.Bin\\*"] : [],
        files: [],
      };
      const categories = [...junkOnly, recycleCat];
      return {
        ...scan,
        categories,
        total_files: categories.reduce((sum, c) => sum + (c.file_count ?? 0), 0),
        total_bytes: categories.reduce((sum, c) => sum + (c.total_bytes ?? 0), 0),
      };
    },
  });

  const batchesQuery = useQuery({
    queryKey: ["quarantineBatches"],
    queryFn: async (): Promise<QuarantineBatch[]> => {
      if (!isTauriRuntime()) {
        return queryClient.getQueryData<QuarantineBatch[]>(["quarantineBatches"]) ?? [];
      }
      return commands.listQuarantineBatches();
    },
  });

  const categories = useMemo(() => scanQuery.data?.categories ?? [], [scanQuery.data?.categories]);

  const selectedBytes = useMemo(
    () =>
      categories
        .filter((c) => selectedIds.includes(c.category_id))
        .reduce((sum, c) => sum + (c.total_bytes ?? 0), 0),
    [categories, selectedIds],
  );

  const selectedFileCount = useMemo(
    () =>
      categories
        .filter((c) => selectedIds.includes(c.category_id))
        .reduce((sum, c) => sum + (c.file_count ?? 0), 0),
    [categories, selectedIds],
  );

  const activeCategory = useMemo(
    () => categories.find((c) => c.category_id === activeCategoryId) ?? categories[0] ?? null,
    [activeCategoryId, categories],
  );

  const toggleCategory = useCallback((id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }, []);

  const rescan = useCallback(async () => {
    await runExclusiveOperation(
      { id: "junk_scan", label: "Junk Cleaner Scan", route: "/junk" },
      async () => {
        setIsPaused(false);
        if (!isTauriRuntime()) {
          await new Promise((r) => setTimeout(r, 320));
          queryClient.setQueryData(["junkScan"], buildPreviewScan(PREVIEW_CATEGORIES));
          return;
        }
        const [scan, recycle] = await Promise.all([
          commands.startScan(null, protectedPaths),
          commands.getRecycleBinStats(),
        ]);
        const junkOnly = scan.categories.filter((c) => c.scope === "system_junk");
        const recycleCat: CategoryScanSummary = {
          category_id: "recycle_bin",
          name: "Recycle Bin",
          description: "Deleted items currently in Windows Recycle Bin",
          scope: "system_junk",
          risk: "moderate",
          file_count: recycle.item_count,
          total_bytes: recycle.total_bytes,
          sample_paths: (recycle.item_count ?? 0) > 0 ? ["$Recycle.Bin\\*"] : [],
          files: [],
        };
        const nextCats = [...junkOnly, recycleCat];
        queryClient.setQueryData<ScanResult>(["junkScan"], {
          ...scan,
          categories: nextCats,
          total_files: nextCats.reduce((sum, c) => sum + (c.file_count ?? 0), 0),
          total_bytes: nextCats.reduce((sum, c) => sum + (c.total_bytes ?? 0), 0),
        });
      },
    );
  }, [protectedPaths, queryClient, runExclusiveOperation]);

  const pauseOrResume = useCallback(async () => {
    if (!activeScanId || !isTauriRuntime()) {
      setIsPaused((p) => !p);
      return;
    }
    if (isPaused) {
      await commands.resumeScan(activeScanId);
      setIsPaused(false);
    } else {
      await commands.pauseScan(activeScanId);
      setIsPaused(true);
    }
  }, [activeScanId, isPaused]);

  const cancelScan = useCallback(async () => {
    if (activeScanId && isTauriRuntime()) {
      await commands.cancelScan(activeScanId);
    }
    setIsPaused(false);
  }, [activeScanId]);

  const executeClean = useCallback(async (): Promise<CleanReport_Serialize> => {
    const res = await runExclusiveOperation(
      { id: "junk_clean", label: "Junk Cleaner", route: "/junk" },
      async () => {
        const selectedCats = categories.filter((c) => selectedIds.includes(c.category_id));
        const filesToClean: ScannedFileItem[] = selectedCats.flatMap((c) => c.files);
        const includesRecycle = selectedIds.includes("recycle_bin");

        if (!isTauriRuntime()) {
          await new Promise((r) => setTimeout(r, 300));
          const batchId = !dryRun && quarantineEnabled ? `batch-${Date.now()}` : null;
          if (!dryRun) {
            if (batchId) {
              const newBatch: QuarantineBatch = {
                batch_id: batchId,
                created_unix: Math.floor(Date.now() / 1000),
                expires_unix: Math.floor(Date.now() / 1000) + 7 * 86400,
                item_count: selectedFileCount,
                total_bytes: selectedBytes,
                restored: false,
              };
              queryClient.setQueryData<QuarantineBatch[]>(["quarantineBatches"], (prev = []) => [
                newBatch,
                ...prev,
              ]);
            }
            const updatedCategories = categories.map((cat) =>
              selectedIds.includes(cat.category_id)
                ? { ...cat, file_count: 0, total_bytes: 0, sample_paths: [], files: [] }
                : cat,
            );
            queryClient.setQueryData(["junkScan"], buildPreviewScan(updatedCategories));
          }
          return {
            batch_id: batchId,
            dry_run: dryRun,
            mode: quarantineEnabled ? ("quarantine" as const) : ("recycle_bin" as const),
            processed_count: selectedFileCount,
            skipped_count: 0,
            failed_count: 0,
            reclaimed_bytes: selectedBytes,
            outcomes: [],
          };
        }

        const report = await commands.executeClean(
          {
            files: filesToClean,
            mode: quarantineEnabled ? "quarantine" : "recycle_bin",
            dry_run: dryRun,
            retention_days: 7,
          },
          protectedPaths,
        );

        if (!dryRun && includesRecycle) {
          await commands.emptyRecycleBin();
        }

        if (!dryRun) {
          const updatedCategories = categories.map((cat) =>
            selectedIds.includes(cat.category_id)
              ? { ...cat, file_count: 0, total_bytes: 0, sample_paths: [], files: [] }
              : cat,
          );
          queryClient.setQueryData(["junkScan"], buildPreviewScan(updatedCategories));
          void queryClient.invalidateQueries({ queryKey: ["quarantineBatches"] });
          void queryClient.invalidateQueries({ queryKey: ["healthCheck"] });
        }

        return report;
      },
    );
    return (
      res ?? {
        batch_id: null,
        dry_run: dryRun,
        mode: quarantineEnabled ? "quarantine" : "recycle_bin",
        processed_count: 0,
        skipped_count: 0,
        failed_count: 0,
        reclaimed_bytes: 0,
        outcomes: [],
      }
    );
  }, [
    categories,
    dryRun,
    protectedPaths,
    quarantineEnabled,
    queryClient,
    runExclusiveOperation,
    selectedBytes,
    selectedFileCount,
    selectedIds,
  ]);

  const restoreBatch = useCallback(
    async (batchId: string) => {
      if (!isTauriRuntime()) {
        queryClient.setQueryData<QuarantineBatch[]>(["quarantineBatches"], (prev = []) =>
          prev.map((b) => (b.batch_id === batchId ? { ...b, restored: true } : b)),
        );
        queryClient.setQueryData(["junkScan"], buildPreviewScan(PREVIEW_CATEGORIES));
        return;
      }
      await commands.restoreQuarantineBatch(batchId);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["junkScan"] }),
        queryClient.invalidateQueries({ queryKey: ["quarantineBatches"] }),
      ]);
    },
    [queryClient],
  );

  return {
    scan: scanQuery.data,
    categories,
    selectedIds,
    selectedBytes,
    selectedFileCount,
    activeCategory,
    setActiveCategoryId,
    toggleCategory,
    dryRun,
    setDryRun,
    quarantineEnabled,
    isLoading: false,
    isScanning: activeOperation?.id === "junk_scan",
    isPaused,
    isCleaning: activeOperation?.id === "junk_clean",
    progress,
    cleanProgress,
    batches: batchesQuery.data ?? [],
    rescan,
    pauseOrResume,
    cancelScan,
    executeClean,
    restoreBatch,
  };
}
