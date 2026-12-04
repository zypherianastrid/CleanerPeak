import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { open } from "@tauri-apps/plugin-dialog";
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
    is_protected: normalized.toLowerCase().includes("\\windows"),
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

export function useFolderSize() {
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
  const defaultPath = presets[0]?.path ?? "C:\\Users\\User\\Downloads";

  const [currentPath, setCurrentPath] = useState<string>(defaultPath);
  const [isMutating, setIsMutating] = useState(false);

  const reportQuery = useQuery({
    queryKey: ["folderSizeReport", currentPath],
    staleTime: 2 * 60_000,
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
      setCurrentPath(trimmed);
      await queryClient.invalidateQueries({ queryKey: ["folderSizeReport", trimmed] });
    },
    [queryClient],
  );

  const rescan = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ["folderSizeReport", currentPath] });
  }, [currentPath, queryClient]);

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

  const moveToTrash = useCallback(
    async (paths: string[]): Promise<number> => {
      if (paths.length === 0) return 0;
      setIsMutating(true);
      try {
        if (!isTauriRuntime()) {
          await new Promise((r) => setTimeout(r, 200));
          const removeSet = new Set(paths);
          queryClient.setQueryData<FolderSizeReport>(["folderSizeReport", currentPath], (prev) => {
            if (!prev) return prev;
            const remaining = prev.items.filter((i) => !removeSet.has(i.path));
            const totalSize = remaining.reduce((acc, i) => acc + (i.size_bytes ?? 0), 0);
            return {
              ...prev,
              items: remaining,
              total_size_bytes: totalSize,
            };
          });
          return paths.length;
        }
        const moved = await commands.moveItemsToTrash(paths, protectedPaths);
        await queryClient.invalidateQueries({ queryKey: ["folderSizeReport", currentPath] });
        return moved;
      } finally {
        setIsMutating(false);
      }
    },
    [currentPath, protectedPaths, queryClient],
  );

  const shredItems = useCallback(
    async (paths: string[], method: ShredMethod = "dod3_pass"): Promise<number> => {
      if (paths.length === 0) return 0;
      setIsMutating(true);
      try {
        if (!isTauriRuntime()) {
          await new Promise((r) => setTimeout(r, 200));
          const removeSet = new Set(paths);
          queryClient.setQueryData<FolderSizeReport>(["folderSizeReport", currentPath], (prev) => {
            if (!prev) return prev;
            const remaining = prev.items.filter((i) => !removeSet.has(i.path));
            const totalSize = remaining.reduce((acc, i) => acc + (i.size_bytes ?? 0), 0);
            return {
              ...prev,
              items: remaining,
              total_size_bytes: totalSize,
            };
          });
          return paths.length;
        }
        const report = await commands.shredFiles(paths, method, protectedPaths);
        await queryClient.invalidateQueries({ queryKey: ["folderSizeReport", currentPath] });
        return report.shredded_count;
      } finally {
        setIsMutating(false);
      }
    },
    [currentPath, protectedPaths, queryClient],
  );

  return {
    currentPath,
    presets,
    report: reportQuery.data ?? buildGenericPreviewReport(currentPath),
    isScanning: reportQuery.isFetching || reportQuery.isLoading,
    isMutating,
    error: reportQuery.error,
    scanFolder,
    rescan,
    browseFolder,
    goUp,
    openInExplorer,
    moveToTrash,
    shredItems,
  };
}
