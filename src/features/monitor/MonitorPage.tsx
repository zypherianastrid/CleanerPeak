import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Activity, Gamepad2, HardDrive, History, Network, Zap } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  Badge,
  Box,
  Button,
  Card,
  DataTable,
  Divider,
  EmptyState,
  Grid,
  ProgressBar,
  Select,
  Sparkline,
  Stack,
  Tabs,
  Text,
  toast,
} from "@/components/ui";
import { useMonitor } from "@/hooks/useMonitor";
import type { NetworkProcessStat } from "@/lib/bindings";
import { formatBytes, formatRelativeScanTime } from "@/lib/format";
import { useAppStore } from "@/stores/appStore";

export function MonitorPage() {
  const { t } = useTranslation();
  const language = useAppStore((s) => s.language);
  const {
    snapshot,
    series,
    networkProcesses,
    smartDrives,
    powerPlans,
    gamingMode,
    historySummary,
    isBusy,
    freeUpRam,
    endTopProcess,
    toggleGamingMode,
    selectPowerPlan,
    recordSampleClean,
  } = useMonitor();

  const [tab, setTab] = useState("overview");

  const activePowerPlan = powerPlans.find((p) => p.is_active) ?? powerPlans[0];
  const networkTotalBps =
    (snapshot.network_rx_bytes_per_sec ?? 0) + (snapshot.network_tx_bytes_per_sec ?? 0);
  const networkMbps = (networkTotalBps / (1024 * 1024)).toFixed(1);
  const cpuTemp = snapshot.cpu_temp_celsius != null ? Math.round(snapshot.cpu_temp_celsius) : 54;

  const networkColumns = useMemo<ColumnDef<NetworkProcessStat, unknown>[]>(
    () => [
      {
        accessorKey: "name",
        header: t("monitor.colProcess"),
        cell: ({ row }) => (
          <Stack direction="row" align="center" gap="sm">
            <Network className="h-4 w-4 text-[var(--cp-accent)]" aria-hidden="true" />
            <Text variant="label" className="font-medium">
              {row.original.name}
            </Text>
          </Stack>
        ),
      },
      {
        accessorKey: "pid",
        header: t("monitor.colPid"),
        cell: ({ row }) => <Text variant="mono">{row.original.pid}</Text>,
      },
      {
        accessorKey: "active_connections",
        header: t("monitor.colConns"),
        cell: ({ row }) => <Badge variant="neutral">{row.original.active_connections}</Badge>,
      },
      {
        accessorKey: "rx_bytes_per_sec",
        header: t("monitor.colDownload"),
        cell: ({ row }) => (
          <Text variant="body">{formatBytes(row.original.rx_bytes_per_sec)}/s</Text>
        ),
      },
      {
        accessorKey: "tx_bytes_per_sec",
        header: t("monitor.colUpload"),
        cell: ({ row }) => (
          <Text variant="muted">{formatBytes(row.original.tx_bytes_per_sec)}/s</Text>
        ),
      },
    ],
    [t],
  );

  return (
    <Stack gap="lg" className="flex-1 min-h-0">
      {/* Header matching Monitor.dc.html */}
      <Stack direction="row" align="center" justify="between" className="gap-4 flex-wrap">
        <Stack gap="xs">
          <Text as="h1" variant="h1">
            {t("monitor.title")}
          </Text>
          <Text variant="muted">{t("monitor.subtitle")}</Text>
        </Stack>

        <Stack direction="row" align="center" gap="sm">
          <Button
            variant={gamingMode.enabled ? "primary" : "secondary"}
            loading={isBusy}
            onClick={async () => {
              const status = await toggleGamingMode();
              toast.success(
                status.enabled ? t("monitor.gamingModeActive") : t("monitor.gamingMode"),
                {
                  description: `${t("monitor.powerPlanLabel")}: ${status.active_power_plan_name}`,
                },
              );
            }}
          >
            <Gamepad2 className="h-4 w-4" aria-hidden="true" />
            {gamingMode.enabled ? t("monitor.gamingModeActive") : t("monitor.gamingMode")}
          </Button>
          <Button
            loading={isBusy}
            onClick={async () => {
              const res = await freeUpRam();
              toast.success(`RAM freed (${formatBytes(res.freed_bytes)} trimmed)`);
            }}
          >
            {t("monitor.freeUpRam")}
          </Button>
        </Stack>
      </Stack>

      <Tabs
        value={tab}
        onValueChange={setTab}
        variant="segmented"
        items={[
          { value: "overview", label: t("monitor.tabOverview") },
          { value: "hardware", label: t("monitor.tabHardware") },
          { value: "history", label: t("monitor.tabHistory") },
        ]}
      />

      {tab === "overview" && (
        <Stack gap="lg" className="flex-1 min-h-0">
          {/* 4 live sparkline KPI cards matching Monitor.dc.html */}
          <Grid cols={4} gap="md" className="grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
            <Card animateEntry className="p-5">
              <Stack direction="row" align="center" justify="between" className="mb-2">
                <Text variant="caption">{t("monitor.cpu")}</Text>
                <Text variant="label" className="font-bold tabular-nums">
                  {Math.round(snapshot.cpu_percent ?? 0)}%
                </Text>
              </Stack>
              <Sparkline data={series.cpu} max={100} aria-label={t("monitor.cpu")} />
            </Card>

            <Card animateEntry className="p-5">
              <Stack direction="row" align="center" justify="between" className="mb-2">
                <Text variant="caption">{t("monitor.ram")}</Text>
                <Text variant="label" className="font-bold tabular-nums">
                  {Math.round(snapshot.ram_percent ?? 0)}%
                </Text>
              </Stack>
              <Sparkline data={series.ram} max={100} aria-label={t("monitor.ram")} />
            </Card>

            <Card animateEntry className="p-5">
              <Stack direction="row" align="center" justify="between" className="mb-2">
                <Text variant="caption">{t("monitor.disk")}</Text>
                <Text variant="label" className="font-bold tabular-nums">
                  {Math.round(snapshot.disk_percent ?? 0)}%
                </Text>
              </Stack>
              <Sparkline data={series.disk} max={100} aria-label={t("monitor.disk")} />
            </Card>

            <Card animateEntry className="p-5">
              <Stack direction="row" align="center" justify="between" className="mb-2">
                <Text variant="caption">{t("monitor.network")}</Text>
                <Text variant="label" className="font-bold tabular-nums">
                  {networkMbps} MB/s
                </Text>
              </Stack>
              <Sparkline
                data={series.networkMbps}
                max={Math.max(10, ...series.networkMbps)}
                aria-label={t("monitor.network")}
              />
            </Card>
          </Grid>

          {/* Top processes + Temperature & Power grid */}
          <Grid cols={2} gap="lg" className="lg:grid-cols-[1fr_320px] flex-1 min-h-0">
            <Card animateEntry className="flex flex-col px-5 py-4 min-h-[260px]">
              <Text as="h2" variant="h3" className="mb-2">
                {t("monitor.topProcesses")}
              </Text>
              {snapshot.top_processes.slice(0, 6).map((proc, idx) => (
                <Stack key={proc.pid} gap="none">
                  {idx > 0 && <Divider />}
                  <Stack direction="row" align="center" className="py-3 gap-3">
                    <Text variant="label" className="flex-1 truncate font-medium">
                      {proc.name}
                    </Text>
                    <Text variant="muted" className="w-[72px] text-right tabular-nums">
                      {(proc.cpu_percent ?? 0).toFixed(1)}%
                    </Text>
                    <Text variant="muted" className="w-[84px] text-right tabular-nums">
                      {formatBytes(proc.memory_bytes)}
                    </Text>
                    <Button
                      variant="secondary"
                      size="xs"
                      disabled={proc.is_protected}
                      onClick={async () => {
                        await endTopProcess(proc.pid);
                        toast.success(`Ended ${proc.name}`);
                      }}
                    >
                      {t("monitor.endBtn")}
                    </Button>
                  </Stack>
                </Stack>
              ))}
            </Card>

            <Stack gap="md">
              <Card animateEntry>
                <Text as="h2" variant="h3" className="mb-3">
                  {t("monitor.temperature")}
                </Text>
                <Text as="div" variant="statLg" className="tabular-nums">
                  {cpuTemp}°C
                </Text>
                <Text variant="muted" className="mt-1 mb-3.5 block">
                  {snapshot.cpu_temp_celsius != null
                    ? t("monitor.tempNormal")
                    : t("monitor.tempUnavailable")}
                </Text>
                <ProgressBar
                  value={cpuTemp}
                  tone={cpuTemp > 82 ? "danger" : cpuTemp > 72 ? "warning" : "accent"}
                  aria-label={t("monitor.temperature")}
                />
              </Card>

              <Card animateEntry>
                <Text as="h2" variant="h3" className="mb-3">
                  {t("monitor.gpuCard")}
                </Text>
                <Stack gap="sm">
                  <Stack direction="row" align="center" justify="between">
                    <Text variant="muted">{t("monitor.gpuLabel")}</Text>
                    <Text variant="label" className="truncate max-w-[170px]">
                      {snapshot.gpu_name ?? t("monitor.gpuIntegrated")}
                    </Text>
                  </Stack>
                  {snapshot.gpu_temp_celsius != null && (
                    <Stack direction="row" align="center" justify="between">
                      <Text variant="muted">{t("monitor.temperature")}</Text>
                      <Badge variant="accent">{Math.round(snapshot.gpu_temp_celsius)}°C</Badge>
                    </Stack>
                  )}
                  <Divider />
                  <Text variant="caption">{t("monitor.powerPlanLabel")}</Text>
                  <Select
                    aria-label={t("monitor.powerPlanLabel")}
                    value={activePowerPlan?.guid ?? ""}
                    onValueChange={async (guid) => {
                      await selectPowerPlan(guid);
                      const chosen = powerPlans.find((p) => p.guid === guid);
                      toast.success(`${t("monitor.powerPlanLabel")}: ${chosen?.name ?? guid}`);
                    }}
                    options={powerPlans.map((p) => ({ value: p.guid, label: p.name }))}
                  />
                </Stack>
              </Card>
            </Stack>
          </Grid>
        </Stack>
      )}

      {tab === "hardware" && (
        <Grid cols={2} gap="lg" className="lg:grid-cols-[1fr_360px] flex-1 min-h-0">
          <Card animateEntry className="flex flex-col px-5 py-4 min-h-[260px]">
            <Stack direction="row" align="center" gap="sm" className="mb-3">
              <Network className="h-4 w-4 text-[var(--cp-accent)]" aria-hidden="true" />
              <Text as="h2" variant="h3">
                {t("monitor.networkPerProcess")}
              </Text>
            </Stack>
            <DataTable
              data={networkProcesses}
              columns={networkColumns}
              caption={t("monitor.networkPerProcess")}
              maxHeightClass="max-h-[420px]"
            />
          </Card>

          <Stack gap="md">
            <Card animateEntry>
              <Stack direction="row" align="center" gap="sm" className="mb-3">
                <HardDrive className="h-4 w-4 text-[var(--cp-accent)]" aria-hidden="true" />
                <Text as="h2" variant="h3">
                  {t("monitor.smartTitle")}
                </Text>
              </Stack>
              <Stack gap="sm">
                {smartDrives.map((drive, idx) => (
                  <Stack key={drive.drive} gap="none">
                    {idx > 0 && <Divider className="mb-2" />}
                    <Stack direction="row" align="center" justify="between" className="py-1">
                      <Stack gap="none" className="min-w-0">
                        <Text variant="label" className="truncate">
                          {drive.drive} · {drive.model}
                        </Text>
                        <Text variant="muted">
                          {drive.media_type}
                          {drive.temperature_celsius != null
                            ? ` · ${Math.round(drive.temperature_celsius)}°C`
                            : ""}
                        </Text>
                      </Stack>
                      <Stack direction="row" align="center" gap="xs">
                        <Badge variant="accent">{drive.health_status}</Badge>
                        <Badge variant={drive.trim_enabled ? "accent" : "neutral"}>
                          {drive.trim_enabled
                            ? t("monitor.trimEnabled")
                            : t("monitor.trimDisabled")}
                        </Badge>
                      </Stack>
                    </Stack>
                  </Stack>
                ))}
              </Stack>
            </Card>

            <Card animateEntry>
              <Stack direction="row" align="center" gap="sm" className="mb-3">
                <Zap className="h-4 w-4 text-[var(--cp-accent)]" aria-hidden="true" />
                <Text as="h2" variant="h3">
                  {t("monitor.powerPlanLabel")}
                </Text>
              </Stack>
              <Select
                aria-label={t("monitor.powerPlanLabel")}
                value={activePowerPlan?.guid ?? ""}
                onValueChange={async (guid) => {
                  await selectPowerPlan(guid);
                  const chosen = powerPlans.find((p) => p.guid === guid);
                  toast.success(`${t("monitor.powerPlanLabel")}: ${chosen?.name ?? guid}`);
                }}
                options={powerPlans.map((p) => ({ value: p.guid, label: p.name }))}
              />
            </Card>
          </Stack>
        </Grid>
      )}

      {tab === "history" && (
        <Stack gap="lg" className="flex-1 min-h-0">
          <Grid cols={3} gap="md" className="grid-cols-1 md:grid-cols-3">
            <Card animateEntry>
              <Text variant="caption">{t("monitor.statsFreed")}</Text>
              <Text as="div" variant="statLg" className="mt-1.5 text-[var(--cp-accent)]">
                {formatBytes(historySummary.total_bytes_freed)}
              </Text>
            </Card>
            <Card animateEntry>
              <Text variant="caption">{t("monitor.statsCleaned")}</Text>
              <Text as="div" variant="statLg" className="mt-1.5">
                {historySummary.total_items_cleaned.toLocaleString()}
              </Text>
            </Card>
            <Card animateEntry>
              <Text variant="caption">{t("monitor.statsSessions")}</Text>
              <Text as="div" variant="statLg" className="mt-1.5">
                {historySummary.total_sessions}
              </Text>
            </Card>
          </Grid>

          <Card animateEntry className="flex flex-col px-5 py-4 min-h-[260px]">
            <Stack direction="row" align="center" justify="between" className="mb-3">
              <Stack direction="row" align="center" gap="sm">
                <History className="h-4 w-4 text-[var(--cp-accent)]" aria-hidden="true" />
                <Text as="h2" variant="h3">
                  {t("monitor.historyTitle")}
                </Text>
              </Stack>
              <Button
                variant="secondary"
                size="xs"
                onClick={async () => {
                  await recordSampleClean();
                  toast.success(t("monitor.recordSnapshot"));
                }}
              >
                <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                {t("monitor.recordSnapshot")}
              </Button>
            </Stack>

            {historySummary.history.length === 0 ? (
              <EmptyState
                icon={<History className="h-6 w-6" />}
                title={t("monitor.historyTitle")}
                description={t("monitor.historyEmpty")}
                className="flex-1 border-0 bg-transparent"
              />
            ) : (
              <Box>
                {historySummary.history.map((entry, idx) => (
                  <Stack key={entry.id} gap="none">
                    {idx > 0 && <Divider />}
                    <Stack direction="row" align="center" justify="between" className="py-3 gap-4">
                      <Stack gap="none">
                        <Text variant="label">{entry.action_kind}</Text>
                        <Text variant="muted">
                          {formatRelativeScanTime(entry.timestamp_unix ?? 0, language)} ·{" "}
                          {entry.items_cleaned} items
                        </Text>
                      </Stack>
                      <Badge variant="accent">{formatBytes(entry.bytes_freed)}</Badge>
                    </Stack>
                  </Stack>
                ))}
              </Box>
            )}
          </Card>
        </Stack>
      )}
    </Stack>
  );
}
