import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  commands,
  type GamingModeStatus,
  type LiveSystemSnapshot,
  type NetworkProcessStat,
  type PowerPlanEntry,
  type SmartDriveHealth,
  type UsageStatsSummary,
} from "@/lib/bindings";

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

const PREVIEW_SNAPSHOT: LiveSystemSnapshot = {
  cpu_percent: 23,
  ram_percent: 61,
  ram_used_bytes: 9_824_735_232,
  ram_total_bytes: 17_179_869_184,
  disk_percent: 8,
  disk_read_bytes_per_sec: 12_400_000,
  disk_write_bytes_per_sec: 4_800_000,
  network_rx_bytes_per_sec: 4_404_019,
  network_tx_bytes_per_sec: 520_000,
  cpu_temp_celsius: 54,
  gpu_name: "NVIDIA GeForce RTX 4060",
  gpu_temp_celsius: 47,
  gpu_usage_percent: 14,
  top_processes: [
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
      status: "Running",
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
  ],
};

const PREVIEW_NETWORK_PROCESSES: NetworkProcessStat[] = [
  {
    pid: 4120,
    name: "chrome.exe",
    rx_bytes_per_sec: 2_850_000,
    tx_bytes_per_sec: 310_000,
    active_connections: 18,
  },
  {
    pid: 8104,
    name: "steam.exe",
    rx_bytes_per_sec: 1_120_000,
    tx_bytes_per_sec: 95_000,
    active_connections: 7,
  },
  {
    pid: 7412,
    name: "Discord.exe",
    rx_bytes_per_sec: 310_000,
    tx_bytes_per_sec: 84_000,
    active_connections: 4,
  },
  {
    pid: 6204,
    name: "Code.exe",
    rx_bytes_per_sec: 124_000,
    tx_bytes_per_sec: 31_000,
    active_connections: 2,
  },
];

const PREVIEW_SMART: SmartDriveHealth[] = [
  {
    drive: "C:\\",
    model: "Samsung SSD 990 PRO 1TB",
    media_type: "SSD",
    health_status: "Healthy",
    temperature_celsius: 39,
    trim_enabled: true,
    last_optimized: "2 days ago",
  },
  {
    drive: "D:\\",
    model: "WD Black SN850X 2TB",
    media_type: "SSD",
    health_status: "Healthy",
    temperature_celsius: 36,
    trim_enabled: true,
    last_optimized: "4 days ago",
  },
];

const PREVIEW_POWER_PLANS: PowerPlanEntry[] = [
  {
    guid: "381b4222-f694-41f0-9685-ff5bb260df2e",
    name: "Balanced",
    is_active: true,
  },
  {
    guid: "8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c",
    name: "High performance",
    is_active: false,
  },
  {
    guid: "a1841308-3541-4fab-bc81-f71556f20b4a",
    name: "Power saver",
    is_active: false,
  },
];

const PREVIEW_HISTORY: UsageStatsSummary = {
  total_bytes_freed: 18_450_000_000,
  total_items_cleaned: 14_280,
  total_sessions: 24,
  history: [
    {
      id: "hist-1",
      timestamp_unix: Math.floor(Date.now() / 1000) - 3_600,
      action_kind: "Junk Cleaner",
      items_cleaned: 842,
      bytes_freed: 1_940_000_000,
    },
    {
      id: "hist-2",
      timestamp_unix: Math.floor(Date.now() / 1000) - 86_400,
      action_kind: "Privacy Cleaner",
      items_cleaned: 318,
      bytes_freed: 420_000_000,
    },
    {
      id: "hist-3",
      timestamp_unix: Math.floor(Date.now() / 1000) - 259_200,
      action_kind: "Health Check",
      items_cleaned: 1_120,
      bytes_freed: 2_380_000_000,
    },
  ],
};

export interface MonitorSeries {
  cpu: number[];
  ram: number[];
  disk: number[];
  networkMbps: number[];
}

const INITIAL_SERIES: MonitorSeries = {
  cpu: [18, 25, 22, 34, 24, 20, 29, 22, 23],
  ram: [59, 60, 59, 61, 61, 61, 60, 61, 61],
  disk: [7, 11, 8, 18, 8, 9, 8, 9, 8],
  networkMbps: [2.1, 3.6, 2.8, 5.1, 4.6, 3.4, 4.0, 5.3, 4.2],
};

function appendPoint(arr: number[], next: number, maxLen = 16): number[] {
  const updated = [...arr, Number(next.toFixed(1))];
  return updated.length > maxLen ? updated.slice(updated.length - maxLen) : updated;
}

export function useMonitor() {
  const queryClient = useQueryClient();
  const [series, setSeries] = useState<MonitorSeries>(INITIAL_SERIES);
  // [OPTIMASI-#11] Track simulation ticks in ref to eliminate extra state re-renders per second
  const tickRef = useRef(0);
  const [isBusy, setIsBusy] = useState(false);

  const snapshotQuery = useQuery({
    queryKey: ["monitorSnapshot"],
    queryFn: async (): Promise<LiveSystemSnapshot> => {
      if (isTauriRuntime()) {
        return commands.getLiveSystemSnapshot();
      }
      tickRef.current += 1;
      const tick = tickRef.current;
      const wave = Math.sin(tick * 0.8);
      const current =
        queryClient.getQueryData<LiveSystemSnapshot>(["monitorSnapshot"]) ?? PREVIEW_SNAPSHOT;
      return {
        ...current,
        cpu_percent: Math.round(Math.max(8, Math.min(85, 23 + wave * 6))),
        disk_percent: Math.round(Math.max(2, Math.min(45, 8 + Math.cos(tick) * 3))),
        network_rx_bytes_per_sec: Math.max(450_000, Math.round(4_404_019 + wave * 900_000)),
        cpu_temp_celsius: Math.round(54 + wave * 2),
      };
    },
    refetchInterval: 1000,
  });

  const snapshot = snapshotQuery.data ?? PREVIEW_SNAPSHOT;

  useEffect(() => {
    const netTotalBytes =
      (snapshot.network_rx_bytes_per_sec ?? 0) + (snapshot.network_tx_bytes_per_sec ?? 0);
    const netMbps = netTotalBytes / (1024 * 1024);
    setSeries((prev) => ({
      cpu: appendPoint(prev.cpu, snapshot.cpu_percent ?? 0),
      ram: appendPoint(prev.ram, snapshot.ram_percent ?? 0),
      disk: appendPoint(prev.disk, snapshot.disk_percent ?? 0),
      networkMbps: appendPoint(prev.networkMbps, netMbps),
    }));
  }, [
    snapshot.cpu_percent,
    snapshot.ram_percent,
    snapshot.disk_percent,
    snapshot.network_rx_bytes_per_sec,
    snapshot.network_tx_bytes_per_sec,
  ]);

  const networkQuery = useQuery({
    queryKey: ["monitorNetworkProcesses"],
    queryFn: async (): Promise<NetworkProcessStat[]> =>
      isTauriRuntime() ? commands.listNetworkProcesses() : PREVIEW_NETWORK_PROCESSES,
    refetchInterval: 2000,
  });

  const smartQuery = useQuery({
    queryKey: ["monitorSmartDrives"],
    queryFn: async (): Promise<SmartDriveHealth[]> =>
      isTauriRuntime() ? commands.listSmartDrives() : PREVIEW_SMART,
  });

  const powerPlansQuery = useQuery({
    queryKey: ["monitorPowerPlans"],
    queryFn: async (): Promise<PowerPlanEntry[]> =>
      isTauriRuntime() ? commands.listPowerPlans() : PREVIEW_POWER_PLANS,
  });

  const gamingQuery = useQuery({
    queryKey: ["monitorGamingMode"],
    queryFn: async (): Promise<GamingModeStatus> =>
      isTauriRuntime()
        ? commands.getGamingModeStatus()
        : {
            enabled: false,
            paused_processes: [],
            previous_power_plan_guid: null,
            active_power_plan_name: "Balanced",
          },
  });

  const historyQuery = useQuery({
    queryKey: ["monitorHistory"],
    queryFn: async (): Promise<UsageStatsSummary> =>
      isTauriRuntime() ? commands.getUsageHistory() : PREVIEW_HISTORY,
  });

  const freeUpRam = useCallback(async () => {
    setIsBusy(true);
    try {
      if (!isTauriRuntime()) {
        await new Promise((r) => setTimeout(r, 200));
        queryClient.setQueryData<LiveSystemSnapshot>(["monitorSnapshot"], (prev) => {
          const base = prev ?? PREVIEW_SNAPSHOT;
          return {
            ...base,
            ram_percent: Math.max(32, Math.round((base.ram_percent ?? 61) - 11)),
          };
        });
        return { freed_bytes: 1_520_000_000, trimmed_processes: 38 };
      }
      const res = await commands.optimizeRam();
      await queryClient.invalidateQueries({ queryKey: ["monitorSnapshot"] });
      return res;
    } finally {
      setIsBusy(false);
    }
  }, [queryClient]);

  const endTopProcess = useCallback(
    async (pid: number) => {
      if (!isTauriRuntime()) {
        queryClient.setQueryData<LiveSystemSnapshot>(["monitorSnapshot"], (prev) => {
          const base = prev ?? PREVIEW_SNAPSHOT;
          return {
            ...base,
            top_processes: base.top_processes.filter((p) => p.pid !== pid),
          };
        });
        return;
      }
      await commands.terminateProcess(pid);
      await queryClient.invalidateQueries({ queryKey: ["monitorSnapshot"] });
    },
    [queryClient],
  );

  const toggleGamingMode = useCallback(async () => {
    const nextEnabled = !(gamingQuery.data?.enabled ?? false);
    setIsBusy(true);
    try {
      if (!isTauriRuntime()) {
        const nextStatus: GamingModeStatus = {
          enabled: nextEnabled,
          paused_processes: nextEnabled ? ["OneDrive.exe", "Teams.exe"] : [],
          previous_power_plan_guid: nextEnabled ? "381b4222-f694-41f0-9685-ff5bb260df2e" : null,
          active_power_plan_name: nextEnabled ? "High performance" : "Balanced",
        };
        queryClient.setQueryData<GamingModeStatus>(["monitorGamingMode"], nextStatus);
        queryClient.setQueryData<PowerPlanEntry[]>(
          ["monitorPowerPlans"],
          (prev = PREVIEW_POWER_PLANS) =>
            prev.map((p) => ({
              ...p,
              is_active: nextEnabled ? p.name === "High performance" : p.name === "Balanced",
            })),
        );
        return nextStatus;
      }
      const res = await commands.toggleGamingMode(nextEnabled);
      queryClient.setQueryData(["monitorGamingMode"], res);
      await queryClient.invalidateQueries({ queryKey: ["monitorPowerPlans"] });
      return res;
    } finally {
      setIsBusy(false);
    }
  }, [gamingQuery.data?.enabled, queryClient]);

  const selectPowerPlan = useCallback(
    async (guid: string) => {
      if (!isTauriRuntime()) {
        queryClient.setQueryData<PowerPlanEntry[]>(
          ["monitorPowerPlans"],
          (prev = PREVIEW_POWER_PLANS) => prev.map((p) => ({ ...p, is_active: p.guid === guid })),
        );
        return;
      }
      const updated = await commands.setPowerPlan(guid);
      queryClient.setQueryData(["monitorPowerPlans"], updated);
    },
    [queryClient],
  );

  const recordSampleClean = useCallback(async () => {
    if (!isTauriRuntime()) {
      const nextEntry = {
        id: `hist-${Date.now()}`,
        timestamp_unix: Math.floor(Date.now() / 1000),
        action_kind: "Junk Cleaner",
        items_cleaned: 124,
        bytes_freed: 380_000_000,
      };
      queryClient.setQueryData<UsageStatsSummary>(["monitorHistory"], (prev = PREVIEW_HISTORY) => ({
        total_bytes_freed: (prev.total_bytes_freed ?? 0) + nextEntry.bytes_freed,
        total_items_cleaned: prev.total_items_cleaned + nextEntry.items_cleaned,
        total_sessions: prev.total_sessions + 1,
        history: [nextEntry, ...prev.history],
      }));
      return;
    }
    const updated = await commands.recordCleaningEvent("Junk Cleaner", 124, 380_000_000);
    queryClient.setQueryData(["monitorHistory"], updated);
  }, [queryClient]);

  return {
    snapshot,
    series,
    networkProcesses: networkQuery.data ?? PREVIEW_NETWORK_PROCESSES,
    smartDrives: smartQuery.data ?? PREVIEW_SMART,
    powerPlans: powerPlansQuery.data ?? PREVIEW_POWER_PLANS,
    gamingMode: gamingQuery.data ?? {
      enabled: false,
      paused_processes: [],
      previous_power_plan_guid: null,
      active_power_plan_name: "Balanced",
    },
    historySummary: historyQuery.data ?? PREVIEW_HISTORY,
    isBusy,
    freeUpRam,
    endTopProcess,
    toggleGamingMode,
    selectPowerPlan,
    recordSampleClean,
  };
}
