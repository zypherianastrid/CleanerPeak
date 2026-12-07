import { useMemo, useState } from "react";
import {
  ArrowUpCircle,
  Copy,
  Download,
  FolderOpen,
  Info,
  Package,
  Pin,
  PinOff,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  AppIcon,
  Badge,
  Button,
  Card,
  Checkbox,
  Divider,
  Drawer,
  EmptyState,
  Grid,
  IconButton,
  Modal,
  OperationProgressBanner,
  Select,
  Stack,
  Switch,
  Tabs,
  Text,
  TextField,
  toast,
} from "@/components/ui";
import { triggerTextDownload } from "@/hooks/useFolderSize";
import { useUninstallerAndUpdater } from "@/hooks/useOptimizer";
import { formatOperationStats } from "@/hooks/useOperationProgress";
import type { AppLeftoverSummary, InstalledApp } from "@/lib/bindings";
import { formatAppError, formatBytes } from "@/lib/format";

type AppSortKey = "size" | "name" | "date" | "publisher";
type AppSizeFilter = "all" | "50mb" | "200mb" | "500mb";

export function AppManagerPage() {
  const { t } = useTranslation();

  const {
    apps,
    iconMap,
    updates,
    selectedIds,
    pinnedIds,
    isWorking,
    bulkProgress,
    toggleApp,
    selectAllFiltered,
    clearSelection,
    togglePinApp,
    inspectAppLeftovers,
    cleanSingleAppLeftovers,
    launchUninstaller,
    openInstallFolder,
    uninstallSelected,
    upgradeApp,
    upgradeAllApps,
    refreshApps,
    refreshUpdates,
  } = useUninstallerAndUpdater();

  const [tab, setTab] = useState("installed");
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Installed apps filters & sorting
  const [searchQuery, setSearchQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [sizeFilter, setSizeFilter] = useState<AppSizeFilter>("all");
  const [sortBy, setSortBy] = useState<AppSortKey>("size");

  // Updates tab search
  const [updateSearch, setUpdateSearch] = useState("");

  // App Inspector Drawer state
  const [inspectedApp, setInspectedApp] = useState<InstalledApp | null>(null);
  const [silentUninstall, setSilentUninstall] = useState(true);
  const [leftoverPreview, setLeftoverPreview] = useState<AppLeftoverSummary | null>(null);
  const [isScanningLeftovers, setIsScanningLeftovers] = useState(false);

  const uniqueSources = useMemo(() => {
    const set = new Set<string>();
    for (const app of apps) {
      if (app.install_source) set.add(app.install_source);
    }
    return Array.from(set);
  }, [apps]);

  const filteredApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const minBytes =
      sizeFilter === "50mb"
        ? 50 * 1024 * 1024
        : sizeFilter === "200mb"
          ? 200 * 1024 * 1024
          : sizeFilter === "500mb"
            ? 500 * 1024 * 1024
            : 0;

    return [...apps]
      .filter((app) => {
        if (sourceFilter !== "all" && app.install_source !== sourceFilter) return false;
        if ((app.size_bytes ?? 0) < minBytes) return false;
        if (!q) return true;
        return (
          app.name.toLowerCase().includes(q) ||
          app.publisher.toLowerCase().includes(q) ||
          app.version.toLowerCase().includes(q) ||
          app.id.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === "size") return (b.size_bytes ?? 0) - (a.size_bytes ?? 0);
        if (sortBy === "name") return a.name.localeCompare(b.name);
        if (sortBy === "publisher") return a.publisher.localeCompare(b.publisher);
        return (b.install_date || "").localeCompare(a.install_date || "");
      });
  }, [apps, searchQuery, sizeFilter, sortBy, sourceFilter]);

  const filteredUpdates = useMemo(() => {
    const q = updateSearch.trim().toLowerCase();
    if (!q) return updates;
    return updates.filter(
      (u) => u.name.toLowerCase().includes(q) || u.id.toLowerCase().includes(q),
    );
  }, [updateSearch, updates]);

  const totalAppBytes = useMemo(
    () => apps.reduce((sum, app) => sum + (app.size_bytes ?? 0), 0),
    [apps],
  );

  const handleOpenInspector = (app: InstalledApp) => {
    setInspectedApp(app);
    setLeftoverPreview(null);
  };

  const handleScanLeftovers = async () => {
    if (!inspectedApp) return;
    setIsScanningLeftovers(true);
    try {
      const res = await inspectAppLeftovers(inspectedApp);
      setLeftoverPreview(res);
    } catch (err) {
      toast.error(formatAppError(err));
    } finally {
      setIsScanningLeftovers(false);
    }
  };

  const handleCleanLeftovers = async () => {
    if (!leftoverPreview || leftoverPreview.paths.length === 0) return;
    try {
      const cleaned = await cleanSingleAppLeftovers(leftoverPreview.paths);
      toast.success(`Cleaned ${cleaned} leftover item(s)`);
      setLeftoverPreview({ ...leftoverPreview, paths: [], appdata_files: 0 });
    } catch (err) {
      toast.error(formatAppError(err));
    }
  };

  const handleLaunchSingleUninstall = async () => {
    if (!inspectedApp) return;
    try {
      const msg = await launchUninstaller(inspectedApp, silentUninstall);
      toast.success(msg);
      setInspectedApp(null);
    } catch (err) {
      toast.error(formatAppError(err));
    }
  };

  const handleConfirmUninstall = async () => {
    setConfirmOpen(false);
    try {
      const res = await uninstallSelected(silentUninstall);
      if (res.failedApps > 0) {
        const failedNames = res.results
          .filter((r) => !r.success)
          .map((r) => `${r.name}: ${r.message}`)
          .slice(0, 2)
          .join("; ");
        toast.warning(
          `Removed ${res.removedApps} app(s), ${res.failedApps} failed · ${res.cleanedLeftovers} leftovers cleaned`,
          { description: failedNames || undefined },
        );
      } else {
        toast.success(`Removed ${res.removedApps} app(s) and ${res.cleanedLeftovers} leftover items`);
      }
    } catch (err) {
      toast.error(formatAppError(err));
    }
  };

  const handleExportApps = (fmt: "csv" | "json") => {
    if (fmt === "json") {
      triggerTextDownload(
        "cleanerpeak-installed-apps.json",
        JSON.stringify(filteredApps, null, 2),
        "application/json",
      );
    } else {
      const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
      const header = "Name,Publisher,Version,InstallDate,SizeBytes,Source,InstallLocation";
      const rows = filteredApps.map((a) =>
        [
          esc(a.name),
          esc(a.publisher),
          esc(a.version),
          esc(a.install_date),
          String(a.size_bytes ?? 0),
          esc(a.install_source),
          esc(a.install_location),
        ].join(","),
      );
      triggerTextDownload(
        "cleanerpeak-installed-apps.csv",
        [header, ...rows].join("\n"),
        "text/csv;charset=utf-8",
      );
    }
    toast.success(`Exported ${filteredApps.length} applications (${fmt.toUpperCase()})`);
  };

  const copyText = async (value: string, label: string) => {
    if (!value.trim()) return;
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`Copied ${label}`);
    } catch {
      toast.info(value);
    }
  };

  return (
    <Stack gap="lg" className="flex-1 min-h-0">
      {/* Header */}
      <Stack direction="row" align="center" justify="between" className="gap-4 flex-wrap">
        <Stack gap="xs">
          <Text as="h1" variant="h1">
            {t("uninstaller.title")}
          </Text>
          <Text variant="muted">
            {t("uninstaller.subtitle", {
              count: apps.length,
              selected: selectedIds.length,
            })}
          </Text>
        </Stack>

        <Stack direction="row" align="center" gap="sm" className="flex-wrap">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => void (tab === "installed" ? refreshApps() : refreshUpdates())}
          >
            {t("uninstaller.refresh")}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => handleExportApps("csv")}
          >
            {t("uninstaller.exportCsv")}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setTab("updates")}>
            {t("uninstaller.updatesBtn")} ({updates.length})
          </Button>
          <Button
            variant="danger"
            size="sm"
            leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => setConfirmOpen(true)}
            loading={isWorking}
            disabled={selectedIds.length === 0}
          >
            {t("uninstaller.uninstallBtn")}
          </Button>
        </Stack>
      </Stack>

      <OperationProgressBanner
        visible={isWorking}
        title={t("uninstaller.uninstallBtn")}
        detailPath={bulkProgress?.current_path || "Running sequential uninstaller queue..."}
        statsText={formatOperationStats(bulkProgress)}
        percent={bulkProgress?.progress_percent}
      />

      {/* Summary KPI Cards */}
      <Grid cols={2} gap="md" className="xl:grid-cols-4">
        <Card animateEntry padding="sm">
          <Text variant="caption">{t("uninstaller.tabInstalled")}</Text>
          <Text as="div" variant="stat" className="mt-1 tabular-nums">
            {apps.length}
          </Text>
        </Card>
        <Card animateEntry padding="sm">
          <Text variant="caption">{t("uninstaller.totalSize")}</Text>
          <Text as="div" variant="stat" className="mt-1 tabular-nums">
            {formatBytes(totalAppBytes)}
          </Text>
        </Card>
        <Card animateEntry padding="sm">
          <Text variant="caption">{t("uninstaller.pendingUpdates")}</Text>
          <Text as="div" variant="stat" className="mt-1 tabular-nums">
            {updates.length}
          </Text>
        </Card>
        <Card animateEntry padding="sm">
          <Text variant="caption">{t("uninstaller.protectedApps")}</Text>
          <Text as="div" variant="stat" className="mt-1 tabular-nums">
            {pinnedIds.length}
          </Text>
        </Card>
      </Grid>

      <Tabs
        value={tab}
        onValueChange={setTab}
        variant="segmented"
        items={[
          { value: "installed", label: t("uninstaller.tabInstalled") },
          { value: "updates", label: `${t("uninstaller.tabUpdates")} (${updates.length})` },
        ]}
      />

      {tab === "installed" ? (
        <Stack gap="md" className="flex-1 min-h-0">
          {/* Search / Filter / Sort Toolbar */}
          <Card animateEntry padding="sm">
            <Stack direction="row" align="center" justify="between" className="gap-3 flex-wrap">
              <TextField
                containerClassName="flex-1 min-w-[210px]"
                aria-label={t("uninstaller.searchPlaceholder")}
                placeholder={t("uninstaller.searchPlaceholder")}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onClear={() => setSearchQuery("")}
                leftIcon={<Search className="h-4 w-4" aria-hidden="true" />}
              />

              <Stack direction="row" align="center" gap="sm" className="flex-wrap">
                <Select
                  aria-label={t("uninstaller.allSources")}
                  value={sourceFilter}
                  onValueChange={setSourceFilter}
                  options={[
                    { value: "all", label: t("uninstaller.allSources") },
                    ...uniqueSources.map((src) => ({ value: src, label: src })),
                  ]}
                />
                <Select
                  aria-label={t("uninstaller.anySize")}
                  value={sizeFilter}
                  onValueChange={(v) => setSizeFilter(v as AppSizeFilter)}
                  options={[
                    { value: "all", label: t("uninstaller.anySize") },
                    { value: "50mb", label: "> 50 MB" },
                    { value: "200mb", label: "> 200 MB" },
                    { value: "500mb", label: "> 500 MB" },
                  ]}
                />
                <Select
                  aria-label={t("uninstaller.sortLargest")}
                  value={sortBy}
                  onValueChange={(v) => setSortBy(v as AppSortKey)}
                  options={[
                    { value: "size", label: t("uninstaller.sortLargest") },
                    { value: "name", label: t("uninstaller.sortName") },
                    { value: "date", label: t("uninstaller.sortNewest") },
                    { value: "publisher", label: t("uninstaller.sortPublisher") },
                  ]}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => selectAllFiltered(filteredApps.map((a) => a.id))}
                >
                  {t("uninstaller.selectAll")}
                </Button>
                {selectedIds.length > 0 && (
                  <Button variant="ghost" size="sm" onClick={clearSelection}>
                    {t("uninstaller.clearSelection")}
                  </Button>
                )}
              </Stack>
            </Stack>
          </Card>

          <Grid cols={2} gap="lg" className="lg:grid-cols-[1fr_340px] flex-1 min-h-0">
            <Card animateEntry className="flex flex-col px-5 py-2 overflow-hidden">
              {filteredApps.length === 0 ? (
                <EmptyState
                  icon={<Package className="h-6 w-6" />}
                  title={t("uninstaller.emptyTitle")}
                  description={t("uninstaller.emptyDesc")}
                  className="flex-1 border-0 bg-transparent"
                />
              ) : (
                filteredApps.map((app, idx) => {
                  const isPinned = pinnedIds.includes(app.id);
                  const isChecked = !isPinned && selectedIds.includes(app.id);
                  return (
                    <Stack key={app.id} gap="none">
                      {idx > 0 && <Divider />}
                      <Stack direction="row" align="center" gap="sm" className="py-3">
                        <Checkbox
                          checked={isChecked}
                          disabled={isPinned}
                          onCheckedChange={() => toggleApp(app.id)}
                          aria-label={app.name}
                        />
                        <AppIcon name={app.name} dataUrl={iconMap[app.id]} />
                        <Stack gap="none" className="flex-1 min-w-0">
                          <Stack direction="row" align="center" gap="xs" className="min-w-0">
                            <Text variant="label" className="truncate">
                              {app.name}
                            </Text>
                            {isPinned && (
                              <Badge variant="accent">
                                <Shield className="h-3 w-3" aria-hidden="true" />
                                Protected
                              </Badge>
                            )}
                          </Stack>
                          <Text variant="muted" className="truncate">
                            {app.publisher} · {app.version || "—"} ·{" "}
                            {app.install_source || "Registry"}
                          </Text>
                        </Stack>
                        <Text
                          variant="label"
                          className="w-[80px] text-right font-semibold tabular-nums shrink-0"
                        >
                          {formatBytes(app.size_bytes)}
                        </Text>
                        <Stack direction="row" align="center" gap="xs" className="shrink-0">
                          <IconButton
                            size="sm"
                            variant="ghost"
                            aria-label={`${t("uninstaller.inspect")} ${app.name}`}
                            onClick={() => handleOpenInspector(app)}
                          >
                            <Info className="h-4 w-4" aria-hidden="true" />
                          </IconButton>
                          <IconButton
                            size="sm"
                            variant="ghost"
                            aria-label={
                              isPinned
                                ? `${t("uninstaller.unpin")} ${app.name}`
                                : `${t("uninstaller.pin")} ${app.name}`
                            }
                            onClick={() => togglePinApp(app.id)}
                          >
                            {isPinned ? (
                              <PinOff
                                className="h-4 w-4 text-[var(--cp-accent)]"
                                aria-hidden="true"
                              />
                            ) : (
                              <Pin className="h-4 w-4" aria-hidden="true" />
                            )}
                          </IconButton>
                        </Stack>
                      </Stack>
                    </Stack>
                  );
                })
              )}
            </Card>

            <Stack gap="md">
              <Card animateEntry>
                <Text as="h2" variant="h3" className="mb-2">
                  {t("uninstaller.leftoverTitle")}
                </Text>
                <Stack gap="xs">
                  <Text variant="muted">{t("uninstaller.leftoverReg", { count: 12 })}</Text>
                  <Text variant="muted">{t("uninstaller.leftoverFiles", { count: 38 })}</Text>
                  <Text variant="muted">{t("uninstaller.leftoverTasks", { count: 2 })}</Text>
                </Stack>
                <Stack className="mt-3 gap-3">
                  <Switch
                    label={t("uninstaller.silentMode")}
                    checked={silentUninstall}
                    onCheckedChange={setSilentUninstall}
                  />
                  <Badge variant="accent" className="w-fit">
                    {t("uninstaller.autoCleanOn")}
                  </Badge>
                </Stack>
              </Card>

              <Card animateEntry>
                <Text as="h2" variant="h3">
                  {t("uninstaller.bulkModeTitle")}
                </Text>
                <Text variant="muted" className="mt-1.5 block">
                  {t("uninstaller.bulkModeDesc")}
                </Text>
                <Stack direction="row" gap="sm" className="mt-3">
                  <Button variant="secondary" size="sm" onClick={() => handleExportApps("json")}>
                    {t("uninstaller.exportJson")}
                  </Button>
                </Stack>
              </Card>
            </Stack>
          </Grid>
        </Stack>
      ) : (
        <Stack gap="md" className="flex-1 min-h-0">
          <Card animateEntry padding="sm">
            <Stack direction="row" align="center" justify="between" className="gap-3 flex-wrap">
              <TextField
                containerClassName="flex-1 min-w-[220px]"
                aria-label={t("uninstaller.searchPlaceholder")}
                placeholder={t("uninstaller.searchPlaceholder")}
                value={updateSearch}
                onChange={(e) => setUpdateSearch(e.target.value)}
                onClear={() => setUpdateSearch("")}
                leftIcon={<Search className="h-4 w-4" aria-hidden="true" />}
              />
              <Button
                size="sm"
                leftIcon={<Sparkles className="h-3.5 w-3.5" aria-hidden="true" />}
                loading={isWorking}
                disabled={filteredUpdates.length === 0}
                onClick={async () => {
                  try {
                    const results = await upgradeAllApps(filteredUpdates.map((u) => u.id));
                    const okCount = results.filter((r) => r.success).length;
                    toast.success(`Updated ${okCount}/${results.length} package(s)`);
                  } catch (err) {
                    toast.error(formatAppError(err));
                  }
                }}
              >
                {t("uninstaller.upgradeAll", { count: filteredUpdates.length })}
              </Button>
            </Stack>
          </Card>

          <Card animateEntry className="flex flex-col flex-1 px-5 py-2 min-h-[260px]">
            {filteredUpdates.length === 0 ? (
              <EmptyState
                icon={<ArrowUpCircle className="h-6 w-6" />}
                title={t("uninstaller.tabUpdates")}
                description="All detected packages are up to date."
                className="flex-1 border-0 bg-transparent"
              />
            ) : (
              filteredUpdates.map((pkg, idx) => (
                <Stack key={pkg.id} gap="none">
                  {idx > 0 && <Divider />}
                  <Stack direction="row" align="center" justify="between" className="py-3 gap-4">
                    <Stack gap="none" className="min-w-0">
                      <Text variant="label" className="truncate">
                        {pkg.name}
                      </Text>
                      <Text variant="mono" className="truncate">
                        {pkg.id} · {pkg.current_version} → {pkg.available_version}
                      </Text>
                    </Stack>
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={isWorking}
                      onClick={async () => {
                        try {
                          await upgradeApp(pkg.id);
                          toast.success(`Updated ${pkg.name} via winget`);
                        } catch (err) {
                          toast.error(formatAppError(err));
                        }
                      }}
                    >
                      {t("uninstaller.updateBtn")}
                    </Button>
                  </Stack>
                </Stack>
              ))
            )}
          </Card>
        </Stack>
      )}

      {/* App Inspector Drawer */}
      <Drawer
        open={inspectedApp !== null}
        onOpenChange={(open) => {
          if (!open) setInspectedApp(null);
        }}
        title={inspectedApp?.name ?? "App Inspector"}
        description={
          inspectedApp ? `${inspectedApp.publisher} · v${inspectedApp.version || "—"}` : undefined
        }
        footer={
          inspectedApp ? (
            <Stack direction="row" justify="between" className="w-full gap-2">
              <Button variant="secondary" size="sm" onClick={() => togglePinApp(inspectedApp.id)}>
                {pinnedIds.includes(inspectedApp.id)
                  ? t("uninstaller.unpin")
                  : t("uninstaller.pin")}
              </Button>
              <Button
                variant="danger"
                size="sm"
                disabled={pinnedIds.includes(inspectedApp.id)}
                loading={isWorking}
                onClick={() => void handleLaunchSingleUninstall()}
              >
                {t("uninstaller.launchUninstaller")}
              </Button>
            </Stack>
          ) : undefined
        }
      >
        {inspectedApp && (
          <Stack gap="md">
            <Stack direction="row" align="center" gap="sm">
              <AppIcon name={inspectedApp.name} dataUrl={iconMap[inspectedApp.id]} size="md" />
              <Stack gap="none" className="min-w-0">
                <Text variant="label" className="truncate">
                  {inspectedApp.name}
                </Text>
                <Text variant="caption" className="truncate">
                  {inspectedApp.publisher}
                </Text>
              </Stack>
            </Stack>
            <Grid cols={2} gap="sm">
              <Card padding="sm">
                <Text variant="caption">Size</Text>
                <Text variant="label" className="mt-0.5 block">
                  {formatBytes(inspectedApp.size_bytes)}
                </Text>
              </Card>
              <Card padding="sm">
                <Text variant="caption">Source</Text>
                <Text variant="label" className="mt-0.5 block">
                  {inspectedApp.install_source || "Registry"}
                </Text>
              </Card>
            </Grid>

            <Stack gap="xs">
              <Text variant="caption">Install Location</Text>
              <Text variant="mono" className="break-all text-xs">
                {inspectedApp.install_location || "Not reported in registry"}
              </Text>
              {inspectedApp.install_location && (
                <Stack direction="row" gap="sm" className="pt-1">
                  <Button
                    size="sm"
                    variant="secondary"
                    leftIcon={<FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />}
                    onClick={() => void openInstallFolder(inspectedApp.install_location)}
                  >
                    {t("uninstaller.openFolder")}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    leftIcon={<Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                    onClick={() => void copyText(inspectedApp.install_location, "install path")}
                  >
                    {t("uninstaller.copyPath")}
                  </Button>
                </Stack>
              )}
            </Stack>

            <Divider />

            <Stack gap="xs">
              <Text variant="caption">Uninstall Command</Text>
              <Text variant="mono" className="break-all text-xs">
                {inspectedApp.quiet_uninstall_string || inspectedApp.uninstall_string || "N/A"}
              </Text>
              <Button
                size="sm"
                variant="ghost"
                className="w-fit"
                leftIcon={<Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() =>
                  void copyText(
                    inspectedApp.quiet_uninstall_string || inspectedApp.uninstall_string,
                    "uninstall command",
                  )
                }
              >
                {t("uninstaller.copyCommand")}
              </Button>
            </Stack>

            <Divider />

            <Stack gap="xs">
              <Text variant="caption">Registry Key</Text>
              <Text variant="mono" className="break-all text-xs">
                {inspectedApp.registry_path || inspectedApp.id}
              </Text>
            </Stack>

            <Divider />

            <Stack gap="sm">
              <Stack direction="row" align="center" justify="between">
                <Text variant="label">{t("uninstaller.leftoverTitle")}</Text>
                <Button
                  size="sm"
                  variant="secondary"
                  loading={isScanningLeftovers}
                  onClick={() => void handleScanLeftovers()}
                >
                  {t("uninstaller.scanLeftovers")}
                </Button>
              </Stack>

              {isScanningLeftovers && (
                <OperationProgressBanner
                  visible
                  title={t("uninstaller.scanLeftovers")}
                  detailPath={`Scanning AppData & registry leftovers for ${inspectedApp.name}`}
                />
              )}

              {leftoverPreview && (
                <Card padding="sm">
                  <Stack gap="xs">
                    <Text variant="muted">
                      {t("uninstaller.leftoverFiles", { count: leftoverPreview.appdata_files })}
                    </Text>
                    {leftoverPreview.paths.map((p) => (
                      <Text key={p} variant="mono" className="text-xs break-all">
                        {p}
                      </Text>
                    ))}
                    {leftoverPreview.paths.length > 0 && (
                      <Button
                        size="sm"
                        variant="secondary"
                        className="mt-2 w-fit"
                        loading={isWorking}
                        onClick={() => void handleCleanLeftovers()}
                      >
                        {t("uninstaller.cleanLeftovers")}
                      </Button>
                    )}
                  </Stack>
                </Card>
              )}
            </Stack>
          </Stack>
        )}
      </Drawer>

      <Modal
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t("uninstaller.uninstallBtn")}
        description={`Remove ${selectedIds.length} application(s) and clean detected leftover AppData/registry traces?`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleConfirmUninstall} loading={isWorking}>
              {t("uninstaller.uninstallBtn")}
            </Button>
          </>
        }
      >
        <Text variant="muted">
          {apps
            .filter((a) => selectedIds.includes(a.id))
            .map((a) => a.name)
            .slice(0, 5)
            .join(", ")}
        </Text>
      </Modal>
    </Stack>
  );
}

export const UninstallerPage = AppManagerPage;
