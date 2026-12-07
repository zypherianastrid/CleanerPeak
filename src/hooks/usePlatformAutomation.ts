import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  commands,
  type ElevationStatus,
  type ExportFormat,
  type ExportReportResult,
  type PrivacyTweakItem,
  type ProfileExportResult,
  type ScheduleCadence,
  type SchedulerConfig,
  type UpdateCheckResult,
} from "@/lib/bindings";
import { DEFAULT_SETTINGS, useAppStore, type PersistedSettings } from "@/stores/appStore";

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

const PREVIEW_SCHEDULER: SchedulerConfig = {
  enabled: true,
  cadence: "weekly",
  day_of_week: "Sunday",
  hour: 9,
  minute: 0,
  notify_after_clean: true,
  idle_only: false,
  idle_minutes: 10,
  last_run_unix: null,
  next_run_summary: "Every Sunday, 09:00",
};

const PREVIEW_TWEAKS: PrivacyTweakItem[] = [
  {
    id: "advertising_id",
    title: "Disable Windows Advertising ID",
    description: "Prevent apps from using your Windows advertising ID for cross-app profiling.",
    enabled: true,
    reversible: true,
  },
  {
    id: "tailored_experiences",
    title: "Disable Tailored Diagnostic Experiences",
    description: "Stop Windows diagnostic data from personalizing tips and recommendations.",
    enabled: false,
    reversible: true,
  },
  {
    id: "start_suggestions",
    title: "Disable Start Menu Suggestions",
    description: "Hide promoted app suggestions inside the Windows Start menu.",
    enabled: false,
    reversible: true,
  },
];

export function usePlatformAutomation() {
  const queryClient = useQueryClient();
  const [isBusy, setIsBusy] = useState(false);
  const [lastExport, setLastExport] = useState<ExportReportResult | null>(null);
  const [lastProfileExport, setLastProfileExport] = useState<ProfileExportResult | null>(null);
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null);

  const schedulerQuery = useQuery({
    queryKey: ["schedulerConfig"],
    queryFn: async (): Promise<SchedulerConfig> =>
      isTauriRuntime() ? commands.getSchedulerConfig() : PREVIEW_SCHEDULER,
  });

  const tweaksQuery = useQuery({
    queryKey: ["privacyTweaks"],
    queryFn: async (): Promise<PrivacyTweakItem[]> =>
      isTauriRuntime() ? commands.listPrivacyTweaks() : PREVIEW_TWEAKS,
  });

  const elevationQuery = useQuery({
    queryKey: ["elevationStatus"],
    queryFn: async (): Promise<ElevationStatus> =>
      isTauriRuntime() ? commands.getElevationStatus() : { is_admin: false, platform: "windows" },
  });

  const saveScheduler = useCallback(
    async (partial: Partial<SchedulerConfig>) => {
      const current = schedulerQuery.data ?? PREVIEW_SCHEDULER;
      const next: SchedulerConfig = { ...current, ...partial };
      const cadence: ScheduleCadence = next.cadence;
      const summary = !next.enabled
        ? "Paused"
        : cadence === "daily"
          ? `Every day, ${String(next.hour).padStart(2, "0")}:${String(next.minute).padStart(2, "0")}`
          : cadence === "weekly"
            ? `Every ${next.day_of_week}, ${String(next.hour).padStart(2, "0")}:${String(next.minute).padStart(2, "0")}`
            : "Manual trigger only";
      const normalized = { ...next, next_run_summary: summary };

      if (!isTauriRuntime()) {
        queryClient.setQueryData(["schedulerConfig"], normalized);
        return normalized;
      }
      const saved = await commands.saveSchedulerConfig(normalized);
      queryClient.setQueryData(["schedulerConfig"], saved);
      return saved;
    },
    [queryClient, schedulerQuery.data],
  );

  const runScheduledNow = useCallback(async () => {
    setIsBusy(true);
    try {
      if (!isTauriRuntime()) {
        await new Promise((r) => setTimeout(r, 200));
        const current = schedulerQuery.data ?? PREVIEW_SCHEDULER;
        const updated: SchedulerConfig = {
          ...current,
          last_run_unix: Math.floor(Date.now() / 1000),
        };
        queryClient.setQueryData(["schedulerConfig"], updated);
        return updated;
      }
      const res = await commands.runScheduledCleanNow();
      queryClient.setQueryData(["schedulerConfig"], res);
      await queryClient.invalidateQueries({ queryKey: ["monitorHistory"] });
      return res;
    } finally {
      setIsBusy(false);
    }
  }, [queryClient, schedulerQuery.data]);

  const exportSystemReport = useCallback(async (format: ExportFormat) => {
    setIsBusy(true);
    try {
      if (!isTauriRuntime()) {
        const preview =
          format === "json"
            ? JSON.stringify({ total_sessions: 24, total_bytes_freed: 18_450_000_000 }, null, 2)
            : format === "csv"
              ? 'id,timestamp_unix,action_kind,items_cleaned,bytes_freed\nhist-1,1733300000,"Junk Cleaner",842,1940000000'
              : "# CleanerPeak System & Cleaning Report\n\n- **Total Sessions**: 24\n- **Total Space Freed**: 17.2 GB";
        const result: ExportReportResult = {
          path: `Downloads/CleanerPeakReports/cleanerpeak-report.${format === "markdown" ? "md" : format}`,
          format,
          record_count: 3,
          preview_content: preview,
        };
        setLastExport(result);
        return result;
      }
      const res = await commands.exportReport(format);
      setLastExport(res);
      return res;
    } finally {
      setIsBusy(false);
    }
  }, []);

  const togglePrivacyTweak = useCallback(
    async (id: string, enabled: boolean) => {
      if (!isTauriRuntime()) {
        queryClient.setQueryData<PrivacyTweakItem[]>(["privacyTweaks"], (prev = PREVIEW_TWEAKS) =>
          prev.map((item) => (item.id === id ? { ...item, enabled } : item)),
        );
        return;
      }
      const updated = await commands.setPrivacyTweak(id, enabled);
      queryClient.setQueryData(["privacyTweaks"], updated);
    },
    [queryClient],
  );

  const checkForUpdates = useCallback(async () => {
    setIsBusy(true);
    try {
      if (!isTauriRuntime()) {
        const res: UpdateCheckResult = {
          current_version: "0.2.0",
          latest_version: "0.2.0",
          update_available: false,
          channel: "stable",
          notes: "CleanerPeak is running the latest verified release.",
        };
        setUpdateResult(res);
        return res;
      }
      const res = await commands.checkAppUpdate();
      setUpdateResult(res);
      return res;
    } finally {
      setIsBusy(false);
    }
  }, []);

  const relaunchAdmin = useCallback(async () => {
    if (!isTauriRuntime()) return false;
    return commands.relaunchAsAdmin();
  }, []);

  const toggleWidgetWindow = useCallback(async () => {
    if (!isTauriRuntime()) return true;
    return commands.toggleMiniWidget();
  }, []);

  const exportProfile = useCallback(async (): Promise<ProfileExportResult> => {
    const state = useAppStore.getState();
    const settingsPayload: PersistedSettings = {
      theme: state.theme,
      accentMode: state.accentMode,
      customAccentHex: state.customAccentHex,
      language: state.language,
      reduceMotion: state.reduceMotion,
      sidebarCollapsed: state.sidebarCollapsed,
      runAtStartup: state.runAtStartup,
      autoCleanSchedule: state.autoCleanSchedule,
      notifications: state.notifications,
      quarantineFiles: state.quarantineFiles,
      backupRegistry: state.backupRegistry,
      protectedPaths: state.protectedPaths,
      cookieWhitelist: state.cookieWhitelist,
    };
    const settingsJson = JSON.stringify(settingsPayload);
    if (!isTauriRuntime()) {
      const content = JSON.stringify(
        {
          schema_version: 1,
          settings_json: settingsJson,
          scheduler: schedulerQuery.data ?? PREVIEW_SCHEDULER,
        },
        null,
        2,
      );
      const res: ProfileExportResult = {
        path: "Downloads/CleanerPeakReports/cleanerpeak-profile.json",
        json_content: content,
      };
      setLastProfileExport(res);
      return res;
    }
    const res = await commands.exportSettingsProfile(settingsJson);
    setLastProfileExport(res);
    return res;
  }, [schedulerQuery.data]);

  const importProfile = useCallback(
    async (rawJson: string) => {
      if (!isTauriRuntime()) {
        const parsed = JSON.parse(rawJson) as {
          schema_version?: number;
          settings_json?: string;
          scheduler?: SchedulerConfig;
        };
        if (parsed.schema_version !== 1 || !parsed.settings_json) {
          throw new Error("Invalid CleanerPeak profile JSON (schema_version must be 1)");
        }
        const settingsParsed = JSON.parse(parsed.settings_json) as Partial<PersistedSettings>;
        useAppStore.getState().applyImportedSettings({ ...DEFAULT_SETTINGS, ...settingsParsed });
        if (parsed.scheduler) {
          queryClient.setQueryData(["schedulerConfig"], parsed.scheduler);
        }
        return;
      }
      const res = await commands.importSettingsProfile(rawJson);
      const settingsParsed = JSON.parse(res.settings_json) as Partial<PersistedSettings>;
      useAppStore.getState().applyImportedSettings({ ...DEFAULT_SETTINGS, ...settingsParsed });
      queryClient.setQueryData(["schedulerConfig"], res.scheduler);
    },
    [queryClient],
  );

  return {
    scheduler: schedulerQuery.data ?? PREVIEW_SCHEDULER,
    tweaks: tweaksQuery.data ?? PREVIEW_TWEAKS,
    elevation: elevationQuery.data ?? { is_admin: false, platform: "windows" },
    lastExport,
    lastProfileExport,
    updateResult,
    isBusy,
    saveScheduler,
    runScheduledNow,
    exportSystemReport,
    exportProfile,
    importProfile,
    togglePrivacyTweak,
    checkForUpdates,
    relaunchAdmin,
    toggleWidgetWindow,
  };
}
