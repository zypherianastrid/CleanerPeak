import { useState } from "react";
import { CheckCircle2, History, Pause, Play, RotateCcw, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  Badge,
  Box,
  Button,
  Card,
  Checkbox,
  Divider,
  Drawer,
  EmptyState,
  Grid,
  Modal,
  OperationProgressBanner,
  ProgressBar,
  Stack,
  Switch,
  Text,
  VirtualFileList,
  toast,
} from "@/components/ui";
import { useJunkCleaner } from "@/hooks/useJunkCleaner";
import { formatAppError, formatBytes, formatRelativeScanTime } from "@/lib/format";
import { useAppStore } from "@/stores/appStore";

export function JunkCleanerPage() {
  const { t } = useTranslation();
  const language = useAppStore((s) => s.language);

  const {
    scan,
    categories,
    selectedIds,
    selectedBytes,
    selectedFileCount,
    activeCategory,
    setActiveCategoryId,
    toggleCategory,
    dryRun,
    setDryRun,
    quarantineEnabled,
    isScanning,
    isPaused,
    isCleaning,
    progress,
    cleanProgress,
    batches,
    rescan,
    pauseOrResume,
    cancelScan,
    executeClean,
    restoreBatch,
  } = useJunkCleaner();

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [diffSummary, setDiffSummary] = useState<{
    beforeBytes: number;
    reclaimedBytes: number;
    afterBytes: number;
    processedCount: number;
  } | null>(null);

  const maxCategoryBytes = Math.max(1, ...categories.map((c) => Math.max(0, c.total_bytes ?? 0)));

  const totalFiles = scan?.total_files ?? 0;

  const handleTriggerClean = async () => {
    if (selectedBytes <= 0 && selectedFileCount <= 0) return;
    if (dryRun) {
      try {
        const report = await executeClean();
        toast.info(t("junk.simulateAction", { size: formatBytes(report.reclaimed_bytes) }), {
          description: `${report.processed_count ?? 0} files simulated (${t("junk.dryRunDesc")})`,
        });
      } catch (err) {
        toast.error(formatAppError(err));
      }
      return;
    }
    setConfirmOpen(true);
  };

  const handleConfirmClean = async () => {
    setConfirmOpen(false);
    const beforeBytes = selectedBytes;
    try {
      const report = await executeClean();
      const reclaimed = report.reclaimed_bytes ?? 0;
      setDiffSummary({
        beforeBytes,
        reclaimedBytes: reclaimed,
        afterBytes: Math.max(0, beforeBytes - reclaimed),
        processedCount: report.processed_count ?? 0,
      });
      toast.success(t("junk.cleanAction", { size: formatBytes(reclaimed) }), {
        description: `${report.processed_count ?? 0} files processed`,
      });
    } catch (err) {
      toast.error(formatAppError(err));
    }
  };

  const handleRestore = async (batchId: string) => {
    try {
      await restoreBatch(batchId);
      toast.success(t("junk.restoredBadge"));
    } catch (err) {
      toast.error(formatAppError(err));
    }
  };

  const subtitle = isScanning
    ? t("junk.subtitleScanning", {
        category: progress?.current_category || "…",
        count: (progress?.files_found ?? 0).toLocaleString(),
      })
    : scan
      ? t("junk.subtitleDone", { count: totalFiles.toLocaleString() })
      : t("junk.subtitleIdle");

  return (
    <Stack gap="lg" className="flex-1 min-h-0">
      {/* Header */}
      <Stack direction="row" align="center" justify="between" className="gap-4 flex-wrap">
        <Stack gap="xs">
          <Text as="h1" variant="h1">
            {t("junk.title")}
          </Text>
          <Text variant="muted">{subtitle}</Text>
        </Stack>

        <Stack direction="row" align="center" gap="sm">
          {isScanning ? (
            <>
              <Button
                variant="secondary"
                leftIcon={isPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                onClick={pauseOrResume}
              >
                {isPaused ? t("junk.resume") : t("junk.pause")}
              </Button>
              <Button variant="ghost" leftIcon={<X className="h-4 w-4" />} onClick={cancelScan}>
                {t("junk.cancel")}
              </Button>
            </>
          ) : (
            <Button variant="secondary" onClick={rescan} disabled={isCleaning}>
              {t("junk.rescan")}
            </Button>
          )}

          <Button
            onClick={handleTriggerClean}
            loading={isCleaning}
            disabled={isScanning || (selectedBytes === 0 && selectedFileCount === 0)}
          >
            {isCleaning
              ? t("junk.cleaning")
              : dryRun
                ? t("junk.simulateAction", { size: formatBytes(selectedBytes) })
                : t("junk.cleanAction", { size: formatBytes(selectedBytes) })}
          </Button>
        </Stack>
      </Stack>

      <OperationProgressBanner
        visible={isScanning || isCleaning}
        title={
          isCleaning
            ? t("junk.cleaning")
            : progress?.current_category
              ? `${t("junk.title")} · ${progress.current_category}`
              : t("junk.title")
        }
        detailPath={isCleaning ? cleanProgress?.current_path : progress?.current_path}
        statsText={
          isCleaning
            ? cleanProgress
              ? `${(cleanProgress.processed_files ?? 0).toLocaleString()} / ${(cleanProgress.total_files ?? 0).toLocaleString()} · ${formatBytes(cleanProgress.reclaimed_bytes)}`
              : undefined
            : progress
              ? `${(progress.files_found ?? 0).toLocaleString()} files · ${formatBytes(progress.bytes_found)}`
              : undefined
        }
        percent={isCleaning ? cleanProgress?.progress_percent : progress?.progress_percent}
      />

      {diffSummary && (
        <Card className="border-[var(--cp-accent)]/40 bg-[var(--cp-accent-tint)] py-3.5 px-4">
          <Stack direction="row" align="center" justify="between" className="gap-3 flex-wrap">
            <Stack direction="row" align="center" gap="sm">
              <CheckCircle2 className="h-4 w-4 text-[var(--cp-accent)]" aria-hidden="true" />
              <Stack gap="none">
                <Text variant="label">
                  {t("junk.diffTitle")} ·{" "}
                  {t("junk.diffFiles", { count: diffSummary.processedCount })}
                </Text>
                <Text variant="muted">
                  {t("junk.diffMetrics", {
                    before: formatBytes(diffSummary.beforeBytes),
                    reclaimed: formatBytes(diffSummary.reclaimedBytes),
                    after: formatBytes(diffSummary.afterBytes),
                  })}
                </Text>
              </Stack>
            </Stack>
            <Button size="xs" variant="ghost" onClick={() => setDiffSummary(null)}>
              {t("junk.diffDismiss")}
            </Button>
          </Stack>
        </Card>
      )}

      {/* Main 2-column grid matching Junk.dc.html */}
      <Grid cols={2} gap="lg" className="lg:grid-cols-[1fr_380px] flex-1 min-h-0">
        {/* Left: Categories */}
        <Card animateEntry className="flex flex-col">
          {categories.map((cat, idx) => {
            const isChecked = selectedIds.includes(cat.category_id);
            const isActive = activeCategory?.category_id === cat.category_id;
            const ratio = Math.min(
              100,
              Math.round(((cat.total_bytes ?? 0) / maxCategoryBytes) * 100),
            );

            return (
              <Stack key={cat.category_id} gap="none">
                {idx > 0 && <Divider />}
                <Stack
                  direction="row"
                  align="center"
                  gap="sm"
                  className={
                    isActive
                      ? "py-3.5 px-2 -mx-2 rounded-[10px] bg-[var(--cp-bg-elevated)]/40 transition-colors"
                      : "py-3.5 px-2 -mx-2 rounded-[10px] hover:bg-[var(--cp-bg-elevated)]/25 transition-colors"
                  }
                >
                  <Checkbox
                    checked={isChecked}
                    onCheckedChange={() => toggleCategory(cat.category_id)}
                    aria-label={cat.name}
                  />
                  <Box
                    onClick={() => setActiveCategoryId(cat.category_id)}
                    className="flex-1 min-w-0 cursor-pointer"
                  >
                    <Text variant="label" className="block truncate">
                      {cat.name}
                    </Text>
                    <ProgressBar
                      value={ratio}
                      className="mt-2"
                      aria-label={`${cat.name} size proportion`}
                    />
                  </Box>
                  <Text
                    variant="label"
                    className="w-[78px] shrink-0 text-right font-semibold tabular-nums"
                  >
                    {formatBytes(cat.total_bytes)}
                  </Text>
                </Stack>
              </Stack>
            );
          })}
        </Card>

        {/* Right: Preview + Safety Mode */}
        <Stack gap="md">
          <Card animateEntry>
            <Stack direction="row" align="center" justify="between" className="mb-3">
              <Text as="h2" variant="h3">
                {t("junk.preview")}
              </Text>
              {activeCategory && activeCategory.files.length > 0 && (
                <Button variant="ghost" size="xs" onClick={() => setDrawerOpen(true)}>
                  {t("junk.inspectAll", { count: activeCategory.files.length })}
                </Button>
              )}
            </Stack>

            {activeCategory && activeCategory.sample_paths.length > 0 ? (
              <Stack gap="xs">
                {activeCategory.sample_paths.slice(0, 4).map((sample) => (
                  <Text key={sample} variant="mono" className="truncate leading-relaxed">
                    {sample}
                  </Text>
                ))}
              </Stack>
            ) : (
              <Text variant="muted">{t("junk.previewEmpty")}</Text>
            )}
          </Card>

          <Card animateEntry className="flex flex-col gap-4">
            <Stack direction="row" align="center" justify="between" gap="sm">
              <Stack gap="none">
                <Text variant="label">{t("junk.dryRunTitle")}</Text>
                <Text variant="muted">{t("junk.dryRunDesc")}</Text>
              </Stack>
              <Stack direction="row" align="center" gap="sm">
                <Badge variant={dryRun ? "warning" : "accent"}>
                  {dryRun ? t("junk.on") : t("junk.off")}
                </Badge>
                <Switch
                  checked={dryRun}
                  onCheckedChange={setDryRun}
                  aria-label={t("junk.dryRunTitle")}
                />
              </Stack>
            </Stack>

            <Divider />

            <Stack direction="row" align="center" justify="between" gap="sm">
              <Stack gap="none">
                <Text variant="label">{t("junk.quarantineTitle")}</Text>
                <Text variant="muted">{t("junk.quarantineDesc")}</Text>
              </Stack>
              <Stack direction="row" align="center" gap="sm">
                <Badge variant={quarantineEnabled ? "accent" : "neutral"}>
                  {quarantineEnabled ? t("junk.on") : t("junk.off")}
                </Badge>
                <Button
                  variant="secondary"
                  size="xs"
                  leftIcon={<History className="h-3.5 w-3.5" />}
                  onClick={() => setHistoryOpen(true)}
                >
                  {t("junk.historyBtn", { count: batches.length })}
                </Button>
              </Stack>
            </Stack>
          </Card>
        </Stack>
      </Grid>

      {/* Confirmation Modal */}
      <Modal
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t("junk.confirmTitle")}
        description={t("junk.confirmDesc", {
          size: formatBytes(selectedBytes),
          count: selectedFileCount.toLocaleString(),
          mode: quarantineEnabled ? t("junk.modeQuarantine") : t("junk.modeRecycleBin"),
        })}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)}>
              {t("junk.cancelBtn")}
            </Button>
            <Button onClick={handleConfirmClean}>{t("junk.confirmBtn")}</Button>
          </>
        }
      >
        <Text variant="muted">
          {quarantineEnabled ? t("junk.quarantineDesc") : t("junk.modeRecycleBin")}
        </Text>
      </Modal>

      {/* Virtualized File Inspection Drawer */}
      <Drawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        title={t("junk.drawerTitle")}
        description={t("junk.drawerDesc", {
          category: activeCategory?.name ?? "",
          count: activeCategory?.files.length ?? 0,
        })}
        widthClass="w-[540px] max-w-[94vw]"
        footer={
          <Button variant="secondary" onClick={() => setDrawerOpen(false)}>
            {t("settings.exclusions.done")}
          </Button>
        }
      >
        <VirtualFileList
          items={(activeCategory?.files ?? []).map((f) => ({
            path: f.path,
            sizeBytes: f.size_bytes ?? 0,
          }))}
          heightClass="h-[520px]"
        />
      </Drawer>

      {/* Quarantine History & Restore Modal */}
      <Modal
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        title={t("junk.quarantineModalTitle")}
        description={t("junk.quarantineModalDesc")}
        maxWidthClass="max-w-[560px]"
        footer={
          <Button variant="secondary" onClick={() => setHistoryOpen(false)}>
            {t("settings.exclusions.done")}
          </Button>
        }
      >
        {batches.length === 0 ? (
          <EmptyState
            icon={<History className="h-5 w-5" />}
            title={t("junk.quarantineModalTitle")}
            description={t("junk.emptyQuarantine")}
          />
        ) : (
          <Stack gap="sm" className="max-h-[300px] overflow-y-auto">
            {batches.map((batch) => (
              <Stack
                key={batch.batch_id}
                direction="row"
                align="center"
                justify="between"
                className="rounded-[12px] border border-[var(--cp-border-subtle)] bg-[var(--cp-bg-canvas)] px-4 py-3"
              >
                <Stack gap="none">
                  <Text variant="label">
                    {formatBytes(batch.total_bytes)} · {batch.item_count ?? 0} files
                  </Text>
                  <Text variant="caption">
                    {formatRelativeScanTime(batch.created_unix ?? 0, language)}
                  </Text>
                </Stack>
                {batch.restored ? (
                  <Badge variant="neutral">{t("junk.restoredBadge")}</Badge>
                ) : (
                  <Button
                    variant="secondary"
                    size="xs"
                    leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                    onClick={() => handleRestore(batch.batch_id)}
                  >
                    {t("junk.restoreBtn")}
                  </Button>
                )}
              </Stack>
            ))}
          </Stack>
        )}
      </Modal>
    </Stack>
  );
}
