import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Card, EmptyState, Stack, Text } from "@/components/ui";

export interface FeaturePlaceholderProps {
  title: string;
  description: string;
  icon: ReactNode;
  phaseLabel: string;
}

export function FeaturePlaceholder({
  title,
  description,
  icon,
  phaseLabel,
}: FeaturePlaceholderProps) {
  const { t } = useTranslation();

  return (
    <Stack gap="lg" className="flex-1">
      <Stack direction="row" align="center" justify="between">
        <Stack gap="xs">
          <Text as="h1" variant="h1">
            {title}
          </Text>
          <Text variant="muted">{description}</Text>
        </Stack>
        <Badge variant="accent">{phaseLabel}</Badge>
      </Stack>

      <Card className="flex flex-1 items-center justify-center">
        <EmptyState
          icon={icon}
          title={title}
          description={`${description} (${t("placeholders.readyInPhase")})`}
          className="border-0 bg-transparent"
        />
      </Card>
    </Stack>
  );
}
