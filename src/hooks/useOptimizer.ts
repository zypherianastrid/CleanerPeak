import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  commands,
  type ContextMenuEntry,
  type InstalledApp,
  type OutdatedApp,
  type ProcessOverview,
  type ScheduledTaskEntry,
  type StartupOverview,
  type SystemServiceEntry,
} from "@/lib/bindings";
import { useAppStore } from "@/stores/appStore";

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

const PREVIEW_STARTUP: StartupOverview = {
  current_boot_seconds: 38,
  optimized_boot_seconds: 24,
  items: [
    {
      id: "hkcu:Discord",
      name: "Discord",
      publisher: "Discord Inc.",
      command: "Discord.exe --start-minimized",
      source: "registry_run",
      impact: "high",
      impact_seconds: 6,
      enabled: true,
    },
    {
      id: "hkcu:Steam",
      name: "Steam Client",
      publisher: "Valve",
      command: "steam.exe -silent",
      source: "registry_run",
      impact: "high",
      impact_seconds: 6,
      enabled: true,
    },
    {
      id: "hkcu:Spotify",
      name: "Spotify",
      publisher: "Spotify AB",
      command: "Spotify.exe",
      source: "registry_run",
      impact: "medium",
      impact_seconds: 3,
      enabled: true,
    },
    {
      id: "hkcu:Teams",
      name: "Microsoft Teams",
      publisher: "Microsoft",
      command: "ms-teams.exe",
      source: "registry_run",
      impact: "high",
      impact_seconds: 6,
      enabled: false,
    },
    {
      id: "hkcu:OneDrive",
      name: "OneDrive",
      publisher: "Microsoft",
      command: "OneDrive.exe /background",
      source: "registry_run",
      impact: "low",
      impact_seconds: 1,
      enabled: true,
    },
    {
      id: "hkcu:AdobeUpdater",
      name: "Adobe Updater",
      publisher: "Adobe",
      command: "AdobeARM.exe",
      source: "registry_run",
      impact: "medium",
      impact_seconds: 3,
      enabled: false,
    },
  ],
};

const PREVIEW_PROCESSES: ProcessOverview = {
  total_processes: 148,
  ram_usage_percent: 61,
  reclaimable_ram_bytes: 1_932_735_283,
  processes: [
    {
      pid: 4120,
      name: "chrome.exe",
      cpu_percent: 8.2,
      memory_bytes: 1_503_238_553,
      status: "Running",
      is_protected: false,
    },
    {
      pid: 6204,
      name: "Code.exe",
      cpu_percent: 4.1,
      memory_bytes: 859_832_320,
      status: "Running",
      is_protected: false,
    },
    {
      pid: 7412,
      name: "Discord.exe",
      cpu_percent: 2.3,
      memory_bytes: 429_916_160,
      status: "Idle",
      is_protected: false,
    },
    {
      pid: 8104,
      name: "steam.exe",
      cpu_percent: 1.1,
      memory_bytes: 272_629_760,
      status: "Idle",
      is_protected: false,
    },
    {
      pid: 9308,
      name: "Teams.exe",
      cpu_percent: 0.4,
      memory_bytes: 325_058_560,
      status: "Suspended",
      is_protected: false,
    },
  ],
};

const PREVIEW_APPS: InstalledApp[] = [
  {
    id: "adobe-reader",
    name: "Adobe Reader",
    publisher: "Adobe",
    version: "24.002",
    install_date: "Mar 2024",
    size_bytes: 671_088_640,
    uninstall_string: "",
    install_location: "C:\\Program Files\\Adobe\\Acrobat DC",
  },
  {
    id: "ccleaner-free",
    name: "CCleaner Free",
    publisher: "Piriform",
    version: "6.22",
    install_date: "Jan 2023",
    size_bytes: 220_200_960,
    uninstall_string: "",
    install_location: "C:\\Program Files\\CCleaner",
  },
  {
    id: "zoom",
    name: "Zoom Workplace",
    publisher: "Zoom",
    version: "6.1.0",
    install_date: "Aug 2025",
    size_bytes: 398_458_880,
    uninstall_string: "",
    install_location: "C:\\Program Files\\Zoom",
  },
  {
    id: "vlc",
    name: "VLC media player",
    publisher: "VideoLAN",
    version: "3.0.21",
    install_date: "Feb 2025",
    size_bytes: 125_829_120,
    uninstall_string: "",
    install_location: "C:\\Program Files\\VideoLAN\\VLC",
  },
  {
    id: "notepadpp",
    name: "Notepad++",
    publisher: "Notepad++ Team",
    version: "8.7.1",
    install_date: "Nov 2025",
    size_bytes: 14_680_064,
    uninstall_string: "",
    install_location: "C:\\Program Files\\Notepad++",
  },
];

const PREVIEW_UPDATES: OutdatedApp[] = [
  {
    id: "7zip.7zip",
    name: "7-Zip 24.08",
    current_version: "24.08",
    available_version: "24.09",
    source: "winget",
  },
  {
    id: "Git.Git",
    name: "Git",
    current_version: "2.45.1",
    available_version: "2.47.0",
    source: "winget",
  },
];

const PREVIEW_SERVICES: SystemServiceEntry[] = [
  {
    name: "Spooler",
    display_name: "Print Spooler",
    status: "Ready",
    start_mode: "Automatic",
    is_protected: false,
  },
  {
    name: "WinDefend",
    display_name: "Microsoft Defender Antivirus",
    status: "Ready",
    start_mode: "Automatic",
    is_protected: true,
  },
  {
    name: "DiagTrack",
    display_name: "Connected User Experiences and Telemetry",
    status: "Ready",
    start_mode: "Automatic",
    is_protected: false,
  },
];

const PREVIEW_TASKS: ScheduledTaskEntry[] = [
  {
    name: "AdobeGCInvoker-1.0",
    path: "\\AdobeGCInvoker-1.0",
    state: "Ready",
    enabled: true,
  },
  {
    name: "GoogleUpdaterTask",
    path: "\\GoogleUpdaterTask",
    state: "Ready",
    enabled: true,
  },
];

const PREVIEW_CONTEXT_MENU: ContextMenuEntry[] = [
  {
    id: "*\\7-Zip",
    name: "7-Zip Shell Extension",
    scope: "All files (*)",
    registry_path: "HKCR\\*\\shellex\\ContextMenuHandlers\\7-Zip",
    enabled: true,
  },
  {
    id: "Directory\\OpenInCode",
    name: "Open with Code",
    scope: "Folders",
    registry_path: "HKCR\\Directory\\shellex\\ContextMenuHandlers\\Code",
    enabled: true,
  },
];

export function useStartupOptimizer() {
  const queryClient = useQueryClient();

  const startupQuery = useQuery({
    queryKey: ["startupEntries"],
    queryFn: async (): Promise<StartupOverview> =>
      isTauriRuntime() ? commands.listStartupEntries() : PREVIEW_STARTUP,
  });

  const servicesQuery = useQuery({
    queryKey: ["systemServices"],
    queryFn: async (): Promise<SystemServiceEntry[]> =>
      isTauriRuntime() ? commands.listServices() : PREVIEW_SERVICES,
  });

  const tasksQuery = useQuery({
    queryKey: ["scheduledTasks"],
    queryFn: async (): Promise<ScheduledTaskEntry[]> =>
      isTauriRuntime() ? commands.listScheduledTasks() : PREVIEW_TASKS,
  });

  const contextQuery = useQuery({
    queryKey: ["contextMenuItems"],
    queryFn: async (): Promise<ContextMenuEntry[]> =>
      isTauriRuntime() ? commands.listContextMenuItems() : PREVIEW_CONTEXT_MENU,
  });

  const toggleStartup = useCallback(
    async (id: string, enabled: boolean) => {
      if (!isTauriRuntime()) {
        queryClient.setQueryData<StartupOverview>(["startupEntries"], (prev) => {
          if (!prev) return prev;
          const items = prev.items.map((item) => (item.id === id ? { ...item, enabled } : item));
          const enabledSecs = items
            .filter((i) => i.enabled)
            .reduce((s, i) => s + i.impact_seconds, 0);
          return {
            ...prev,
            items,
            current_boot_seconds: 16 + enabledSecs,
          };
        });
        return;
      }
      await commands.toggleStartupEntry(id, enabled);
      await queryClient.invalidateQueries({ queryKey: ["startupEntries"] });
    },
    [queryClient],
  );

  const optimizeHighImpact = useCallback(async () => {
    const items = startupQuery.data?.items ?? [];
    for (const item of items) {
      if (item.enabled && item.impact === "high") {
        await toggleStartup(item.id, false);
      }
    }
  }, [startupQuery.data?.items, toggleStartup]);

  const setServiceMode = useCallback(
    async (name: string, mode: string) => {
      if (!isTauriRuntime()) {
        queryClient.setQueryData<SystemServiceEntry[]>(["systemServices"], (prev = []) =>
          prev.map((s) => (s.name === name ? { ...s, start_mode: mode } : s)),
        );
        return;
      }
      await commands.setServiceStartMode(name, mode);
      await queryClient.invalidateQueries({ queryKey: ["systemServices"] });
    },
    [queryClient],
  );

  return {
    startup: startupQuery.data ?? PREVIEW_STARTUP,
    services: servicesQuery.data ?? PREVIEW_SERVICES,
    tasks: tasksQuery.data ?? PREVIEW_TASKS,
    contextMenu: contextQuery.data ?? PREVIEW_CONTEXT_MENU,
    toggleStartup,
    optimizeHighImpact,
    setServiceMode,
  };
}

export function useProcessOptimizer() {
  const queryClient = useQueryClient();
  const [isOptimizing, setIsOptimizing] = useState(false);

  const procQuery = useQuery({
    queryKey: ["processes"],
    queryFn: async (): Promise<ProcessOverview> =>
      isTauriRuntime() ? commands.listProcesses() : PREVIEW_PROCESSES,
  });

  const endProcess = useCallback(
    async (pid: number) => {
      if (!isTauriRuntime()) {
        queryClient.setQueryData<ProcessOverview>(["processes"], (prev) =>
          prev
            ? {
                ...prev,
                processes: prev.processes.filter((p) => p.pid !== pid),
              }
            : prev,
        );
        return;
      }
      await commands.terminateProcess(pid);
      await queryClient.invalidateQueries({ queryKey: ["processes"] });
    },
    [queryClient],
  );

  const optimizeRam = useCallback(async () => {
    setIsOptimizing(true);
    try {
      if (!isTauriRuntime()) {
        await new Promise((r) => setTimeout(r, 250));
        queryClient.setQueryData<ProcessOverview>(["processes"], (prev) =>
          prev
            ? {
                ...prev,
                ram_usage_percent: Math.max(35, prev.ram_usage_percent - 12),
                reclaimable_ram_bytes: 320_000_000,
              }
            : prev,
        );
        return { freed_bytes: 1_500_000_000, trimmed_processes: 42 };
      }
      const res = await commands.optimizeRam();
      await queryClient.invalidateQueries({ queryKey: ["processes"] });
      return res;
    } finally {
      setIsOptimizing(false);
    }
  }, [queryClient]);

  return {
    overview: procQuery.data ?? PREVIEW_PROCESSES,
    isOptimizing,
    endProcess,
    optimizeRam,
  };
}

export function useUninstallerAndUpdater() {
  const queryClient = useQueryClient();
  const protectedPaths = useAppStore((s) => s.protectedPaths);
  const [selectedIds, setSelectedIds] = useState<string[]>(["adobe-reader"]);
  const [isWorking, setIsWorking] = useState(false);

  const appsQuery = useQuery({
    queryKey: ["installedApps"],
    queryFn: async (): Promise<InstalledApp[]> =>
      isTauriRuntime() ? commands.listInstalledApps() : PREVIEW_APPS,
  });

  const updatesQuery = useQuery({
    queryKey: ["softwareUpdates"],
    queryFn: async (): Promise<OutdatedApp[]> =>
      isTauriRuntime() ? commands.checkSoftwareUpdates() : PREVIEW_UPDATES,
  });

  const apps = appsQuery.data ?? PREVIEW_APPS;

  const toggleApp = useCallback((id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }, []);

  const uninstallSelected = useCallback(async () => {
    setIsWorking(true);
    try {
      const targets = apps.filter((a) => selectedIds.includes(a.id));
      let cleanedLeftovers = 0;

      if (isTauriRuntime()) {
        for (const app of targets) {
          const leftovers = await commands.scanAppLeftovers(
            app.name,
            app.install_location,
            protectedPaths,
          );
          if (leftovers.paths.length > 0) {
            cleanedLeftovers += await commands.cleanAppLeftovers(leftovers.paths, protectedPaths);
          }
        }
      } else {
        await new Promise((r) => setTimeout(r, 250));
        cleanedLeftovers = targets.length * 12;
      }

      queryClient.setQueryData<InstalledApp[]>(["installedApps"], (prev = PREVIEW_APPS) =>
        prev.filter((a) => !selectedIds.includes(a.id)),
      );
      setSelectedIds([]);
      return { removedApps: targets.length, cleanedLeftovers };
    } finally {
      setIsWorking(false);
    }
  }, [apps, protectedPaths, queryClient, selectedIds]);

  const upgradeApp = useCallback(
    async (packageId: string) => {
      setIsWorking(true);
      try {
        if (isTauriRuntime()) {
          await commands.upgradeSoftware(packageId);
        } else {
          await new Promise((r) => setTimeout(r, 250));
        }
        queryClient.setQueryData<OutdatedApp[]>(["softwareUpdates"], (prev = []) =>
          prev.filter((u) => u.id !== packageId),
        );
      } finally {
        setIsWorking(false);
      }
    },
    [queryClient],
  );

  return {
    apps,
    updates: updatesQuery.data ?? PREVIEW_UPDATES,
    selectedIds,
    isWorking,
    toggleApp,
    uninstallSelected,
    upgradeApp,
  };
}
