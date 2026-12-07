import { useState } from "react";
import { History, RotateCcw, ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  AnimatedCounter,
  Badge,
  Button,
  Card,
  Checkbox,
  Divider,
  EmptyState,
  Grid,
  Modal,
  OperationProgressBanner,
  ProgressBar,
  Stack,
  Text,
  toast,
} from "@/components/ui";
import { useRegistryCleaner } from "@/hooks/useRegistryCleaner";
import { formatRelativeScanTime } from "@/lib/format";
import { useAppStore } from "@/stores/appStore";

export function RegistryPage() {
  const { t } = useTranslation();
  const language = useAppStore((s) => s.language);

  const {
    scan,
    issues,
    selectedIds,
    backups,
    isScanning,
    isFixing,
    rescan,
    toggleIssue,
    fixSelected,
    restoreBackup,
  } = useRegistryCleaner();

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [backupsOpen, setBackupsOpen] = useState(false);

  const handleConfirmFix = async () => {
    setConfirmOpen(false);
    const report = await fixSelected();
    toast.success(t("registry.backupReady"), {
      description: `${report.fixed_count} issues fixed`,
    });
  };

  const handleRestore = async (backupId: string) => {
    await restoreBackup(backupId);
    toast.success(t("registry.restoredBadge"));
  };

  const issueCount = scan?.issue_count ?? issues.length;

  return (
    <Stack gap="lg" className="flex-1 min-h-0">
      {/* Header matching Registry.dc.html */}
      <Stack direction="row" align="center" justify="between" className="gap-4 flex-wrap">
        <Stack gap="xs">
          <Text as="h1" variant="h1">
            {t("registry.title")}
          </Text>
          <Text variant="muted">{t("registry.subtitle", { count: issueCount })}</Text>
        </Stack>

        <Stack direction="row" align="center" gap="sm">
          <Button variant="secondary" onClick={() => void rescan()} loading={isScanning}>
            Scan
          </Button>
          <Button variant="secondary" onClick={() => setBackupsOpen(true)}>
            {t("registry.restoreBackup")}
          </Button>
          <Button
            onClick={() => setConfirmOpen(true)}
            loading={isFixing}
            disabled={selectedIds.length === 0 || isScanning}
          >
            {t("registry.fixSelected")}
          </Button>
        </Stack>
      </Stack>

      <OperationProgressBanner
        visible={isScanning || isFixing}
        title={isFixing ? t("registry.fixSelected") : "Scanning Registry"}
        detailPath={
          isFixing
            ? `Backing up & fixing ${selectedIds.length} registry entries`
            : "Scanning Windows Registry for orphaned keys & broken references"
        }
        statsText={isFixing ? `${selectedIds.length} items` : undefined}
      />

      {/* Main 2-column grid matching Registry.dc.html */}
      <Grid cols={2} gap="lg" className="lg:grid-cols-[minmax(0,1fr)_340px] flex-1 min-h-0">
        <Card animateEntry className="flex flex-col min-w-0 overflow-hidden px-5 py-2">
          {!scan && !isScanning ? (
            <EmptyState
              icon={<ShieldCheck className="h-7 w-7 text-[var(--cp-accent)]" />}
              title="Registry cleaner masih kosong atau belum dilakukan"
              description="Tekan tombol Scan untuk memeriksa referensi registry yang rusak atau tidak terpakai."
              action={<Button onClick={() => void rescan()}>Mulai Scan Registry</Button>}
              className="flex-1 border-0 bg-transparent"
            />
          ) : issues.length === 0 ? (
            <EmptyState
              icon={<ShieldCheck className="h-6 w-6" />}
              title={t("registry.title")}
              description="No broken registry references detected."
              className="flex-1 border-0 bg-transparent"
            />
          ) : (
            issues.map((issue, idx) => {
              const isChecked = selectedIds.includes(issue.id);
              const badgeVariant =
                issue.severity === "high"
                  ? "danger"
                  : issue.severity === "medium"
                    ? "warning"
                    : "accent";
              const badgeLabel =
                issue.severity === "high"
                  ? t("registry.high")
                  : issue.severity === "medium"
                    ? t("registry.medium")
                    : t("registry.low");

              return (
                <Stack key={issue.id} gap="none">
                  {idx > 0 && <Divider />}
                  <Stack direction="row" align="center" gap="sm" className="py-3.5 min-w-0">
                    <Checkbox
                      checked={isChecked}
                      onCheckedChange={() => toggleIssue(issue.id)}
                      aria-label={issue.title}
                    />
                    <Stack gap="none" className="flex-1 min-w-0">
                      <Text variant="label" className="truncate">
                        {issue.title}
                      </Text>
                      <Text variant="mono" className="truncate">
                        {issue.display_path}
                      </Text>
                    </Stack>
                    <Badge variant={badgeVariant}>{badgeLabel}</Badge>
                  </Stack>
                </Stack>
              );
            })
          )}
        </Card>

        <Stack gap="md">
          <Card animateEntry>
            <Text variant="caption">{t("registry.issuesFound")}</Text>
            <Text as="div" variant="statLg" className="my-1.5">
              <AnimatedCounter value={issueCount} />
            </Text>
            <ProgressBar
              value={Math.min(100, issueCount * 10)}
              aria-label={t("registry.issuesFound")}
            />
          </Card>

          <Card animateEntry>
            <Text as="h2" variant="h3">
              {t("registry.safety")}
            </Text>
            <Text variant="muted" className="mt-1.5 block">
              {t("registry.safetyDesc")}
            </Text>
            <Stack className="mt-3">
              <Badge variant="accent" className="w-fit">
                {t("registry.backupReady")}
              </Badge>
            </Stack>
          </Card>
        </Stack>
      </Grid>

      {/* Confirm Fix Modal */}
      <Modal
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t("registry.confirmTitle")}
        description={t("registry.confirmDesc", { count: selectedIds.length })}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)}>
              {t("junk.cancelBtn")}
            </Button>
            <Button onClick={handleConfirmFix}>{t("registry.fixSelected")}</Button>
          </>
        }
      >
        <Text variant="muted">{t("registry.safetyDesc")}</Text>
      </Modal>

      {/* Backup History Modal */}
      <Modal
        open={backupsOpen}
        onOpenChange={setBackupsOpen}
        title={t("registry.backupModalTitle")}
        description={t("registry.backupModalDesc")}
        maxWidthClass="max-w-[540px]"
        footer={
          <Button variant="secondary" onClick={() => setBackupsOpen(false)}>
            {t("settings.exclusions.done")}
          </Button>
        }
      >
        {backups.length === 0 ? (
          <EmptyState
            icon={<History className="h-5 w-5" />}
            title={t("registry.backupModalTitle")}
            description={t("registry.noBackups")}
          />
        ) : (
          <Stack gap="sm" className="max-h-[300px] overflow-y-auto">
            {backups.map((bk) => (
              <Stack
                key={bk.backup_id}
                direction="row"
                align="center"
                justify="between"
                className="rounded-[12px] border border-[var(--cp-border-subtle)] bg-[var(--cp-bg-canvas)] px-4 py-3"
              >
                <Stack gap="none" className="min-w-0">
                  <Text variant="label">{bk.entry_count} registry entries</Text>
                  <Text variant="caption">
                    {formatRelativeScanTime(bk.created_unix ?? 0, language)}
                  </Text>
                </Stack>
                {bk.restored ? (
                  <Badge variant="neutral">{t("registry.restoredBadge")}</Badge>
                ) : (
                  <Button
                    variant="secondary"
                    size="xs"
                    leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                    onClick={() => handleRestore(bk.backup_id)}
                  >
                    {t("registry.restoreBtn")}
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
