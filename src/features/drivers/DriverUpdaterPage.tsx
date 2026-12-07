import { useMemo, useState } from "react";
import { ArrowRight, Cpu, Database, Download, ExternalLink, RefreshCw, Search, ShieldCheck } from "lucide-react";
import {
  Badge,
  Box,
  Button,
  Card,
  Checkbox,
  Divider,
  EmptyState,
  Grid,
  OperationProgressBanner,
  Select,
  Stack,
  Text,
  TextField,
  toast,
} from "@/components/ui";
import { useDrivers } from "@/hooks/useDrivers";
import { formatOperationStats } from "@/hooks/useOperationProgress";
import { formatAppError, formatBytes } from "@/lib/format";

export function DriverUpdaterPage() {
  const {
    drivers,
    sourcesOverview,
    isScanning,
    isUpdating,
    progress,
    selectedIds,
    installReport,
    toggleSelect,
    selectAllUpdates,
    clearSelection,
    scanDrivers,
    updateDrivers,
  } = useDrivers();
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [showSources, setShowSources] = useState(false);

  const hasScanned = drivers !== undefined;
  const list = drivers ?? [];

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return list.filter((d) => {
      if (statusFilter !== "all" && d.status !== statusFilter) return false;
      if (!q) return true;
      return (
        d.device_name.toLowerCase().includes(q) ||
        d.provider.toLowerCase().includes(q) ||
        d.device_class.toLowerCase().includes(q) ||
        d.driver_version.toLowerCase().includes(q) ||
        d.hardware_id.toLowerCase().includes(q)
      );
    });
  }, [list, searchQuery, statusFilter]);

  const updatableDrivers = useMemo(
    () => list.filter((d) => d.status === "update_available"),
    [list],
  );
  const selectedUpdatable = useMemo(
    () => updatableDrivers.filter((d) => selectedIds.has(d.id)),
    [updatableDrivers, selectedIds],
  );
  const updateCount = updatableDrivers.length;
  const unsignedCount = list.filter((d) => d.status === "unsigned").length;
  const upToDateCount = list.length - updateCount - unsignedCount;

  const handleInstall = async (targets: typeof list) => {
    try {
      const report = await updateDrivers(targets);
      if (!report) return;
      if (report.succeeded > 0 && report.failed === 0) {
        toast.success(
          `Updated ${report.succeeded} driver(s)${report.reboot_required ? " — restart recommended" : ""}`,
        );
      } else if (report.succeeded > 0) {
        toast.info(`Updated ${report.succeeded}, failed ${report.failed}`);
      } else {
        const firstMsg = report.results[0]?.message || "Driver installation failed";
        toast.error(firstMsg);
      }
    } catch (err) {
      toast.error(formatAppError(err));
    }
  };

  return (
    <Stack gap="lg" className="flex-1 min-h-0">
      <Stack direction="row" align="center" justify="between" className="gap-4 flex-wrap">
        <Stack gap="xs">
          <Text as="h1" variant="h1">
            Driver Updater
          </Text>
          <Text variant="muted">
            Multi-source online driver check (SDIO, Direct Catalog, OEM & Vendor Provenance) without Windows Update service
          </Text>
        </Stack>

        <Stack direction="row" align="center" gap="sm" className="flex-wrap">
          {updateCount > 0 && (
            <Button
              onClick={() =>
                void handleInstall(
                  selectedUpdatable.length > 0 ? selectedUpdatable : updatableDrivers,
                )
              }
              loading={isUpdating}
              disabled={isScanning}
              leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              {selectedUpdatable.length > 0
                ? `Update Selected (${selectedUpdatable.length})`
                : `Update All (${updateCount})`}
            </Button>
          )}
          <Button
            variant="secondary"
            onClick={() => setShowSources((v) => !v)}
            leftIcon={<Database className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            {showSources ? "Hide Sources" : "Driver Sources"}
          </Button>
          <Button
            variant={updateCount > 0 ? "secondary" : "primary"}
            onClick={() => void scanDrivers()}
            loading={isScanning}
            disabled={isUpdating}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            {hasScanned ? "Rescan Online" : "Scan Drivers"}
          </Button>
        </Stack>
      </Stack>

      {showSources && sourcesOverview && (
        <Card padding="md">
          <Stack gap="md">
            <Stack direction="row" align="center" justify="between" className="gap-4 flex-wrap">
              <Stack gap="none">
                <Text variant="label">Multi-Source Driver Registry & Provenance</Text>
                <Text variant="muted" className="text-xs">
                  {sourcesOverview.detected_oem
                    ? `Detected System: ${sourcesOverview.detected_oem} ${sourcesOverview.detected_model}`
                    : "Priority-ordered driver distribution & hardware ID sources"}
                </Text>
              </Stack>
              <Badge variant="neutral">
                {sourcesOverview.chip_vendors.length} Chip Vendors · {sourcesOverview.oem_vendors.length} OEMs
              </Badge>
            </Stack>

            <Grid cols={3} gap="sm">
              {sourcesOverview.priorities.map((src) => (
                <Card key={src.priority} padding="sm" className="bg-[var(--cp-bg-elevated)]/40">
                  <Stack gap="xs">
                    <Stack direction="row" align="center" justify="between" className="gap-2">
                      <Text variant="label" className="text-xs">
                        #{src.priority} {src.name}
                      </Text>
                      <Badge variant="neutral">{src.category}</Badge>
                    </Stack>
                    <Text variant="muted" className="text-xs">
                      {src.usage}
                    </Text>
                  </Stack>
                </Card>
              ))}
            </Grid>

            <Stack gap="xs">
              <Text variant="caption">Hardware Chip Vendors (PCI / USB ID Matched)</Text>
              <Stack direction="row" align="center" gap="xs" className="flex-wrap">
                {sourcesOverview.chip_vendors.map((v) => (
                  <Button
                    key={v.name}
                    variant="secondary"
                    size="xs"
                    title={`${v.name} — ${v.device_types}`}
                    onClick={() => window.open(v.url, "_blank", "noopener,noreferrer")}
                    rightIcon={<ExternalLink className="h-3 w-3 opacity-60" aria-hidden="true" />}
                  >
                    {v.name}
                  </Button>
                ))}
              </Stack>
            </Stack>

            <Stack gap="xs">
              <Text variant="caption">Computer & Motherboard OEMs</Text>
              <Stack direction="row" align="center" gap="xs" className="flex-wrap">
                {sourcesOverview.oem_vendors.map((o) => (
                  <Button
                    key={o.name}
                    variant="secondary"
                    size="xs"
                    title={`${o.name} — ${o.device_types}`}
                    onClick={() => window.open(o.url, "_blank", "noopener,noreferrer")}
                    rightIcon={<ExternalLink className="h-3 w-3 opacity-60" aria-hidden="true" />}
                  >
                    {o.name}
                  </Button>
                ))}
              </Stack>
            </Stack>
          </Stack>
        </Card>
      )}

      <OperationProgressBanner
        visible={isScanning || isUpdating}
        title={isUpdating ? "Downloading & Installing Driver Updates" : "Scanning Drivers Online"}
        detailPath={
          progress?.current_path ||
          (isUpdating
            ? "Verifying SHA-256, checking signature, and installing driver..."
            : "Checking local Hardware IDs against SDIO & Direct HTTPS Catalog...")
        }
        statsText={formatOperationStats(progress)}
        percent={progress?.progress_percent}
      />

      {installReport?.reboot_required && (
        <Card padding="sm" className="border-[var(--cp-accent)]/30">
          <Stack direction="row" align="center" justify="between" className="gap-4">
            <Text variant="label">
              Driver updates installed. Restart Windows to activate all updated drivers
            </Text>
            <Badge variant="accent">Restart Required</Badge>
          </Stack>
        </Card>
      )}

      {!hasScanned && !isScanning ? (
        <Card className="flex flex-1 flex-col items-center justify-center py-16">
          <EmptyState
            icon={<Cpu className="h-7 w-7 text-[var(--cp-accent)]" />}
            title="Driver updater masih kosong atau belum dilakukan"
            description="Tekan tombol Scan Drivers untuk memeriksa indeks driver online (SDIO & Direct HTTPS Catalog) sesuai Hardware ID perangkat Anda."
            action={
              <Button onClick={() => void scanDrivers()}>
                Mulai Scan Online
              </Button>
            }
            className="border-0 bg-transparent"
          />
        </Card>
      ) : (
        <>
          <Grid cols={3} gap="md">
            <Card animateEntry padding="sm">
              <Text variant="caption">Installed Drivers</Text>
              <Text as="div" variant="stat" className="mt-1 tabular-nums">
                {list.length}
              </Text>
            </Card>
            <Card animateEntry padding="sm">
              <Text variant="caption">Updates Available</Text>
              <Text as="div" variant="stat" className="mt-1 tabular-nums text-[var(--cp-accent)]">
                {updateCount}
              </Text>
            </Card>
            <Card animateEntry padding="sm">
              <Text variant="caption">Up to Date</Text>
              <Text as="div" variant="stat" className="mt-1 tabular-nums">
                {upToDateCount}
              </Text>
            </Card>
          </Grid>

          <Card padding="sm">
            <Stack direction="row" align="center" gap="sm" className="flex-wrap">
              <TextField
                containerClassName="flex-1 min-w-[220px]"
                aria-label="Search drivers"
                placeholder="Search device, provider, class, hardware ID..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                leftIcon={<Search className="h-4 w-4" aria-hidden="true" />}
              />
              <Select
                aria-label="Filter status"
                value={statusFilter}
                onValueChange={setStatusFilter}
                options={[
                  { value: "all", label: "All drivers" },
                  { value: "update_available", label: "Updates available" },
                  { value: "up_to_date", label: "Up to date" },
                  { value: "unsigned", label: "Review" },
                ]}
              />
              {updateCount > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    selectedUpdatable.length === updateCount
                      ? clearSelection()
                      : selectAllUpdates()
                  }
                >
                  {selectedUpdatable.length === updateCount ? "Deselect all" : "Select all updates"}
                </Button>
              )}
            </Stack>
          </Card>

          <Card animateEntry className="flex flex-col flex-1 px-5 py-2 overflow-auto min-h-[260px]">
            {filtered.length === 0 ? (
              <EmptyState
                icon={<Cpu className="h-6 w-6" />}
                title="No matching drivers"
                description="Try adjusting your search or filter."
                className="flex-1 border-0 bg-transparent"
              />
            ) : (
              filtered.map((drv, idx) => {
                const canUpdate = drv.status === "update_available";
                const checked = canUpdate && selectedIds.has(drv.id);
                return (
                  <Stack key={drv.id} gap="none">
                    {idx > 0 && <Divider />}
                    <Stack direction="row" align="center" justify="between" className="py-3 gap-4">
                      <Stack direction="row" align="center" gap="sm" className="min-w-0 flex-1">
                        {canUpdate ? (
                          <Checkbox
                            checked={checked}
                            onCheckedChange={() => toggleSelect(drv.id)}
                            aria-label={`Select ${drv.device_name}`}
                          />
                        ) : (
                          <Box className="w-4 shrink-0" />
                        )}
                        <Stack gap="none" className="min-w-0 flex-1">
                          <Stack direction="row" align="center" gap="sm" className="flex-wrap">
                            <Text variant="label" className="truncate">
                              {drv.device_name}
                            </Text>
                            <Badge variant="neutral">{drv.device_class}</Badge>
                            {canUpdate && drv.update_source && (
                              <Badge variant="neutral">
                                {drv.update_source === "sdio" ? "SDIO" : "Direct Catalog"}
                              </Badge>
                            )}
                            {drv.source_priority && (
                              <Badge variant="neutral">P{drv.source_priority}</Badge>
                            )}
                          </Stack>
                          <Text variant="muted" className="truncate text-xs">
                            {drv.provider} · {drv.inf_name || "—"}
                            {drv.hardware_id ? ` · ${drv.hardware_id}` : ""}
                          </Text>
                          {(drv.sha256 || drv.validation_status) && (
                            <Stack direction="row" align="center" gap="xs" className="text-xs text-[var(--cp-text-muted)]">
                              <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <Text as="span" variant="mono" className="truncate text-xs">
                                {drv.validation_status ?? "verified"}
                                {drv.signature_status ? ` · Sig: ${drv.signature_status}` : ""}
                                {drv.sha256 ? ` · SHA-256: ${drv.sha256.slice(0, 12)}…` : ""}
                              </Text>
                            </Stack>
                          )}
                        </Stack>
                      </Stack>

                      <Stack direction="row" align="center" gap="md" className="shrink-0">
                        <Stack gap="none" className="text-right">
                          <Stack direction="row" align="center" justify="end" gap="xs">
                            <Text variant="mono" className="text-xs tabular-nums">
                              v{drv.driver_version}
                            </Text>
                            {canUpdate && drv.available_version && (
                              <>
                                <ArrowRight className="h-3 w-3 text-[var(--cp-accent)]" aria-hidden="true" />
                                <Text variant="mono" className="text-xs tabular-nums text-[var(--cp-accent)]">
                                  v{drv.available_version}
                                </Text>
                              </>
                            )}
                          </Stack>
                          <Text variant="caption" className="tabular-nums">
                            {canUpdate && drv.download_size_bytes
                              ? `${drv.available_date ?? drv.driver_date} · ${formatBytes(drv.download_size_bytes)}`
                              : drv.driver_date}
                          </Text>
                        </Stack>

                        {drv.vendor_portal_url && (
                          <Button
                            variant="secondary"
                            size="xs"
                            title="Open official vendor driver portal"
                            onClick={() =>
                              window.open(drv.vendor_portal_url!, "_blank", "noopener,noreferrer")
                            }
                            rightIcon={<ExternalLink className="h-3 w-3" aria-hidden="true" />}
                          >
                            Vendor
                          </Button>
                        )}

                        {canUpdate ? (
                          <Button
                            size="sm"
                            onClick={() => void handleInstall([drv])}
                            disabled={isUpdating || isScanning}
                            leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
                          >
                            Update
                          </Button>
                        ) : (
                          <Badge
                            variant={drv.status === "unsigned" ? "danger" : "accent"}
                          >
                            {drv.status === "unsigned" ? "Review" : "Up to date"}
                          </Badge>
                        )}
                      </Stack>
                    </Stack>
                  </Stack>
                );
              })
            )}
          </Card>
        </>
      )}
    </Stack>
  );
}
