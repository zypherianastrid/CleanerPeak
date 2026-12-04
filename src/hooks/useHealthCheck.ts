import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { commands, type HealthCheckSummary } from "@/lib/bindings";
import { useAppStore } from "@/stores/appStore";

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function buildWebPreviewSummary(): HealthCheckSummary {
  const twoHoursAgo = Math.floor(Date.now() / 1000) - 7200;
  return {
    score: 87,
    potential_score: 98,
    status: "good",
    issue_count: 4,
    junk_bytes: 4_509_715_660,
    junk_files: 41_208,
    privacy_traces: 318,
    startup_apps: 12,
    ram_usage_percent: 61,
    ram_used_bytes: 9_800_000_000,
    ram_total_bytes: 16_000_000_000,
    scanned_at_unix: twoHoursAgo,
    recommendations: [
      {
        id: "rec-junk",
        kind: "junk",
        title: "Clean 4.2 GB of junk files",
        description: "Temp, cache, logs and Windows Update leftovers",
        target_route: "/junk",
        impact_points: 6,
      },
      {
        id: "rec-privacy",
        kind: "privacy",
        title: "Clear browser traces",
        description: "Chrome, Edge and Firefox cache and history",
        target_route: "/privacy",
        impact_points: 3,
      },
      {
        id: "rec-startup",
        kind: "startup",
        title: "Disable 5 high-impact startup apps",
        description: "Could shorten boot time by about 14 seconds",
        target_route: "/startup",
        impact_points: 2,
      },
    ],
  };
}

export function useHealthCheck() {
  const queryClient = useQueryClient();
  const protectedPaths = useAppStore((s) => s.protectedPaths);

  const query = useQuery({
    queryKey: ["healthCheck"],
    queryFn: async (): Promise<HealthCheckSummary> => {
      if (!isTauriRuntime()) {
        return buildWebPreviewSummary();
      }
      return commands.runHealthCheck(protectedPaths);
    },
  });

  const rescanMutation = useMutation({
    mutationFn: async (): Promise<HealthCheckSummary> => {
      if (!isTauriRuntime()) {
        await new Promise((r) => setTimeout(r, 380));
        return {
          ...buildWebPreviewSummary(),
          scanned_at_unix: Math.floor(Date.now() / 1000),
        };
      }
      return commands.runHealthCheck(protectedPaths);
    },
    onSuccess: (summary) => {
      queryClient.setQueryData(["healthCheck"], summary);
    },
  });

  return {
    summary: query.data,
    isLoading: query.isLoading,
    isScanning: rescanMutation.isPending,
    rescan: () => rescanMutation.mutateAsync(),
  };
}
