import { useMemo, useState } from "react";
import {
  ArrowUp,
  ChevronUp,
  Copy,
  Download,
  File as FileIcon,
  Flame,
  Folder,
  FolderOpen,
  FolderSearch,
  FolderX,
  HardDrive,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  Badge,
  Box,
  Button,
  Card,
  Checkbox,
  DiskTreemap,
  Divider,
  EmptyState,
  Grid,
  IconButton,
  Modal,
  OperationProgressBanner,
  ProgressBar,
  Select,
  Stack,
  Switch,
  Tabs,
  Text,
  TextField,
  toast,
} from "@/components/ui";
import { useDiskTools } from "@/hooks/useDiskTools";
import { triggerTextDownload, useFolderSize } from "@/hooks/useFolderSize";
import { formatOperationStats, useOperationProgress } from "@/hooks/useOperationProgress";
import { commands, type ShredMethod } from "@/lib/bindings";
import { formatAppError, formatBytes, formatRelativeScanTime } from "@/lib/format";
import { queryClient } from "@/lib/queryClient";
import { useAppStore } from "@/stores/appStore";

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

type KindFilter = "all" | "folders" | "files";
type FolderSortKey = "size" | "name" | "files" | "modified";

export function DiskOptimizePage() {
  const { t } = useTranslation();
  const activeOperation = useAppStore((s) => s.activeOperation);
  const runExclusiveOperation = useAppStore((s) => s.runExclusiveOperation);

  const {
    drives,
    activeDriveInfo,
    selectedDrive,
    currentPath: diskPath,
    pathStack,
    analysis,
    largeFiles,
    emptyItems,
    isScanning: isDiskScanning,
    isMutating: isDiskMutating,
    selectDrive,
    drillDown,
    navigateBreadcrumb,
    scanLargeOld,
    scanEmptyBroken,
    removeEmptyItems,
    shredPaths,
    wipeFreeSpace,
  } = useDiskTools();

  const {
    presets,
    report,
    isMutating: isFolderMutating,
    browseFolder,
    openInExplorer,
    moveToTrash,
    permanentDeleteItems,
    shredItems,
  } = useFolderSize(diskPath);

  const { progress } = useOperationProgress([
    "disk_analyze",
    "folder_size",
    "disk_large_old",
    "disk_empty",
    "disk_delete_empty",
    "trash",
    "permanent_delete",
    "shred",
    "wipe",
  ]);

  const [tab, setTab] = useState("overview");
  const [driveModalOpen, setDriveModalOpen] = useState(false);
  const [pathInput, setPathInput] = useState("C:\\");

  // Folder Size filters & selection
  const [searchQuery, setSearchQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<KindFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<FolderSortKey>("size");
  const [selectedFolderPaths, setSelectedFolderPaths] = useState<string[]>([]);
  const [confirmTrashOpen, setConfirmTrashOpen] = useState(false);
  const [confirmPermanentOpen, setConfirmPermanentOpen] = useState(false);
  const [confirmFolderShredOpen, setConfirmFolderShredOpen] = useState(false);

  // Large & Old filters
  const [minSizeMb, setMinSizeMb] = useState("100");
  const [minAgeDays, setMinAgeDays] = useState("30");

  // Empty & Broken selection
  const [selectedEmptyPaths, setSelectedEmptyPaths] = useState<string[]>([]);

  // Shredder & Wiper state
  const [shredMethod, setShredMethod] = useState<ShredMethod>("dod3_pass");
  const [shredInput, setShredInput] = useState("");
  const [shredQueue, setShredQueue] = useState<string[]>([]);
  const [shredConfirmOpen, setShredConfirmOpen] = useState(false);
  const [wipeCapMb, setWipeCapMb] = useState("32");
  const [wipeDryRun, setWipeDryRun] = useState(true);

  const isUnifiedScanning = activeOperation?.id === "disk_optimize_scan";
  const isScanning = isUnifiedScanning || isDiskScanning;
  const isMutating = isDiskMutating || isFolderMutating;
  const hasScanned =
    (analysis.total_scanned_bytes ?? 0) > 0 ||
    analysis.tree.children.length > 0 ||
    report.items.length > 0 ||
    report.total_files > 0;

  const handleUnifiedScan = async (overridePath?: string, forceRescan = false) => {
    const target = (overridePath ?? pathInput).trim() || "C:\\";
    setPathInput(target);
    setSelectedFolderPaths([]);
    await runExclusiveOperation(
      { id: "disk_optimize_scan", label: `Disk Optimize Scan (${target})`, route: "/disk" },
      async () => {
        drillDown(target);
        if (!isTauriRuntime()) {
          await new Promise((r) => setTimeout(r, 320));
          queryClient.setQueryData(["diskAnalysis", target], {
            root_path: target,
            total_scanned_bytes: 258_771_746_816,
            tree: {
              name: target,
              path: target,
              size_bytes: 258_771_746_816,
              file_count: 148_200,
              children: [
                {
                  name: "Users",
                  path: `${target.replace(/\\$/, "")}\\Users`,
                  size_bytes: 92_341_796_864,
                  file_count: 42_100,
                  children: [],
                },
                {
                  name: "Windows",
                  path: `${target.replace(/\\$/, "")}\\Windows`,
                  size_bytes: 45_097_156_608,
                  file_count: 54_000,
                  children: [],
                },
              ],
            },
            largest_folders: [
              {
                name: "Users",
                path: `${target.replace(/\\$/, "")}\\Users`,
                size_bytes: 92_341_796_864,
              },
              {
                name: "Windows",
                path: `${target.replace(/\\$/, "")}\\Windows`,
                size_bytes: 45_097_156_608,
              },
            ],
          });
          queryClient.setQueryData(["folderSizeReport", target], {
            root_path: target,
            parent_path: null,
            total_size_bytes: 137_438_953_472,
            total_files: 96_100,
            total_folders: 1420,
            scan_ms: 48,
            truncated: false,
            is_protected: false,
            items: [
              {
                name: "Users",
                path: `${target.replace(/\\$/, "")}\\Users`,
                is_dir: true,
                size_bytes: 92_341_796_864,
                percentage: 67.2,
                file_count: 42_100,
                folder_count: 680,
                modified_unix: Math.floor(Date.now() / 1000),
                extension: "",
                category: "Folder",
              },
              {
                name: "Windows",
                path: `${target.replace(/\\$/, "")}\\Windows`,
                is_dir: true,
                size_bytes: 45_097_156_608,
                percentage: 32.8,
                file_count: 54_000,
                folder_count: 740,
                modified_unix: Math.floor(Date.now() / 1000),
                extension: "",
                category: "Folder",
              },
            ],
            breakdown: [
              { category: "Apps & Code", size_bytes: 80_000_000_000, file_count: 60_000, percentage: 58.2 },
              { category: "Documents", size_bytes: 30_000_000_000, file_count: 20_000, percentage: 21.8 },
            ],
          });
          return;
        }

        const res = await commands.scanDiskOptimize(target, forceRescan);
        queryClient.setQueryData(["diskAnalysis", target], res.analysis);
        queryClient.setQueryData(["folderSizeReport", target], res.folder);
      },
    );
  };

  const activePath = report.root_path || diskPath || pathInput || "C:\\";
  const maxFolderBytes = Math.max(
    1,
    ...analysis.largest_folders.map((f) => Math.max(0, f.size_bytes ?? 0)),
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...report.items]
      .filter((item) => {
        if (kindFilter === "folders" && !item.is_dir) return false;
        if (kindFilter === "files" && item.is_dir) return false;
        if (categoryFilter !== "all" && item.category !== categoryFilter) return false;
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) ||
          item.extension.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === "size") return (b.size_bytes ?? 0) - (a.size_bytes ?? 0);
        if (sortBy === "name") return a.name.localeCompare(b.name);
        if (sortBy === "files") return b.file_count - a.file_count;
        return (b.modified_unix ?? 0) - (a.modified_unix ?? 0);
      });
  }, [categoryFilter, kindFilter, report.items, searchQuery, sortBy]);

  const toggleFolderItem = (path: string) => {
    setSelectedFolderPaths((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path],
    );
  };

  const handleBrowse = async () => {
    try {
      const picked = await browseFolder();
      if (picked) {
        setPathInput(picked);
        await handleUnifiedScan(picked);
      }
    } catch (err) {
      toast.error(formatAppError(err));
    }
  };

  const handleExportFolder = (fmt: "csv" | "json") => {
    if (fmt === "json") {
      triggerTextDownload(
        "cleanerpeak-disk-optimize.json",
        JSON.stringify(report, null, 2),
        "application/json",
      );
      toast.success("Exported JSON report");
      return;
    }
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const rows = [
      ["Name", "Type", "Category", "SizeBytes", "Percent", "Files", "Folders", "Path"].join(","),
      ...filteredItems.map((i) =>
        [
          esc(i.name),
          i.is_dir ? "Folder" : "File",
          esc(i.category),
          i.size_bytes ?? 0,
          (i.percentage ?? 0).toFixed(1),
          i.file_count,
          i.folder_count,
          esc(i.path),
        ].join(","),
      ),
    ];
    triggerTextDownload("cleanerpeak-disk-optimize.csv", rows.join("\n"), "text/csv");
    toast.success("Exported CSV report");
  };

  const handleAddShredPath = () => {
    const trimmed = shredInput.trim();
    if (!trimmed) return;
    if (!shredQueue.includes(trimmed)) {
      setShredQueue((prev) => [...prev, trimmed]);
    }
    setShredInput("");
  };

  const handleConfirmShred = async () => {
    setShredConfirmOpen(false);
    const res = await shredPaths(shredQueue, shredMethod);
    setShredQueue([]);
    toast.success(`${res.shredded_count} files shredded (${formatBytes(res.shredded_bytes)})`);
  };

  const handleWipeSpace = async () => {
    const mb = Math.max(1, Number(wipeCapMb) || 1);
    const res = await wipeFreeSpace(mb, shredMethod, wipeDryRun);
    toast.info(
      res.dry_run
        ? `Dry-run: ${formatBytes(res.wiped_bytes)} scrub simulated`
        : `Scrubbed ${formatBytes(res.wiped_bytes)} of free space`,
    );
  };

  return (
    <Stack gap="lg" className="flex-1 min-h-0">
      {/* Header */}
      <Stack direction="row" align="center" justify="between" className="gap-4 flex-wrap">
        <Stack gap="xs">
          <Text as="h1" variant="h1">
            Disk Optimize
          </Text>
          <Text variant="muted">
            {t("disk.subtitle", {
              drive: selectedDrive.replace(/\\$/, ""),
              used: formatBytes(activeDriveInfo.used_bytes),
              total: formatBytes(activeDriveInfo.total_bytes),
            })}
          </Text>
        </Stack>

        <Stack direction="row" align="center" gap="sm">
          <Button variant="secondary" onClick={() => setDriveModalOpen(true)}>
            {t("disk.chooseDrive")}
          </Button>
          <Button onClick={() => void handleUnifiedScan(undefined, true)} loading={isScanning}>
            {hasScanned ? t("disk.rescan") : "Scan"}
          </Button>
        </Stack>
      </Stack>

      {/* Unified Path & Presets Bar */}
      <Card padding="sm">
        <Stack gap="sm">
          <Stack direction="row" align="center" gap="sm" className="flex-wrap">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<FolderSearch className="h-4 w-4" aria-hidden="true" />}
              onClick={() => void handleBrowse()}
            >
              {t("folderSize.browse")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={!report.parent_path}
              leftIcon={<ArrowUp className="h-4 w-4" aria-hidden="true" />}
              onClick={() => {
                if (report.parent_path) void handleUnifiedScan(report.parent_path);
              }}
            >
              {t("folderSize.upLevel")}
            </Button>
            <TextField
              containerClassName="flex-1 min-w-[240px]"
              aria-label={t("folderSize.pathPlaceholder")}
              placeholder={t("folderSize.pathPlaceholder")}
              value={pathInput}
              onChange={(e) => setPathInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleUnifiedScan();
              }}
            />
            <Button size="sm" loading={isScanning} onClick={() => void handleUnifiedScan()}>
              {t("folderSize.scanBtn")}
            </Button>
          </Stack>

          <Stack direction="row" align="center" gap="xs" className="flex-wrap">
            {presets.map((preset) => (
              <Button
                key={preset.id}
                size="xs"
                variant={activePath.toLowerCase() === preset.path.toLowerCase() ? "primary" : "secondary"}
                onClick={() => void handleUnifiedScan(preset.path)}
              >
                {preset.label}
              </Button>
            ))}
          </Stack>
        </Stack>
      </Card>

      <OperationProgressBanner
        visible={isScanning || isMutating}
        title={
          isMutating
            ? progress?.operation === "shred"
              ? "Shredding files"
              : progress?.operation === "permanent_delete"
                ? "Permanent Delete"
                : progress?.operation === "wipe"
                  ? "Wiping free space"
                  : "Deleting selected items"
            : progress?.operation === "disk_large_old"
              ? "Scanning large & old files"
              : progress?.operation === "disk_empty"
                ? "Scanning empty folders & broken shortcuts"
                : "Scanning Disk Optimize"
        }
        detailPath={progress?.current_path || activePath}
        statsText={formatOperationStats(progress)}
        percent={progress?.progress_percent}
      />

      <Tabs
        value={tab}
        onValueChange={setTab}
        variant="segmented"
        items={[
          { value: "overview", label: "Treemap & Folder Size" },
          { value: "large", label: t("disk.tabLargeOld") },
          { value: "empty", label: t("disk.tabEmptyBroken") },
          { value: "shredder", label: t("disk.tabShredder") },
        ]}
      />

      {tab === "overview" && !hasScanned && !isScanning && (
        <Card className="flex flex-1 flex-col items-center justify-center py-16">
          <EmptyState
            icon={<HardDrive className="h-7 w-7 text-[var(--cp-accent)]" />}
            title="Disk optimize masih kosong atau belum dilakukan"
            description={`Path aktif: ${pathInput}. Tekan tombol Scan untuk menganalisis penggunaan ruang disk dan ukuran setiap folder.`}
            action={
              <Button onClick={() => void handleUnifiedScan()}>
                Mulai Scan Disk Optimize
              </Button>
            }
            className="border-0 bg-transparent"
          />
        </Card>
      )}

      {tab === "overview" && (hasScanned || isScanning) && (
        <Stack gap="lg">
          <Grid cols={2} gap="lg" className="lg:grid-cols-[1fr_360px]">
            <Card animateEntry className="flex flex-col gap-3 min-h-[360px]">
              <Stack direction="row" align="center" justify="between" gap="sm">
                <Stack direction="row" align="center" gap="xs" className="flex-wrap">
                  {pathStack.map((segment, idx) => (
                    <Button
                      key={segment}
                      variant="ghost"
                      size="xs"
                      onClick={() => navigateBreadcrumb(idx)}
                    >
                      {idx === 0 ? segment : `› ${segment.split("\\").pop() ?? segment}`}
                    </Button>
                  ))}
                  <Text variant="muted" className="text-xs">
                    · {t("disk.drillHint")}
                  </Text>
                </Stack>
                {pathStack.length > 1 && (
                  <Button
                    variant="secondary"
                    size="xs"
                    leftIcon={<ChevronUp className="h-3.5 w-3.5" />}
                    onClick={() => navigateBreadcrumb(pathStack.length - 2)}
                  >
                    {t("disk.upLevel")}
                  </Button>
                )}
              </Stack>

              <Box className="flex-1 min-h-[340px]">
                <DiskTreemap
                  items={analysis.tree.children.map((c) => ({
                    name: c.name,
                    path: c.path,
                    sizeBytes: c.size_bytes ?? 0,
                    hasChildren: c.children.length > 0,
                  }))}
                  onDrillDown={(item) => void handleUnifiedScan(item.path)}
                />
              </Box>
            </Card>

            <Card animateEntry className="flex flex-col gap-3">
              <Text as="h2" variant="h3">
                {t("disk.largestFolders")}
              </Text>
              {analysis.largest_folders.map((folder, idx) => {
                const pct = Math.min(100, Math.round(((folder.size_bytes ?? 0) / maxFolderBytes) * 100));
                return (
                  <Stack key={folder.path} gap="none">
                    {idx > 0 && <Divider />}
                    <Stack
                      gap="xs"
                      className="py-3 cursor-pointer hover:opacity-90"
                      onClick={() => void handleUnifiedScan(folder.path)}
                    >
                      <Stack direction="row" align="center" justify="between" className="gap-2">
                        <Text variant="mono" className="truncate">
                          {folder.name}
                        </Text>
                        <Text variant="label" className="tabular-nums shrink-0">
                          {formatBytes(folder.size_bytes)}
                        </Text>
                      </Stack>
                      <ProgressBar value={pct} aria-label={folder.name} />
                    </Stack>
                  </Stack>
                );
              })}
            </Card>
          </Grid>

          {/* Folder Size Breakdown & File List */}
          <Grid cols={2} gap="md" className="xl:grid-cols-4">
            <Card animateEntry padding="sm">
              <Text variant="caption">{t("folderSize.totalSize")}</Text>
              <Text as="div" variant="stat" className="mt-1 tabular-nums">
                {formatBytes(report.total_size_bytes)}
              </Text>
            </Card>
            <Card animateEntry padding="sm">
              <Text variant="caption">{t("folderSize.totalFiles")}</Text>
              <Text as="div" variant="stat" className="mt-1 tabular-nums">
                {report.total_files.toLocaleString()}
              </Text>
            </Card>
            <Card animateEntry padding="sm">
              <Text variant="caption">{t("folderSize.totalFolders")}</Text>
              <Text as="div" variant="stat" className="mt-1 tabular-nums">
                {report.total_folders.toLocaleString()}
              </Text>
            </Card>
            <Card animateEntry padding="sm">
              <Text variant="caption">{t("folderSize.scanTime")}</Text>
              <Text as="div" variant="stat" className="mt-1 tabular-nums">
                {report.scan_ms ?? 0} ms
              </Text>
            </Card>
          </Grid>

          <Card padding="sm">
            <Stack direction="row" align="center" justify="between" className="gap-3 flex-wrap">
              <Stack direction="row" align="center" gap="sm" className="flex-wrap flex-1">
                <TextField
                  containerClassName="w-56"
                  aria-label={t("folderSize.searchPlaceholder")}
                  placeholder={t("folderSize.searchPlaceholder")}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  leftIcon={<Search className="h-4 w-4" aria-hidden="true" />}
                />
                <Select
                  aria-label="Filter type"
                  value={kindFilter}
                  onValueChange={(v) => setKindFilter(v as KindFilter)}
                  options={[
                    { value: "all", label: "All Items" },
                    { value: "folders", label: "Folders Only" },
                    { value: "files", label: "Files Only" },
                  ]}
                />
                <Select
                  aria-label="Filter category"
                  value={categoryFilter}
                  onValueChange={setCategoryFilter}
                  options={[
                    { value: "all", label: t("folderSize.allCategories") },
                    ...report.breakdown.map((b) => ({
                      value: b.category,
                      label: b.category,
                    })),
                  ]}
                />
                <Select
                  aria-label="Sort by"
                  value={sortBy}
                  onValueChange={(v) => setSortBy(v as FolderSortKey)}
                  options={[
                    { value: "size", label: "Sort: Size" },
                    { value: "name", label: "Sort: Name" },
                    { value: "files", label: "Sort: Files" },
                    { value: "modified", label: "Sort: Modified" },
                  ]}
                />
              </Stack>

              <Stack direction="row" align="center" gap="sm" className="flex-wrap">
                <Button
                  variant="ghost"
                  size="sm"
                  leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => handleExportFolder("csv")}
                >
                  CSV
                </Button>
                {selectedFolderPaths.length > 0 && (
                  <>
                    <Button variant="ghost" size="sm" onClick={() => setSelectedFolderPaths([])}>
                      {t("folderSize.clearSelection")}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={() => setConfirmTrashOpen(true)}
                    >
                      {t("folderSize.moveToTrash")} ({selectedFolderPaths.length})
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={() => setConfirmPermanentOpen(true)}
                    >
                      Permanent Delete ({selectedFolderPaths.length})
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      leftIcon={<Flame className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={() => setConfirmFolderShredOpen(true)}
                    >
                      {t("folderSize.shredSelected")}
                    </Button>
                  </>
                )}
              </Stack>
            </Stack>
          </Card>

          <Card animateEntry className="flex flex-col px-5 py-2 overflow-hidden min-h-[240px]">
            {filteredItems.map((item, idx) => {
              const isChecked = selectedFolderPaths.includes(item.path);
              return (
                <Stack key={item.path} gap="none">
                  {idx > 0 && <Divider />}
                  <Stack
                    direction="row"
                    align="center"
                    gap="sm"
                    className={`py-3 ${item.is_dir ? "cursor-pointer hover:bg-[var(--cp-bg-elevated)]/50 rounded-[8px] px-1 -mx-1 transition-colors" : ""}`}
                    onDoubleClick={() => {
                      if (item.is_dir) void handleUnifiedScan(item.path, false);
                    }}
                  >
                    <Checkbox
                      checked={isChecked}
                      onCheckedChange={() => toggleFolderItem(item.path)}
                      aria-label={item.name}
                    />
                    <Box
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[var(--cp-bg-elevated)]"
                      onClick={() => {
                        if (item.is_dir) void handleUnifiedScan(item.path, false);
                      }}
                    >
                      {item.is_dir ? (
                        <Folder className="h-4 w-4 text-[var(--cp-accent)]" aria-hidden="true" />
                      ) : (
                        <FileIcon className="h-4 w-4 text-[var(--cp-text-muted)]" aria-hidden="true" />
                      )}
                    </Box>
                    <Stack gap="none" className="flex-1 min-w-0">
                      <Stack direction="row" align="center" gap="sm">
                        {item.is_dir ? (
                          <Button
                            variant="ghost"
                            size="xs"
                            className="h-auto p-0 text-left font-medium text-[var(--cp-text-primary)] hover:text-[var(--cp-accent)] truncate justify-start"
                            onClick={() => void handleUnifiedScan(item.path, false)}
                          >
                            {item.name}
                          </Button>
                        ) : (
                          <Text variant="label" className="truncate">
                            {item.name}
                          </Text>
                        )}
                        <Badge variant="neutral">{item.category}</Badge>
                      </Stack>
                      <Text variant="caption" className="tabular-nums">
                        {item.is_dir
                          ? `${item.file_count.toLocaleString()} files · ${item.folder_count.toLocaleString()} folders`
                          : formatRelativeScanTime(item.modified_unix ?? 0, "en")}
                      </Text>
                    </Stack>
                    <Box className="w-36 hidden md:block">
                      <ProgressBar value={Math.min(100, item.percentage ?? 0)} aria-label={item.name} />
                    </Box>
                    <Box className="w-28 text-right shrink-0">
                      <Text variant="label" className="tabular-nums">
                        {formatBytes(item.size_bytes)}
                      </Text>
                      <Text variant="caption" className="block tabular-nums">
                        {(item.percentage ?? 0).toFixed(1)}%
                      </Text>
                    </Box>
                    <Stack direction="row" align="center" gap="xs">
                      <IconButton
                        size="sm"
                        variant="ghost"
                        aria-label={`${t("folderSize.openExplorer")}: ${item.name}`}
                        onClick={() => void openInExplorer(item.path)}
                      >
                        <FolderOpen className="h-4 w-4" aria-hidden="true" />
                      </IconButton>
                      <IconButton
                        size="sm"
                        variant="ghost"
                        aria-label={`${t("folderSize.copyPath")}: ${item.name}`}
                        onClick={() => {
                          void navigator.clipboard.writeText(item.path);
                          toast.info(`Copied path: ${item.path}`);
                        }}
                      >
                        <Copy className="h-4 w-4" aria-hidden="true" />
                      </IconButton>
                    </Stack>
                  </Stack>
                </Stack>
              );
            })}
          </Card>
        </Stack>
      )}

      {tab === "large" && (
        <Card animateEntry className="flex flex-col gap-4">
          <Stack direction="row" align="end" gap="md" className="flex-wrap">
            <TextField
              label={t("disk.minSizeMb")}
              value={minSizeMb}
              onChange={(e) => setMinSizeMb(e.target.value)}
              type="number"
              containerClassName="w-40"
            />
            <TextField
              label={t("disk.minAgeDays")}
              value={minAgeDays}
              onChange={(e) => setMinAgeDays(e.target.value)}
              type="number"
              containerClassName="w-40"
            />
            <Button
              loading={isScanning}
              onClick={() =>
                void scanLargeOld(Math.max(0, Number(minSizeMb) || 0), Math.max(0, Number(minAgeDays) || 0))
              }
            >
              {t("disk.scanLargeBtn")}
            </Button>
          </Stack>

          <Divider />

          {largeFiles.length === 0 ? (
            <EmptyState
              icon={<HardDrive className="h-6 w-6" />}
              title={t("disk.tabLargeOld")}
              description="No files matched your size & age filters."
            />
          ) : (
            largeFiles.map((file, idx) => (
              <Stack key={file.path} gap="none">
                {idx > 0 && <Divider />}
                <Stack direction="row" align="center" justify="between" className="py-3 gap-4">
                  <Stack gap="none" className="min-w-0">
                    <Text variant="label" className="truncate">
                      {file.name}
                    </Text>
                    <Text variant="mono" className="truncate">
                      {file.path}
                    </Text>
                  </Stack>
                  <Stack direction="row" align="center" gap="sm" className="shrink-0">
                    <Badge variant="neutral">{file.age_days}d old</Badge>
                    <Text variant="label" className="tabular-nums">
                      {formatBytes(file.size_bytes)}
                    </Text>
                    <Button
                      size="xs"
                      variant="secondary"
                      onClick={() => {
                        setShredQueue((prev) => (prev.includes(file.path) ? prev : [...prev, file.path]));
                        setTab("shredder");
                        toast.info(`Queued ${file.name} for Shredder`);
                      }}
                    >
                      Queue Shred
                    </Button>
                  </Stack>
                </Stack>
              </Stack>
            ))
          )}
        </Card>
      )}

      {tab === "empty" && (
        <Card animateEntry className="flex flex-col gap-4">
          <Stack direction="row" align="center" justify="between" className="gap-3 flex-wrap">
            <Button size="sm" variant="secondary" loading={isScanning} onClick={scanEmptyBroken}>
              {t("disk.scanEmptyBtn")}
            </Button>
            <Button
              size="sm"
              variant="danger"
              disabled={selectedEmptyPaths.length === 0}
              onClick={async () => {
                const count = await removeEmptyItems(selectedEmptyPaths);
                setSelectedEmptyPaths([]);
                toast.success(`Removed ${count} empty/broken item(s)`);
              }}
            >
              {t("disk.deleteEmptyBtn")} ({selectedEmptyPaths.length})
            </Button>
          </Stack>

          <Divider />

          {emptyItems.length === 0 ? (
            <EmptyState
              icon={<FolderX className="h-6 w-6" />}
              title={t("disk.tabEmptyBroken")}
              description="No empty directories or broken shortcuts detected."
            />
          ) : (
            emptyItems.map((item, idx) => {
              const checked = selectedEmptyPaths.includes(item.path);
              return (
                <Stack key={item.path} gap="none">
                  {idx > 0 && <Divider />}
                  <Stack direction="row" align="center" gap="sm" className="py-3">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={() =>
                        setSelectedEmptyPaths((prev) =>
                          prev.includes(item.path) ? prev.filter((p) => p !== item.path) : [...prev, item.path],
                        )
                      }
                      aria-label={item.path}
                    />
                    <Stack gap="none" className="min-w-0 flex-1">
                      <Text variant="mono" className="truncate">
                        {item.path}
                      </Text>
                      <Text variant="muted">{item.reason}</Text>
                    </Stack>
                    <Badge variant={item.kind === "broken_shortcut" ? "warning" : "neutral"}>
                      {item.kind === "broken_shortcut" ? "Broken .lnk" : "Empty folder"}
                    </Badge>
                  </Stack>
                </Stack>
              );
            })
          )}
        </Card>
      )}

      {tab === "shredder" && (
        <Grid cols={2} gap="lg" className="lg:grid-cols-2">
          <Card animateEntry className="flex flex-col gap-4">
            <Stack direction="row" align="center" gap="sm">
              <Flame className="h-4 w-4 text-[var(--cp-danger-fg)]" aria-hidden="true" />
              <Text as="h2" variant="h3">
                {t("disk.shredderTitle")}
              </Text>
            </Stack>
            <Text variant="muted">{t("disk.shredderDesc")}</Text>

            <Select
              label={t("disk.shredMethod")}
              value={shredMethod}
              onValueChange={(v) => setShredMethod(v as ShredMethod)}
              options={[
                { value: "zero_pass", label: "Zero-pass (1x 0x00)" },
                { value: "random_pass", label: "Random-pass (1x PRNG)" },
                { value: "dod3_pass", label: "DoD 5220.22-M (3-pass)" },
              ]}
            />

            <Stack direction="row" align="end" gap="sm">
              <TextField
                label="File path to shred"
                placeholder="C:\\Temp\\secret.bin"
                value={shredInput}
                onChange={(e) => setShredInput(e.target.value)}
                containerClassName="flex-1"
              />
              <Button variant="secondary" leftIcon={<Plus className="h-4 w-4" />} onClick={handleAddShredPath}>
                Add
              </Button>
            </Stack>

            <Stack gap="xs">
              {shredQueue.map((path) => (
                <Stack key={path} direction="row" align="center" justify="between" className="py-1">
                  <Text variant="mono" className="truncate">
                    {path}
                  </Text>
                  <IconButton
                    size="sm"
                    variant="ghost"
                    aria-label={`Remove ${path}`}
                    onClick={() => setShredQueue((prev) => prev.filter((p) => p !== path))}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </IconButton>
                </Stack>
              ))}
            </Stack>

            <Button variant="danger" disabled={shredQueue.length === 0} onClick={() => setShredConfirmOpen(true)}>
              {t("disk.shredAction")} ({shredQueue.length})
            </Button>
          </Card>

          <Card animateEntry className="flex flex-col gap-4">
            <Stack direction="row" align="center" gap="sm">
              <ShieldAlert className="h-4 w-4 text-[var(--cp-warning-fg)]" aria-hidden="true" />
              <Text as="h2" variant="h3">
                {t("disk.wipeTitle")}
              </Text>
            </Stack>
            <Text variant="muted">{t("disk.wipeDesc")}</Text>

            <TextField
              label={t("disk.wipeLimitMb")}
              value={wipeCapMb}
              onChange={(e) => setWipeCapMb(e.target.value)}
              type="number"
            />

            <Switch label={t("junk.dryRun")} checked={wipeDryRun} onCheckedChange={setWipeDryRun} />

            <Button variant="secondary" onClick={handleWipeSpace}>
              {t("disk.wipeAction")} ({selectedDrive})
            </Button>
          </Card>
        </Grid>
      )}

      {/* Drive Selection Modal */}
      <Modal
        open={driveModalOpen}
        onOpenChange={setDriveModalOpen}
        title={t("disk.chooseDrive")}
        description="Select a local drive to analyze in Disk Optimize."
        footer={
          <Button variant="secondary" onClick={() => setDriveModalOpen(false)}>
            Close
          </Button>
        }
      >
        <Stack gap="sm">
          {drives.map((drive) => (
            <Card
              key={drive.mount_point}
              padding="sm"
              className="cursor-pointer hover:border-[var(--cp-accent)]"
              onClick={() => {
                selectDrive(drive.mount_point);
                setPathInput(drive.mount_point);
                setDriveModalOpen(false);
              }}
            >
              <Stack direction="row" align="center" justify="between">
                <Stack gap="none">
                  <Text variant="label">{drive.name}</Text>
                  <Text variant="caption">
                    {drive.file_system} · {formatBytes(drive.available_bytes)} free
                  </Text>
                </Stack>
                <Text variant="label" className="tabular-nums">
                  {formatBytes(drive.total_bytes)}
                </Text>
              </Stack>
            </Card>
          ))}
        </Stack>
      </Modal>

      {/* Trash Modal */}
      <Modal
        open={confirmTrashOpen}
        onOpenChange={setConfirmTrashOpen}
        title={t("folderSize.confirmTrashTitle")}
        description={t("folderSize.confirmTrashDesc", { count: selectedFolderPaths.length })}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmTrashOpen(false)}>
              Cancel
            </Button>
            <Button
              loading={isMutating}
              onClick={async () => {
                setConfirmTrashOpen(false);
                const count = await moveToTrash(selectedFolderPaths);
                setSelectedFolderPaths([]);
                toast.success(`Moved ${count} item(s) to Recycle Bin`);
              }}
            >
              {t("folderSize.moveToTrash")}
            </Button>
          </>
        }
      >
        <Text variant="muted">{selectedFolderPaths.slice(0, 4).join("\n")}</Text>
      </Modal>

      {/* Permanent Delete Modal */}
      <Modal
        open={confirmPermanentOpen}
        onOpenChange={setConfirmPermanentOpen}
        title="Permanent Delete"
        description={`Permanently delete ${selectedFolderPaths.length} selected item(s) without sending to Recycle Bin? This cannot be undone.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmPermanentOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={isMutating}
              onClick={async () => {
                setConfirmPermanentOpen(false);
                const count = await permanentDeleteItems(selectedFolderPaths);
                setSelectedFolderPaths([]);
                toast.success(`Permanently deleted ${count} item(s)`);
              }}
            >
              Permanent Delete
            </Button>
          </>
        }
      >
        <Text variant="muted">{selectedFolderPaths.slice(0, 4).join("\n")}</Text>
      </Modal>

      {/* Folder Shred Modal */}
      <Modal
        open={confirmFolderShredOpen}
        onOpenChange={setConfirmFolderShredOpen}
        title={t("folderSize.confirmShredTitle")}
        description={t("folderSize.confirmShredDesc")}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmFolderShredOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={isMutating}
              onClick={async () => {
                setConfirmFolderShredOpen(false);
                const count = await shredItems(selectedFolderPaths);
                setSelectedFolderPaths([]);
                toast.success(`Shredded ${count} item(s) permanently`);
              }}
            >
              {t("folderSize.shredSelected")}
            </Button>
          </>
        }
      >
        <Text variant="muted">{selectedFolderPaths.slice(0, 4).join("\n")}</Text>
      </Modal>

      {/* Shredder Tab Modal */}
      <Modal
        open={shredConfirmOpen}
        onOpenChange={setShredConfirmOpen}
        title={t("disk.shredderTitle")}
        description={`Permanently overwrite and unlink ${shredQueue.length} file(s)? This cannot be undone.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setShredConfirmOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleConfirmShred}>
              {t("disk.shredAction")}
            </Button>
          </>
        }
      >
        <Text variant="muted">{shredQueue.join("\n")}</Text>
      </Modal>
    </Stack>
  );
}
