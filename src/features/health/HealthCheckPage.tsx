import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import {
  AnimatedCounter,
  Badge,
  Button,
  Card,
  CircularProgress,
  Divider,
  Grid,
  OperationProgressBanner,
  ProgressBar,
  Skeleton,
  Stack,
  Text,
  toast,
} from "@/components/ui";
import { useHealthCheck } from "@/hooks/useHealthCheck";
import { formatOperationStats } from "@/hooks/useOperationProgress";
import { formatAppError, formatBytes, formatRelativeScanTime, getGreetingKey } from "@/lib/format";
import { useAppStore } from "@/stores/appStore";

export function HealthCheckPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const language = useAppStore((s) => s.language);
  const { summary, isLoading, isScanning, progress, rescan } = useHealthCheck();

  const greetingKey = getGreetingKey();
  const greeting =
    greetingKey === "morning"
      ? t("health.greetingMorning")
      : greetingKey === "afternoon"
        ? t("health.greetingAfternoon")
        : t("health.greetingEvening");

  const relativeTime = summary?.scanned_at_unix
    ? formatRelativeScanTime(summary.scanned_at_unix, language)
    : "";

  const handleScan = async () => {
    try {
      const next = await rescan();
      if (!next) return;
      toast.success(t("health.scanAgain"), {
        description: `${t("health.healthScore")}: ${next.score}`,
      });
    } catch (err) {
      toast.error(formatAppError(err));
    }
  };

  const score = summary?.score ?? 87;
  const potentialScore = summary?.potential_score ?? 98;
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

  const junkGbRatio = Math.min(100, Math.round(((summary?.junk_bytes ?? 0) / 7_000_000_000) * 100));
  const privacyRatio = Math.min(100, Math.round(((summary?.privacy_traces ?? 0) / 900) * 100));
  const startupRatio = Math.min(100, Math.round(((summary?.startup_apps ?? 0) / 25) * 100));
  const ramPercent = summary?.ram_usage_percent ?? 0;

  return (
    <Stack gap="lg" className="flex-1 min-h-0">
      <Stack direction="row" align="center" justify="between" className="gap-4">
        <Stack gap="xs">
          <Text as="h1" variant="h1">
            {greeting}
          </Text>
          <Text variant="muted">
            {isScanning
              ? t("health.subtitleScanning")
              : t("health.subtitleGood", { time: relativeTime })}
          </Text>
        </Stack>

        <Button onClick={handleScan} loading={isScanning}>
          {isScanning ? t("health.scanning") : t("health.scanAgain")}
        </Button>
      </Stack>

      <OperationProgressBanner
        visible={isScanning || isLoading}
        title={t("health.scanning")}
        detailPath={
          progress?.current_path ||
          "Scanning system temp files, browser traces, startup apps & memory"
        }
        statsText={formatOperationStats(progress)}
        percent={progress?.progress_percent}
      />

      <Grid cols={2} gap="lg" className="lg:grid-cols-[340px_1fr] flex-1 min-h-0">
        {/* Left: Health Score Ring */}
        <Card animateEntry className="flex flex-col items-center justify-center gap-4">
          {isLoading ? (
            <Skeleton shape="circle" className="h-[200px] w-[200px]" />
          ) : (
            <CircularProgress value={score} label={t("health.healthScore")} />
          )}
          <Badge variant={badgeVariant}>{badgeLabel}</Badge>
          <Text variant="muted" className="text-center">
            {t("health.issuesHint", { count: issueCount, target: potentialScore })}
          </Text>
        </Card>

        {/* Right: 4 KPI Cards + Recommendations */}
        <Stack gap="md" className="min-h-0">
          <Grid cols={2} gap="md" className="xl:grid-cols-4">
            <Card animateEntry>
              <Text variant="caption">{t("health.junkFiles")}</Text>
              <Text as="div" variant="stat" className="mt-1.5 mb-2.5">
                {formatBytes(summary?.junk_bytes)}
              </Text>
              <ProgressBar value={junkGbRatio} aria-label={t("health.junkFiles")} />
            </Card>

            <Card animateEntry>
              <Text variant="caption">{t("health.privacyTraces")}</Text>
              <Text as="div" variant="stat" className="mt-1.5 mb-2.5">
                <AnimatedCounter value={summary?.privacy_traces ?? 0} />
              </Text>
              <ProgressBar value={privacyRatio} aria-label={t("health.privacyTraces")} />
            </Card>

            <Card animateEntry>
              <Text variant="caption">{t("health.startupApps")}</Text>
              <Text as="div" variant="stat" className="mt-1.5 mb-2.5">
                <AnimatedCounter value={summary?.startup_apps ?? 0} />
              </Text>
              <ProgressBar value={startupRatio} aria-label={t("health.startupApps")} />
            </Card>

            <Card animateEntry>
              <Text variant="caption">{t("health.ramUsage")}</Text>
              <Text as="div" variant="stat" className="mt-1.5 mb-2.5">
                <AnimatedCounter value={ramPercent} suffix="%" />
              </Text>
              <ProgressBar value={ramPercent} aria-label={t("health.ramUsage")} />
            </Card>
          </Grid>

          <Card animateEntry className="flex flex-1 flex-col gap-1">
            <Text as="h2" variant="h3" className="mb-2">
              {t("health.recommendations")}
            </Text>

            {(summary?.recommendations ?? []).map((rec) => (
              <Stack key={rec.id} gap="none">
                <Divider />
                <Stack direction="row" align="center" justify="between" className="py-3 gap-4">
                  <Stack gap="none" className="min-w-0">
                    <Text variant="label" className="truncate">
                      {rec.title}
                    </Text>
                    <Text variant="muted" className="truncate">
                      {rec.description}
                    </Text>
                  </Stack>
                  <Button variant="secondary" size="sm" onClick={() => navigate(rec.target_route)}>
                    {t("health.review")}
                  </Button>
                </Stack>
              </Stack>
            ))}
          </Card>
        </Stack>
      </Grid>
    </Stack>
  );
}
