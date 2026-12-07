import { useState } from "react";
import { Download, Plus, RefreshCw, ShieldAlert, Sparkles, Trash2, Upload } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import {
  Badge,
  Box,
  Button,
  Card,
  Divider,
  Grid,
  IconButton,
  Modal,
  Select,
  Stack,
  Switch,
  Tabs,
  Text,
  TextArea,
  TextField,
  toast,
} from "@/components/ui";
import { useAppInfo } from "@/hooks/useAppInfo";
import { usePlatformAutomation } from "@/hooks/usePlatformAutomation";
import type { ScheduleCadence } from "@/lib/bindings";
import { formatAppError } from "@/lib/format";
import type { LanguageCode } from "@/lib/i18n";
import { useAppStore, type AccentMode, type ThemeMode } from "@/stores/appStore";

const ACCENT_PRESETS = [
  { hex: "#2dd4a7", label: "Mint" },
  { hex: "#3b82f6", label: "Ocean" },
  { hex: "#8b5cf6", label: "Violet" },
  { hex: "#f59e0b", label: "Amber" },
  { hex: "#ec4899", label: "Rose" },
] as const;

export function SettingsPage() {
  const { t } = useTranslation();

  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const accentMode = useAppStore((s) => s.accentMode);
  const setAccentMode = useAppStore((s) => s.setAccentMode);
  const customAccentHex = useAppStore((s) => s.customAccentHex);
  const setCustomAccentHex = useAppStore((s) => s.setCustomAccentHex);
  const systemAccent = useAppStore((s) => s.systemAccent);
  const syncSystemAccent = useAppStore((s) => s.syncSystemAccent);
  const language = useAppStore((s) => s.language);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const reduceMotion = useAppStore((s) => s.reduceMotion);
  const setReduceMotion = useAppStore((s) => s.setReduceMotion);

  const runAtStartup = useAppStore((s) => s.runAtStartup);
  const setRunAtStartup = useAppStore((s) => s.setRunAtStartup);
  const autoCleanSchedule = useAppStore((s) => s.autoCleanSchedule);
  const setAutoCleanSchedule = useAppStore((s) => s.setAutoCleanSchedule);
  const notifications = useAppStore((s) => s.notifications);
  const setNotifications = useAppStore((s) => s.setNotifications);

  const quarantineFiles = useAppStore((s) => s.quarantineFiles);
  const setQuarantineFiles = useAppStore((s) => s.setQuarantineFiles);
  const backupRegistry = useAppStore((s) => s.backupRegistry);
  const setBackupRegistry = useAppStore((s) => s.setBackupRegistry);

  const protectedPaths = useAppStore((s) => s.protectedPaths);
  const addProtectedPath = useAppStore((s) => s.addProtectedPath);
  const removeProtectedPath = useAppStore((s) => s.removeProtectedPath);

  const cookieWhitelist = useAppStore((s) => s.cookieWhitelist);
  const addCookieWhitelist = useAppStore((s) => s.addCookieWhitelist);
  const removeCookieWhitelist = useAppStore((s) => s.removeCookieWhitelist);

  const { data: appInfo } = useAppInfo();
  const navigate = useNavigate();
  const {
    scheduler,
    tweaks,
    elevation,
    lastExport,
    lastProfileExport,
    updateResult,
    isBusy,
    saveScheduler,
    runScheduledNow,
    exportSystemReport,
    exportProfile,
    importProfile,
    togglePrivacyTweak,
    checkForUpdates,
    relaunchAdmin,
    toggleWidgetWindow,
  } = usePlatformAutomation();

  const [tab, setTab] = useState("general");
  const [pathsModalOpen, setPathsModalOpen] = useState(false);
  const [cookiesModalOpen, setCookiesModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importJsonText, setImportJsonText] = useState("");
  const [newPath, setNewPath] = useState("");
  const [newSite, setNewSite] = useState("");

  const handleAddPath = () => {
    if (!newPath.trim()) return;
    addProtectedPath(newPath);
    setNewPath("");
    toast.success(t("settings.exclusions.protectedPaths"));
  };

  const handleAddSite = () => {
    if (!newSite.trim()) return;
    addCookieWhitelist(newSite);
    setNewSite("");
    toast.success(t("settings.exclusions.cookieWhitelist"));
  };

  return (
    <Stack gap="lg">
      <Stack direction="row" align="center" justify="between" className="gap-4 flex-wrap">
        <Stack gap="xs">
          <Text as="h1" variant="h1">
            {t("settings.title")}
          </Text>
          <Text variant="muted">{t("settings.subtitle")}</Text>
        </Stack>
        <Tabs
          value={tab}
          onValueChange={setTab}
          variant="segmented"
          items={[
            { value: "general", label: t("automation.tabGeneral") },
            { value: "system", label: t("automation.tabSystem") },
          ]}
        />
      </Stack>

      {tab === "general" ? (
        <Grid cols={2} gap="lg">
          {/* Card 1: Appearance */}
          <Card animateEntry>
            <Stack gap="none">
              <Text as="h2" variant="h3" className="mb-1">
                {t("settings.appearance.title")}
              </Text>

              <Stack
                direction="row"
                align="center"
                justify="between"
                className="py-3.5 gap-4 flex-wrap"
              >
                <Stack gap="none">
                  <Text variant="label">{t("settings.appearance.theme")}</Text>
                  <Text variant="muted">{t("settings.appearance.themeDesc")}</Text>
                </Stack>
                <Tabs
                  value={theme}
                  onValueChange={(v) => setTheme(v as ThemeMode)}
                  variant="segmented"
                  items={[
                    { value: "dark", label: t("settings.appearance.dark") },
                    { value: "light", label: t("settings.appearance.light") },
                    { value: "system", label: t("settings.appearance.system") },
                  ]}
                />
              </Stack>

              <Divider />

              <Stack gap="sm" className="py-3.5">
                <Stack direction="row" align="center" justify="between" className="gap-4 flex-wrap">
                  <Stack gap="none">
                    <Text variant="label">{t("settings.appearance.accent")}</Text>
                    <Text variant="muted">{t("settings.appearance.accentDesc")}</Text>
                  </Stack>
                  <Tabs
                    value={accentMode}
                    onValueChange={(v) => setAccentMode(v as AccentMode)}
                    variant="segmented"
                    items={[
                      { value: "auto", label: t("settings.appearance.accentAuto") },
                      { value: "mint", label: t("settings.appearance.accentMint") },
                      { value: "custom", label: t("settings.appearance.accentCustom") },
                    ]}
                  />
                </Stack>

                <Stack direction="row" align="center" justify="between" className="gap-2 flex-wrap">
                  <Stack direction="row" align="center" gap="xs">
                    <Box
                      className="h-4 w-4 rounded-full border border-[var(--cp-border-strong)] bg-[var(--cp-accent)]"
                      aria-hidden="true"
                    />
                    <Badge variant="accent">
                      {accentMode === "auto"
                        ? systemAccent.source === "wallpaper"
                          ? `${t("settings.appearance.accentSourceWallpaper")} (${systemAccent.hex})`
                          : systemAccent.source === "windows_dwm"
                            ? `${t("settings.appearance.accentSourceWindows")} (${systemAccent.hex})`
                            : t("settings.appearance.accentSourceDefault")
                        : accentMode === "mint"
                          ? t("settings.appearance.accentSourceDefault")
                          : customAccentHex}
                    </Badge>
                  </Stack>

                  {accentMode === "auto" && (
                    <Button
                      size="xs"
                      variant="secondary"
                      leftIcon={<RefreshCw className="h-3 w-3" aria-hidden="true" />}
                      onClick={async () => {
                        const res = await syncSystemAccent();
                        toast.success(
                          `${t("settings.appearance.accentSync")}: ${res.hex} (${res.source})`,
                        );
                      }}
                    >
                      {t("settings.appearance.accentSync")}
                    </Button>
                  )}

                  {accentMode === "custom" && (
                    <Stack direction="row" align="center" gap="xs" className="flex-wrap">
                      {ACCENT_PRESETS.map((preset) => (
                        <Button
                          key={preset.hex}
                          size="xs"
                          variant={
                            customAccentHex.toLowerCase() === preset.hex ? "primary" : "secondary"
                          }
                          onClick={() => setCustomAccentHex(preset.hex)}
                        >
                          {preset.label}
                        </Button>
                      ))}
                    </Stack>
                  )}
                </Stack>
              </Stack>

              <Divider />

              <Stack direction="row" align="center" justify="between" className="py-3.5 gap-4">
                <Stack gap="none">
                  <Text variant="label">{t("settings.appearance.language")}</Text>
                  <Text variant="muted">{t("settings.appearance.languageDesc")}</Text>
                </Stack>
                <Select
                  aria-label={t("settings.appearance.language")}
                  value={language}
                  onValueChange={(val) => setLanguage(val as LanguageCode)}
                  options={[
                    { value: "en", label: "English" },
                    { value: "id", label: "Bahasa Indonesia" },
                  ]}
                />
              </Stack>

              <Divider />

              <Stack className="pt-3.5">
                <Switch
                  label={t("settings.appearance.reduceMotion")}
                  description={t("settings.appearance.reduceMotionDesc")}
                  checked={reduceMotion}
                  onCheckedChange={setReduceMotion}
                />
              </Stack>
            </Stack>
          </Card>

          {/* Card 2: Behavior */}
          <Card animateEntry>
            <Stack gap="none">
              <Text as="h2" variant="h3" className="mb-1">
                {t("settings.behavior.title")}
              </Text>

              <Stack className="py-3.5">
                <Switch
                  label={t("settings.behavior.runAtStartup")}
                  description={t("settings.behavior.runAtStartupDesc")}
                  checked={runAtStartup}
                  onCheckedChange={setRunAtStartup}
                />
              </Stack>

              <Divider />

              <Stack className="py-3.5">
                <Switch
                  label={t("settings.behavior.autoClean")}
                  description={t("settings.behavior.autoCleanDesc")}
                  checked={autoCleanSchedule}
                  onCheckedChange={setAutoCleanSchedule}
                />
              </Stack>

              <Divider />

              <Stack className="pt-3.5">
                <Switch
                  label={t("settings.behavior.notifications")}
                  description={t("settings.behavior.notificationsDesc")}
                  checked={notifications}
                  onCheckedChange={setNotifications}
                />
              </Stack>
            </Stack>
          </Card>

          {/* Card 3: Safety */}
          <Card animateEntry>
            <Stack gap="none">
              <Text as="h2" variant="h3" className="mb-1">
                {t("settings.safety.title")}
              </Text>

              <Stack className="py-3.5">
                <Switch
                  label={t("settings.safety.quarantine")}
                  description={t("settings.safety.quarantineDesc")}
                  checked={quarantineFiles}
                  onCheckedChange={setQuarantineFiles}
                />
              </Stack>

              <Divider />

              <Stack className="pt-3.5">
                <Switch
                  label={t("settings.safety.backupRegistry")}
                  description={t("settings.safety.backupRegistryDesc")}
                  checked={backupRegistry}
                  onCheckedChange={setBackupRegistry}
                />
              </Stack>
            </Stack>
          </Card>

          {/* Card 4: Exclusions */}
          <Card animateEntry>
            <Stack gap="none">
              <Text as="h2" variant="h3" className="mb-1">
                {t("settings.exclusions.title")}
              </Text>

              <Stack direction="row" align="center" justify="between" className="py-3.5 gap-4">
                <Stack gap="none">
                  <Text variant="label">{t("settings.exclusions.protectedPaths")}</Text>
                  <Text variant="muted">
                    {t("settings.exclusions.protectedPathsDesc", { count: protectedPaths.length })}
                  </Text>
                </Stack>
                <Button variant="secondary" size="sm" onClick={() => setPathsModalOpen(true)}>
                  {t("settings.exclusions.manage")}
                </Button>
              </Stack>

              <Divider />

              <Stack direction="row" align="center" justify="between" className="pt-3.5 gap-4">
                <Stack gap="none">
                  <Text variant="label">{t("settings.exclusions.cookieWhitelist")}</Text>
                  <Text variant="muted">
                    {t("settings.exclusions.cookieWhitelistDesc", {
                      count: cookieWhitelist.length,
                    })}
                  </Text>
                </Stack>
                <Button variant="secondary" size="sm" onClick={() => setCookiesModalOpen(true)}>
                  {t("settings.exclusions.manage")}
                </Button>
              </Stack>
            </Stack>
          </Card>
        </Grid>
      ) : (
        <Grid cols={2} gap="lg">
          {/* Card A: Auto-clean Scheduler */}
          <Card animateEntry>
            <Stack gap="sm">
              <Stack direction="row" align="center" justify="between">
                <Text as="h2" variant="h3">
                  {t("automation.schedulerTitle")}
                </Text>
                <Badge variant={scheduler.enabled ? "accent" : "neutral"}>
                  {scheduler.next_run_summary}
                </Badge>
              </Stack>

              <Switch
                label={t("settings.behavior.autoClean")}
                description={`${t("automation.schedulerNext")}: ${scheduler.next_run_summary}`}
                checked={scheduler.enabled}
                onCheckedChange={(enabled) => void saveScheduler({ enabled })}
              />

              <Divider />

              <Switch
                label={t("automation.smartIdleLabel")}
                description={t("automation.smartIdleDesc", { minutes: scheduler.idle_minutes })}
                checked={scheduler.idle_only}
                onCheckedChange={(idle_only) => void saveScheduler({ idle_only })}
              />

              <Divider />

              <Stack direction="row" align="center" justify="between" className="gap-4">
                <Text variant="label">{t("automation.schedulerCadence")}</Text>
                <Select
                  aria-label={t("automation.schedulerCadence")}
                  value={scheduler.cadence}
                  onValueChange={(cadence) =>
                    void saveScheduler({ cadence: cadence as ScheduleCadence })
                  }
                  options={[
                    { value: "daily", label: t("automation.cadenceDaily") },
                    { value: "weekly", label: t("automation.cadenceWeekly") },
                    { value: "manual", label: t("automation.cadenceManual") },
                  ]}
                />
              </Stack>

              <Stack direction="row" align="center" justify="end" className="pt-1">
                <Button
                  size="sm"
                  variant="secondary"
                  loading={isBusy}
                  onClick={async () => {
                    await runScheduledNow();
                    toast.success(t("automation.schedulerTitle"), {
                      description: t("automation.schedulerRunNow"),
                    });
                  }}
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("automation.schedulerRunNow")}
                </Button>
              </Stack>
            </Stack>
          </Card>

          {/* Card B: Export Report */}
          <Card animateEntry>
            <Stack gap="sm">
              <Text as="h2" variant="h3">
                {t("automation.exportTitle")}
              </Text>
              <Text variant="muted">{t("automation.exportDesc")}</Text>

              <Stack direction="row" gap="sm" className="flex-wrap pt-1">
                <Button
                  size="sm"
                  variant="secondary"
                  loading={isBusy}
                  onClick={async () => {
                    const res = await exportSystemReport("json");
                    toast.success(`Exported JSON (${res.record_count} entries)`);
                  }}
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("automation.exportJson")}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  loading={isBusy}
                  onClick={async () => {
                    const res = await exportSystemReport("csv");
                    toast.success(`Exported CSV (${res.record_count} entries)`);
                  }}
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("automation.exportCsv")}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  loading={isBusy}
                  onClick={async () => {
                    const res = await exportSystemReport("markdown");
                    toast.success(`Exported Markdown (${res.record_count} entries)`);
                  }}
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("automation.exportMarkdown")}
                </Button>
              </Stack>

              {lastExport && (
                <Box className="rounded-[10px] border border-[var(--cp-border-subtle)] bg-[var(--cp-bg-canvas)] px-3 py-2">
                  <Text variant="mono" className="block truncate">
                    {lastExport.path}
                  </Text>
                </Box>
              )}

              <Divider />

              <Stack gap="none">
                <Text variant="label">{t("automation.profileTitle")}</Text>
                <Text variant="muted">{t("automation.profileDesc")}</Text>
              </Stack>

              <Stack direction="row" gap="sm" className="flex-wrap">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    try {
                      const res = await exportProfile();
                      setImportJsonText(res.json_content);
                      toast.success(t("automation.exportProfile"), { description: res.path });
                    } catch (err) {
                      toast.error(formatAppError(err));
                    }
                  }}
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("automation.exportProfile")}
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setImportModalOpen(true)}>
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("automation.importProfile")}
                </Button>
              </Stack>

              {lastProfileExport && (
                <Box className="rounded-[10px] border border-[var(--cp-border-subtle)] bg-[var(--cp-bg-canvas)] px-3 py-2">
                  <Text variant="mono" className="block truncate">
                    {lastProfileExport.path}
                  </Text>
                </Box>
              )}
            </Stack>
          </Card>

          {/* Card C: Windows Privacy Tweaks */}
          <Card animateEntry>
            <Stack gap="none">
              <Text as="h2" variant="h3" className="mb-1">
                {t("automation.tweaksTitle")}
              </Text>
              <Text variant="muted" className="mb-2 block">
                {t("automation.tweaksDesc")}
              </Text>
              {tweaks.map((twk, idx) => (
                <Stack key={twk.id} gap="none">
                  {idx > 0 && <Divider />}
                  <Stack className="py-3">
                    <Switch
                      label={twk.title}
                      description={twk.description}
                      checked={twk.enabled}
                      onCheckedChange={(checked) => void togglePrivacyTweak(twk.id, checked)}
                    />
                  </Stack>
                </Stack>
              ))}
            </Stack>
          </Card>

          {/* Card D: Elevation, Mini Widget & Auto-Update */}
          <Card animateEntry>
            <Stack gap="sm">
              <Text as="h2" variant="h3">
                {t("automation.platformTitle")}
              </Text>

              <Stack direction="row" align="center" justify="between" className="gap-3">
                <Stack gap="none">
                  <Text variant="label">{t("automation.elevationLabel")}</Text>
                  <Text variant="muted">
                    {elevation.is_admin
                      ? t("automation.elevationAdmin")
                      : t("automation.elevationStandard")}
                  </Text>
                </Stack>
                {elevation.is_admin ? (
                  <Badge variant="accent">{t("automation.elevationAdmin")}</Badge>
                ) : (
                  <Button
                    size="xs"
                    variant="secondary"
                    onClick={async () => {
                      const launched = await relaunchAdmin();
                      if (!launched) {
                        toast.info("Administrator elevation runs inside the Windows desktop app.");
                      }
                    }}
                  >
                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    {t("automation.relaunchAdmin")}
                  </Button>
                )}
              </Stack>

              <Divider />

              <Stack direction="row" align="center" justify="between" className="gap-3">
                <Stack gap="none">
                  <Text variant="label">{t("automation.widgetLabel")}</Text>
                  <Text variant="muted">{t("automation.widgetDesc")}</Text>
                </Stack>
                <Button
                  size="xs"
                  variant="secondary"
                  onClick={async () => {
                    await toggleWidgetWindow();
                    if (!("__TAURI_INTERNALS__" in window)) {
                      navigate("/widget");
                    }
                  }}
                >
                  {t("automation.widgetToggle")}
                </Button>
              </Stack>

              <Divider />

              <Stack direction="row" align="center" justify="between" className="gap-3">
                <Stack gap="none">
                  <Text variant="label">{t("automation.updateLabel")}</Text>
                  <Text variant="muted">
                    {updateResult
                      ? `v${updateResult.current_version} · ${updateResult.notes}`
                      : `v${appInfo?.version ?? "0.2.0"} · Stable channel`}
                  </Text>
                </Stack>
                <Button
                  size="xs"
                  variant="secondary"
                  loading={isBusy}
                  onClick={async () => {
                    const res = await checkForUpdates();
                    toast.success(`v${res.latest_version}`, { description: res.notes });
                  }}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("automation.checkUpdates")}
                </Button>
              </Stack>

              <Text variant="muted" className="text-xs pt-1">
                {t("automation.shortcutHint")}
              </Text>
            </Stack>
          </Card>
        </Grid>
      )}

      {/* Protected Paths Modal */}
      <Modal
        open={pathsModalOpen}
        onOpenChange={setPathsModalOpen}
        title={t("settings.exclusions.protectedPaths")}
        description={t("settings.exclusions.protectedPathsDesc", { count: protectedPaths.length })}
        footer={
          <Button variant="secondary" onClick={() => setPathsModalOpen(false)}>
            {t("settings.exclusions.done")}
          </Button>
        }
      >
        <Stack gap="md">
          <Stack direction="row" gap="sm" align="end">
            <TextField
              containerClassName="flex-1"
              aria-label={t("settings.exclusions.protectedPaths")}
              placeholder={t("settings.exclusions.addPathPlaceholder")}
              value={newPath}
              onChange={(e) => setNewPath(e.target.value)}
            />
            <Button size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={handleAddPath}>
              {t("settings.exclusions.add")}
            </Button>
          </Stack>
          <Stack gap="xs" className="max-h-[220px] overflow-y-auto">
            {protectedPaths.map((path) => (
              <Stack
                key={path}
                direction="row"
                align="center"
                justify="between"
                className="rounded-[10px] border border-[var(--cp-border-subtle)] bg-[var(--cp-bg-canvas)] px-3 py-2"
              >
                <Text variant="mono" className="truncate">
                  {path}
                </Text>
                <IconButton
                  size="sm"
                  aria-label={`${t("settings.exclusions.remove")} ${path}`}
                  onClick={() => removeProtectedPath(path)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </IconButton>
              </Stack>
            ))}
          </Stack>
        </Stack>
      </Modal>

      {/* Cookie Whitelist Modal */}
      <Modal
        open={cookiesModalOpen}
        onOpenChange={setCookiesModalOpen}
        title={t("settings.exclusions.cookieWhitelist")}
        description={t("settings.exclusions.cookieWhitelistDesc", {
          count: cookieWhitelist.length,
        })}
        footer={
          <Button variant="secondary" onClick={() => setCookiesModalOpen(false)}>
            {t("settings.exclusions.done")}
          </Button>
        }
      >
        <Stack gap="md">
          <Stack direction="row" gap="sm" align="end">
            <TextField
              containerClassName="flex-1"
              aria-label={t("settings.exclusions.cookieWhitelist")}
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

      {/* Import Settings Profile Modal */}
      <Modal
        open={importModalOpen}
        onOpenChange={setImportModalOpen}
        title={t("automation.importProfile")}
        description={t("automation.importProfileDesc")}
        footer={
          <>
            <Button variant="secondary" onClick={() => setImportModalOpen(false)}>
              {t("junk.cancelBtn")}
            </Button>
            <Button
              onClick={async () => {
                try {
                  await importProfile(importJsonText);
                  setImportModalOpen(false);
                  toast.success(t("automation.importProfile"));
                } catch (err) {
                  toast.error(formatAppError(err));
                }
              }}
            >
              {t("automation.importApply")}
            </Button>
          </>
        }
      >
        <TextArea
          aria-label={t("automation.importProfile")}
          rows={6}
          placeholder='{"schema_version": 1, "settings_json": "...", ...}'
          value={importJsonText}
          onChange={(e) => setImportJsonText(e.target.value)}
        />
      </Modal>
    </Stack>
  );
}
