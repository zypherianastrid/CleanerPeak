import { useState } from "react";
import { Clock, Cpu, Layers, Zap } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import {
  AnimatedCounter,
  Badge,
  Box,
  Button,
  Card,
  Divider,
  Grid,
  ProgressBar,
  Select,
  Stack,
  Switch,
  Tabs,
  Text,
  toast,
} from "@/components/ui";
import { useStartupOptimizer } from "@/hooks/useOptimizer";
import { formatAppError } from "@/lib/format";

export function StartupPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const {
    startup,
    services,
    tasks,
    contextMenu,
    toggleStartup,
    optimizeHighImpact,
    setServiceMode,
  } = useStartupOptimizer();

  const [subTab, setSubTab] = useState("startup");

  const handleOptimizeAll = async () => {
    try {
      await optimizeHighImpact();
      toast.success(t("startup.optimizeAll"), {
        description: `${t("startup.afterOptimization")}: ${startup.optimized_boot_seconds} s`,
      });
    } catch (err) {
      toast.error(formatAppError(err));
    }
  };

  return (
    <Stack gap="lg" className="flex-1 min-h-0">
      {/* Header matching Startup.dc.html */}
      <Stack direction="row" align="center" justify="between" className="gap-4 flex-wrap">
        <Stack gap="xs">
          <Text as="h1" variant="h1">
            {t("startup.title")}
          </Text>
          <Text variant="muted">
            {t("startup.subtitle", {
              count: startup.items.length,
              seconds: startup.current_boot_seconds,
            })}
          </Text>
        </Stack>

        <Stack direction="row" align="center" gap="sm">
          <Button variant="secondary" onClick={() => navigate("/uninstaller")}>
            {t("startup.uninstallerBtn")}
          </Button>
          <Button variant="secondary" onClick={() => setSubTab("services")}>
            {t("startup.servicesBtn")}
          </Button>
          <Button onClick={handleOptimizeAll}>{t("startup.optimizeAll")}</Button>
        </Stack>
      </Stack>

      <Tabs
        value={subTab}
        onValueChange={setSubTab}
        variant="segmented"
        items={[
          { value: "startup", label: t("startup.tabStartup") },
          { value: "services", label: t("startup.tabServices") },
          { value: "tasks", label: t("startup.tabTasks") },
          { value: "context", label: t("startup.tabContextMenu") },
        ]}
      />

      {subTab === "startup" && (
        <Grid cols={2} gap="lg" className="lg:grid-cols-[1fr_320px] flex-1 min-h-0">
          <Card animateEntry className="px-5 py-2">
            {startup.items.map((item, idx) => {
              const badgeVariant =
                item.impact === "high" ? "danger" : item.impact === "medium" ? "warning" : "accent";
              const badgeLabel =
                item.impact === "high"
                  ? t("startup.highImpact")
                  : item.impact === "medium"
                    ? t("startup.mediumImpact")
                    : t("startup.lowImpact");

              return (
                <Stack key={item.id} gap="none">
                  {idx > 0 && <Divider />}
                  <Stack direction="row" align="center" gap="md" className="py-3.5">
                    <Box className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[var(--cp-bg-elevated)]">
                      <Zap className="h-4 w-4 text-[var(--cp-accent)]" aria-hidden="true" />
                    </Box>
                    <Stack gap="none" className="flex-1 min-w-0">
                      <Text variant="label" className="truncate">
                        {item.name}
                      </Text>
                      <Text variant="muted" className="truncate">
                        {item.publisher}
                      </Text>
                    </Stack>
                    <Badge variant={badgeVariant}>{badgeLabel}</Badge>
                    <Switch
                      checked={item.enabled}
                      onCheckedChange={(checked) => toggleStartup(item.id, checked)}
                      aria-label={`Toggle ${item.name}`}
                    />
                  </Stack>
                </Stack>
              );
            })}
          </Card>

          <Stack gap="md">
            <Card animateEntry>
              <Text variant="caption">{t("startup.currentBoot")}</Text>
              <Text as="div" variant="statLg" className="my-1.5">
                <AnimatedCounter value={startup.current_boot_seconds} suffix=" s" />
              </Text>
              <ProgressBar
                value={Math.min(100, startup.current_boot_seconds * 2)}
                aria-label={t("startup.currentBoot")}
              />
            </Card>

            <Card animateEntry>
              <Text variant="caption">{t("startup.afterOptimization")}</Text>
              <Text as="div" variant="statLg" className="my-1.5 text-[var(--cp-accent)]">
                <AnimatedCounter value={startup.optimized_boot_seconds} suffix=" s" />
              </Text>
              <ProgressBar
                value={Math.min(100, startup.optimized_boot_seconds * 2)}
                aria-label={t("startup.afterOptimization")}
              />
            </Card>
          </Stack>
        </Grid>
      )}

      {subTab === "services" && (
        <Card animateEntry className="px-5 py-2">
          {services.map((svc, idx) => (
            <Stack key={svc.name} gap="none">
              {idx > 0 && <Divider />}
              <Stack direction="row" align="center" justify="between" className="py-3 gap-4">
                <Stack direction="row" align="center" gap="sm" className="min-w-0">
                  <Cpu className="h-4 w-4 shrink-0 text-[var(--cp-accent)]" aria-hidden="true" />
                  <Stack gap="none" className="min-w-0">
                    <Text variant="label" className="truncate">
                      {svc.display_name}
                    </Text>
                    <Text variant="mono" className="truncate">
                      {svc.name}
                    </Text>
                  </Stack>
                </Stack>

                <Stack direction="row" align="center" gap="sm">
                  {svc.is_protected && <Badge variant="neutral">Protected</Badge>}
                  <Select
                    aria-label={svc.display_name}
                    value={svc.start_mode}
                    disabled={svc.is_protected}
                    onValueChange={async (mode) => {
                      try {
                        await setServiceMode(svc.name, mode);
                        toast.success(`${svc.name}: ${mode}`);
                      } catch (err) {
                        toast.error(formatAppError(err));
                      }
                    }}
                    options={[
                      { value: "Automatic", label: "Automatic" },
                      { value: "Manual", label: "Manual" },
                      { value: "Disabled", label: "Disabled" },
                    ]}
                  />
                </Stack>
              </Stack>
            </Stack>
          ))}
        </Card>
      )}

      {subTab === "tasks" && (
        <Card animateEntry className="px-5 py-2">
          {tasks.map((task, idx) => (
            <Stack key={task.path} gap="none">
              {idx > 0 && <Divider />}
              <Stack direction="row" align="center" justify="between" className="py-3 gap-4">
                <Stack direction="row" align="center" gap="sm" className="min-w-0">
                  <Clock className="h-4 w-4 shrink-0 text-[var(--cp-accent)]" aria-hidden="true" />
                  <Stack gap="none" className="min-w-0">
                    <Text variant="label" className="truncate">
                      {task.name}
                    </Text>
                    <Text variant="mono" className="truncate">
                      {task.path}
                    </Text>
                  </Stack>
                </Stack>
                <Badge variant={task.enabled ? "accent" : "neutral"}>{task.state}</Badge>
              </Stack>
            </Stack>
          ))}
        </Card>
      )}

      {subTab === "context" && (
        <Card animateEntry className="px-5 py-2">
          {contextMenu.map((item, idx) => (
            <Stack key={item.id} gap="none">
              {idx > 0 && <Divider />}
              <Stack direction="row" align="center" justify="between" className="py-3 gap-4">
                <Stack direction="row" align="center" gap="sm" className="min-w-0">
                  <Layers className="h-4 w-4 shrink-0 text-[var(--cp-accent)]" aria-hidden="true" />
                  <Stack gap="none" className="min-w-0">
                    <Text variant="label" className="truncate">
                      {item.name} · {item.scope}
                    </Text>
                    <Text variant="mono" className="truncate">
                      {item.registry_path}
                    </Text>
                  </Stack>
                </Stack>
                <Badge variant={item.enabled ? "accent" : "neutral"}>
                  {item.enabled ? "Enabled" : "Disabled"}
                </Badge>
              </Stack>
            </Stack>
          ))}
        </Card>
      )}
    </Stack>
  );
}
