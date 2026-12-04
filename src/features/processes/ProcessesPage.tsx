import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Cpu } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  Badge,
  Box,
  Button,
  Card,
  DataTable,
  Grid,
  ProgressBar,
  Stack,
  Text,
  toast,
} from "@/components/ui";
import { useProcessOptimizer } from "@/hooks/useOptimizer";
import type { ProcessEntry } from "@/lib/bindings";
import { formatAppError, formatBytes } from "@/lib/format";

export function ProcessesPage() {
  const { t } = useTranslation();
  const { overview, isOptimizing, endProcess, optimizeRam } = useProcessOptimizer();
  const [sortByCpu, setSortByCpu] = useState(false);

  const sortedProcesses = useMemo(() => {
    const copy = [...overview.processes];
    copy.sort((a, b) =>
      sortByCpu
        ? (b.cpu_percent ?? 0) - (a.cpu_percent ?? 0)
        : (b.memory_bytes ?? 0) - (a.memory_bytes ?? 0),
    );
    return copy;
  }, [overview.processes, sortByCpu]);

  const columns = useMemo<ColumnDef<ProcessEntry, unknown>[]>(
    () => [
      {
        accessorKey: "name",
        header: t("processes.colName"),
        cell: ({ row }) => (
          <Stack direction="row" align="center" gap="sm">
            <Box className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] bg-[var(--cp-bg-elevated)]">
              <Cpu className="h-3.5 w-3.5 text-[var(--cp-text-muted)]" aria-hidden="true" />
            </Box>
            <Text variant="label" className="font-medium">
              {row.original.name}
            </Text>
          </Stack>
        ),
      },
      {
        accessorKey: "cpu_percent",
        header: t("processes.colCpu"),
        cell: ({ row }) => (
          <Text variant="body">{(row.original.cpu_percent ?? 0).toFixed(1)}%</Text>
        ),
      },
      {
        accessorKey: "memory_bytes",
        header: t("processes.colMemory"),
        cell: ({ row }) => <Text variant="body">{formatBytes(row.original.memory_bytes)}</Text>,
      },
      {
        accessorKey: "status",
        header: t("processes.colStatus"),
        cell: ({ row }) => {
          const st = row.original.status;
          const variant = st === "Running" ? "accent" : st === "Suspended" ? "warning" : "neutral";
          return <Badge variant={variant}>{st}</Badge>;
        },
      },
      {
        id: "actions",
        header: "",
        enableSorting: false,
        cell: ({ row }) => (
          <Button
            variant="secondary"
            size="xs"
            disabled={row.original.is_protected}
            onClick={async () => {
              try {
                await endProcess(row.original.pid);
                toast.success(`Ended ${row.original.name}`);
              } catch (err) {
                toast.error(formatAppError(err));
              }
            }}
          >
            {t("processes.endBtn")}
          </Button>
        ),
      },
    ],
    [endProcess, t],
  );

  return (
    <Stack gap="lg" className="flex-1 min-h-0">
      {/* Header matching Processes.dc.html */}
      <Stack direction="row" align="center" justify="between" className="gap-4 flex-wrap">
        <Stack gap="xs">
          <Text as="h1" variant="h1">
            {t("processes.title")}
          </Text>
          <Text variant="muted">
            {t("processes.subtitle", {
              count: overview.total_processes,
              ram: overview.ram_usage_percent,
            })}
          </Text>
        </Stack>

        <Stack direction="row" align="center" gap="sm">
          <Button variant="secondary" onClick={() => setSortByCpu((v) => !v)}>
            {sortByCpu ? t("processes.sortByMemory") : t("processes.sortByCpu")}
          </Button>
          <Button
            loading={isOptimizing}
            onClick={async () => {
              try {
                const res = await optimizeRam();
                toast.success(`RAM optimized (${formatBytes(res.freed_bytes)} trimmed)`);
              } catch (err) {
                toast.error(formatAppError(err));
              }
            }}
          >
            {t("processes.optimizeRam")}
          </Button>
        </Stack>
      </Stack>

      <Grid cols={2} gap="lg" className="lg:grid-cols-[1fr_320px] flex-1 min-h-0">
        <Card animateEntry className="px-5 py-2">
          <DataTable
            data={sortedProcesses}
            columns={columns}
            caption="Running processes"
            maxHeightClass="max-h-[460px]"
          />
        </Card>

        <Stack gap="md">
          <Card animateEntry>
            <Text variant="caption">{t("processes.ramFreed")}</Text>
            <Text as="div" variant="statLg" className="my-1.5 text-[var(--cp-accent)]">
              {formatBytes(overview.reclaimable_ram_bytes)}
            </Text>
            <ProgressBar value={overview.ram_usage_percent} aria-label={t("processes.ramFreed")} />
          </Card>

          <Card animateEntry>
            <Text as="h2" variant="h3">
              {t("processes.protectedTitle")}
            </Text>
            <Text variant="muted" className="mt-1.5 block">
              {t("processes.protectedDesc")}
            </Text>
          </Card>
        </Stack>
      </Grid>
    </Stack>
  );
}
