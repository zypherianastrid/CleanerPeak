import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  commands,
  type DiskAnalysisResult,
  type DriveInfo,
  type EmptyOrBrokenItem,
  type LargeOldFileItem,
  type ShredMethod,
} from "@/lib/bindings";
import { useAppStore } from "@/stores/appStore";

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

const PREVIEW_DRIVES: DriveInfo[] = [
  {
    name: "C:\\ (Windows)",
    mount_point: "C:\\",
    file_system: "NTFS",
    total_bytes: 511_101_108_224,
    available_bytes: 252_329_361_408,
    used_bytes: 258_771_746_816,
  },
];

const PREVIEW_ANALYSIS: DiskAnalysisResult = {
  root_path: "C:\\",
  total_scanned_bytes: 258_771_746_816,
  tree: {
    name: "C:\\",
    path: "C:\\",
    size_bytes: 258_771_746_816,
    file_count: 148_200,
    children: [
      {
        name: "Users",
        path: "C:\\Users",
        size_bytes: 92_341_796_864,
        file_count: 42_100,
        children: [
          {
            name: "Videos",
            path: "C:\\Users\\User\\Videos",
            size_bytes: 40_802_189_312,
            file_count: 184,
            children: [],
          },
          {
            name: "Downloads",
            path: "C:\\Users\\User\\Downloads",
            size_bytes: 9_663_676_416,
            file_count: 412,
            children: [],
          },
        ],
      },
      {
        name: "Games",
        path: "C:\\Games",
        size_bytes: 68_719_476_736,
        file_count: 24_800,
        children: [
          {
            name: "Steam",
            path: "C:\\Games\\Steam",
            size_bytes: 68_719_476_736,
            file_count: 24_800,
            children: [],
          },
        ],
      },
      {
        name: "Windows",
        path: "C:\\Windows",
        size_bytes: 45_097_156_608,
        file_count: 54_000,
        children: [],
      },
      {
        name: "Program Files",
        path: "C:\\Program Files",
        size_bytes: 33_285_996_544,
        file_count: 18_200,
        children: [],
      },
      {
        name: "Other",
        path: "C:\\",
        size_bytes: 19_327_352_832,
        file_count: 9_100,
        children: [],
      },
    ],
  },
  largest_folders: [
    {
      name: "C:\\Users\\User\\Videos",
      path: "C:\\Users\\User\\Videos",
      size_bytes: 40_802_189_312,
    },
    { name: "C:\\Games\\Steam", path: "C:\\Games\\Steam", size_bytes: 68_719_476_736 },
    { name: "C:\\Windows\\WinSxS", path: "C:\\Windows\\WinSxS", size_bytes: 12_884_901_888 },
    {
      name: "C:\\Users\\User\\Downloads",
      path: "C:\\Users\\User\\Downloads",
      size_bytes: 9_663_676_416,
    },
  ],
};

const PREVIEW_LARGE_FILES: LargeOldFileItem[] = [
  {
    path: "C:\\Users\\User\\Downloads\\ubuntu-24.04-desktop.iso",
    name: "ubuntu-24.04-desktop.iso",
    size_bytes: 5_905_580_032,
    modified_unix: 1_750_000_000,
    age_days: 124,
  },
  {
    path: "C:\\Users\\User\\Videos\\recording_4k.mkv",
    name: "recording_4k.mkv",
    size_bytes: 3_435_973_836,
    modified_unix: 1_755_000_000,
    age_days: 68,
  },
];

const PREVIEW_EMPTY_ITEMS: EmptyOrBrokenItem[] = [
  {
    path: "C:\\Users\\User\\Downloads\\temp_extract",
    kind: "empty_folder",
    reason: "Directory contains 0 files or subfolders",
  },
  {
    path: "C:\\Users\\User\\Desktop\\Old App.lnk",
    kind: "broken_shortcut",
    reason: "Target not found: C:\\Program Files\\OldApp\\old.exe",
  },
];

export function useDiskTools() {
  const queryClient = useQueryClient();
  const protectedPaths = useAppStore((s) => s.protectedPaths);

  const [selectedDrive, setSelectedDrive] = useState("C:\\");
  const [currentPath, setCurrentPath] = useState("C:\\");
  const [pathStack, setPathStack] = useState<string[]>(["C:\\"]);
  const [largeFiles, setLargeFiles] = useState<LargeOldFileItem[]>(PREVIEW_LARGE_FILES);
  const [emptyItems, setEmptyItems] = useState<EmptyOrBrokenItem[]>(PREVIEW_EMPTY_ITEMS);
  const [isScanning, setIsScanning] = useState(false);

  const drivesQuery = useQuery({
    queryKey: ["drives"],
    queryFn: async (): Promise<DriveInfo[]> => {
      if (!isTauriRuntime()) return PREVIEW_DRIVES;
      const list = await commands.listDrives();
      if (list.length > 0 && list[0] && !list.some((d) => d.mount_point === selectedDrive)) {
        setSelectedDrive(list[0].mount_point);
        setCurrentPath(list[0].mount_point);
        setPathStack([list[0].mount_point]);
      }
      return list;
    },
  });

  const analysisQuery = useQuery({
    queryKey: ["diskAnalysis", currentPath],
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<DiskAnalysisResult> => {
      if (!isTauriRuntime()) {
        if (currentPath === "C:\\") return PREVIEW_ANALYSIS;
        const match = PREVIEW_ANALYSIS.tree.children.find((c) => c.path === currentPath);
        if (match) {
          return {
            root_path: match.path,
            total_scanned_bytes: match.size_bytes,
            tree: match,
            largest_folders: match.children.map((c) => ({
              name: c.path,
              path: c.path,
              size_bytes: c.size_bytes,
            })),
          };
        }
        return PREVIEW_ANALYSIS;
      }
      return commands.analyzeDisk(currentPath, 2);
    },
  });

  const activeDriveInfo =
    (drivesQuery.data ?? PREVIEW_DRIVES).find((d) => d.mount_point === selectedDrive) ??
    PREVIEW_DRIVES[0]!;

  const selectDrive = useCallback((mount: string) => {
    setSelectedDrive(mount);
    setCurrentPath(mount);
    setPathStack([mount]);
  }, []);

  const drillDown = useCallback((path: string) => {
    setCurrentPath(path);
    setPathStack((prev) => (prev.includes(path) ? prev : [...prev, path]));
  }, []);

  const navigateBreadcrumb = useCallback((index: number) => {
    setPathStack((prev) => {
      const next = prev.slice(0, index + 1);
      const target = next[next.length - 1];
      if (target) setCurrentPath(target);
      return next;
    });
  }, []);

  const rescanDisk = useCallback(async () => {
    setIsScanning(true);
    try {
      await queryClient.invalidateQueries({ queryKey: ["diskAnalysis", currentPath] });
    } finally {
      setIsScanning(false);
    }
  }, [currentPath, queryClient]);

  const scanLargeOld = useCallback(
    async (minSizeMb: number, minAgeDays: number) => {
      setIsScanning(true);
      try {
        if (!isTauriRuntime()) {
          setLargeFiles(
            PREVIEW_LARGE_FILES.filter(
              (f) => (f.size_bytes ?? 0) >= minSizeMb * 1024 * 1024 && f.age_days >= minAgeDays,
            ),
          );
          return;
        }
        const items = await commands.findLargeAndOldFiles(
          currentPath,
          minSizeMb,
          minAgeDays,
          protectedPaths,
        );
        setLargeFiles(items);
      } finally {
        setIsScanning(false);
      }
    },
    [currentPath, protectedPaths],
  );

  const scanEmptyBroken = useCallback(async () => {
    setIsScanning(true);
    try {
      if (!isTauriRuntime()) {
        setEmptyItems(PREVIEW_EMPTY_ITEMS);
        return;
      }
      const items = await commands.findEmptyAndBroken(currentPath, protectedPaths);
      setEmptyItems(items);
    } finally {
      setIsScanning(false);
    }
  }, [currentPath, protectedPaths]);

  const removeEmptyItems = useCallback(
    async (paths: string[]) => {
      if (!isTauriRuntime()) {
        setEmptyItems((prev) => prev.filter((item) => !paths.includes(item.path)));
        return paths.length;
      }
      const count = await commands.deleteEmptyOrBroken(paths, protectedPaths);
      setEmptyItems((prev) => prev.filter((item) => !paths.includes(item.path)));
      return count;
    },
    [protectedPaths],
  );

  const shredPaths = useCallback(
    async (paths: string[], method: ShredMethod) => {
      if (!isTauriRuntime()) {
        return {
          shredded_count: paths.length,
          skipped_protected: 0,
          failed_count: 0,
          shredded_bytes: 1_048_576,
        };
      }
      return commands.shredFiles(paths, method, protectedPaths);
    },
    [protectedPaths],
  );

  const wipeFreeSpace = useCallback(
    async (maxMb: number, method: ShredMethod, dryRun: boolean) => {
      if (!isTauriRuntime()) {
        return {
          drive_root: selectedDrive,
          method,
          wiped_bytes: maxMb * 1024 * 1024,
          dry_run: dryRun,
        };
      }
      return commands.wipeFreeSpace(selectedDrive, maxMb, method, dryRun);
    },
    [selectedDrive],
  );

  return {
    drives: drivesQuery.data ?? PREVIEW_DRIVES,
    activeDriveInfo,
    selectedDrive,
    currentPath,
    pathStack,
    analysis: analysisQuery.data ?? PREVIEW_ANALYSIS,
    largeFiles,
    emptyItems,
    isScanning,
    selectDrive,
    drillDown,
    navigateBreadcrumb,
    rescanDisk,
    scanLargeOld,
    scanEmptyBroken,
    removeEmptyItems,
    shredPaths,
    wipeFreeSpace,
  };
}
