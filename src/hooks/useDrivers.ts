import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useOperationProgress } from "@/hooks/useOperationProgress";
import {
  commands,
  type DriverEntry_Serialize as DriverEntry,
  type DriverInstallReport,
  type DriverSourcesOverview,
  type DriverUpdateTarget,
} from "@/lib/bindings";
import { useAppStore } from "@/stores/appStore";

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

const PREVIEW_DRIVERS: DriverEntry[] = [
  {
    id: "preview-net",
    device_name: "Realtek PCIe GbE Family Controller",
    provider: "Realtek",
    driver_version: "10.39.212.2020",
    driver_date: "02-12-2020",
    device_class: "Net",
    inf_name: "rt640x64.inf",
    status: "update_available",
    hardware_id: "PCI\\VEN_10EC&DEV_8168",
    available_version: "10.68.815.2023",
    available_date: "2023-08-15",
    download_size_bytes: 12_400_000,
    update_source: "sdio",
    update_id: "DP_LAN_Realtek-NT.7z",
    source_priority: 4,
    source_url: "https://www.glenn.delahoy.com/snappy-driver-installer-origin/",
    vendor_portal_url: "https://www.realtek.com/Download/Index?cate_id=194",
    supported_os: "Windows 10 / 11 x64",
    validation_status: "whql_or_sdio_index",
    sha256: null,
    signature_status: null,
  },
  {
    id: "preview-gpu",
    device_name: "NVIDIA GeForce RTX 4070",
    provider: "NVIDIA",
    driver_version: "32.0.15.6636",
    driver_date: "12-03-2025",
    device_class: "Display",
    inf_name: "nv_dispig.inf",
    status: "up_to_date",
    hardware_id: "PCI\\VEN_10DE&DEV_2786",
    available_version: null,
    available_date: null,
    download_size_bytes: null,
    update_source: null,
    update_id: null,
    source_priority: null,
    source_url: null,
    vendor_portal_url: "https://www.nvidia.com/Download/index.aspx",
    supported_os: "Windows 10 / 11 x64",
    validation_status: null,
    sha256: null,
    signature_status: null,
  },
  {
    id: "preview-audio",
    device_name: "Realtek(R) Audio",
    provider: "Realtek Semiconductor Corp.",
    driver_version: "6.0.9590.1",
    driver_date: "10-17-2024",
    device_class: "MEDIA",
    inf_name: "hdxrt.inf",
    status: "up_to_date",
    hardware_id: "HDAUDIO\\FUNC_01&VEN_10EC&DEV_0897",
    available_version: null,
    available_date: null,
    download_size_bytes: null,
    update_source: null,
    update_id: null,
    source_priority: null,
    source_url: null,
    vendor_portal_url: "https://www.realtek.com/Download/Index?cate_id=194",
    supported_os: "Windows 10 / 11 x64",
    validation_status: null,
    sha256: null,
    signature_status: null,
  },
];

const PREVIEW_SOURCES: DriverSourcesOverview = {
  detected_oem: "ASUS",
  detected_model: "ROG Strix",
  priorities: [
    {
      priority: 1,
      name: "Microsoft Update Catalog",
      category: "Direct HTTPS CAB",
      usage: "Driver Windows resmi yang didistribusikan Microsoft (independen dari layanan Windows Update)",
      url: "https://www.catalog.update.microsoft.com/",
    },
    {
      priority: 2,
      name: "Official OEM Websites",
      category: "OEM Portal",
      usage: "Driver khusus model perangkat & motherboard (ASUS, MSI, Dell, HP, Lenovo, dll)",
      url: "https://www.catalog.update.microsoft.com/",
    },
    {
      priority: 3,
      name: "Official Hardware Vendors",
      category: "Chip Vendor Portal",
      usage: "Driver langsung dari produsen chip (NVIDIA, AMD, Intel, Realtek, Qualcomm, dll)",
      url: "https://pci-ids.ucw.cz/",
    },
    {
      priority: 4,
      name: "SDIO & WHQL-Certified Packages",
      category: "Index & DriverPacks",
      usage: "Paket driver tersertifikasi WHQL / indeks online ringan Snappy Driver Installer Origin",
      url: "https://www.glenn.delahoy.com/snappy-driver-installer-origin/",
    },
    {
      priority: 5,
      name: "Open-Source & ID Repositories",
      category: "Hardware ID & OSS",
      usage: "PCI ID Repository (pci-ids.ucw.cz), USB ID Repository (linux-usb.org), GitHub & SourceForge",
      url: "https://pci-ids.ucw.cz/",
    },
    {
      priority: 6,
      name: "Microsoft Hardware Dev Center",
      category: "Certification & Validation",
      usage: "Ekosistem pengujian, sertifikasi WHQL, dan tanda tangan digital driver Windows",
      url: "https://partner.microsoft.com/en-us/dashboard/hardware",
    },
  ],
  chip_vendors: [
    { name: "NVIDIA", kind: "chip_vendor", device_types: "GPU, chipset terkait", url: "https://www.nvidia.com/Download/index.aspx" },
    { name: "AMD", kind: "chip_vendor", device_types: "GPU, chipset, RAID", url: "https://www.amd.com/en/support" },
    { name: "Intel", kind: "chip_vendor", device_types: "GPU, chipset, Wi-Fi, Bluetooth", url: "https://www.intel.com/content/www/us/en/download-center/home.html" },
    { name: "Realtek", kind: "chip_vendor", device_types: "Audio, Ethernet, Wi-Fi, card reader", url: "https://www.realtek.com/Download/Index?cate_id=194" },
  ],
  oem_vendors: [
    { name: "ASUS", kind: "oem", device_types: "Laptop, Desktop, Motherboard", url: "https://www.asus.com/support/download-center/" },
    { name: "MSI", kind: "oem", device_types: "Laptop, Desktop, Motherboard", url: "https://www.msi.com/support/download" },
    { name: "Dell", kind: "oem", device_types: "Laptop, Desktop, Workstation", url: "https://www.dell.com/support/home/en-us?app=drivers" },
    { name: "Lenovo", kind: "oem", device_types: "ThinkPad, IdeaPad, Desktop", url: "https://pcsupport.lenovo.com/" },
  ],
};

export function useDrivers() {
  const queryClient = useQueryClient();
  const activeOperation = useAppStore((s) => s.activeOperation);
  const runExclusiveOperation = useAppStore((s) => s.runExclusiveOperation);
  const { progress } = useOperationProgress(["driver_scan", "driver_update"]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [installReport, setInstallReport] = useState<DriverInstallReport | null>(null);

  const query = useQuery({
    queryKey: ["driversScan"],
    enabled: false,
    queryFn: async (): Promise<DriverEntry[]> => {
      if (!isTauriRuntime()) return PREVIEW_DRIVERS;
      return commands.scanDrivers();
    },
  });

  const sourcesQuery = useQuery({
    queryKey: ["driverSources"],
    queryFn: async (): Promise<DriverSourcesOverview> => {
      if (!isTauriRuntime()) return PREVIEW_SOURCES;
      return commands.getDriverSources();
    },
    staleTime: Infinity,
  });

  const scanDrivers = useCallback(async () => {
    setInstallReport(null);
    await runExclusiveOperation(
      { id: "driver_scan", label: "Driver Updater Online Scan", route: "/drivers" },
      async () => {
        const list = !isTauriRuntime()
          ? await (async () => {
              await new Promise((r) => setTimeout(r, 250));
              return PREVIEW_DRIVERS;
            })()
          : await commands.scanDrivers();
        queryClient.setQueryData(["driversScan"], list);
        const updatable = list.filter((d) => d.status === "update_available").map((d) => d.id);
        setSelectedIds(new Set(updatable));
      },
    );
  }, [queryClient, runExclusiveOperation]);

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const selectAllUpdates = useCallback(() => {
    const list = queryClient.getQueryData<DriverEntry[]>(["driversScan"]) ?? [];
    setSelectedIds(new Set(list.filter((d) => d.status === "update_available").map((d) => d.id)));
  }, [queryClient]);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  const updateDrivers = useCallback(
    async (driversToUpdate: DriverEntry[]): Promise<DriverInstallReport | undefined> => {
      const targets: DriverUpdateTarget[] = driversToUpdate
        .filter((d) => d.status === "update_available")
        .map((d) => ({
          id: d.id,
          device_name: d.device_name,
          hardware_id: d.hardware_id,
          update_source: d.update_source ?? "direct_catalog",
          update_id: d.update_id ?? d.id,
        }));

      if (targets.length === 0) return undefined;

      let report: DriverInstallReport | undefined;
      await runExclusiveOperation(
        { id: "driver_update", label: "Driver Update Install", route: "/drivers" },
        async () => {
          if (!isTauriRuntime()) {
            await new Promise((r) => setTimeout(r, 300));
            report = {
              succeeded: targets.length,
              failed: 0,
              reboot_required: false,
              results: targets.map((t) => ({
                id: t.id,
                device_name: t.device_name,
                success: true,
                reboot_required: false,
                message: "Downloaded and installed via SDIO",
              })),
            };
          } else {
            report = await commands.installDriverUpdates(targets);
          }

          setInstallReport(report);
          const succeededIds = new Set(
            report.results.filter((r) => r.success).map((r) => r.id),
          );
          if (succeededIds.size > 0) {
            queryClient.setQueryData<DriverEntry[]>(["driversScan"], (prev) =>
              prev?.map((d) =>
                succeededIds.has(d.id)
                  ? {
                      ...d,
                      driver_version: d.available_version ?? d.driver_version,
                      driver_date: d.available_date ?? d.driver_date,
                      status: "up_to_date",
                      available_version: null,
                      available_date: null,
                      download_size_bytes: null,
                      update_source: null,
                      update_id: null,
                      validation_status: "verified_installed",
                    }
                  : d,
              ),
            );
            setSelectedIds((prev) => {
              const next = new Set(prev);
              for (const id of succeededIds) next.delete(id);
              return next;
            });
          }
        },
      );
      return report;
    },
    [queryClient, runExclusiveOperation],
  );

  return {
    drivers: query.data,
    sourcesOverview: sourcesQuery.data,
    isScanning: activeOperation?.id === "driver_scan",
    isUpdating: activeOperation?.id === "driver_update",
    progress,
    selectedIds,
    installReport,
    toggleSelect,
    selectAllUpdates,
    clearSelection,
    scanDrivers,
    updateDrivers,
  };
}
