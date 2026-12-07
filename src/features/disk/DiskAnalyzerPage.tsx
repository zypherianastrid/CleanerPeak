import { useState } from "react";
import { ChevronUp, Flame, FolderX, HardDrive, Plus, ShieldAlert, Trash2 } from "lucide-react";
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
import { formatOperationStats } from "@/hooks/useOperationProgress";
import type { ShredMethod } from "@/lib/bindings";
import { formatBytes } from "@/lib/format";

export function DiskAnalyzerPage() {
  const { t } = useTranslation();

  const {
    drives,
    activeDriveInfo,
    selectedDrive,
    pathStack,
    analysis,
    largeFiles,
    emptyItems,
    isScanning,
    isMutating,
    progress,
    selectDrive,
    drillDown,
    navigateBreadcrumb,
    rescanDisk,
    scanLargeOld,
    scanEmptyBroken,
    removeEmptyItems,
    shredPaths,
    wipeFreeSpace,
  } = useDiskTools();

  const [tab, setTab] = useState("treemap");
  const [driveModalOpen, setDriveModalOpen] = useState(false);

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

  const maxFolderBytes = Math.max(
    1,
    ...analysis.largest_folders.map((f) => Math.max(0, f.size_bytes ?? 0)),
  );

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
      {/* Header matching Disk.dc.html */}
      <Stack direction="row" align="center" justify="between" className="gap-4 flex-wrap">
        <Stack gap="xs">
          <Text as="h1" variant="h1">
            {t("disk.title")}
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
          <Button onClick={rescanDisk} loading={isScanning}>
            {t("disk.rescan")}
          </Button>
        </Stack>
      </Stack>

      <OperationProgressBanner
        visible={isScanning || isMutating}
        title={
          isMutating
            ? progress?.operation === "shred"
              ? "Shredding files"
              : progress?.operation === "wipe"
                ? "Wiping free space"
                : "Deleting selected items"
            : progress?.operation === "disk_large_old"
              ? "Scanning large & old files"
              : progress?.operation === "disk_empty"
                ? "Scanning empty folders & broken shortcuts"
                : t("disk.rescan")
        }
        detailPath={progress?.current_path || selectedDrive}
        statsText={formatOperationStats(progress)}
        percent={progress?.progress_percent}
      />

      <Tabs
        value={tab}
        onValueChange={setTab}
        variant="segmented"
        items={[
          { value: "treemap", label: t("disk.tabTreemap") },
          { value: "large", label: t("disk.tabLargeOld") },
          { value: "empty", label: t("disk.tabEmptyBroken") },
          { value: "shredder", label: t("disk.tabShredder") },
        ]}
      />

      {tab === "treemap" && (
        <Grid cols={2} gap="lg" className="lg:grid-cols-[1fr_360px] flex-1 min-h-0">
          <Card animateEntry className="flex flex-col gap-3 min-h-[420px]">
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

            <Box className="flex-1 min-h-[360px]">
              <DiskTreemap
                items={analysis.tree.children.map((c) => ({
                  name: c.name,
                  path: c.path,
                  sizeBytes: c.size_bytes ?? 0,
                  hasChildren: c.children.length > 0,
                }))}
                onDrillDown={(item) => drillDown(item.path)}
              />
            </Box>
          </Card>

          <Card animateEntry>
            <Text as="h2" variant="h3" className="mb-3">
              {t("disk.largestFolders")}
            </Text>
            {analysis.largest_folders.map((folder) => {
              const pct = Math.min(
                100,
                Math.round(((folder.size_bytes ?? 0) / maxFolderBytes) * 100),
              );
              return (
                <Stack
                  key={folder.path}
                  gap="xs"
                  className="py-2.5 border-t border-[var(--cp-border-subtle)]"
                >
                  <Stack direction="row" align="center" justify="between" gap="sm">
                    <Text variant="muted" className="truncate font-mono text-xs">
                      {folder.name}
                    </Text>
                    <Text variant="label" className="shrink-0 font-semibold tabular-nums">
                      {formatBytes(folder.size_bytes)}
                    </Text>
                  </Stack>
                  <ProgressBar value={pct} aria-label={folder.name} />
                </Stack>
              );
            })}
          </Card>
        </Grid>
      )}

      {tab === "large" && (
        <Card animateEntry className="flex flex-col gap-4">
          <Stack direction="row" align="end" gap="md" className="flex-wrap">
            <TextField
              label={t("disk.minSizeMb")}
              value={minSizeMb}
              onChange={(e) => setMinSizeMb(e.target.value)}
              containerClassName="w-40"
            />
            <TextField
              label={t("disk.minAgeDays")}
              value={minAgeDays}
              onChange={(e) => setMinAgeDays(e.target.value)}
              containerClassName="w-40"
            />
            <Button
              size="sm"
              loading={isScanning}
              onClick={() => scanLargeOld(Number(minSizeMb) || 0, Number(minAgeDays) || 0)}
            >
              {t("disk.scanFiles")}
            </Button>
          </Stack>

          <Divider />

          {largeFiles.length === 0 ? (
            <EmptyState
              icon={<HardDrive className="h-5 w-5" />}
              title={t("disk.tabLargeOld")}
              description="No files match the current size and age filters."
            />
          ) : (
            <Stack gap="none">
              {largeFiles.map((file, idx) => (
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
                      <Text variant="label" className="w-[76px] text-right font-semibold">
                        {formatBytes(file.size_bytes)}
                      </Text>
                    </Stack>
                  </Stack>
                </Stack>
              ))}
            </Stack>
          )}
        </Card>
      )}

      {tab === "empty" && (
        <Card animateEntry className="flex flex-col gap-4">
          <Stack direction="row" align="center" justify="between" gap="sm">
            <Button size="sm" variant="secondary" loading={isScanning} onClick={scanEmptyBroken}>
              {t("disk.scanEmpty")}
            </Button>
            <Button
              size="sm"
              disabled={selectedEmptyPaths.length === 0}
              onClick={async () => {
                const count = await removeEmptyItems(selectedEmptyPaths);
                setSelectedEmptyPaths([]);
                toast.success(`Removed ${count} empty/broken item(s)`);
              }}
            >
              {t("disk.cleanSelectedItems")} ({selectedEmptyPaths.length})
            </Button>
          </Stack>

          <Divider />

          {emptyItems.length === 0 ? (
            <EmptyState
              icon={<FolderX className="h-5 w-5" />}
              title={t("disk.tabEmptyBroken")}
              description="No empty directories or broken shortcuts found."
            />
          ) : (
            <Stack gap="none">
              {emptyItems.map((item, idx) => {
                const checked = selectedEmptyPaths.includes(item.path);
                return (
                  <Stack key={item.path} gap="none">
                    {idx > 0 && <Divider />}
                    <Stack direction="row" align="center" gap="sm" className="py-3">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() =>
                          setSelectedEmptyPaths((prev) =>
                            prev.includes(item.path)
                              ? prev.filter((p) => p !== item.path)
                              : [...prev, item.path],
                          )
                        }
                        aria-label={item.path}
                      />
                      <Stack gap="none" className="flex-1 min-w-0">
                        <Text variant="mono" className="truncate">
                          {item.path}
                        </Text>
                        <Text variant="muted" className="text-xs">
                          {item.reason}
                        </Text>
                      </Stack>
                      <Badge variant={item.kind === "broken_shortcut" ? "warning" : "neutral"}>
                        {item.kind === "broken_shortcut" ? "Broken .lnk" : "Empty dir"}
                      </Badge>
                    </Stack>
                  </Stack>
                );
              })}
            </Stack>
          )}
        </Card>
      )}

      {tab === "shredder" && (
        <Grid cols={2} gap="lg">
          <Card animateEntry>
            <Stack gap="md">
              <Stack direction="row" align="center" justify="between">
                <Text as="h2" variant="h3">
                  {t("disk.shredTitle")}
                </Text>
                <Badge variant="danger">Irreversible</Badge>
              </Stack>
              <Text variant="muted">{t("disk.shredDesc")}</Text>

              <Select
                label={t("disk.shredMethod")}
                value={shredMethod}
                onValueChange={(v) => setShredMethod(v as ShredMethod)}
                options={[
                  { value: "zero_pass", label: "1-Pass Zero Fill" },
                  { value: "random_pass", label: "1-Pass Random Data" },
                  { value: "dod3_pass", label: "DoD 5220.22-M (3 Passes)" },
                ]}
              />

              <Stack direction="row" gap="sm" align="end">
                <TextField
                  containerClassName="flex-1"
                  label={t("disk.addShredPath")}
                  placeholder="D:\Temp\sensitive_draft.txt"
                  value={shredInput}
                  onChange={(e) => setShredInput(e.target.value)}
                />
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={<Plus className="h-4 w-4" />}
                  onClick={handleAddShredPath}
                >
                  {t("settings.exclusions.add")}
                </Button>
              </Stack>

              {shredQueue.length > 0 && (
                <Stack gap="xs">
                  {shredQueue.map((p) => (
                    <Stack
                      key={p}
                      direction="row"
                      align="center"
                      justify="between"
                      className="rounded-[10px] border border-[var(--cp-border-subtle)] bg-[var(--cp-bg-canvas)] px-3 py-2"
                    >
                      <Text variant="mono" className="truncate">
                        {p}
                      </Text>
                      <IconButton
                        size="sm"
                        aria-label={`Remove ${p}`}
                        onClick={() => setShredQueue((q) => q.filter((item) => item !== p))}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </IconButton>
                    </Stack>
                  ))}
                </Stack>
              )}

              <Button
                variant="danger"
                leftIcon={<Flame className="h-4 w-4" />}
                disabled={shredQueue.length === 0}
                onClick={() => setShredConfirmOpen(true)}
              >
                {t("disk.shredNow")}
              </Button>
            </Stack>
          </Card>

          <Card animateEntry>
            <Stack gap="md">
              <Text as="h2" variant="h3">
                {t("disk.wiperTitle")}
              </Text>
              <Text variant="muted">{t("disk.wiperDesc")}</Text>

              <TextField
                label={t("disk.wipeCapMb")}
                value={wipeCapMb}
                onChange={(e) => setWipeCapMb(e.target.value)}
              />

              <Switch
                label={t("disk.wipeDryRun")}
                checked={wipeDryRun}
                onCheckedChange={setWipeDryRun}
              />

              <Button variant="secondary" onClick={handleWipeSpace}>
                {t("disk.wipeNow")}
              </Button>
            </Stack>
          </Card>
        </Grid>
      )}

      {/* Drive Picker Modal */}
      <Modal
        open={driveModalOpen}
        onOpenChange={setDriveModalOpen}
        title={t("disk.chooseDrive")}
        footer={
          <Button variant="secondary" onClick={() => setDriveModalOpen(false)}>
            {t("settings.exclusions.done")}
          </Button>
        }
      >
        <Stack gap="sm">
          {drives.map((drive) => (
            <Button
              key={drive.mount_point}
              variant={drive.mount_point === selectedDrive ? "primary" : "secondary"}
              className="justify-between"
              onClick={() => {
                selectDrive(drive.mount_point);
                setDriveModalOpen(false);
              }}
            >
              <Text className="text-inherit font-semibold">{drive.name}</Text>
              <Text className="text-inherit">
                {formatBytes(drive.used_bytes)} / {formatBytes(drive.total_bytes)}
              </Text>
            </Button>
          ))}
        </Stack>
      </Modal>

      {/* Shredder Confirmation Modal */}
      <Modal
        open={shredConfirmOpen}
        onOpenChange={setShredConfirmOpen}
        title={t("disk.shredConfirmTitle")}
        description={t("disk.shredConfirmDesc", { count: shredQueue.length })}
        footer={
          <>
            <Button variant="secondary" onClick={() => setShredConfirmOpen(false)}>
              {t("junk.cancelBtn")}
            </Button>
            <Button variant="danger" onClick={handleConfirmShred}>
              {t("disk.shredNow")}
            </Button>
          </>
        }
      >
        <Stack direction="row" align="center" gap="sm">
          <ShieldAlert className="h-4 w-4 text-[var(--cp-danger-fg)]" aria-hidden="true" />
          <Text variant="muted">{t("disk.shredDesc")}</Text>
        </Stack>
      </Modal>
    </Stack>
  );
}
