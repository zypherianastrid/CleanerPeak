import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Activity,
  Bell,
  FolderSearch,
  Monitor,
  Moon,
  MoreHorizontal,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
} from "lucide-react";
import {
  AnimatedCounter,
  Badge,
  Box,
  Button,
  Card,
  Checkbox,
  CircularProgress,
  DataTable,
  Divider,
  Drawer,
  Dropdown,
  EmptyState,
  Grid,
  IconButton,
  Logo,
  Modal,
  ProgressBar,
  Select,
  Skeleton,
  Slider,
  Stack,
  Switch,
  TabPanel,
  Tabs,
  Text,
  TextArea,
  TextField,
  Tooltip,
  toast,
} from "@/components/ui";
import { useAppStore, type ThemeMode } from "@/stores/appStore";

interface SampleProcess {
  id: string;
  name: string;
  cpu: number;
  memoryMb: number;
  status: "Running" | "Idle" | "Suspended";
}

const SAMPLE_PROCESSES: SampleProcess[] = [
  { id: "1", name: "chrome.exe", cpu: 8.2, memoryMb: 1420, status: "Running" },
  { id: "2", name: "Code.exe", cpu: 4.1, memoryMb: 820, status: "Running" },
  { id: "3", name: "Discord.exe", cpu: 2.3, memoryMb: 410, status: "Idle" },
  { id: "4", name: "steam.exe", cpu: 1.1, memoryMb: 260, status: "Idle" },
  { id: "5", name: "Teams.exe", cpu: 0.4, memoryMb: 310, status: "Suspended" },
];

export function ShowcasePage() {
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const reduceMotion = useAppStore((s) => s.reduceMotion);
  const setReduceMotion = useAppStore((s) => s.setReduceMotion);

  const [healthScore, setHealthScore] = useState(87);
  const [searchQuery, setSearchQuery] = useState("");
  const [notes, setNotes] = useState("");
  const [language, setLanguage] = useState("en");
  const [quarantineDays, setQuarantineDays] = useState([7]);
  const [autoClean, setAutoClean] = useState(true);
  const [checkTemp, setCheckTemp] = useState<boolean | "indeterminate">(true);
  const [checkRecycle, setCheckRecycle] = useState<boolean | "indeterminate">(false);
  const [activeTab, setActiveTab] = useState("overview");
  const [modalOpen, setModalOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [showEmpty, setShowEmpty] = useState(false);

  const columns = useMemo<ColumnDef<SampleProcess, unknown>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Process",
        cell: ({ row }) => (
          <Text variant="label" className="font-medium">
            {row.original.name}
          </Text>
        ),
      },
      {
        accessorKey: "cpu",
        header: "CPU",
        cell: ({ row }) => <Text variant="muted">{row.original.cpu.toFixed(1)}%</Text>,
      },
      {
        accessorKey: "memoryMb",
        header: "Memory",
        cell: ({ row }) => (
          <Text variant="muted">
            {row.original.memoryMb >= 1000
              ? `${(row.original.memoryMb / 1024).toFixed(1)} GB`
              : `${row.original.memoryMb} MB`}
          </Text>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => {
          const status = row.original.status;
          const variant =
            status === "Running" ? "accent" : status === "Idle" ? "neutral" : "warning";
          return <Badge variant={variant}>{status}</Badge>;
        },
      },
    ],
    [],
  );

  const filteredProcesses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return SAMPLE_PROCESSES;
    return SAMPLE_PROCESSES.filter((item) => item.name.toLowerCase().includes(q));
  }, [searchQuery]);

  return (
    <>
      <Stack gap="lg">
        {/* Header & Theme Controls */}
        <Stack direction="row" align="center" justify="between" className="flex-wrap gap-4">
          <Stack direction="row" align="center" gap="md">
            <Logo size={36} />
            <Divider orientation="vertical" className="h-7" />
            <Stack gap="none">
              <Text as="h1" variant="h1">
                Design System Showcase
              </Text>
              <Text variant="muted">
                CleanerPeak tokens, Radix headless primitives, and Framer Motion presets
              </Text>
            </Stack>
          </Stack>

          <Stack direction="row" align="center" gap="md">
            <Tabs
              value={theme}
              onValueChange={(val) => setTheme(val as ThemeMode)}
              variant="segmented"
              items={[
                { value: "dark", label: "Dark", icon: <Moon className="h-3.5 w-3.5" /> },
                { value: "light", label: "Light", icon: <Sun className="h-3.5 w-3.5" /> },
                { value: "system", label: "System", icon: <Monitor className="h-3.5 w-3.5" /> },
              ]}
            />
            <Switch
              checked={reduceMotion}
              onCheckedChange={setReduceMotion}
              aria-label="Reduce motion"
            />
            <Text variant="caption">Reduce motion</Text>
          </Stack>
        </Stack>

        {/* Top Overview Grid matching Main.dc.html */}
        <Grid cols={2} gap="lg" className="lg:grid-cols-[340px_1fr]">
          <Card animateEntry className="flex flex-col items-center justify-center gap-4 py-7">
            <CircularProgress value={healthScore} label="Health score" />
            <Badge variant={healthScore >= 90 ? "success" : "accent"}>
              {healthScore >= 90 ? "Excellent" : "Good"}
            </Badge>
            <Text variant="muted" className="text-center">
              4 issues can be fixed to reach 98
            </Text>
            <Stack direction="row" gap="sm">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setHealthScore((s) => (s === 87 ? 98 : 87))}
              >
                Toggle Score (87 / 98)
              </Button>
            </Stack>
          </Card>

          <Stack gap="md">
            <Grid cols={4} gap="md">
              <Card animateEntry>
                <Text variant="caption">Junk files</Text>
                <Text as="div" variant="stat" className="mt-1.5 mb-2.5">
                  <AnimatedCounter value={4.2} decimals={1} suffix=" GB" />
                </Text>
                <ProgressBar value={62} aria-label="Junk files ratio" />
              </Card>
              <Card animateEntry>
                <Text variant="caption">Privacy traces</Text>
                <Text as="div" variant="stat" className="mt-1.5 mb-2.5">
                  <AnimatedCounter value={318} />
                </Text>
                <ProgressBar value={35} aria-label="Privacy traces ratio" />
              </Card>
              <Card animateEntry>
                <Text variant="caption">Startup apps</Text>
                <Text as="div" variant="stat" className="mt-1.5 mb-2.5">
                  <AnimatedCounter value={12} />
                </Text>
                <ProgressBar value={48} tone="warning" aria-label="Startup apps ratio" />
              </Card>
              <Card animateEntry>
                <Text variant="caption">RAM usage</Text>
                <Text as="div" variant="stat" className="mt-1.5 mb-2.5">
                  <AnimatedCounter value={61} suffix="%" />
                </Text>
                <ProgressBar value={61} aria-label="RAM usage" />
              </Card>
            </Grid>

            <Card animateEntry className="flex-1">
              <Stack gap="sm">
                <Stack direction="row" align="center" justify="between">
                  <Text as="h2" variant="h3">
                    Actions, Overlays & Feedback
                  </Text>
                  <Badge variant="neutral">Interactive</Badge>
                </Stack>
                <Divider />
                <Stack direction="row" align="center" gap="sm" className="flex-wrap pt-1">
                  <Button
                    leftIcon={<Sparkles className="h-4 w-4" />}
                    onClick={() =>
                      toast.success("Scan complete", {
                        description: "Found 4.2 GB of reclaimable temporary files.",
                      })
                    }
                  >
                    Trigger Toast
                  </Button>
                  <Button variant="secondary" onClick={() => setModalOpen(true)}>
                    Open Modal
                  </Button>
                  <Button variant="secondary" onClick={() => setDrawerOpen(true)}>
                    Open Drawer
                  </Button>
                  <Button variant="ghost" onClick={() => setShowEmpty((v) => !v)}>
                    {showEmpty ? "Show Table" : "Preview EmptyState"}
                  </Button>
                  <Button variant="danger" size="sm" leftIcon={<Trash2 className="h-3.5 w-3.5" />}>
                    Shred
                  </Button>
                  <Tooltip content="Quick scan settings">
                    <IconButton aria-label="Open scan preferences" variant="secondary">
                      <SlidersHorizontal className="h-4 w-4" />
                    </IconButton>
                  </Tooltip>
                  <Dropdown
                    trigger={
                      <IconButton aria-label="More actions" variant="ghost">
                        <MoreHorizontal className="h-4 w-4" />
                      </IconButton>
                    }
                    items={[
                      {
                        id: "scan",
                        label: "Run Health Check",
                        icon: <Activity className="h-4 w-4" />,
                        shortcut: "Ctrl+R",
                        onSelect: () => toast.info("Health Check started"),
                      },
                      {
                        id: "notify",
                        label: "Test Notification",
                        icon: <Bell className="h-4 w-4" />,
                        onSelect: () => toast("Notification scheduled"),
                      },
                      "separator",
                      {
                        id: "purge",
                        label: "Clear Quarantine",
                        icon: <Trash2 className="h-4 w-4" />,
                        danger: true,
                        onSelect: () => toast.error("Quarantine requires confirmation"),
                      },
                    ]}
                  />
                </Stack>
                <Stack gap="xs" className="pt-2">
                  <Text variant="caption">Indeterminate background task</Text>
                  <ProgressBar indeterminate aria-label="Background scanning" />
                </Stack>
              </Stack>
            </Card>
          </Stack>
        </Grid>

        {/* Form Controls & Settings Primitives */}
        <Grid cols={2} gap="lg">
          <Card animateEntry>
            <Stack gap="md">
              <Text as="h2" variant="h3">
                Form Inputs & Selection
              </Text>
              <TextField
                label="Filter processes"
                placeholder="Type process name (e.g. chrome)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onClear={() => setSearchQuery("")}
                leftIcon={<Search className="h-4 w-4" />}
                hint="Filters the DataTable below in real time"
              />
              <TextField
                label="Protected path validation"
                value="C:\Windows\System32"
                readOnly
                error="System-critical directories cannot be cleaned"
              />
              <TextArea
                label="Exclusion notes"
                placeholder="Optional note for custom path exclusions..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
              />
              <Stack direction="row" align="end" justify="between" className="flex-wrap gap-4">
                <Select
                  label="Language"
                  value={language}
                  onValueChange={setLanguage}
                  options={[
                    { value: "en", label: "English" },
                    { value: "id", label: "Bahasa Indonesia" },
                  ]}
                />
                <Box className="flex-1 min-w-[180px]">
                  <Slider
                    label="Quarantine retention"
                    value={quarantineDays}
                    onValueChange={setQuarantineDays}
                    min={1}
                    max={30}
                    valueText={`${quarantineDays[0] ?? 7} days`}
                  />
                </Box>
              </Stack>
            </Stack>
          </Card>

          <Card animateEntry>
            <Stack gap="md">
              <Text as="h2" variant="h3">
                Toggles, Checkboxes & Badges
              </Text>
              <Switch
                label="Auto-clean schedule"
                description="Every Sunday, 09:00"
                checked={autoClean}
                onCheckedChange={setAutoClean}
              />
              <Divider />
              <Checkbox
                label="Windows temp files"
                description="1.9 GB safely removable"
                checked={checkTemp}
                onCheckedChange={setCheckTemp}
              />
              <Checkbox
                label="Recycle Bin"
                description="180 MB across all drives"
                checked={checkRecycle}
                onCheckedChange={setCheckRecycle}
              />
              <Divider />
              <Stack direction="row" gap="sm" className="flex-wrap">
                <Badge variant="accent">Good</Badge>
                <Badge variant="warning">Medium impact</Badge>
                <Badge variant="danger">High impact</Badge>
                <Badge variant="neutral">Idle</Badge>
                <Badge variant="surface">github.com</Badge>
              </Stack>
              <Divider />
              <Stack gap="xs">
                <Text variant="caption">Skeleton loading state</Text>
                <Stack direction="row" align="center" gap="sm">
                  <Skeleton shape="circle" />
                  <Stack gap="xs" className="flex-1">
                    <Skeleton className="w-2/3" />
                    <Skeleton className="w-1/2" />
                  </Stack>
                </Stack>
              </Stack>
            </Stack>
          </Card>
        </Grid>

        {/* Tabs + DataTable + EmptyState */}
        <Card animateEntry>
          <Tabs
            value={activeTab}
            onValueChange={setActiveTab}
            variant="underline"
            items={[
              {
                value: "overview",
                label: "Active Processes",
                icon: <Activity className="h-4 w-4" />,
              },
              {
                value: "security",
                label: "Safety Guarantees",
                icon: <Shield className="h-4 w-4" />,
              },
            ]}
          >
            <TabPanel value="overview">
              {showEmpty || filteredProcesses.length === 0 ? (
                <EmptyState
                  icon={<FolderSearch className="h-6 w-6" />}
                  title="No matching processes"
                  description="Try clearing your search filter or toggle back to inspect live sample rows."
                  action={
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setShowEmpty(false);
                        setSearchQuery("");
                      }}
                    >
                      Reset view
                    </Button>
                  }
                />
              ) : (
                <DataTable
                  data={filteredProcesses}
                  columns={columns}
                  caption="Sample process metrics"
                  onRowClick={(row) =>
                    toast.info(`${row.name}`, {
                      description: `CPU ${row.cpu}% · ${row.memoryMb} MB · ${row.status}`,
                    })
                  }
                />
              )}
            </TabPanel>
            <TabPanel value="security">
              <Stack gap="sm" className="py-2">
                <Text variant="label">Quarantine & Protected Paths</Text>
                <Text variant="muted">
                  Deleted items stay recoverable for {quarantineDays[0] ?? 7} days, and
                  system-critical paths are locked at the Rust core layer.
                </Text>
              </Stack>
            </TabPanel>
          </Tabs>
        </Card>
      </Stack>

      <Modal
        open={modalOpen}
        onOpenChange={setModalOpen}
        title="Confirm Junk Cleanup"
        description="4.2 GB of temporary files will be moved to Quarantine for 7 days."
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                setModalOpen(false);
                toast.success("Moved 4.2 GB to Quarantine");
              }}
            >
              Confirm clean
            </Button>
          </>
        }
      >
        <Text variant="muted">
          You can restore quarantined files anytime before the retention window expires.
        </Text>
      </Modal>

      <Drawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        title="Scan Preview Details"
        description="Inspect matched paths before executing cleanup."
        footer={
          <Button variant="secondary" onClick={() => setDrawerOpen(false)}>
            Close
          </Button>
        }
      >
        <Stack gap="sm">
          <Text variant="mono">AppData\Local\Temp\tmp8a2f.tmp</Text>
          <Text variant="mono">AppData\Local\Temp\install.log</Text>
          <Text variant="mono">Windows\Temp\cab_4412.tmp</Text>
          <Text variant="mono">SoftwareDistribution\Download\update.cab</Text>
        </Stack>
      </Drawer>
    </>
  );
}
