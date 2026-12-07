import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  commands,
  type DuplicateGroup,
  type DuplicateScanResult,
  type DuplicateStage,
} from "@/lib/bindings";
import { useAppStore } from "@/stores/appStore";

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

const PREVIEW_DUPLICATES: DuplicateScanResult = {
  total_duplicate_files: 6,
  reclaimable_bytes: 2_639_894_944,
  groups: [
    {
      hash: "b3-holiday",
      file_name: "holiday-2024.mp4",
      size_bytes: 1_288_490_188,
      reclaimable_bytes: 2_576_980_376,
      copies: [
        {
          path: "C:\\Users\\Raka\\Videos\\Trips",
          modified_unix: 1_760_000_000,
          keep_recommended: true,
        },
        {
          path: "C:\\Users\\Raka\\Downloads",
          modified_unix: 1_759_000_000,
          keep_recommended: false,
        },
        {
          path: "C:\\Users\\Raka\\Desktop\\old",
          modified_unix: 1_758_000_000,
          keep_recommended: false,
        },
      ],
    },
    {
      hash: "b3-report",
      file_name: "report-final.pdf",
      size_bytes: 50_331_648,
      reclaimable_bytes: 50_331_648,
      copies: [
        {
          path: "C:\\Users\\Raka\\Videos\\Trips",
          modified_unix: 1_760_000_000,
          keep_recommended: true,
        },
        {
          path: "C:\\Users\\Raka\\Downloads",
          modified_unix: 1_759_000_000,
          keep_recommended: false,
        },
      ],
    },
    {
      hash: "b3-img",
      file_name: "IMG_4821.jpg",
      size_bytes: 6_291_456,
      reclaimable_bytes: 18_874_368,
      copies: [
        {
          path: "C:\\Users\\Raka\\Videos\\Trips",
          modified_unix: 1_760_000_000,
          keep_recommended: true,
        },
        {
          path: "C:\\Users\\Raka\\Downloads",
          modified_unix: 1_759_000_000,
          keep_recommended: false,
        },
        {
          path: "C:\\Users\\Raka\\Desktop\\old",
          modified_unix: 1_758_000_000,
          keep_recommended: false,
        },
      ],
    },
  ],
};

function defaultSelectedPaths(groups: DuplicateGroup[]): string[] {
  return groups.flatMap((g) => g.copies.filter((c) => !c.keep_recommended).map((c) => c.path));
}

export function useDuplicateFinder() {
  const queryClient = useQueryClient();
  const protectedPaths = useAppStore((s) => s.protectedPaths);

  const [scanRoot, setScanRoot] = useState("C:\\Users");
  const [selectedPaths, setSelectedPaths] = useState<string[]>(() =>
    defaultSelectedPaths(PREVIEW_DUPLICATES.groups),
  );
  const [stage, setStage] = useState<DuplicateStage>("completed");
  const activeOperation = useAppStore((s) => s.activeOperation);
  const runExclusiveOperation = useAppStore((s) => s.runExclusiveOperation);
  const scanProgress = useAppStore((s) => s.dupProgress);
  const cleanProgress = useAppStore((s) => s.cleanProgress);

  useEffect(() => {
    if (scanProgress) {
      setStage(scanProgress.stage);
    }
  }, [scanProgress]);

  const scanQuery = useQuery({
    queryKey: ["duplicatesScan", scanRoot],
    enabled: false,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<DuplicateScanResult> => {
      if (!isTauriRuntime()) {
        return PREVIEW_DUPLICATES;
      }
      const res = await commands.scanDuplicates(scanRoot, 64, protectedPaths);
      setSelectedPaths(defaultSelectedPaths(res.groups));
      setStage("completed");
      return res;
    },
  });

  const groups = useMemo(() => scanQuery.data?.groups ?? [], [scanQuery.data?.groups]);

  const selectedBytes = useMemo(() => {
    let total = 0;
    for (const g of groups) {
      const count = g.copies.filter((c) => selectedPaths.includes(c.path)).length;
      total += count * (g.size_bytes ?? 0);
    }
    return total;
  }, [groups, selectedPaths]);

  const toggleCopy = useCallback((path: string) => {
    setSelectedPaths((prev) =>
      prev.includes(path) ? prev.filter((item) => item !== path) : [...prev, path],
    );
  }, []);

  const autoSelect = useCallback(() => {
    setSelectedPaths(defaultSelectedPaths(groups));
  }, [groups]);

  const rescan = useCallback(
    async (customPath?: string) => {
      const target = customPath ?? scanRoot;
      await runExclusiveOperation(
        { id: "duplicates_scan", label: "Duplicate Finder Scan", route: "/duplicates" },
        async () => {
          if (customPath) setScanRoot(customPath);
          setStage("size_group");
          if (!isTauriRuntime()) {
            await new Promise((r) => setTimeout(r, 150));
            setStage("partial_hash");
            await new Promise((r) => setTimeout(r, 150));
            setStage("full_hash");
            await new Promise((r) => setTimeout(r, 150));
            setStage("completed");
            queryClient.setQueryData(["duplicatesScan", target], PREVIEW_DUPLICATES);
            setSelectedPaths(defaultSelectedPaths(PREVIEW_DUPLICATES.groups));
            return;
          }
          const res = await commands.scanDuplicates(target, 64, protectedPaths);
          queryClient.setQueryData(["duplicatesScan", target], res);
          setSelectedPaths(defaultSelectedPaths(res.groups));
          setStage("completed");
        },
      );
    },
    [protectedPaths, queryClient, runExclusiveOperation, scanRoot],
  );

  const quarantineSelected = useCallback(async () => {
    if (selectedPaths.length === 0) return 0;
    const res = await runExclusiveOperation(
      { id: "duplicates_clean", label: "Quarantine Duplicates", route: "/duplicates" },
      async () => {
        if (!isTauriRuntime()) {
          await new Promise((r) => setTimeout(r, 250));
          const nextGroups = groups
            .map((g) => ({
              ...g,
              copies: g.copies.filter((c) => !selectedPaths.includes(c.path)),
            }))
            .filter((g) => g.copies.length > 1);
          queryClient.setQueryData<DuplicateScanResult>(["duplicatesScan", scanRoot], {
            total_duplicate_files: nextGroups.reduce((s, g) => s + g.copies.length - 1, 0),
            reclaimable_bytes: nextGroups.reduce((s, g) => s + (g.reclaimable_bytes ?? 0), 0),
            groups: nextGroups,
          });
          const removed = selectedPaths.length;
          setSelectedPaths([]);
          return removed;
        }

        const filesToClean = groups.flatMap((g) =>
          g.copies
            .filter((c) => selectedPaths.includes(c.path))
            .map((c) => ({
              path: c.path,
              size_bytes: g.size_bytes,
              modified_unix: c.modified_unix,
              category_id: "duplicates",
            })),
        );
        const report = await commands.executeClean(
          {
            files: filesToClean,
            mode: "quarantine",
            dry_run: false,
            retention_days: 7,
          },
          protectedPaths,
        );
        const nextGroups = groups
          .map((g) => ({
            ...g,
            copies: g.copies.filter((c) => !selectedPaths.includes(c.path)),
          }))
          .filter((g) => g.copies.length > 1);
        queryClient.setQueryData<DuplicateScanResult>(["duplicatesScan", scanRoot], {
          total_duplicate_files: nextGroups.reduce((s, g) => s + g.copies.length - 1, 0),
          reclaimable_bytes: nextGroups.reduce((s, g) => s + (g.reclaimable_bytes ?? 0), 0),
          groups: nextGroups,
        });
        setSelectedPaths([]);
        return report.processed_count ?? 0;
      },
    );
    return res ?? 0;
  }, [groups, protectedPaths, queryClient, runExclusiveOperation, scanRoot, selectedPaths]);

  return {
    scan: scanQuery.data,
    groups,
    selectedPaths,
    selectedBytes,
    stage,
    isLoading: false,
    isScanning: activeOperation?.id === "duplicates_scan",
    isCleaning: activeOperation?.id === "duplicates_clean",
    scanProgress,
    cleanProgress,
    toggleCopy,
    autoSelect,
    rescan,
    quarantineSelected,
  };
}
