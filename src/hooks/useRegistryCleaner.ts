import { useCallback, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  commands,
  type FixRegistryReport,
  type RegistryBackupSummary,
  type RegistryIssue,
  type RegistryScanResult,
} from "@/lib/bindings";
import { useAppStore } from "@/stores/appStore";

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

const PREVIEW_ISSUES: RegistryIssue[] = [
  {
    id: "reg-1",
    title: "Missing shared DLL",
    category: "shared_dll",
    severity: "low",
    hive: "HKLM",
    key_path: "SOFTWARE\\Classes\\CLSID\\4F1A-8820",
    value_name: "InprocServer32",
    value_data: "C:\\Program Files\\LegacyApp\\shared.dll",
    display_path: "HKLM\\SOFTWARE\\Classes\\CLSID\\4F1A-…",
    reason: "Referenced DLL does not exist",
  },
  {
    id: "reg-2",
    title: "Invalid file extension",
    category: "file_extension",
    severity: "low",
    hive: "HKCR",
    key_path: ".tmp123",
    value_name: "",
    value_data: "tmp123_auto_file",
    display_path: "HKCR\\.tmp123",
    reason: "No associated application",
  },
  {
    id: "reg-3",
    title: "Obsolete uninstall entry",
    category: "uninstall_entry",
    severity: "medium",
    hive: "HKLM",
    key_path: "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\OldApp",
    value_name: "InstallLocation",
    value_data: "C:\\Program Files\\OldApp",
    display_path: "HKLM\\…\\Uninstall\\OldApp",
    reason: "Install directory missing",
  },
  {
    id: "reg-4",
    title: "Broken startup reference",
    category: "startup_reference",
    severity: "medium",
    hive: "HKCU",
    key_path: "Software\\Microsoft\\Windows\\CurrentVersion\\Run",
    value_name: "Updater",
    value_data: "C:\\Users\\User\\AppData\\Local\\OldUpdater\\updater.exe",
    display_path: "HKCU\\…\\Run\\Updater",
    reason: "Target executable missing",
  },
  {
    id: "reg-5",
    title: "Orphaned app path",
    category: "app_path",
    severity: "low",
    hive: "HKLM",
    key_path: "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\legacy.exe",
    value_name: "",
    value_data: "C:\\Tools\\legacy.exe",
    display_path: "HKLM\\…\\App Paths\\legacy.exe",
    reason: "Executable missing",
  },
];

export function useRegistryCleaner() {
  const queryClient = useQueryClient();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const activeOperation = useAppStore((s) => s.activeOperation);
  const runExclusiveOperation = useAppStore((s) => s.runExclusiveOperation);

  const scanQuery = useQuery({
    queryKey: ["registryScan"],
    enabled: false,
    queryFn: async (): Promise<RegistryScanResult> => {
      if (!isTauriRuntime()) {
        return {
          issue_count: PREVIEW_ISSUES.length,
          issues: PREVIEW_ISSUES,
          backup_ready: true,
        };
      }
      const res = await commands.scanRegistry();
      setSelectedIds(res.issues.map((i) => i.id));
      return res;
    },
  });

  const rescan = useCallback(async () => {
    await runExclusiveOperation(
      { id: "registry_scan", label: "Registry Scan", route: "/registry" },
      async () => {
        if (!isTauriRuntime()) {
          await new Promise((r) => setTimeout(r, 250));
          const preview = {
            issue_count: PREVIEW_ISSUES.length,
            issues: PREVIEW_ISSUES,
            backup_ready: true,
          };
          queryClient.setQueryData(["registryScan"], preview);
          setSelectedIds(PREVIEW_ISSUES.map((i) => i.id));
          return;
        }
        const res = await commands.scanRegistry();
        queryClient.setQueryData(["registryScan"], res);
        setSelectedIds(res.issues.map((i) => i.id));
      },
    );
  }, [queryClient, runExclusiveOperation]);

  const backupsQuery = useQuery({
    queryKey: ["registryBackups"],
    queryFn: async (): Promise<RegistryBackupSummary[]> => {
      if (!isTauriRuntime()) {
        return queryClient.getQueryData<RegistryBackupSummary[]>(["registryBackups"]) ?? [];
      }
      return commands.listRegistryBackups();
    },
  });

  const issues = useMemo(() => scanQuery.data?.issues ?? [], [scanQuery.data?.issues]);

  const toggleIssue = useCallback((id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }, []);

  const fixSelected = useCallback(async (): Promise<FixRegistryReport> => {
    const res = await runExclusiveOperation(
      { id: "registry_fix", label: "Registry Fix", route: "/registry" },
      async () => {
        const targetIssues = issues.filter((i) => selectedIds.includes(i.id));
        if (!isTauriRuntime()) {
          await new Promise((r) => setTimeout(r, 250));
          const backupId = `reg-bk-${Date.now()}`;
          const backupEntry: RegistryBackupSummary = {
            backup_id: backupId,
            created_unix: Math.floor(Date.now() / 1000),
            entry_count: targetIssues.length,
            reg_file_path: `C:\\Users\\User\\AppData\\Local\\CleanerPeak\\registry_backups\\${backupId}.reg`,
            restored: false,
          };
          queryClient.setQueryData<RegistryBackupSummary[]>(["registryBackups"], (prev = []) => [
            backupEntry,
            ...prev,
          ]);
          const remaining = issues.filter((i) => !selectedIds.includes(i.id));
          queryClient.setQueryData<RegistryScanResult>(["registryScan"], {
            issue_count: remaining.length,
            issues: remaining,
            backup_ready: true,
          });
          setSelectedIds(remaining.map((i) => i.id));
          return {
            backup_id: backupId,
            dry_run: false,
            fixed_count: targetIssues.length,
            failed_count: 0,
          };
        }
        const report = await commands.fixRegistryIssues(targetIssues, false);
        const remaining = issues.filter((i) => !selectedIds.includes(i.id));
        queryClient.setQueryData<RegistryScanResult>(["registryScan"], {
          issue_count: remaining.length,
          issues: remaining,
          backup_ready: true,
        });
        setSelectedIds(remaining.map((i) => i.id));
        void queryClient.invalidateQueries({ queryKey: ["registryBackups"] });
        return report;
      },
    );
    return (
      res ?? {
        backup_id: null,
        dry_run: false,
        fixed_count: 0,
        failed_count: 0,
      }
    );
  }, [issues, queryClient, runExclusiveOperation, selectedIds]);

  const restoreBackup = useCallback(
    async (backupId: string) => {
      if (!isTauriRuntime()) {
        queryClient.setQueryData<RegistryBackupSummary[]>(["registryBackups"], (prev = []) =>
          prev.map((b) => (b.backup_id === backupId ? { ...b, restored: true } : b)),
        );
        queryClient.setQueryData<RegistryScanResult>(["registryScan"], {
          issue_count: PREVIEW_ISSUES.length,
          issues: PREVIEW_ISSUES,
          backup_ready: true,
        });
        setSelectedIds(PREVIEW_ISSUES.map((i) => i.id));
        return;
      }
      await commands.restoreRegistryBackup(backupId);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["registryScan"] }),
        queryClient.invalidateQueries({ queryKey: ["registryBackups"] }),
      ]);
    },
    [queryClient],
  );

  return {
    scan: scanQuery.data,
    issues,
    selectedIds,
    backups: backupsQuery.data ?? [],
    isLoading: false,
    isScanning: activeOperation?.id === "registry_scan",
    isFixing: activeOperation?.id === "registry_fix",
    rescan,
    toggleIssue,
    fixSelected,
    restoreBackup,
  };
}
