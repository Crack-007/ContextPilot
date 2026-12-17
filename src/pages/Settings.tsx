import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  ClipboardCheck,
  Cloud,
  Code2,
  Compass,
  Copy,
  Database,
  ExternalLink,
  FileText,
  GitBranch,
  Info,
  KeyRound,
  Loader2,
  LockKeyhole,
  Network,
  Plug,
  RefreshCw,
  Server,
  Settings2,
  ShieldCheck,
  Sparkles,
  Terminal,
  UserRound,
  Wifi,
  XCircle,
} from "lucide-react";
import { useApp } from "@/store/AppStore";
import { Badge, Button, Card, SectionHeading, Segmented, Select, Tabs, Toggle } from "@/components/ui";
import { DemoDataNote, PageHeader } from "@/components/shared";
import { useUi } from "@/store/UiStore";
import { SourcePill } from "@/components/LiveStatus";
import { fetchIntegrationHealth, liveSimulationEnabled, setLiveSimulation } from "@/lib/liveClient";
import type { IntegrationHealth } from "@/lib/liveTypes";
import { formatDateTime } from "@/lib/format";
import { workspaceMetrics } from "@/lib/selectors";
import {
  loadForgeContext,
  runLocalDiagnostics,
  type DiagnosticCheck,
} from "@/lib/platform";
import { cn } from "@/utils/cn";

type SettingsTab = "connections" | "scopes" | "preferences" | "setup";

const scopes = [
  { scope: "read:jira-work", product: "Jira", purpose: "Read projects, issues, statuses and links" },
  { scope: "write:jira-work", product: "Jira", purpose: "Confirmed issue comments or field updates only" },
  { scope: "read:jira-user", product: "Jira", purpose: "Resolve assignees, reporters and ownership" },
  { scope: "read:confluence-content.all", product: "Confluence", purpose: "Retrieve pages and space content the user can read" },
  { scope: "read:confluence-space.summary", product: "Confluence", purpose: "Resolve connected spaces and page context" },
  { scope: "read:page:confluence", product: "Confluence", purpose: "Granular page retrieval for graph normalization" },
  { scope: "read:space:confluence", product: "Confluence", purpose: "Granular space metadata for knowledge context" },
  { scope: "read:graph:issue:jira", product: "Teamwork Graph", purpose: "Traverse Jira work-item relationships" },
  { scope: "read:graph:issue-comment:jira", product: "Teamwork Graph", purpose: "Retrieve connected work-item comments" },
  { scope: "read:graph:issue-status:jira", product: "Teamwork Graph", purpose: "Read normalized work-item status nodes" },
  { scope: "read:graph:page:confluence", product: "Teamwork Graph", purpose: "Traverse connected Confluence pages" },
  { scope: "read:graph:space:confluence", product: "Teamwork Graph", purpose: "Resolve connected Confluence spaces" },
  { scope: "read:graph:user:atlassian", product: "Teamwork Graph", purpose: "Resolve people and ownership relationships" },
  { scope: "read:graph:team:atlassian", product: "Teamwork Graph", purpose: "Resolve Atlassian teams and membership" },
  { scope: "read:graph:goal:atlassian", product: "Teamwork Graph", purpose: "Connect goals to work and projects" },
  { scope: "storage:app", product: "Forge", purpose: "Persist preferences and derived investigation data" },
];

const setupCommands = `# 1. Install and authenticate the Forge CLI
npm install -g @forge/cli
forge login

# 2. From the ContextPilot project root
npm install
forge create --template blank
# Copy the generated app.id into manifest.yml

# 3. Build the Custom UI bundle and deploy
npm run build
forge deploy -e development

# 4. Install on Jira and Confluence (site admin)
forge install -e development --site your-site.atlassian.net --product jira
forge install -e development --site your-site.atlassian.net --product confluence

# 5. Verify permissions and logs
forge lint
forge logs -e development`;

function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const { pushToast } = useApp();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      pushToast({ title: "Copied to clipboard", tone: "success" });
    } catch {
      pushToast({ title: "Clipboard unavailable", description: "Select and copy manually.", tone: "warning" });
    }
  };
  return (
    <Button size="xs" variant="ghost" leadingIcon={<Copy className="size-3" />} onClick={copy}>
      {label}
    </Button>
  );
}

export default function Settings() {
  const { workspace, mode, setMode, currentUser, navigate, preferences, setPreference, pushToast, investigations, live, reloadLive } = useApp();
  const { prefs: uiPrefs, setPref: setUiPref, setWelcomeOpen, startTour } = useUi();
  const [liveChecks, setLiveChecks] = useState<IntegrationHealth | null>(null);
  const [liveChecksBusy, setLiveChecksBusy] = useState(false);
  const [liveChecksError, setLiveChecksError] = useState<string | null>(null);
  const runLiveChecks = async () => {
    setLiveChecksBusy(true);
    setLiveChecksError(null);
    try {
      setLiveChecks(await fetchIntegrationHealth());
    } catch (error) {
      setLiveChecksError(error instanceof Error ? error.message : String(error));
    } finally {
      setLiveChecksBusy(false);
    }
  };
  const [tab, setTab] = useState<SettingsTab>("connections");
  useEffect(() => {
    if (tab === "setup" && !workspace.demo && !liveChecks && !liveChecksBusy) void runLiveChecks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);
  const [checks, setChecks] = useState<DiagnosticCheck[] | null>(null);
  const [runningDiagnostics, setRunningDiagnostics] = useState(false);
  const [bridgeCheck, setBridgeCheck] = useState<{ forge: boolean; reason?: string; accountId?: string } | null>(null);
  const [checkingBridge, setCheckingBridge] = useState(false);
  const [dataSourceFilter, setDataSourceFilter] = useState("all");
  const metrics = useMemo(() => workspaceMetrics(workspace), [workspace]);

  const runDiagnostics = async () => {
    setRunningDiagnostics(true);
    const results = await runLocalDiagnostics();
    setChecks(results);
    setRunningDiagnostics(false);
    pushToast({
      title: "Diagnostics complete",
      description: `${results.filter((c) => c.status === "pass").length} passed · ${results.filter((c) => c.status !== "pass").length} need attention.`,
      tone: "default",
    });
  };

  const checkBridge = async () => {
    setCheckingBridge(true);
    const result = await loadForgeContext();
    setBridgeCheck(result);
    setCheckingBridge(false);
    pushToast({
      title: result.forge ? "Forge bridge detected" : "Forge bridge unavailable",
      description: result.reason,
      tone: result.forge ? "success" : "warning",
    });
  };

  useEffect(() => {
    if (tab === "setup" && !checks && !runningDiagnostics) {
      void runDiagnostics();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const integrationConnected = (key: "jira" | "confluence" | "teamworkGraph"): boolean => Boolean(live.sources && live.sources[key] === "ok");
  const sourceState = (key: "jira" | "confluence" | "teamworkGraph", fallback: string): string => {
    if (workspace.demo || !live.sources) return live.status === "error" ? "Unavailable" : fallback;
    const state = live.sources[key];
    if (state === "ok") return "Connected";
    if (state === "empty") return key === "teamworkGraph" ? "No data returned" : "Nothing visible";
    return key === "confluence" ? "Not installed on Confluence" : key === "teamworkGraph" ? "Not available" : "Unavailable";
  };
  const lastRetrieval = live.retrievedAt ? `Retrieved ${formatDateTime(new Date(live.retrievedAt).getTime())}` : "No retrieval yet";
  const integrations = [
    {
      id: "jira",
      name: "Jira Cloud",
      icon: GitBranch,
      connected: integrationConnected("jira"),
      state: sourceState("jira", "Not configured"),
      detail: "Jira work items, statuses, people and dependencies. Requires a Forge install on the site.",
      last: lastRetrieval,
      mode: "Jira REST API · as user",
      scopes: ["read:jira-work", "write:jira-work", "read:jira-user"],
    },
    {
      id: "confluence",
      name: "Confluence Cloud",
      icon: FileText,
      connected: integrationConnected("confluence"),
      state: sourceState("confluence", "Not configured"),
      detail: "Connected pages, decisions and implementation knowledge. Space permissions are enforced by Atlassian.",
      last: lastRetrieval,
      mode: "Confluence REST API · as user",
      scopes: ["read:confluence-content.all", "read:page:confluence", "read:space:confluence"],
    },
    {
      id: "twg",
      name: "Teamwork Graph",
      icon: Network,
      connected: integrationConnected("teamworkGraph"),
      state: sourceState("teamworkGraph", "Allow-listing required"),
      detail: "Curated/persisted graph queries over Jira, Confluence, teams, goals and people. Preview API; app allow-listing is required.",
      last: "No traversal yet",
      mode: "GraphQL · as user",
      scopes: ["read:graph:issue:jira", "read:graph:page:confluence", "read:graph:user:atlassian", "read:graph:team:atlassian"],
    },
    {
      id: "rovo",
      name: "Rovo Agent",
      icon: Sparkles,
      connected: false,
      state: "Scaffolded",
      detail: "ContextPilot Intelligence Agent is declared in the manifest. Publishing requires a deployed Forge app and Rovo administration.",
      last: "Not published",
      mode: "rovo:agent · Forge",
      scopes: ["rovo:agent module", "4 Forge actions"],
    },
  ];

  const dataSources = [
    { id: "jira", name: "Jira projects & issues", source: "Demo workspace", count: workspace.issues.length, verified: "Sample", action: () => navigate("projects") },
    { id: "confluence", name: "Confluence pages", source: "Demo workspace", count: workspace.docs.length, verified: "Sample", action: () => navigate("projects") },
    { id: "graph", name: "Graph relationships", source: "Normalized demo records", count: workspace.dependencies.length + workspace.decisions.length + workspace.goals.length, verified: "Sample", action: () => navigate("graph") },
    { id: "people", name: "People & teams", source: "Demo directory", count: workspace.people.length + workspace.teams.length, verified: "Sample", action: () => navigate("graph") },
    { id: "risks", name: "Derived risks", source: "Heuristic from demo evidence", count: workspace.risks.length, verified: "Derived", action: () => navigate("risks") },
    { id: "investigations", name: "Investigation reports", source: "Generated locally", count: investigations.length, verified: "Demo", action: () => navigate("investigations") },
  ];

  const filteredDataSources = dataSources.filter((source) => dataSourceFilter === "all" || source.id === dataSourceFilter);

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow={<>Platform <span className="text-line-strong">/</span> <span className="text-muted">Settings</span></>}
        title="Workspace & integrations"
        description="Connection health, declared permissions, data sources and deployment steps. Credentials never enter the browser."
        meta={
          <>
            <DemoDataNote>Demo configuration · no live Atlassian connection</DemoDataNote>
            <span className="flex items-center gap-1"><ShieldCheck className="size-3 text-green" /> {scopes.length} scopes declared</span>
            <span className="flex items-center gap-1"><Database className="size-3 text-faint" /> Forge storage boundary</span>
          </>
        }
        actions={
          <>
            <Button size="sm" variant="secondary" loading={checkingBridge} leadingIcon={!checkingBridge ? <Wifi className="size-3.5" /> : undefined} onClick={checkBridge}>
              Check Forge bridge
            </Button>
            <Button size="sm" variant="primary" loading={runningDiagnostics} leadingIcon={!runningDiagnostics ? <ClipboardCheck className="size-3.5" /> : undefined} onClick={runDiagnostics}>
              Run diagnostics
            </Button>
          </>
        }
      />

      <div className="mb-3 border-b border-line">
        <Tabs
          tabs={[
            { id: "connections", label: "Connections" },
            { id: "scopes", label: "Scopes & permissions", count: scopes.length },
            { id: "preferences", label: "Preferences" },
            { id: "setup", label: "Setup & diagnostics" },
          ]}
          value={tab}
          onChange={(next) => setTab(next as SettingsTab)}
          className="pb-1.5"
        />
      </div>

      {tab === "connections" && (
        <div className="grid gap-3 xl:grid-cols-12">
          <Card className="xl:col-span-8">
            <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
              <SectionHeading title="Workspace connection" description="The active source of context. Demo and live data remain isolated." icon={Cloud} />
              <Badge tone={mode === "demo" ? "amber" : "neutral"}>{mode === "demo" ? "Demo workspace" : "Live unavailable"}</Badge>
            </div>
            <div className="px-4 py-4">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div className="flex items-center gap-3">
                  <span className="flex size-10 items-center justify-center rounded-xl border border-line-strong bg-gradient-to-br from-[#222f4b] to-[#131c2d] text-[13px] font-semibold text-ink-soft">N</span>
                  <div>
                    <p className="text-[13px] font-semibold text-ink">{workspace.name}</p>
                    <p className="mono text-[9.5px] text-faint">{workspace.site}</p>
                    <div className="mt-1 flex items-center gap-1.5"><Badge tone="neutral">{workspace.plan}</Badge><Badge tone="amber">Fictional workspace</Badge></div>
                  </div>
                </div>
                <div className="flex rounded-lg border border-line bg-base-raised/60 p-0.5">
                  {(["demo", "live"] as const).map((option) => (
                    <button
                      key={option}
                      type="button"
                      aria-pressed={mode === option}
                      onClick={() => setMode(option)}
                      className={cn("rounded-md px-3 py-1.5 text-[10.5px] font-medium capitalize", mode === option ? "bg-surface-3 text-ink" : "text-faint hover:text-ink-soft")}
                    >
                      {option} mode
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-4 grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3">
                {[
                  { label: "Current identity", value: currentUser.name, icon: UserRound },
                  { label: "Data isolation", value: "Strict · demo only", icon: ShieldCheck },
                  { label: "Last local change", value: "Just now", icon: Activity },
                ].map((item) => (
                  <div key={item.label} className="bg-base-raised/60 px-3 py-2.5">
                    <p className="flex items-center gap-1 text-[8.5px] uppercase tracking-[0.08em] text-faint"><item.icon className="size-2.5" /> {item.label}</p>
                    <p className="mt-1 truncate text-[10.5px] font-medium text-ink-soft">{item.value}</p>
                  </div>
                ))}
              </div>
              <p className="mt-3 flex items-start gap-1.5 rounded-md border border-amber/20 bg-amber/[0.04] px-2.5 py-2 text-[9px] leading-relaxed text-amber/90">
                <AlertTriangle className="mt-0.5 size-3 shrink-0" />
                This preview is not connected to Atlassian. Live mode shows unavailable states and never substitutes demo records for
                a failed live request. Connect a real site to retrieve workspace data.
              </p>
            </div>
          </Card>

          <Card className="xl:col-span-4">
            <div className="border-b border-line px-4 py-3">
              <SectionHeading title="Environment" description="Runtime signals from this browser session." icon={Server} />
            </div>
            <div className="px-4 py-3">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[10px] text-muted"><Wifi className="size-3" /> Browser network</span>
                  <Badge tone={navigator.onLine ? "green" : "rose"}>{navigator.onLine ? "Online" : "Offline"}</Badge>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[10px] text-muted"><Code2 className="size-3" /> Forge bridge</span>
                  <Badge tone={bridgeCheck?.forge ? "green" : "amber"}>{bridgeCheck ? (bridgeCheck.forge ? "Detected" : "Not detected") : "Not checked"}</Badge>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[10px] text-muted"><Database className="size-3" /> Preference storage</span>
                  <Badge tone="blue">Browser fallback</Badge>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[10px] text-muted"><Sparkles className="size-3" /> AI provider</span>
                  <Badge tone="neutral">None · deterministic</Badge>
                </div>
              </div>
              {bridgeCheck && (
                <div className={cn("mt-3 rounded-md border px-2.5 py-2 text-[9px] leading-relaxed", bridgeCheck.forge ? "border-green/25 bg-green/[0.05] text-green" : "border-amber/25 bg-amber/[0.05] text-amber")}>
                  {bridgeCheck.forge ? "Forge Custom UI bridge is available. Resolver calls are permission-scoped." : bridgeCheck.reason ?? "No Forge bridge found."}
                </div>
              )}
              <Button size="xs" variant="secondary" className="mt-3 w-full" loading={checkingBridge} onClick={checkBridge}>
                Re-check environment
              </Button>
            </div>
            <div className="border-t border-line px-4 py-2 text-[8.5px] text-faint">
              No token, secret or credential is read by this panel.
            </div>
          </Card>

          <Card className="xl:col-span-8">
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
              <SectionHeading title="Integration health" description="Unavailable integrations are marked plainly, not shown as connected." icon={Plug} />
              <Badge tone="neutral">0 live</Badge>
            </div>
            <div>
              {integrations.map((integration) => (
                <div key={integration.id} className="border-b border-line/70 px-4 py-3 last:border-b-0">
                  <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md border border-line bg-surface-2 text-muted">
                        <integration.icon className="size-3.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-[11.5px] font-medium text-ink-soft">{integration.name}</p>
                          <Badge tone={integration.id === "rovo" ? "violet" : "amber"}>
                            <span className="size-1.5 rounded-full bg-current" /> {integration.state}
                          </Badge>
                        </div>
                        <p className="mt-0.5 max-w-2xl text-[9.5px] leading-relaxed text-muted">{integration.detail}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[8.5px] text-faint">
                          <span className="mono">{integration.mode}</span>
                          <span>Last sync: {integration.last}</span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {integration.scopes.slice(0, 4).map((scope) => (
                            <span key={scope} className="mono rounded border border-line bg-base-raised/50 px-1.5 py-0.5 text-[7.5px] text-faint">{scope}</span>
                          ))}
                          {integration.scopes.length > 4 && <span className="text-[8px] text-faint">+{integration.scopes.length - 4}</span>}
                        </div>
                      </div>
                    </div>
                    <Button size="xs" variant="ghost" onClick={() => setTab("setup")} trailingIcon={<ArrowRight className="size-3" />} className="shrink-0">
                      Setup steps
                    </Button>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-line bg-base-raised/25 px-4 py-2 text-[8.5px] text-faint">
              <span>Connection states are determined by real adapter availability. There is no simulated green status.</span>
              <button type="button" onClick={() => navigate("rovo")} className="flex items-center gap-1 text-violet hover:text-violet-bright">Agent boundary <ChevronRight className="size-2.5" /></button>
            </div>
          </Card>

          <Card className="xl:col-span-4">
            <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
              <SectionHeading title="Data sources" description="What the current workspace actually contains." icon={Database} />
            </div>
            <div className="border-b border-line px-3 py-2">
              <Select value={dataSourceFilter} onChange={(event) => setDataSourceFilter(event.target.value)} aria-label="Filter data sources" className="w-full">
                <option value="all">All sources</option>
                {dataSources.map((source) => <option key={source.id} value={source.id}>{source.name}</option>)}
              </Select>
            </div>
            <div className="divide-y divide-line/60 px-4">
              {filteredDataSources.map((source) => (
                <div key={source.id} className="flex items-center gap-2 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[10px] font-medium text-ink-soft">{source.name}</p>
                    <p className="truncate text-[8.5px] text-faint">{source.source}</p>
                  </div>
                  <span className="tabular text-[10px] text-muted">{source.count}</span>
                  <Badge tone="amber">{source.verified}</Badge>
                  <button type="button" aria-label={`Open ${source.name}`} onClick={source.action} className="text-faint hover:text-ink"><ChevronRight className="size-3" /></button>
                </div>
              ))}
            </div>
            <div className="border-t border-line px-4 py-2 text-[8.5px] leading-relaxed text-faint">
              Persistence: browser localStorage in preview. A deployed app stores prefs and derived investigations in Forge storage.
            </div>
          </Card>
        </div>
      )}

      {tab === "scopes" && (
        <div className="grid gap-3 xl:grid-cols-12">
          <Card className="xl:col-span-8">
            <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
              <SectionHeading title="Declared manifest scopes" description="Least-privilege permissions requested by the Forge app. These are declared, not yet granted." icon={KeyRound} />
              <CopyButton value={scopes.map((scope) => `- ${scope.scope}`).join("\n")} label="Copy scopes" />
            </div>
            <div className="overflow-x-auto">
              <div className="min-w-[560px]">
                <div className="grid grid-cols-[220px_110px_1fr_84px] gap-3 border-b border-line bg-base-raised/30 px-4 py-2 text-[8.5px] font-semibold uppercase tracking-[0.09em] text-faint">
                  <span>Scope</span><span>Product</span><span>Purpose</span><span className="text-right">Status</span>
                </div>
                {scopes.map((scope) => (
                  <div key={scope.scope} className="grid grid-cols-[220px_110px_1fr_84px] items-center gap-3 border-b border-line/60 px-4 py-2 last:border-b-0">
                    <span className="mono truncate text-[9px] text-violet/90">{scope.scope}</span>
                    <span className="text-[9px] text-faint">{scope.product}</span>
                    <span className="text-[9px] text-muted">{scope.purpose}</span>
                    <span className="flex justify-end"><Badge tone="amber">Declared</Badge></span>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-base-raised/25 px-4 py-2.5">
              <span className="flex items-start gap-1.5 text-[8.5px] leading-relaxed text-faint"><Info className="mt-0.5 size-2.5 shrink-0" /> A site administrator must approve scopes during installation. Changing scopes requires a new app version and upgrade approval.</span>
              <button type="button" onClick={() => setTab("setup")} className="text-[9px] font-medium text-violet hover:text-violet-bright">Approval steps →</button>
            </div>
          </Card>

          <div className="space-y-3 xl:col-span-4">
            <Card>
              <div className="border-b border-line px-4 py-3"><SectionHeading title="Permission model" description="How access is enforced." icon={ShieldCheck} /></div>
              <div className="space-y-2 px-4 py-3">
                {[
                  { icon: UserRound, title: "Current-user execution", detail: "Jira/Confluence reads use api.asUser(). Graph calls run as the current user and respect Atlassian permissions." },
                  { icon: LockKeyhole, title: "No privileged browser calls", detail: "The browser never holds site credentials. All protected operations run through Forge resolvers." },
                  { icon: ShieldCheck, title: "Write confirmation", detail: "write:jira-work is used only by the confirmed Jira update action, never by read or investigation flows." },
                  { icon: Database, title: "Data minimization", detail: "Only normalized context required for an investigation is persisted; raw credentials are never stored." },
                ].map((item) => (
                  <div key={item.title} className="flex gap-2.5">
                    <item.icon className="mt-0.5 size-3.5 shrink-0 text-violet" />
                    <div>
                      <p className="text-[10px] font-medium text-ink-soft">{item.title}</p>
                      <p className="mt-0.5 text-[9px] leading-relaxed text-muted">{item.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
            <Card>
              <div className="border-b border-line px-4 py-3"><SectionHeading title="Graph query safety" description="Teamwork Graph boundary." icon={Network} /></div>
              <div className="space-y-2 px-4 py-3 text-[9px] leading-relaxed text-muted">
                <p className="flex gap-2"><CheckCircle2 className="mt-0.5 size-3 shrink-0 text-green" /> Only curated or registered persisted queries are allowed; arbitrary client Cypher is rejected.</p>
                <p className="flex gap-2"><CheckCircle2 className="mt-0.5 size-3 shrink-0 text-green" /> Parameters are validated and passed as GraphQL variables, never interpolated.</p>
                <p className="flex gap-2"><CheckCircle2 className="mt-0.5 size-3 shrink-0 text-green" /> Pagination is bounded at 25 per page with a four-page ceiling.</p>
                <p className="flex gap-2"><CheckCircle2 className="mt-0.5 size-3 shrink-0 text-green" /> Errors are returned as errors; empty results are never interpreted as absence.</p>
              </div>
              <div className="border-t border-line px-4 py-2">
                <Badge tone="violet">Preview API · allow-listing required</Badge>
              </div>
            </Card>
          </div>
        </div>
      )}

      {tab === "preferences" && (
        <div className="grid gap-3 xl:grid-cols-12">
          <Card className="xl:col-span-7">
            <div className="border-b border-line px-4 py-3">
              <SectionHeading title="App preferences" description="Persisted in Forge storage after deployment; browser storage in this preview." icon={Settings2} />
            </div>
            <div className="divide-y divide-line/60 px-4">
              <Toggle
                checked={preferences.showEdgeLabels}
                onChange={(next) => setPreference("showEdgeLabels", next)}
                label="Show relationship labels on the graph"
                description="Display normalized relationship names such as “blocked by”, “informs” and “owned by”."
              />
              <div className="flex items-center justify-between gap-5 py-3">
                <div>
                  <p className="text-[12.5px] font-medium text-ink-soft">Default graph depth</p>
                  <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">How many relationship hops to load when a project is the graph scope.</p>
                </div>
                <Select value={String(preferences.graphDepth)} onChange={(event) => setPreference("graphDepth", Number(event.target.value))} aria-label="Default graph depth">
                  <option value="1">1 hop</option>
                  <option value="2">2 hops</option>
                  <option value="3">3 hops</option>
                </Select>
              </div>
              <div className="flex items-center justify-between gap-5 py-3">
                <div>
                  <p className="text-[12.5px] font-medium text-ink-soft">Default risk ordering</p>
                  <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">Initial sort used by the Risk & impact center.</p>
                </div>
                <Select value={preferences.riskDefaultSort} onChange={(event) => setPreference("riskDefaultSort", event.target.value as "score" | "recent" | "project")} aria-label="Default risk ordering">
                  <option value="score">Exposure score</option>
                  <option value="recent">Most recent</option>
                  <option value="project">Title</option>
                </Select>
              </div>
              <div className="py-3">
                <p className="mb-2.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-faint">Display & accessibility</p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Segmented
                    label="Text size"
                    value={uiPrefs.textSize}
                    onChange={(value) => setUiPref("textSize", value)}
                    options={[
                      { value: "standard", label: "Standard" },
                      { value: "large", label: "Large" },
                    ]}
                  />
                  <Segmented
                    label="Contrast"
                    value={uiPrefs.highContrast ? "high" : "standard"}
                    onChange={(value) => setUiPref("highContrast", value === "high")}
                    options={[
                      { value: "standard", label: "Standard" },
                      { value: "high", label: "High" },
                    ]}
                  />
                  <Segmented
                    label="Motion"
                    value={uiPrefs.reducedMotion ? "reduced" : "full"}
                    onChange={(value) => setUiPref("reducedMotion", value === "reduced")}
                    options={[
                      { value: "full", label: "Full" },
                      { value: "reduced", label: "Reduced" },
                    ]}
                  />
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="max-w-md text-[10.5px] leading-relaxed text-faint">
                    Display preferences are stored on this device and apply to every workspace area. Keyboard shortcuts: ⌘K search, G then O/P/K/R to navigate.
                  </p>
                  <div className="flex gap-1.5">
                    <Button size="xs" variant="ghost" leadingIcon={<Compass className="size-3" />} onClick={startTour}>
                      Replay tour
                    </Button>
                    <Button size="xs" variant="ghost" onClick={() => setWelcomeOpen(true)}>
                      Role & welcome
                    </Button>
                  </div>
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-line px-4 py-2.5">
              <span className="text-[8.5px] text-faint">Stored under <span className="mono">prefs:workspace</span> · no secrets</span>
              <Button
                size="xs"
                variant="ghost"
                onClick={() => {
                  setPreference("showEdgeLabels", true);
                  setPreference("graphDepth", 2);
                  setPreference("riskDefaultSort", "score");
                  pushToast({ title: "Preferences restored", description: "Graph and risk defaults reset to their initial values.", tone: "success" });
                }}
              >
                Reset preferences
              </Button>
            </div>
          </Card>
          <div className="space-y-3 xl:col-span-5">
            <Card>
              <div className="border-b border-line px-4 py-3"><SectionHeading title="Data controls" description="Demo data is isolated and clearly labelled." icon={Database} /></div>
              <div className="space-y-2 px-4 py-3">
                <div className="flex items-start gap-2 rounded-md border border-line bg-base-raised/40 px-2.5 py-2">
                  <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-green" />
                  <div>
                    <p className="text-[10px] font-medium text-ink-soft">Demo workspace isolation</p>
                    <p className="mt-0.5 text-[9px] leading-relaxed text-muted">Sample records never enter a live adapter path. Switching to live mode does not relabel sample data.</p>
                  </div>
                </div>
                <div className="flex items-start gap-2 rounded-md border border-line bg-base-raised/40 px-2.5 py-2">
                  <RefreshCw className="mt-0.5 size-3.5 shrink-0 text-violet" />
                  <div>
                    <p className="text-[10px] font-medium text-ink-soft">Derived data</p>
                    <p className="mt-0.5 text-[9px] leading-relaxed text-muted">Investigations, conversations, risk status updates and notifications are retained locally in this preview.</p>
                  </div>
                </div>
                <div className="flex items-start gap-2 rounded-md border border-line bg-base-raised/40 px-2.5 py-2">
                  <LockKeyhole className="mt-0.5 size-3.5 shrink-0 text-faint" />
                  <div>
                    <p className="text-[10px] font-medium text-ink-soft">Credential exposure</p>
                    <p className="mt-0.5 text-[9px] leading-relaxed text-muted">No access tokens, API secrets or app credentials are present in this UI or browser storage.</p>
                  </div>
                </div>
              </div>
            </Card>
            <Card>
              <div className="border-b border-line px-4 py-3"><SectionHeading title="About" description="Build and deployment boundary." icon={Code2} /></div>
              <div className="space-y-1.5 px-4 py-3 text-[9.5px]">
                <div className="flex justify-between"><span className="text-faint">Application</span><span className="text-ink-soft">ContextPilot v0.9.0</span></div>
                <div className="flex justify-between"><span className="text-faint">Platform</span><span className="text-ink-soft">Atlassian Forge Custom UI</span></div>
                <div className="flex justify-between"><span className="text-faint">Runtime</span><span className="text-ink-soft">React 19 · TypeScript · Vite</span></div>
                <div className="flex justify-between"><span className="text-faint">Graph adapter</span><span className="text-ink-soft">Normalized & typed</span></div>
                <div className="flex justify-between"><span className="text-faint">Storage fallback</span><span className="text-ink-soft">Browser local</span></div>
              </div>
              <div className="border-t border-line px-4 py-2">
                <button type="button" onClick={() => setTab("setup")} className="flex items-center gap-1 text-[9px] text-violet hover:text-violet-bright">Deployment instructions <ArrowRight className="size-2.5" /></button>
              </div>
            </Card>
          </div>
        </div>
      )}

      {tab === "setup" && (
        <div className="grid gap-3 xl:grid-cols-12">
          <Card className="xl:col-span-7">
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
              <SectionHeading title="Deploy with Forge CLI" description="Commands to build, deploy and install the app." icon={Terminal} />
              <CopyButton value={setupCommands} label="Copy commands" />
            </div>
            <pre className="overflow-x-auto px-4 py-4 font-mono text-[9.5px] leading-relaxed text-ink-soft">{setupCommands}</pre>
            <div className="border-t border-line px-4 py-3">
              <p className="mb-2 text-[9px] font-semibold uppercase tracking-[0.08em] text-faint">Manual configuration / administrator approval</p>
              <div className="space-y-2">
                {[
                  { title: "Jira & Confluence app installation", detail: "A site administrator must approve the manifest scopes during forge install." },
                  { title: "Teamwork Graph access", detail: "Graph API access is a Preview capability; the app may need to be allow-listed by Atlassian for the site. Without this, the graph adapter reports an unavailable integration." },
                  { title: "Rovo administration", detail: "Rovo must be enabled, the Forge agent published, and policy approval granted before conversation starters become available to users." },
                  { title: "Curated or persisted graph queries", detail: "Only Atlassian-curated fields or registered persisted queries are supported. Raw client-supplied Cypher must not be used in production." },
                  { title: "App ID", detail: "Replace the manifest placeholder app ID with the ID generated by forge create. This preview contains no live app ID or credential." },
                ].map((item) => (
                  <div key={item.title} className="flex gap-2 rounded-md border border-line bg-base-raised/35 px-2.5 py-2">
                    <CircleAlert className="mt-0.5 size-3 shrink-0 text-amber" />
                    <div>
                      <p className="text-[10px] font-medium text-ink-soft">{item.title}</p>
                      <p className="mt-0.5 text-[9px] leading-relaxed text-muted">{item.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-line bg-base-raised/25 px-4 py-2.5">
              <span className="text-[8.5px] text-faint">Setup documentation is included in the repository README.</span>
              <Button size="xs" variant="secondary" leadingIcon={<ExternalLink className="size-3" />} onClick={() => navigate("rovo")}>Open agent setup</Button>
            </div>
          </Card>

          <div className="space-y-3 xl:col-span-5">
            <Card>
              <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
                <SectionHeading title="Diagnostics" description="Real checks executed in this environment." icon={Activity} />
                <Button size="xs" variant="ghost" loading={runningDiagnostics} onClick={runDiagnostics} leadingIcon={!runningDiagnostics ? <ClipboardCheck className="size-3" /> : undefined}>Run</Button>
              </div>
              <div className="divide-y divide-line/60 px-4">
                {!checks && !runningDiagnostics && (
                  <div className="py-6 text-center">
                    <Loader2 className="mx-auto mb-2 size-4 text-faint" />
                    <p className="text-[10px] text-faint">Diagnostics will run automatically.</p>
                  </div>
                )}
                {runningDiagnostics && !checks && (
                  <div className="flex items-center gap-2 py-5 text-[10px] text-muted"><Loader2 className="size-3.5 animate-spin text-violet" /> Running environment checks…</div>
                )}
                {checks?.map((check) => (
                  <div key={check.id} className="flex items-start gap-2 py-2.5">
                    {check.status === "pass" ? <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-green" /> : check.status === "fail" ? <XCircle className="mt-0.5 size-3.5 shrink-0 text-rose" /> : <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber" />}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[10px] font-medium text-ink-soft">{check.label}</p>
                        <span className={cn("text-[8px] uppercase tracking-[0.06em]", check.status === "pass" ? "text-green" : check.status === "fail" ? "text-rose" : "text-amber")}>{check.status}</span>
                      </div>
                      <p className="mt-0.5 text-[8.5px] leading-relaxed text-muted">{check.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
              {checks && (
                <div className="border-t border-line px-4 py-2 text-[8.5px] text-faint">
                  {checks.filter((check) => check.status === "pass").length}/{checks.length} checks passed · results describe this preview only.
                </div>
              )}
            </Card>

             {!workspace.demo && (
              <Card>
                <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
                  <SectionHeading title="Live integration checks" description="Real probes run by the app backend as you." icon={Activity} />
                  <Button size="xs" variant="ghost" loading={liveChecksBusy} onClick={runLiveChecks}>Run</Button>
                </div>
                <div className="divide-y divide-line/60 px-4">
                  {liveChecks
                    ? Object.entries(liveChecks.integrations).map(([key, result]) => (
                        <div key={key} className="flex items-start gap-2 py-2.5">
                          <SourcePill ok={result.available} label={key === "teamworkGraph" ? "Teamwork Graph" : key === "forgeStorage" ? "Forge storage" : key === "confluence" ? "Confluence" : "Jira"} />
                          <p className="min-w-0 flex-1 text-[9.5px] leading-relaxed text-muted">{result.detail}</p>
                        </div>
                      ))
                    : <p className="py-3 text-[10.5px] text-faint">{liveChecksError ?? "Checks have not run yet."}</p>}
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-line px-4 py-2.5">
                  <span className="text-[10px] text-faint">{live.retrievedAt ? `Workspace data retrieved ${formatDateTime(new Date(live.retrievedAt).getTime())}` : "No workspace retrieval yet."}</span>
                  <Button size="xs" variant="ghost" onClick={() => reloadLive()}>Reload data</Button>
                </div>
              </Card>
            )}
            {workspace.demo && (
            <Card>
              <div className="border-b border-line px-4 py-3"><SectionHeading title="Integration readiness" description="Transparent checklist, no simulated green states." icon={ShieldCheck} /></div>
              <div className="space-y-2.5 px-4 py-3">
                {[
                  { label: "Forge app", ok: false, detail: "Not deployed in this environment" },
                  { label: "Jira authorization", ok: false, detail: "No user grant present" },
                  { label: "Confluence authorization", ok: false, detail: "No user grant present" },
                  { label: "Teamwork Graph", ok: false, detail: "Not allow-listed / no preview access" },
                  { label: "Rovo agent", ok: false, detail: "Scaffolded, not published" },
                ].map((item) => (
                  <div key={item.label} className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-medium text-ink-soft">{item.label}</p>
                      <p className="text-[8.5px] text-faint">{item.detail}</p>
                    </div>
                    <Badge tone="amber">Unavailable</Badge>
                  </div>
                ))}
              </div>
              <div className="border-t border-line px-4 py-2 text-[8.5px] leading-relaxed text-faint">
                Demo mode does not claim any of these capabilities. See the README for the exact configuration boundary.
              </div>
              <div className="border-t border-line px-4 py-2.5">
                <p className="text-[9.5px] leading-relaxed text-faint">Outside Atlassian, preview the live screens with clearly labelled sample API responses.</p>
                <Button
                  size="xs"
                  variant="secondary"
                  className="mt-1.5"
                  onClick={() => {
                    setLiveSimulation(!liveSimulationEnabled());
                    if (liveSimulationEnabled()) {
                      setMode("live");
                      reloadLive();
                    } else {
                      setMode("demo");
                    }
                  }}
                >
                  {liveSimulationEnabled() ? "Turn off the live preview" : "Preview the live screens"}
                </Button>
              </div>
            </Card>
            )}
          </div>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-3 text-[9px] text-faint">
        <span className="flex items-center gap-1.5"><Info className="size-3" /> ContextPilot never exposes tokens, secrets or private credentials in the UI.</span>
        <span className="flex items-center gap-2">
          <span>Workspace: {workspace.name}</span>
          <span>·</span>
          <span>Mode: {mode}</span>
          <span>·</span>
          <span>{metrics.evidenceSources} demo evidence records</span>
        </span>
      </div>
    </div>
  );
}
