import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { open } from "@tauri-apps/plugin-dialog";
import { useOperationProgress } from "@/hooks/useOperationProgress";
import {
  commands,
  type CommonFolderPreset,
  type FolderSizeReport,
  type ShredMethod,
} from "@/lib/bindings";
import { useAppStore } from "@/stores/appStore";

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

const PREVIEW_PRESETS: CommonFolderPreset[] = [
  { id: "downloads", label: "Downloads", path: "C:\\Users\\User\\Downloads" },
  { id: "desktop", label: "Desktop", path: "C:\\Users\\User\\Desktop" },
  { id: "documents", label: "Documents", path: "C:\\Users\\User\\Documents" },
  { id: "videos", label: "Videos", path: "C:\\Users\\User\\Videos" },
  { id: "appdata_local", label: "AppData Local", path: "C:\\Users\\User\\AppData\\Local" },
];

const PREVIEW_REPORTS: Record<string, FolderSizeReport> = {
  "C:\\Users\\User\\Downloads": {
    root_path: "C:\\Users\\User\\Downloads",
    parent_path: "C:\\Users\\User",
    total_size_bytes: 18_462_940_160,
    total_files: 642,
    total_folders: 28,
    scan_ms: 42,
    truncated: false,
    is_protected: false,
    items: [
      {
        name: "Installers & ISOs",
        path: "C:\\Users\\User\\Downloads\\Installers & ISOs",
        is_dir: true,
        size_bytes: 9_850_000_000,
        percentage: 53.3,
        file_count: 14,
        folder_count: 3,
        modified_unix: 1_764_200_000,
        extension: "",
        category: "Folder",
      },
      {
        name: "Screen Recordings",
        path: "C:\\Users\\User\\Downloads\\Screen Recordings",
        is_dir: true,
        size_bytes: 5_120_000_000,
        percentage: 27.7,
        file_count: 42,
        folder_count: 4,
        modified_unix: 1_764_150_000,
        extension: "",
        category: "Folder",
      },
      {
        name: "project-backup-2025.zip",
        path: "C:\\Users\\User\\Downloads\\project-backup-2025.zip",
        is_dir: false,
        size_bytes: 2_180_000_000,
        percentage: 11.8,
        file_count: 1,
        folder_count: 0,
        modified_unix: 1_763_900_000,
        extension: "zip",
        category: "Archives",
      },
      {
        name: "Design Assets",
        path: "C:\\Users\\User\\Downloads\\Design Assets",
        is_dir: true,
        size_bytes: 890_000_000,
        percentage: 4.8,
        file_count: 318,
        folder_count: 12,
        modified_unix: 1_763_800_000,
        extension: "",
        category: "Folder",
      },
      {
        name: "CleanerPeak-Setup-x64.exe",
        path: "C:\\Users\\User\\Downloads\\CleanerPeak-Setup-x64.exe",
        is_dir: false,
        size_bytes: 294_912_000,
        percentage: 1.6,
        file_count: 1,
        folder_count: 0,
        modified_unix: 1_764_210_000,
        extension: "exe",
        category: "Apps & Code",
      },
      {
        name: "Quarterly_Report.pdf",
        path: "C:\\Users\\User\\Downloads\\Quarterly_Report.pdf",
        is_dir: false,
        size_bytes: 128_028_160,
        percentage: 0.7,
        file_count: 1,
        folder_count: 0,
        modified_unix: 1_763_500_000,
        extension: "pdf",
        category: "Documents",
      },
    ],
    breakdown: [
      { category: "Archives", size_bytes: 7_280_000_000, file_count: 18, percentage: 39.4 },
      { category: "Video", size_bytes: 5_120_000_000, file_count: 42, percentage: 27.7 },
      { category: "Apps & Code", size_bytes: 4_850_000_000, file_count: 96, percentage: 26.3 },
      { category: "Images", size_bytes: 890_000_000, file_count: 318, percentage: 4.8 },
      { category: "Documents", size_bytes: 322_940_160, file_count: 168, percentage: 1.7 },
    ],
  },
  "C:\\Users\\User\\Downloads\\Installers & ISOs": {
    root_path: "C:\\Users\\User\\Downloads\\Installers & ISOs",
    parent_path: "C:\\Users\\User\\Downloads",
    total_size_bytes: 9_850_000_000,
    total_files: 14,
    total_folders: 3,
    scan_ms: 18,
    truncated: false,
    is_protected: false,
    items: [
      {
        name: "ubuntu-24.04-desktop-amd64.iso",
        path: "C:\\Users\\User\\Downloads\\Installers & ISOs\\ubuntu-24.04-desktop-amd64.iso",
        is_dir: false,
        size_bytes: 6_150_000_000,
        percentage: 62.4,
        file_count: 1,
        folder_count: 0,
        modified_unix: 1_764_100_000,
        extension: "iso",
        category: "Archives",
      },
      {
        name: "VSBuildTools.exe",
        path: "C:\\Users\\User\\Downloads\\Installers & ISOs\\VSBuildTools.exe",
        is_dir: false,
        size_bytes: 3_700_000_000,
        percentage: 37.6,
        file_count: 1,
        folder_count: 0,
        modified_unix: 1_763_950_000,
        extension: "exe",
        category: "Apps & Code",
      },
    ],
    breakdown: [
      { category: "Archives", size_bytes: 6_150_000_000, file_count: 1, percentage: 62.4 },
      { category: "Apps & Code", size_bytes: 3_700_000_000, file_count: 1, percentage: 37.6 },
    ],
  },
};

function buildGenericPreviewReport(targetPath: string): FolderSizeReport {
  const existing = PREVIEW_REPORTS[targetPath];
  if (existing) return existing;
  const normalized = targetPath.replace(/[/\\]+$/, "") || "C:\\";
  const idx = normalized.lastIndexOf("\\");
  const parent = idx > 2 ? normalized.slice(0, idx) : null;
  return {
    root_path: normalized,
    parent_path: parent,
    total_size_bytes: 2_450_000_000,
    total_files: 128,
    total_folders: 9,
    scan_ms: 24,
    truncated: false,
    is_protected: false,
    items: [
      {
        name: "Cache & Assets",
        path: `${normalized}\\Cache & Assets`,
        is_dir: true,
        size_bytes: 1_650_000_000,
        percentage: 67.3,
        file_count: 94,
        folder_count: 5,
        modified_unix: 1_764_050_000,
        extension: "",
        category: "Folder",
      },
      {
        name: "archive-bundle.7z",
        path: `${normalized}\\archive-bundle.7z`,
        is_dir: false,
        size_bytes: 800_000_000,
        percentage: 32.7,
        file_count: 1,
        folder_count: 0,
        modified_unix: 1_763_980_000,
        extension: "7z",
        category: "Archives",
      },
    ],
    breakdown: [
      { category: "Apps & Code", size_bytes: 1_650_000_000, file_count: 94, percentage: 67.3 },
      { category: "Archives", size_bytes: 800_000_000, file_count: 1, percentage: 32.7 },
    ],
  };
}

export function triggerTextDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function useFolderSize(externalPath?: string) {
  const queryClient = useQueryClient();
  const protectedPaths = useAppStore((s) => s.protectedPaths);

  const presetsQuery = useQuery({
    queryKey: ["commonFolderPresets"],
    staleTime: 10 * 60_000,
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<CommonFolderPreset[]> =>
      isTauriRuntime() ? commands.getCommonFolderPresets() : PREVIEW_PRESETS,
  });

  const presets = presetsQuery.data ?? PREVIEW_PRESETS;
  const defaultPath = "C:\\";

  const [internalPath, setInternalPath] = useState<string>(defaultPath);
  const currentPath = externalPath ?? internalPath;
  const setCurrentPath = setInternalPath;
  const activeOperation = useAppStore((s) => s.activeOperation);
  const runExclusiveOperation = useAppStore((s) => s.runExclusiveOperation);
  const { progress } = useOperationProgress(["folder_size", "trash", "permanent_delete", "shred"]);

  const reportQuery = useQuery({
    queryKey: ["folderSizeReport", currentPath],
    enabled: false,
    staleTime: Infinity,
    gcTime: Infinity,
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<FolderSizeReport> => {
      if (!isTauriRuntime()) {
        return buildGenericPreviewReport(currentPath);
      }
      return commands.inspectFolderSize(currentPath, protectedPaths);
    },
  });

  const scanFolder = useCallback(
    async (targetPath: string) => {
      const trimmed = targetPath.trim();
      if (!trimmed) return;
      await runExclusiveOperation(
        { id: "folder_size", label: `Folder Size Scan (${trimmed})`, route: "/folder-size" },
        async () => {
          setCurrentPath(trimmed);
          const data = !isTauriRuntime()
            ? buildGenericPreviewReport(trimmed)
            : await commands.inspectFolderSize(trimmed, protectedPaths);
          queryClient.setQueryData(["folderSizeReport", trimmed], data);
        },
      );
    },
    [protectedPaths, queryClient, runExclusiveOperation],
  );

  const rescan = useCallback(async () => {
    await scanFolder(currentPath);
  }, [currentPath, scanFolder]);

  const browseFolder = useCallback(async (): Promise<string | null> => {
    if (!isTauriRuntime()) {
      return null;
    }
    const picked = await open({
      directory: true,
      multiple: false,
      defaultPath: currentPath,
    });
    if (typeof picked === "string" && picked.trim()) {
      setCurrentPath(picked);
      return picked;
    }
    return null;
  }, [currentPath]);

  const goUp = useCallback(() => {
    const parent = reportQuery.data?.parent_path;
    if (parent) {
      setCurrentPath(parent);
    }
  }, [reportQuery.data?.parent_path]);

  const openInExplorer = useCallback(async (path: string) => {
    if (!isTauriRuntime()) return;
    await commands.openPathInExplorer(path);
  }, []);

  const applyOptimisticRemoval = useCallback(
    (paths: string[]) => {
      const removeSet = new Set(paths);
      queryClient.setQueryData<FolderSizeReport>(["folderSizeReport", currentPath], (prev) => {
        if (!prev) return prev;
        let removedFiles = 0;
        let removedFolders = 0;
        const remaining = prev.items.filter((i) => {
          if (!removeSet.has(i.path)) return true;
          if (i.is_dir) {
            removedFolders += 1 + (i.folder_count ?? 0);
            removedFiles += i.file_count ?? 0;
          } else {
            removedFiles += 1;
          }
          return false;
        });
        const totalSize = remaining.reduce((acc, i) => acc + (i.size_bytes ?? 0), 0);
        const denom = Math.max(1, totalSize);
        const recalculated = remaining.map((i) => ({
          ...i,
          percentage: Math.round(((i.size_bytes ?? 0) / denom) * 1000) / 10,
        }));
        return {
          ...prev,
          items: recalculated,
          total_size_bytes: totalSize,
          total_files: Math.max(0, prev.total_files - removedFiles),
          total_folders: Math.max(0, prev.total_folders - removedFolders),
        };
      });
    },
    [currentPath, queryClient],
  );

  const moveToTrash = useCallback(
    async (paths: string[]): Promise<number> => {
      if (paths.length === 0) return 0;
      const res = await runExclusiveOperation(
        { id: "folder_trash", label: "Move items to Trash", route: "/folder-size" },
        async () => {
          if (!isTauriRuntime()) {
            await new Promise((r) => setTimeout(r, 200));
            applyOptimisticRemoval(paths);
            return paths.length;
          }
          const moved = await commands.moveItemsToTrash(paths, protectedPaths);
          if (moved >= paths.length) {
            applyOptimisticRemoval(paths);
          } else {
            const refreshed = await commands.inspectFolderSize(currentPath, protectedPaths);
            queryClient.setQueryData(["folderSizeReport", currentPath], refreshed);
          }
          return moved;
        },
      );
      return res ?? 0;
    },
    [applyOptimisticRemoval, currentPath, protectedPaths, queryClient, runExclusiveOperation],
  );

  const permanentDeleteItems = useCallback(
    async (paths: string[]): Promise<number> => {
      if (paths.length === 0) return 0;
      const res = await runExclusiveOperation(
        { id: "folder_perm_delete", label: "Permanent Delete", route: "/folder-size" },
        async () => {
          if (!isTauriRuntime()) {
            await new Promise((r) => setTimeout(r, 150));
            applyOptimisticRemoval(paths);
            return paths.length;
          }
          const deleted = await commands.permanentDeleteItems(paths, protectedPaths);
          if (deleted >= paths.length) {
            applyOptimisticRemoval(paths);
          } else {
            const refreshed = await commands.inspectFolderSize(currentPath, protectedPaths);
            queryClient.setQueryData(["folderSizeReport", currentPath], refreshed);
          }
          return deleted;
        },
      );
      return res ?? 0;
    },
    [applyOptimisticRemoval, currentPath, protectedPaths, queryClient, runExclusiveOperation],
  );

  const shredItems = useCallback(
    async (paths: string[], method: ShredMethod = "dod3_pass"): Promise<number> => {
      if (paths.length === 0) return 0;
      const res = await runExclusiveOperation(
        { id: "folder_shred", label: "Shred Selected Files", route: "/folder-size" },
        async () => {
          if (!isTauriRuntime()) {
            await new Promise((r) => setTimeout(r, 200));
            applyOptimisticRemoval(paths);
            return paths.length;
          }
          const report = await commands.shredFiles(paths, method, protectedPaths);
          if (report.shredded_count >= paths.length) {
            applyOptimisticRemoval(paths);
          } else {
            const refreshed = await commands.inspectFolderSize(currentPath, protectedPaths);
            queryClient.setQueryData(["folderSizeReport", currentPath], refreshed);
          }
          return report.shredded_count;
        },
      );
      return res ?? 0;
    },
    [applyOptimisticRemoval, currentPath, protectedPaths, queryClient, runExclusiveOperation],
  );

  const emptyReport: FolderSizeReport = {
    root_path: currentPath,
    parent_path: currentPath.length > 3 ? currentPath.replace(/\\[^\\]+$/, "") || "C:\\" : null,
    total_size_bytes: 0,
    total_files: 0,
    total_folders: 0,
    scan_ms: 0,
    truncated: false,
    is_protected: false,
    items: [],
    breakdown: [],
  };

  return {
    currentPath,
    presets,
    report: reportQuery.data ?? emptyReport,
    isScanning: activeOperation?.id === "folder_size",
    isMutating:
      activeOperation?.id === "folder_trash" ||
      activeOperation?.id === "folder_perm_delete" ||
      activeOperation?.id === "folder_shred",
    progress,
    error: reportQuery.error,
    scanFolder,
    rescan,
    browseFolder,
    goUp,
    openInExplorer,
    moveToTrash,
    permanentDeleteItems,
    shredItems,
  };
}
