import { Card } from "./Card";
import { ProgressBar } from "./ProgressBar";
import { Stack } from "./Stack";
import { Text } from "./Text";

export interface OperationProgressBannerProps {
  visible: boolean;
  title: string;
  detailPath?: string;
  statsText?: string;
  percent?: number | null;
}

export function OperationProgressBanner({
  visible,
  title,
  detailPath,
  statsText,
  percent,
}: OperationProgressBannerProps) {
  if (!visible) return null;

  const isDeterminate = typeof percent === "number" && percent > 0;

  return (
    <Card className="border-[var(--cp-accent)]/35 bg-[var(--cp-surface-2)] p-4">
      <Stack gap="sm">
        <Stack direction="row" align="center" justify="between" className="gap-4 flex-wrap">
          <Stack direction="row" align="center" gap="sm" className="min-w-0">
            <span
              className="h-2 w-2 shrink-0 rounded-full bg-[var(--cp-accent)]"
              aria-hidden="true"
            />
            <Text variant="label" className="truncate">
              {title}
            </Text>
          </Stack>
          {statsText && (
            <Text variant="muted" className="tabular-nums text-xs shrink-0">
              {statsText}
            </Text>
          )}
        </Stack>

        <ProgressBar
          value={isDeterminate ? percent : 0}
          indeterminate={!isDeterminate}
          aria-label={title}
        />

        {detailPath && (
          <Text variant="mono" className="truncate text-xs text-[var(--cp-text-muted)]">
            {detailPath}
          </Text>
        )}
      </Stack>
    </Card>
  );
}
