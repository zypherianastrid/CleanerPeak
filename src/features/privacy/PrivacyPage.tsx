import { useState } from "react";
import {
  AlertTriangle,
  Chrome,
  Compass,
  Flame,
  Globe,
  Plus,
  Shield,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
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
  Stack,
  Tabs,
  Text,
  TextField,
  toast,
} from "@/components/ui";
import { usePrivacyCleaner } from "@/hooks/usePrivacyCleaner";
import type { BrowserId } from "@/lib/bindings";
import { formatAppError, formatBytes } from "@/lib/format";
import { useAppStore } from "@/stores/appStore";

function BrowserIcon({ id }: { id: BrowserId }) {
  switch (id) {
    case "chrome":
      return <Chrome className="h-[18px] w-[18px] text-[var(--cp-accent)]" aria-hidden="true" />;
    case "edge":
      return <Compass className="h-[18px] w-[18px] text-[var(--cp-accent)]" aria-hidden="true" />;
    case "firefox":
      return <Flame className="h-[18px] w-[18px] text-[var(--cp-warning-fg)]" aria-hidden="true" />;
    default:
      return <Globe className="h-[18px] w-[18px] text-[var(--cp-text-muted)]" aria-hidden="true" />;
  }
}

export function PrivacyPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const cookieWhitelist = useAppStore((s) => s.cookieWhitelist);
  const addCookieWhitelist = useAppStore((s) => s.addCookieWhitelist);
  const removeCookieWhitelist = useAppStore((s) => s.removeCookieWhitelist);

  const {
    scan,
    browsers,
    appCaches,
    runningBrowsers,
    selectedBrowsers,
    selectedAppIds,
    toggleBrowser,
    toggleAppCache,
    cleanCache,
    setCleanCache,
    cleanCookies,
    setCleanCookies,
    cleanHistory,
    setCleanHistory,
    cleanSessions,
    setCleanSessions,
    cleanAutofill,
    setCleanAutofill,
    isScanning,
    isCleaning,
    rescan,
    cleanSelected,
    closeRunningBrowsers,
  } = usePrivacyCleaner();

  const [subTab, setSubTab] = useState("browsers");
  const [whitelistModalOpen, setWhitelistModalOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [newSite, setNewSite] = useState("");

  const handleAddSite = () => {
    if (!newSite.trim()) return;
    addCookieWhitelist(newSite);
    setNewSite("");
  };

  const handleConfirmClean = async () => {
    setConfirmOpen(false);
    try {
      const report = await cleanSelected();
      toast.success(t("privacy.cleanedToast"), {
        description: `${formatBytes(report.reclaimed_bytes)} · ${report.cleared_traces} traces`,
      });
    } catch (err) {
      toast.error(formatAppError(err));
    }
  };

  return (
    <Stack gap="lg" className="flex-1 min-h-0">
      {/* Header matching Privacy.dc.html */}
      <Stack direction="row" align="center" justify="between" className="gap-4 flex-wrap">
        <Stack gap="xs">
          <Text as="h1" variant="h1">
            {t("privacy.title")}
          </Text>
          <Text variant="muted">
            {t("privacy.subtitle", {
              browsers: scan?.browsers_detected ?? browsers.length,
              traces: (scan?.total_traces ?? 0).toLocaleString(),
            })}
          </Text>
        </Stack>

        <Stack direction="row" align="center" gap="sm">
          <Button variant="secondary" onClick={() => navigate("/registry")}>
            {t("privacy.openRegistry")}
          </Button>
          <Button variant="secondary" onClick={rescan} loading={isScanning}>
            {t("privacy.rescan")}
          </Button>
          <Button
            onClick={() => setConfirmOpen(true)}
            loading={isCleaning}
            disabled={selectedBrowsers.length === 0 && selectedAppIds.length === 0}
          >
            {t("privacy.cleanSelected")}
          </Button>
        </Stack>
      </Stack>

      <OperationProgressBanner
        visible={isScanning || isCleaning}
        title={isCleaning ? t("privacy.cleanSelected") : t("privacy.rescan")}
        detailPath={
          isCleaning
            ? selectedBrowsers.length > 0
              ? `Cleaning browser traces & caches: ${selectedBrowsers.join(", ")}`
              : `Cleaning ${selectedAppIds.length} app caches`
            : "Scanning Chrome, Edge, Firefox, Brave, Opera & app caches"
        }
      />

      <Tabs
        value={subTab}
        onValueChange={setSubTab}
        variant="segmented"
        items={[
          { value: "browsers", label: t("privacy.tabBrowsers") },
          { value: "apps", label: t("privacy.tabApps") },
        ]}
      />

      {runningBrowsers.length > 0 && (
        <Card className="border-[var(--cp-warning-fg)]/40 bg-[var(--cp-warning-bg)] py-3.5 px-4">
          <Stack direction="row" align="center" justify="between" className="gap-3 flex-wrap">
            <Stack direction="row" align="center" gap="sm" className="min-w-0">
              <AlertTriangle
                className="h-4 w-4 shrink-0 text-[var(--cp-warning-fg)]"
                aria-hidden="true"
              />
              <Text variant="label" className="text-[var(--cp-warning-fg)]">
                {t("privacy.runningWarning", {
                  names: runningBrowsers.map((b) => b.name).join(", "),
                })}
              </Text>
            </Stack>
            <Button
              size="xs"
              variant="secondary"
              onClick={async () => {
                try {
                  const closed = await closeRunningBrowsers(runningBrowsers.map((b) => b.id));
                  toast.success(t("privacy.browsersClosedToast", { count: closed }));
                } catch (err) {
                  toast.error(formatAppError(err));
                }
              }}
            >
              {t("privacy.closeBrowsers")}
            </Button>
          </Stack>
        </Card>
      )}

      {/* Main 2-column grid matching Privacy.dc.html */}
      <Grid cols={2} gap="lg" className="lg:grid-cols-[1fr_360px] flex-1 min-h-0">
        {!scan && !isScanning ? (
          <Card className="flex flex-col items-center justify-center py-14">
            <EmptyState
              icon={<Shield className="h-7 w-7 text-[var(--cp-accent)]" />}
              title="Privacy masih kosong"
              description="Tekan tombol Scan untuk memeriksa cache browser, cookies, riwayat, dan cache aplikasi."
              action={<Button onClick={() => void rescan()}>Mulai Scan Privacy</Button>}
              className="border-0 bg-transparent"
            />
          </Card>
        ) : subTab === "browsers" ? (
          <Card animateEntry className="px-5 py-2">
            {browsers.map((browser, idx) => {
              const isSelected = selectedBrowsers.includes(browser.id);
              return (
                <Stack key={browser.id} gap="none">
                  {idx > 0 && <Divider />}
                  <Stack direction="row" align="center" gap="sm" className="py-3.5">
                    <Checkbox
                      checked={isSelected}
                      onCheckedChange={() => toggleBrowser(browser.id)}
                      aria-label={browser.name}
                    />
                    <Box className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[var(--cp-bg-elevated)]">
                      <BrowserIcon id={browser.id} />
                    </Box>
                    <Stack gap="none" className="flex-1 min-w-0">
                      <Text variant="label" className="truncate">
                        {browser.name}
                      </Text>
                      <Text variant="muted" className="truncate">
                        {t("privacy.browserStats", {
                          cache: formatBytes(browser.cache_bytes),
                          cookies: browser.cookies_count,
                          history: browser.history_count,
                        })}
                      </Text>
                    </Stack>
                    <Badge variant={isSelected ? "accent" : "neutral"}>
                      {isSelected ? t("privacy.selected") : t("privacy.skipped")}
                    </Badge>
                  </Stack>
                </Stack>
              );
            })}
          </Card>
        ) : (
          <Card animateEntry className="px-5 py-2">
            {appCaches.map((cat, idx) => {
              const isSelected = selectedAppIds.includes(cat.category_id);
              return (
                <Stack key={cat.category_id} gap="none">
                  {idx > 0 && <Divider />}
                  <Stack direction="row" align="center" gap="sm" className="py-3.5">
                    <Checkbox
                      checked={isSelected}
                      onCheckedChange={() => toggleAppCache(cat.category_id)}
                      aria-label={cat.name}
                    />
                    <Box className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[var(--cp-bg-elevated)]">
                      <Sparkles className="h-[18px] w-[18px] text-[var(--cp-accent)]" />
                    </Box>
                    <Stack gap="none" className="flex-1 min-w-0">
                      <Text variant="label" className="truncate">
                        {cat.name}
                      </Text>
                      <Text variant="muted" className="truncate">
                        {cat.description}
                      </Text>
                      <ProgressBar
                        value={Math.min(
                          100,
                          Math.round(((cat.total_bytes ?? 0) / 700_000_000) * 100),
                        )}
                        className="mt-2"
                        aria-label={cat.name}
                      />
                    </Stack>
                    <Text
                      variant="label"
                      className="w-[74px] text-right font-semibold tabular-nums"
                    >
                      {formatBytes(cat.total_bytes)}
                    </Text>
                  </Stack>
                </Stack>
              );
            })}
          </Card>
        )}

        {/* Right Column matching Privacy.dc.html */}
        <Stack gap="md">
          <Card animateEntry>
            <Text as="h2" variant="h3" className="mb-3">
              {t("privacy.whitelistTitle")}
            </Text>
            <Stack direction="row" gap="sm" className="flex-wrap">
              {cookieWhitelist.slice(0, 6).map((site) => (
                <Badge key={site} variant="surface">
                  {site}
                </Badge>
              ))}
            </Stack>
            <Button
              variant="secondary"
              size="sm"
              className="mt-3.5"
              onClick={() => setWhitelistModalOpen(true)}
            >
              {t("privacy.addSite")}
            </Button>
          </Card>

          <Card animateEntry>
            <Text as="h2" variant="h3" className="mb-3">
              {t("privacy.alsoClean")}
            </Text>
            <Stack gap="sm">
              <Checkbox
                label="Browser cache"
                checked={cleanCache}
                onCheckedChange={(v) => setCleanCache(v === true)}
              />
              <Checkbox
                label="Tracking cookies"
                checked={cleanCookies}
                onCheckedChange={(v) => setCleanCookies(v === true)}
              />
              <Checkbox
                label={t("privacy.downloadHistory")}
                checked={cleanHistory}
                onCheckedChange={(v) => setCleanHistory(v === true)}
              />
              <Checkbox
                label={t("privacy.savedSessions")}
                checked={cleanSessions}
                onCheckedChange={(v) => setCleanSessions(v === true)}
              />
              <Checkbox
                label={t("privacy.autofillData")}
                checked={cleanAutofill}
                onCheckedChange={(v) => setCleanAutofill(v === true)}
              />
            </Stack>
          </Card>
        </Stack>
      </Grid>

      {/* Cookie Whitelist Modal */}
      <Modal
        open={whitelistModalOpen}
        onOpenChange={setWhitelistModalOpen}
        title={t("privacy.whitelistTitle")}
        description={t("settings.exclusions.cookieWhitelistDesc", {
          count: cookieWhitelist.length,
        })}
        footer={
          <Button variant="secondary" onClick={() => setWhitelistModalOpen(false)}>
            {t("settings.exclusions.done")}
          </Button>
        }
      >
        <Stack gap="md">
          <Stack direction="row" gap="sm" align="end">
            <TextField
              containerClassName="flex-1"
              aria-label={t("privacy.whitelistTitle")}
              placeholder={t("settings.exclusions.addSitePlaceholder")}
              value={newSite}
              onChange={(e) => setNewSite(e.target.value)}
            />
            <Button size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={handleAddSite}>
              {t("settings.exclusions.add")}
            </Button>
          </Stack>
          <Stack direction="row" gap="sm" className="flex-wrap">
            {cookieWhitelist.map((site) => (
              <Badge
                key={site}
                variant="surface"
                className="gap-2 pr-1.5"
                icon={
                  <IconButton
                    size="sm"
                    className="h-5 w-5"
                    aria-label={`${t("settings.exclusions.remove")} ${site}`}
                    onClick={() => removeCookieWhitelist(site)}
                  >
                    <Trash2 className="h-3 w-3" />
                  </IconButton>
                }
              >
                {site}
              </Badge>
            ))}
          </Stack>
        </Stack>
      </Modal>

      {/* Confirmation Modal */}
      <Modal
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t("privacy.confirmTitle")}
        description={t("privacy.confirmDesc", { count: cookieWhitelist.length })}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)}>
              {t("junk.cancelBtn")}
            </Button>
            <Button onClick={handleConfirmClean}>{t("privacy.cleanSelected")}</Button>
          </>
        }
      >
        <Stack direction="row" align="center" gap="sm">
          <Shield className="h-4 w-4 text-[var(--cp-accent)]" aria-hidden="true" />
          <Text variant="muted">{cookieWhitelist.length} whitelisted domains stay signed in.</Text>
        </Stack>
      </Modal>
    </Stack>
  );
}
