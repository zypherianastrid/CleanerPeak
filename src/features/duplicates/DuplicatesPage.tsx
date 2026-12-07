import { useState } from "react";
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
  Skeleton,
  Stack,
  Text,
  toast,
} from "@/components/ui";
import { useDuplicateFinder } from "@/hooks/useDuplicateFinder";
import { formatBytes } from "@/lib/format";
import { CopyCheck } from "lucide-react";

export function DuplicatesPage() {
  const { t } = useTranslation();

  const {
    scan,
    groups,
    selectedPaths,
    selectedBytes,
    stage,
    isLoading,
    isScanning,
    isCleaning,
    scanProgress,
    cleanProgress,
    toggleCopy,
    autoSelect,
    rescan,
    quarantineSelected,
  } = useDuplicateFinder();

  const [confirmOpen, setConfirmOpen] = useState(false);

  const handleConfirmQuarantine = async () => {
    setConfirmOpen(false);
    const count = await quarantineSelected();
    toast.success(`Moved ${count} duplicate(s) to quarantine`);
  };

  const stageDone = (idx: number): boolean => {
    if (stage === "completed") return true;
    if (stage === "full_hash") return idx < 2;
    if (stage === "partial_hash") return idx < 1;
    return false;
  };

  return (
    <Stack gap="lg" className="flex-1 min-h-0">
      {/* Header matching Duplicates.dc.html */}
      <Stack direction="row" align="center" justify="between" className="gap-4 flex-wrap">
        <Stack gap="xs">
          <Text as="h1" variant="h1">
            {t("duplicates.title")}
          </Text>
          <Text variant="muted">
            {t("duplicates.subtitle", {
              count: (scan?.total_duplicate_files ?? 0).toLocaleString(),
              size: formatBytes(scan?.reclaimable_bytes),
            })}
          </Text>
        </Stack>

        <Stack direction="row" align="center" gap="sm">
          <Button variant="ghost" onClick={() => rescan()} loading={isScanning}>
            {t("duplicates.rescanFolder")}
          </Button>
          <Button variant="secondary" onClick={autoSelect}>
            {t("duplicates.autoSelect")}
          </Button>
          <Button
            onClick={() => setConfirmOpen(true)}
            loading={isCleaning}
            disabled={selectedPaths.length === 0}
          >
            {t("duplicates.moveToQuarantine")}
          </Button>
        </Stack>
      </Stack>

      <OperationProgressBanner
        visible={isScanning || isCleaning}
        title={
          isCleaning
            ? t("duplicates.moveToQuarantine")
            : `${t("duplicates.title")} · ${stage.replace("_", " ")}`
        }
        detailPath={
          isCleaning
            ? cleanProgress?.current_path
            : scanProgress
              ? `Candidates: ${scanProgress.candidates.toLocaleString()} · Groups: ${scanProgress.groups_found.toLocaleString()}`
              : undefined
        }
        statsText={
          isCleaning && cleanProgress
            ? `${(cleanProgress.processed_files ?? 0).toLocaleString()} / ${(cleanProgress.total_files ?? 0).toLocaleString()} · ${formatBytes(cleanProgress.reclaimed_bytes)}`
            : undefined
        }
        percent={isCleaning ? cleanProgress?.progress_percent : undefined}
      />

      {/* Main 2-column grid matching Duplicates.dc.html */}
      <Grid cols={2} gap="lg" className="lg:grid-cols-[1fr_320px] flex-1 min-h-0">
        <Card animateEntry className="flex flex-col px-5 py-2 overflow-hidden">
          {isLoading ? (
            <Stack gap="md" className="py-4">
              <Skeleton className="h-12" />
              <Skeleton className="h-12" />
              <Skeleton className="h-12" />
            </Stack>
          ) : groups.length === 0 ? (
            <EmptyState
              icon={<CopyCheck className="h-6 w-6" />}
              title={t("duplicates.title")}
              description="No duplicate files remaining."
              className="flex-1 border-0 bg-transparent"
            />
          ) : (
            groups.map((group, idx) => (
              <Stack key={group.hash} gap="none">
                {idx > 0 && <Divider />}
                <Stack gap="xs" className="py-3.5">
                  <Stack direction="row" align="center" justify="between">
                    <Text variant="label">{group.file_name}</Text>
                    <Text variant="muted" className="text-[13px]">
                      {t("duplicates.copiesEach", {
                        count: group.copies.length,
                        size: formatBytes(group.size_bytes),
                      })}
                    </Text>
                  </Stack>

                  {group.copies.map((copy) => {
                    const isChecked = selectedPaths.includes(copy.path);
                    return (
                      <Stack
                        key={`${group.hash}-${copy.path}`}
                        direction="row"
                        align="center"
                        gap="sm"
                        className="mt-1.5"
                      >
                        <Checkbox
                          checked={isChecked}
                          onCheckedChange={() => toggleCopy(copy.path)}
                          aria-label={copy.path}
                        />
                        <Text variant="mono" className="flex-1 truncate">
                          {copy.path}
                        </Text>
                        {copy.keep_recommended && (
                          <Badge variant="accent">{t("duplicates.keep")}</Badge>
                        )}
                      </Stack>
                    );
                  })}
                </Stack>
              </Stack>
            ))
          )}
        </Card>

        <Stack gap="md">
          <Card animateEntry>
            <Text as="h2" variant="h3" className="mb-1.5">
              {t("duplicates.scanStages")}
            </Text>
            <Stack gap="xs">
              {[
                t("duplicates.stageSize"),
                t("duplicates.stagePartial"),
                t("duplicates.stageFull"),
              ].map((label, idx) => (
                <Stack key={label} direction="row" align="center" gap="sm" className="py-2">
                  <Badge variant={stageDone(idx) ? "accent" : "warning"}>
                    {stageDone(idx) ? t("duplicates.done") : t("duplicates.running")}
                  </Badge>
                  <Text variant="body">{label}</Text>
                </Stack>
              ))}
            </Stack>
          </Card>

          <Card animateEntry>
            <Text variant="caption">{t("duplicates.reclaimable")}</Text>
            <Text as="div" variant="statLg" className="my-1.5 text-[var(--cp-accent)]">
              {selectedBytes > 0 ? (
                formatBytes(selectedBytes)
              ) : (
                <AnimatedCounter value={0} suffix=" B" />
              )}
            </Text>
            <Text variant="muted">{t("duplicates.reclaimableHint")}</Text>
          </Card>
        </Stack>
      </Grid>

      <Modal
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t("duplicates.moveToQuarantine")}
        description={`${selectedPaths.length} duplicate file(s) (${formatBytes(selectedBytes)}) will be moved to Quarantine for 7 days.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)}>
              {t("junk.cancelBtn")}
            </Button>
            <Button onClick={handleConfirmQuarantine}>{t("duplicates.moveToQuarantine")}</Button>
          </>
        }
      >
        <Text variant="muted">{t("duplicates.reclaimableHint")}</Text>
      </Modal>
    </Stack>
  );
}
