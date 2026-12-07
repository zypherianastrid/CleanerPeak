import { useRef, useState } from "react";
import {
  CheckCircle2,
  History,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import {
  AnimatedCounter,
  Badge,
  Box,
  Button,
  Card,
  Checkbox,
  CircularProgress,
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
import { useHealthCheck } from "@/hooks/useHealthCheck";
import { useJunkCleaner } from "@/hooks/useJunkCleaner";
import { useOperationProgress } from "@/hooks/useOperationProgress";
import { commands, type CategoryScanSummary, type HealthCheckSummary } from "@/lib/bindings";
import { formatAppError, formatBytes, formatRelativeScanTime } from "@/lib/format";
import { queryClient } from "@/lib/queryClient";
import { useAppStore } from "@/stores/appStore";

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function SystemCleaningPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const language = useAppStore((s) => s.language);
  const protectedPaths = useAppStore((s) => s.protectedPaths);
  const activeOperation = useAppStore((s) => s.activeOperation);
  const runExclusiveOperation = useAppStore((s) => s.runExclusiveOperation);

  const { summary } = useHealthCheck();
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
    isPaused,
    isCleaning,
    progress: junkProgress,
    cleanProgress,
    batches,
    pauseOrResume,
    cancelScan,
    executeClean,
    restoreBatch,
  } = useJunkCleaner();
  const { progress: opProgress } = useOperationProgress(["health_scan"]);

  const junkSectionRef = useRef<HTMLDivElement>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [diffSummary, setDiffSummary] = useState<{
    beforeBytes: number;
    reclaimedBytes: number;
    afterBytes: number;
    processedCount: number;
  } | null>(null);

  const isScanning = activeOperation?.id === "system_cleaning_scan";
  const hasScanned = Boolean(summary || scan);

  const handleUnifiedScan = async () => {
    setDiffSummary(null);
    await runExclusiveOperation(
      { id: "system_cleaning_scan", label: "System Cleaning Scan", route: "/" },
      async () => {
        if (!isTauriRuntime()) {
          await new Promise((r) => setTimeout(r, 380));
          const now = Math.floor(Date.now() / 1000);
          const previewHealth: HealthCheckSummary = {
            score: 87,
            potential_score: 98,
            status: "good",
            issue_count: 3,
            junk_bytes: 4_509_715_660,
            junk_files: 41_208,
            privacy_traces: 318,
            startup_apps: 12,
            ram_usage_percent: 61,
            ram_used_bytes: 9_800_000_000,
            ram_total_bytes: 16_000_000_000,
            scanned_at_unix: now,
            recommendations: [
              {
                id: "rec-junk",
                kind: "junk",
                title: "Clean 4.2 GB of junk files",
                description: "Temp, cache, logs and Windows Update leftovers",
                target_route: "/junk",
                impact_points: 6,
              },
              {
                id: "rec-privacy",
                kind: "privacy",
                title: "Clear browser traces",
                description: "Chrome, Edge and Firefox cache and history",
                target_route: "/privacy",
                impact_points: 3,
              },
              {
                id: "rec-startup",
                kind: "startup",
                title: "Disable 5 high-impact startup apps",
                description: "Could shorten boot time by about 14 seconds",
                target_route: "/startup",
                impact_points: 2,
              },
            ],
          };
          queryClient.setQueryData(["healthCheck"], previewHealth);
          queryClient.setQueryData(["junkScan"], {
            scan_id: "preview",
            duration_ms: 140,
            total_files: 36750,
            total_bytes: 3_999_688_293,
            skipped_protected: 0,
            cancelled: false,
            categories: [
              {
                category_id: "win_temp",
                name: "Windows temp files",
                description: "Temporary files created by Windows and installers",
                scope: "system_junk",
                risk: "safe",
                file_count: 18420,
                total_bytes: 2_040_109_465,
                sample_paths: ["AppData\\Local\\Temp\\tmp8a2f.tmp"],
                files: [
                  {
                    path: "C:\\Users\\User\\AppData\\Local\\Temp\\tmp8a2f.tmp",
                    size_bytes: 2_040_109_465,
                    modified_unix: now,
                    category_id: "win_temp",
                  },
                ],
              },
              {
                category_id: "sys_cache",
                name: "System cache",
                description: "Thumbnail caches, shader caches, and font caches",
                scope: "system_junk",
                risk: "safe",
                file_count: 14210,
                total_bytes: 1_288_490_188,
                sample_paths: ["AppData\\Local\\D3DSCache\\shader_09a.bin"],
                files: [],
              },
            ],
          });
          toast.success("System Cleaning scan complete", {
            description: `Health Score: ${previewHealth.score}`,
          });
          return;
        }

        const [healthRes, junkRes, recycle] = await Promise.all([
          commands.runHealthCheck(protectedPaths),
          commands.startScan(null, protectedPaths),
          commands.getRecycleBinStats(),
        ]);

        const junkOnly = junkRes.categories.filter((c) => c.scope === "system_junk");
        const recycleCat: CategoryScanSummary = {
          category_id: "recycle_bin",
          name: "Recycle Bin",
          description: "Deleted items currently in Windows Recycle Bin",
          scope: "system_junk",
          risk: "moderate",
          file_count: recycle.item_count,
          total_bytes: recycle.total_bytes,
          sample_paths: (recycle.item_count ?? 0) > 0 ? ["$Recycle.Bin\\*"] : [],
          files: [],
        };
        const mergedCats = [...junkOnly, recycleCat];
        queryClient.setQueryData(["healthCheck"], healthRes);
        queryClient.setQueryData(["junkScan"], {
          ...junkRes,
          categories: mergedCats,
          total_files: mergedCats.reduce((sum, c) => sum + (c.file_count ?? 0), 0),
          total_bytes: mergedCats.reduce((sum, c) => sum + (c.total_bytes ?? 0), 0),
        });
        toast.success("System Cleaning scan complete", {
          description: `Health Score: ${healthRes.score} · ${formatBytes(healthRes.junk_bytes)} junk found`,
        });
      },
    );
  };

  const handleConfirmClean = async () => {
    setConfirmOpen(false);
    const beforeBytes = scan?.total_bytes ?? 0;
    try {
      const report = await executeClean();
      if (report.processed_count === 0 && !report.dry_run && beforeBytes === 0) return;
      const reclaimed = report.reclaimed_bytes ?? 0;
      const afterBytes = report.dry_run ? beforeBytes : Math.max(0, beforeBytes - reclaimed);
      setDiffSummary({
        beforeBytes,
        reclaimedBytes: reclaimed,
        afterBytes,
        processedCount: report.processed_count ?? 0,
      });
      toast.success(
        report.dry_run
          ? `Dry-run simulated: ${formatBytes(reclaimed)} across ${report.processed_count} files`
          : `Cleaned ${formatBytes(reclaimed)} (${report.processed_count} files)`,
      );
    } catch (err) {
      toast.error(formatAppError(err));
    }
  };

  const score = summary?.score ?? 0;
  const potentialScore = summary?.potential_score ?? 0;
  const issueCount = summary?.issue_count ?? 0;

  const badgeVariant =
    summary?.status === "excellent"
      ? "success"
      : summary?.status === "needs_attention"
        ? "warning"
        : "accent";
  const badgeLabel =
    summary?.status === "excellent"
      ? t("health.statusExcellent")
      : summary?.status === "needs_attention"
        ? t("health.statusAttention")
        : t("health.statusGood");

  const maxCategoryBytes = Math.max(1, ...categories.map((c) => c.total_bytes ?? 0));
  const virtualFiles = (activeCategory?.files ?? []).map((f) => ({
    path: f.path,
    sizeBytes: f.size_bytes ?? 0,
  }));

  const relativeTime = summary?.scanned_at_unix
    ? formatRelativeScanTime(summary.scanned_at_unix, language)
    : "";

  return (
    <Stack gap="lg" className="flex-1 min-h-0">
      {/* Header */}
      <Stack direction="row" align="center" justify="between" className="gap-4 flex-wrap">
        <Stack gap="xs">
          <Text as="h1" variant="h1">
            System Cleaning
          </Text>
          <Text variant="muted">
            {hasScanned
              ? t("health.subtitleGood", { time: relativeTime })
              : "Scan system health, temporary files, caches, and junk in one pass"}
          </Text>
        </Stack>

        <Stack direction="row" align="center" gap="sm" className="flex-wrap">
          <Switch label={t("junk.dryRun")} checked={dryRun} onCheckedChange={setDryRun} />
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<History className="h-4 w-4" aria-hidden="true" />}
            onClick={() => setDrawerOpen(true)}
          >
            {t("junk.quarantineHistory")} ({batches.filter((b) => !b.restored).length})
          </Button>
          {isScanning && (
            <>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={
                  isPaused ? (
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  )
                }
                onClick={pauseOrResume}
              >
                {isPaused ? t("junk.resume") : t("junk.pause")}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                leftIcon={<X className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={cancelScan}
              >
                {t("junk.cancel")}
              </Button>
            </>
          )}
          <Button variant="secondary" onClick={() => void handleUnifiedScan()} loading={isScanning}>
            {isScanning ? t("health.scanning") : hasScanned ? t("health.scanAgain") : "Scan"}
          </Button>
          {hasScanned && (
            <Button
              onClick={() => (dryRun ? void handleConfirmClean() : setConfirmOpen(true))}
              loading={isCleaning}
              disabled={isScanning || (selectedBytes === 0 && selectedFileCount === 0)}
            >
              {isCleaning
                ? t("junk.cleaning")
                : dryRun
                  ? t("junk.simulateAction", { size: formatBytes(selectedBytes) })
                  : t("junk.cleanAction", { size: formatBytes(selectedBytes) })}
            </Button>
          )}
        </Stack>
      </Stack>

      <OperationProgressBanner
        visible={isScanning || isCleaning}
        title={
          isCleaning
            ? t("junk.cleaning")
            : junkProgress?.current_category
              ? `System Cleaning · ${junkProgress.current_category}`
              : "Scanning System Cleaning"
        }
        detailPath={
          isCleaning
            ? cleanProgress?.current_path
            : junkProgress?.current_path || opProgress?.current_path
        }
        statsText={
          isCleaning
            ? cleanProgress
              ? `${(cleanProgress.processed_files ?? 0).toLocaleString()} / ${(cleanProgress.total_files ?? 0).toLocaleString()} · ${formatBytes(cleanProgress.reclaimed_bytes)}`
              : undefined
            : junkProgress
              ? `${(junkProgress.files_found ?? 0).toLocaleString()} files · ${formatBytes(junkProgress.bytes_found)}`
              : undefined
        }
        percent={isCleaning ? cleanProgress?.progress_percent : junkProgress?.progress_percent}
      />

      {!hasScanned && !isScanning ? (
        <Card className="flex flex-1 flex-col items-center justify-center py-16">
          <EmptyState
            icon={<Sparkles className="h-7 w-7 text-[var(--cp-accent)]" />}
            title="System cleaning masih kosong atau belum dilakukan"
            description="Tekan tombol Scan untuk memeriksa kesehatan sistem dan mendeteksi file sampah, cache, log, serta Recycle Bin."
            action={
              <Button onClick={() => void handleUnifiedScan()}>
                Mulai Scan System Cleaning
              </Button>
            }
            className="border-0 bg-transparent"
          />
        </Card>
      ) : (
        <>
          {summary && (
            <Grid cols={2} gap="lg" className="lg:grid-cols-[320px_1fr]">
              <Card animateEntry className="flex flex-col items-center justify-center gap-4">
                <CircularProgress value={score} label={t("health.healthScore")} />
                <Badge variant={badgeVariant}>{badgeLabel}</Badge>
                <Text variant="muted" className="text-center">
                  {t("health.issuesHint", { count: issueCount, target: potentialScore })}
                </Text>
              </Card>

              <Stack gap="md" className="min-h-0">
                <Grid cols={2} gap="md" className="xl:grid-cols-4">
                  <Card animateEntry>
                    <Text variant="caption">{t("health.junkFiles")}</Text>
                    <Text as="div" variant="stat" className="mt-1.5 mb-2.5 tabular-nums">
                      {formatBytes(summary.junk_bytes)}
                    </Text>
                    <ProgressBar
                      value={Math.min(100, Math.round(((summary.junk_bytes ?? 0) / 7_000_000_000) * 100))}
                      aria-label={t("health.junkFiles")}
                    />
                  </Card>

                  <Card animateEntry>
                    <Text variant="caption">{t("health.privacyTraces")}</Text>
                    <Text as="div" variant="stat" className="mt-1.5 mb-2.5 tabular-nums">
                      <AnimatedCounter value={summary.privacy_traces ?? 0} />
                    </Text>
                    <ProgressBar
                      value={Math.min(100, Math.round(((summary.privacy_traces ?? 0) / 900) * 100))}
                      aria-label={t("health.privacyTraces")}
                    />
                  </Card>

                  <Card animateEntry>
                    <Text variant="caption">{t("health.startupApps")}</Text>
                    <Text as="div" variant="stat" className="mt-1.5 mb-2.5 tabular-nums">
                      <AnimatedCounter value={summary.startup_apps ?? 0} />
                    </Text>
                    <ProgressBar
                      value={Math.min(100, Math.round(((summary.startup_apps ?? 0) / 25) * 100))}
                      aria-label={t("health.startupApps")}
                    />
                  </Card>

                  <Card animateEntry>
                    <Text variant="caption">{t("health.ramUsage")}</Text>
                    <Text as="div" variant="stat" className="mt-1.5 mb-2.5 tabular-nums">
                      <AnimatedCounter value={summary.ram_usage_percent ?? 0} suffix="%" />
                    </Text>
                    <ProgressBar value={summary.ram_usage_percent ?? 0} aria-label={t("health.ramUsage")} />
                  </Card>
                </Grid>

                <Card animateEntry className="flex flex-1 flex-col gap-1">
                  <Text as="h2" variant="h3" className="mb-2">
                    {t("health.recommendations")}
                  </Text>
                  {(summary.recommendations ?? []).map((rec) => (
                    <Stack key={rec.id} gap="none">
                      <Divider />
                      <Stack direction="row" align="center" justify="between" className="py-2.5 gap-4">
                        <Stack gap="none" className="min-w-0">
                          <Text variant="label" className="truncate">
                            {rec.title}
                          </Text>
                          <Text variant="muted" className="truncate">
                            {rec.description}
                          </Text>
                        </Stack>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            rec.target_route === "/junk"
                              ? junkSectionRef.current?.scrollIntoView({ behavior: "smooth" })
                              : navigate(rec.target_route)
                          }
                        >
                          {t("health.review")}
                        </Button>
                      </Stack>
                    </Stack>
                  ))}
                </Card>
              </Stack>
            </Grid>
          )}

          {diffSummary && (
            <Card className="border-[var(--cp-accent)]/40 bg-[var(--cp-accent-tint)] py-3.5 px-4">
              <Stack direction="row" align="center" justify="between" className="gap-3 flex-wrap">
                <Stack direction="row" align="center" gap="sm">
                  <CheckCircle2 className="h-4 w-4 text-[var(--cp-accent)]" aria-hidden="true" />
                  <Stack gap="none">
                    <Text variant="label">
                      {t("junk.diffTitle")} · {t("junk.diffFiles", { count: diffSummary.processedCount })}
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

          <Box ref={junkSectionRef}>
            <Grid cols={2} gap="lg" className="lg:grid-cols-[1fr_380px] min-h-[340px]">
              <Card animateEntry className="flex flex-col">
                {categories.map((cat, idx) => {
                  const isChecked = selectedIds.includes(cat.category_id);
                  const isActive = activeCategory?.category_id === cat.category_id;
                  const ratio = Math.min(100, Math.round(((cat.total_bytes ?? 0) / maxCategoryBytes) * 100));
                  return (
                    <Stack key={cat.category_id} gap="none">
                      {idx > 0 && <Divider />}
                      <Stack
                        direction="row"
                        align="center"
                        gap="md"
                        className={`py-3 px-2 rounded-[10px] cursor-pointer transition-colors ${
                          isActive ? "bg-[var(--cp-bg-elevated)]" : ""
                        }`}
                        onClick={() => setActiveCategoryId(cat.category_id)}
                      >
                        <Checkbox
                          checked={isChecked}
                          onCheckedChange={() => toggleCategory(cat.category_id)}
                          aria-label={cat.name}
                        />
                        <Stack gap="xs" className="flex-1 min-w-0">
                          <Stack direction="row" align="center" gap="sm">
                            <Text variant="label" className="truncate">
                              {cat.name}
                            </Text>
                            <Badge variant={cat.risk === "moderate" ? "warning" : "accent"}>
                              {cat.risk === "moderate" ? t("junk.riskModerate") : t("junk.riskSafe")}
                            </Badge>
                          </Stack>
                          <ProgressBar value={ratio} aria-label={cat.name} />
                        </Stack>
                        <Box className="text-right shrink-0">
                          <Text variant="label" className="tabular-nums">
                            {formatBytes(cat.total_bytes)}
                          </Text>
                          <Text variant="caption" className="block tabular-nums">
                            {(cat.file_count ?? 0).toLocaleString()} {t("junk.filesCount")}
                          </Text>
                        </Box>
                      </Stack>
                    </Stack>
                  );
                })}
              </Card>

              <Card animateEntry className="flex flex-col gap-3">
                <Text as="h2" variant="h3">
                  {activeCategory?.name ?? t("junk.sampleFiles")}
                </Text>
                <Text variant="muted">{activeCategory?.description ?? ""}</Text>
                <Divider />
                {virtualFiles.length === 0 ? (
                  <EmptyState
                    icon={<Sparkles className="h-6 w-6" />}
                    title={t("junk.noPreview")}
                    description={t("junk.noPreviewDesc")}
                    className="flex-1 border-0 bg-transparent"
                  />
                ) : (
                  <VirtualFileList items={virtualFiles} />
                )}
              </Card>
            </Grid>
          </Box>
        </>
      )}

      <Modal
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t("junk.confirmTitle")}
        description={t("junk.confirmDesc", {
          count: selectedFileCount.toLocaleString(),
          size: formatBytes(selectedBytes),
          mode: quarantineEnabled ? t("junk.modeQuarantine") : t("junk.modeRecycle"),
        })}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)}>
              {t("junk.cancel")}
            </Button>
            <Button variant="danger" onClick={() => void handleConfirmClean()} loading={isCleaning}>
              {t("junk.confirmProceed")}
            </Button>
          </>
        }
      >
        <Text variant="muted">{t("junk.safetyNote")}</Text>
      </Modal>

      <Drawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        title={t("junk.quarantineHistory")}
        description={t("junk.quarantineDesc")}
      >
        <Stack gap="sm">
          {batches.length === 0 ? (
            <EmptyState
              icon={<History className="h-6 w-6" />}
              title={t("junk.noQuarantine")}
              description={t("junk.noQuarantineDesc")}
            />
          ) : (
            batches.map((batch) => (
              <Card key={batch.batch_id} padding="sm">
                <Stack direction="row" align="center" justify="between" className="gap-3">
                  <Stack gap="none" className="min-w-0">
                    <Text variant="label" className="truncate">
                      {batch.item_count} files · {formatBytes(batch.total_bytes)}
                    </Text>
                    <Text variant="caption">
                      {formatRelativeScanTime(batch.created_unix ?? 0, language)}
                    </Text>
                  </Stack>
                  {batch.restored ? (
                    <Badge variant="neutral">{t("junk.restored")}</Badge>
                  ) : (
                    <Button
                      size="xs"
                      variant="secondary"
                      leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={async () => {
                        await restoreBatch(batch.batch_id);
                        toast.success(t("junk.restoredSuccess"));
                      }}
                    >
                      {t("junk.restore")}
                    </Button>
                  )}
                </Stack>
              </Card>
            ))
          )}
        </Stack>
      </Drawer>
    </Stack>
  );
}
