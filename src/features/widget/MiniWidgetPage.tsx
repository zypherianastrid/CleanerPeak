import { Activity, ExternalLink, Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { Badge, Box, Button, Card, ProgressBar, Stack, Text, toast } from "@/components/ui";
import { useMonitor } from "@/hooks/useMonitor";
import { formatBytes } from "@/lib/format";

export function MiniWidgetPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { snapshot, freeUpRam, isBusy } = useMonitor();

  const cpu = Math.round(snapshot.cpu_percent ?? 0);
  const ram = Math.round(snapshot.ram_percent ?? 0);

  return (
    <Box className="flex h-full w-full items-center justify-center bg-[var(--cp-bg-canvas)] p-3">
      <Card className="w-full max-w-[300px] p-4 shadow-lg">
        <Stack gap="sm">
          <Stack direction="row" align="center" justify="between">
            <Stack direction="row" align="center" gap="xs">
              <Activity className="h-4 w-4 text-[var(--cp-accent)]" aria-hidden="true" />
              <Text variant="label" className="font-semibold">
                {t("widget.title")}
              </Text>
            </Stack>
            <Badge variant="accent">{cpu}% CPU</Badge>
          </Stack>

          <Stack gap="xs">
            <Stack direction="row" align="center" justify="between">
              <Text variant="muted">{t("monitor.ram")}</Text>
              <Text variant="label" className="tabular-nums">
                {ram}%
              </Text>
            </Stack>
            <ProgressBar value={ram} aria-label={t("monitor.ram")} />
          </Stack>

          <Stack direction="row" align="center" justify="between" className="pt-1">
            <Button
              size="xs"
              loading={isBusy}
              onClick={async () => {
                const res = await freeUpRam();
                toast.success(`${formatBytes(res.freed_bytes)} trimmed`);
              }}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {t("widget.freeRam")}
            </Button>
            <Button size="xs" variant="secondary" onClick={() => navigate("/")}>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              {t("widget.openApp")}
            </Button>
          </Stack>
        </Stack>
      </Card>
    </Box>
  );
}
