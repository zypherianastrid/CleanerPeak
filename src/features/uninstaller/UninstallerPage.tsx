import { useState } from "react";
import { ArrowUpCircle, Package } from "lucide-react";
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
  Modal,
  Stack,
  Tabs,
  Text,
  toast,
} from "@/components/ui";
import { useUninstallerAndUpdater } from "@/hooks/useOptimizer";
import { formatAppError, formatBytes } from "@/lib/format";

export function UninstallerPage() {
  const { t } = useTranslation();

  const { apps, updates, selectedIds, isWorking, toggleApp, uninstallSelected, upgradeApp } =
    useUninstallerAndUpdater();

  const [tab, setTab] = useState("installed");
  const [confirmOpen, setConfirmOpen] = useState(false);

  const handleConfirmUninstall = async () => {
    setConfirmOpen(false);
    try {
      const res = await uninstallSelected();
      toast.success(`Removed ${res.removedApps} app(s) and ${res.cleanedLeftovers} leftover items`);
    } catch (err) {
      toast.error(formatAppError(err));
    }
  };

  return (
    <Stack gap="lg" className="flex-1 min-h-0">
      {/* Header matching Uninstaller.dc.html */}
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

        <Stack direction="row" align="center" gap="sm">
          <Button variant="secondary" onClick={() => setTab("updates")}>
            {t("uninstaller.updatesBtn")}
          </Button>
          <Button
            onClick={() => setConfirmOpen(true)}
            loading={isWorking}
            disabled={selectedIds.length === 0}
          >
            {t("uninstaller.uninstallBtn")}
          </Button>
        </Stack>
      </Stack>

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
        <Grid cols={2} gap="lg" className="lg:grid-cols-[1fr_340px] flex-1 min-h-0">
          <Card animateEntry className="px-5 py-2">
            {apps.map((app, idx) => {
              const isChecked = selectedIds.includes(app.id);
              return (
                <Stack key={app.id} gap="none">
                  {idx > 0 && <Divider />}
                  <Stack direction="row" align="center" gap="sm" className="py-3">
                    <Checkbox
                      checked={isChecked}
                      onCheckedChange={() => toggleApp(app.id)}
                      aria-label={app.name}
                    />
                    <Box className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[var(--cp-bg-elevated)]">
                      <Package className="h-4 w-4 text-[var(--cp-accent)]" aria-hidden="true" />
                    </Box>
                    <Stack gap="none" className="flex-1 min-w-0">
                      <Text variant="label" className="truncate">
                        {app.name}
                      </Text>
                      <Text variant="muted" className="truncate">
                        {app.publisher} · {app.install_date || app.version}
                      </Text>
                    </Stack>
                    <Text
                      variant="label"
                      className="w-[80px] text-right font-semibold tabular-nums"
                    >
                      {formatBytes(app.size_bytes)}
                    </Text>
                  </Stack>
                </Stack>
              );
            })}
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
              <Stack className="mt-3">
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
            </Card>
          </Stack>
        </Grid>
      ) : (
        <Card animateEntry className="px-5 py-2">
          {updates.length === 0 ? (
            <EmptyState
              icon={<ArrowUpCircle className="h-6 w-6" />}
              title={t("uninstaller.tabUpdates")}
              description="All detected packages are up to date."
              className="border-0 bg-transparent"
            />
          ) : (
            updates.map((pkg, idx) => (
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
                    size="xs"
                    variant="secondary"
                    loading={isWorking}
                    onClick={async () => {
                      try {
                        await upgradeApp(pkg.id);
                        toast.success(`Updated ${pkg.name} to ${pkg.available_version}`);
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
      )}

      <Modal
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t("uninstaller.uninstallBtn")}
        description={`${selectedIds.length} selected application(s) and their leftovers will be removed.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)}>
              {t("junk.cancelBtn")}
            </Button>
            <Button onClick={handleConfirmUninstall}>{t("uninstaller.uninstallBtn")}</Button>
          </>
        }
      >
        <Text variant="muted">{t("uninstaller.bulkModeDesc")}</Text>
      </Modal>
    </Stack>
  );
}
