import { useEffect, useMemo, useState } from "react";
import {
  ArrowUp,
  ChevronRight,
  Copy,
  Download,
  File as FileIcon,
  Flame,
  Folder,
  FolderOpen,
  FolderSearch,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  Badge,
  Box,
  Button,
  Card,
  Checkbox,
  Divider,
  EmptyState,
  Grid,
  IconButton,
  Modal,
  OperationProgressBanner,
  ProgressBar,
  Select,
  Stack,
  Text,
  TextField,
  toast,
} from "@/components/ui";
import { triggerTextDownload, useFolderSize } from "@/hooks/useFolderSize";
import { formatOperationStats } from "@/hooks/useOperationProgress";
import type { FolderSizeItem } from "@/lib/bindings";
import { formatAppError, formatBytes, formatRelativeScanTime } from "@/lib/format";

type KindFilter = "all" | "folders" | "files";
type FolderSortKey = "size" | "name" | "files" | "modified";

export function FolderSizePage() {
  const { t } = useTranslation();

  const {
    currentPath,
    presets,
    report,
    isScanning,
    isMutating,
    progress,
    scanFolder,
    rescan,
    browseFolder,
    goUp,
    openInExplorer,
    moveToTrash,
    permanentDeleteItems,
    shredItems,
  } = useFolderSize();

  const [pathInput, setPathInput] = useState(currentPath);
  const [searchQuery, setSearchQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<KindFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<FolderSortKey>("size");
  const [selectedPaths, setSelectedPaths] = useState<string[]>([]);
  const [confirmTrashOpen, setConfirmTrashOpen] = useState(false);
  const [confirmPermanentOpen, setConfirmPermanentOpen] = useState(false);
  const [confirmShredOpen, setConfirmShredOpen] = useState(false);

  useEffect(() => {
    setPathInput(currentPath);
    setSelectedPaths([]);
  }, [currentPath]);

  const breadcrumbs = useMemo(() => {
    const clean = (report.root_path || currentPath).replace(/[\\/]+$/, "");
    const parts = clean.split("\\").filter(Boolean);
    const segments: Array<{ label: string; path: string }> = [];
    parts.forEach((part, idx) => {
      const joined =
        idx === 0 && part.endsWith(":")
          ? `${part}\\`
          : `${parts[0]}\\${parts.slice(1, idx + 1).join("\\")}`;
      segments.push({ label: part, path: joined });
    });
    return segments;
  }, [currentPath, report.root_path]);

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

  const toggleItem = (path: string) => {
    setSelectedPaths((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path],
    );
  };

  const handleBrowse = async () => {
    try {
      const picked = await browseFolder();
      if (picked) {
        setPathInput(picked);
      } else {
        toast.info("Type or pick any folder preset above to inspect in preview mode");
      }
    } catch (err) {
      toast.error(formatAppError(err));
    }
  };

  const handleScanSubmitted = async () => {
    try {
      await scanFolder(pathInput);
    } catch (err) {
      toast.error(formatAppError(err));
    }
  };

  const handleExport = (fmt: "csv" | "json") => {
    if (fmt === "json") {
      triggerTextDownload(
        "cleanerpeak-folder-size.json",
        JSON.stringify(report, null, 2),
        "application/json",
      );
    } else {
      const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
      const header = "Name,Type,Category,SizeBytes,SharePercent,Files,Subfolders,Path";
      const rows = filteredItems.map((i: FolderSizeItem) =>
        [
          esc(i.name),
          i.is_dir ? "Folder" : "File",
          esc(i.category),
          String(i.size_bytes ?? 0),
          String(i.percentage),
          String(i.file_count),
          String(i.folder_count),
          esc(i.path),
        ].join(","),
      );
      triggerTextDownload(
        "cleanerpeak-folder-size.csv",
        [header, ...rows].join("\n"),
        "text/csv;charset=utf-8",
      );
    }
    toast.success(`Exported ${filteredItems.length} entries (${fmt.toUpperCase()})`);
  };

  const copyPath = async (p: string) => {
    try {
      await navigator.clipboard.writeText(p);
      toast.success("Copied path");
    } catch {
      toast.info(p);
    }
  };

  return (
    <Stack gap="lg" className="flex-1 min-h-0">
      {/* Header */}
      <Stack direction="row" align="center" justify="between" className="gap-4 flex-wrap">
        <Stack gap="xs">
          <Text as="h1" variant="h1">
            {t("folderSize.title")}
          </Text>
          <Text variant="muted">{t("folderSize.subtitle")}</Text>
        </Stack>

        <Stack direction="row" align="center" gap="sm" className="flex-wrap">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<FolderSearch className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => void handleBrowse()}
          >
            {t("folderSize.browse")}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => handleExport("csv")}
          >
            {t("folderSize.exportCsv")}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => handleExport("json")}>
            {t("folderSize.exportJson")}
          </Button>
          <Button
            size="sm"
            leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            loading={isScanning}
            onClick={() => void rescan()}
          >
            {t("folderSize.rescan")}
          </Button>
        </Stack>
      </Stack>

      {/* Path Bar + Breadcrumbs + Common Presets */}
      <Card animateEntry padding="sm">
        <Stack gap="sm">
          <Stack direction="row" align="center" gap="sm" className="flex-wrap">
            <Button
              variant="secondary"
              size="sm"
              disabled={!report.parent_path}
              leftIcon={<ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={goUp}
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
                if (e.key === "Enter") void handleScanSubmitted();
              }}
            />
            <Button size="sm" loading={isScanning} onClick={() => void handleScanSubmitted()}>
              {t("folderSize.scanBtn")}
            </Button>
          </Stack>

          {/* Breadcrumb Trail */}
          <Stack direction="row" align="center" gap="xs" className="flex-wrap">
            {breadcrumbs.map((seg, idx) => (
              <Stack key={seg.path} direction="row" align="center" gap="xs">
                {idx > 0 && (
                  <ChevronRight
                    className="h-3.5 w-3.5 text-[var(--cp-text-muted)]"
                    aria-hidden="true"
                  />
                )}
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => void scanFolder(seg.path)}
                  className="font-mono"
                >
                  {seg.label}
                </Button>
              </Stack>
            ))}
          </Stack>

          {/* Quick Folder Presets */}
          <Stack direction="row" align="center" gap="xs" className="flex-wrap">
            {presets.map((preset) => {
              const active = report.root_path.toLowerCase() === preset.path.toLowerCase();
              return (
                <Button
                  key={preset.id}
                  size="xs"
                  variant={active ? "primary" : "secondary"}
                  onClick={() => void scanFolder(preset.path)}
                >
                  {preset.label}
                </Button>
              );
            })}
          </Stack>
        </Stack>
      </Card>

      <OperationProgressBanner
        visible={isScanning || isMutating}
        title={
          isMutating
            ? progress?.operation === "shred"
              ? t("folderSize.shredSelected")
              : progress?.operation === "permanent_delete"
                ? "Permanent Delete"
                : t("folderSize.moveToTrash")
            : t("folderSize.scanBtn")
        }
        detailPath={progress?.current_path || currentPath}
        statsText={formatOperationStats(progress)}
        percent={progress?.progress_percent}
      />

      {/* Summary KPI + Breakdown */}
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
          <Text variant="caption">{t("folderSize.scanDuration")}</Text>
          <Text as="div" variant="stat" className="mt-1 tabular-nums">
            {report.scan_ms ?? 0} ms
          </Text>
        </Card>
      </Grid>

      {/* Breakdown by File Type */}
      {report.breakdown.length > 0 && (
        <Card animateEntry padding="sm">
          <Stack gap="sm">
            <Text as="h2" variant="h3">
              {t("folderSize.breakdownTitle")}
            </Text>
            <Stack direction="row" gap="sm" className="flex-wrap">
              <Button
                size="xs"
                variant={categoryFilter === "all" ? "primary" : "secondary"}
                onClick={() => setCategoryFilter("all")}
              >
                {t("folderSize.allCategories")}
              </Button>
              {report.breakdown.map((entry) => (
                <Button
                  key={entry.category}
                  size="xs"
                  variant={categoryFilter === entry.category ? "primary" : "secondary"}
                  onClick={() =>
                    setCategoryFilter((prev) => (prev === entry.category ? "all" : entry.category))
                  }
                >
                  {entry.category} · {formatBytes(entry.size_bytes)} ({entry.percentage}%)
                </Button>
              ))}
            </Stack>
          </Stack>
        </Card>
      )}

      {/* Search, Filter & Bulk Actions */}
      <Card animateEntry padding="sm">
        <Stack direction="row" align="center" justify="between" className="gap-3 flex-wrap">
          <TextField
            containerClassName="flex-1 min-w-[200px]"
            aria-label={t("folderSize.searchPlaceholder")}
            placeholder={t("folderSize.searchPlaceholder")}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onClear={() => setSearchQuery("")}
            leftIcon={<Search className="h-4 w-4" aria-hidden="true" />}
          />

          <Stack direction="row" align="center" gap="sm" className="flex-wrap">
            <Select
              aria-label={t("folderSize.allCategories")}
              value={kindFilter}
              onValueChange={(v) => setKindFilter(v as KindFilter)}
              options={[
                { value: "all", label: t("folderSize.allCategories") },
                { value: "folders", label: t("folderSize.foldersOnly") },
                { value: "files", label: t("folderSize.filesOnly") },
              ]}
            />
            <Select
              aria-label={t("folderSize.sortLargest")}
              value={sortBy}
              onValueChange={(v) => setSortBy(v as FolderSortKey)}
              options={[
                { value: "size", label: t("folderSize.sortLargest") },
                { value: "name", label: t("folderSize.sortName") },
                { value: "files", label: t("folderSize.sortFiles") },
                { value: "modified", label: t("folderSize.sortModified") },
              ]}
            />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSelectedPaths(filteredItems.map((i) => i.path))}
            >
              {t("folderSize.selectAll")}
            </Button>
            {selectedPaths.length > 0 && (
              <>
                <Button variant="ghost" size="sm" onClick={() => setSelectedPaths([])}>
                  {t("folderSize.clearSelection")}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => setConfirmTrashOpen(true)}
                >
                  {t("folderSize.moveToTrash")} ({selectedPaths.length})
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => setConfirmPermanentOpen(true)}
                >
                  Permanent Delete ({selectedPaths.length})
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  leftIcon={<Flame className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => setConfirmShredOpen(true)}
                >
                  {t("folderSize.shredSelected")}
                </Button>
              </>
            )}
          </Stack>
        </Stack>
      </Card>

      {/* Folder & File List Card */}
      <Card animateEntry className="flex flex-col flex-1 px-5 py-2 overflow-hidden min-h-[260px]">
        {filteredItems.length === 0 ? (
          <EmptyState
            icon={<Folder className="h-6 w-6" />}
            title={t("folderSize.emptyTitle")}
            description={t("folderSize.emptyDesc")}
            className="flex-1 border-0 bg-transparent"
          />
        ) : (
          filteredItems.map((item, idx) => {
            const isChecked = selectedPaths.includes(item.path);
            return (
              <Stack key={item.path} gap="none">
                {idx > 0 && <Divider />}
                <Stack direction="row" align="center" gap="sm" className="py-3">
                  <Checkbox
                    checked={isChecked}
                    onCheckedChange={() => toggleItem(item.path)}
                    aria-label={item.name}
                  />
                  <Box className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[var(--cp-bg-elevated)]">
                    {item.is_dir ? (
                      <Folder className="h-4 w-4 text-[var(--cp-accent)]" aria-hidden="true" />
                    ) : (
                      <FileIcon
                        className="h-4 w-4 text-[var(--cp-text-muted)]"
                        aria-hidden="true"
                      />
                    )}
                  </Box>

                  <Stack gap="xs" className="flex-1 min-w-0">
                    <Stack direction="row" align="center" gap="sm" className="min-w-0">
                      {item.is_dir ? (
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => void scanFolder(item.path)}
                          className="h-auto min-h-[24px] px-1.5 py-0.5 text-sm font-medium text-[var(--cp-text-primary)] hover:text-[var(--cp-accent)] justify-start truncate"
                        >
                          {item.name}
                        </Button>
                      ) : (
                        <Text variant="label" className="truncate">
                          {item.name}
                        </Text>
                      )}
                      <Badge variant={item.is_dir ? "accent" : "neutral"}>
                        {item.is_dir
                          ? `${item.file_count} files · ${item.folder_count} dirs`
                          : item.category}
                      </Badge>
                    </Stack>
                    <Stack direction="row" align="center" gap="sm">
                      <Box className="w-32 shrink-0">
                        <ProgressBar
                          value={item.percentage ?? 0}
                          aria-label={`${item.name} size percentage`}
                        />
                      </Box>
                      <Text variant="caption" className="tabular-nums">
                        {item.percentage ?? 0}% ·{" "}
                        {item.modified_unix
                          ? formatRelativeScanTime(item.modified_unix, "en")
                          : "—"}
                      </Text>
                    </Stack>
                  </Stack>

                  <Text
                    variant="label"
                    className="w-[84px] text-right font-semibold tabular-nums shrink-0"
                  >
                    {formatBytes(item.size_bytes)}
                  </Text>

                  <Stack direction="row" align="center" gap="xs" className="shrink-0">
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
                      onClick={() => void copyPath(item.path)}
                    >
                      <Copy className="h-4 w-4" aria-hidden="true" />
                    </IconButton>
                  </Stack>
                </Stack>
              </Stack>
            );
          })
        )}
      </Card>

      {/* Trash Confirmation Modal */}
      <Modal
        open={confirmTrashOpen}
        onOpenChange={setConfirmTrashOpen}
        title={t("folderSize.confirmTrashTitle")}
        description={t("folderSize.confirmTrashDesc", { count: selectedPaths.length })}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmTrashOpen(false)}>
              Cancel
            </Button>
            <Button
              loading={isMutating}
              onClick={async () => {
                setConfirmTrashOpen(false);
                const count = await moveToTrash(selectedPaths);
                setSelectedPaths([]);
                toast.success(`Moved ${count} item(s) to Recycle Bin`);
              }}
            >
              {t("folderSize.moveToTrash")}
            </Button>
          </>
        }
      >
        <Text variant="muted">{selectedPaths.slice(0, 4).join("\n")}</Text>
      </Modal>

      {/* Permanent Delete Confirmation Modal */}
      <Modal
        open={confirmPermanentOpen}
        onOpenChange={setConfirmPermanentOpen}
        title="Permanent Delete"
        description={`Permanently delete ${selectedPaths.length} selected item(s) without sending to Recycle Bin? This cannot be undone.`}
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
                const count = await permanentDeleteItems(selectedPaths);
                setSelectedPaths([]);
                toast.success(`Permanently deleted ${count} item(s)`);
              }}
            >
              Permanent Delete
            </Button>
          </>
        }
      >
        <Text variant="muted">{selectedPaths.slice(0, 4).join("\n")}</Text>
      </Modal>

      {/* Shred Confirmation Modal */}
      <Modal
        open={confirmShredOpen}
        onOpenChange={setConfirmShredOpen}
        title={t("folderSize.confirmShredTitle")}
        description={t("folderSize.confirmShredDesc")}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmShredOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={isMutating}
              onClick={async () => {
                setConfirmShredOpen(false);
                const count = await shredItems(selectedPaths);
                setSelectedPaths([]);
                toast.success(`Shredded ${count} item(s) permanently`);
              }}
            >
              {t("folderSize.shredSelected")}
            </Button>
          </>
        }
      >
        <Text variant="muted">{selectedPaths.slice(0, 4).join("\n")}</Text>
      </Modal>
    </Stack>
  );
}
