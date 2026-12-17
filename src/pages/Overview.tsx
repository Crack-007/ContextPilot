import { useMemo, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Compass,
  FileText,
  FolderKanban,
  GitBranch,
  Layers,
  MessageSquareText,
  Network,
  ShieldAlert,
  Sparkles,
  Target,
  TriangleAlert,
  Users,
  Zap,
} from "lucide-react";
import { useApp } from "@/store/AppStore";
import { useUi } from "@/store/UiStore";
import BlockerTrace from "@/components/BlockerTrace";
import PersonaStrip, { PERSONA_COPY } from "@/components/PersonaStrip";
import { useCountUp } from "@/lib/hooks";
import { formatDateTime, greeting } from "@/lib/format";
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  HealthBadge,
  Progress,
  SectionHeading,
} from "@/components/ui";
import {
  ConfidenceGauge,
  DemoDataNote,
  NewInvestigationModal,
  PageHeader,
} from "@/components/shared";
import { LiveGate } from "@/components/LiveStatus";
import {
  getPerson,
  makeSource,
  projectConfidence,
  projectStats,
  riskScore,
  riskSeverity,
  risksForProject,
  severityCounts,
  workspaceMetrics,
} from "@/lib/selectors";
import { SEVERITY_META, sortRisks } from "@/lib/risks";
import type { InvestigationInput } from "@/lib/investigation";
import { localStore } from "@/lib/platform";
import { cn } from "@/utils/cn";

function MiniBars({ values, tone = "violet" }: { values: number[]; tone?: "violet" | "blue" | "rose" | "amber" | "teal" }) {
  const max = Math.max(...values, 1);
  const colors = {
    violet: "bg-violet/60",
    blue: "bg-blue/60",
    rose: "bg-rose/60",
    amber: "bg-amber/60",
    teal: "bg-teal/60",
  };
  return (
    <span className="flex h-[22px] items-end gap-[3px]" aria-hidden>
      {values.map((value, index) => (
        <span
          key={index}
          className={cn("w-[4px] rounded-sm", colors[tone], value === 0 && "opacity-30")}
          style={{ height: `${Math.max(12, (value / max) * 100)}%` }}
        />
      ))}
    </span>
  );
}

function MetricCard({
  label,
  value,
  sub,
  icon: Icon,
  tone,
  bars,
  onClick,
  attention,
}: {
  label: string;
  value: number;
  sub: string;
  icon: typeof FolderKanban;
  tone: "violet" | "blue" | "rose" | "amber" | "teal";
  bars: number[];
  onClick: () => void;
  attention?: boolean;
}) {
  const shown = useCountUp(value);
  const iconTone = {
    violet: "border-violet/20 bg-violet/[0.08] text-violet-bright",
    blue: "border-blue/20 bg-blue/[0.08] text-blue",
    rose: "border-rose/20 bg-rose/[0.08] text-rose",
    amber: "border-amber/20 bg-amber/[0.08] text-amber",
    teal: "border-teal/20 bg-teal/[0.08] text-teal",
  };
  return (
    <button
      type="button"
      onClick={onClick}
      className="card card-hover group relative overflow-hidden px-3.5 pb-3 pt-3.5 text-left"
    >
      <div className="flex items-center justify-between gap-2">
        <span className={cn("flex size-6 items-center justify-center rounded-md border", iconTone)}>
          <Icon className="size-3.5" strokeWidth={1.9} />
        </span>
        <MiniBars values={bars} tone={tone} />
      </div>
      <div className="mt-2.5 flex items-baseline gap-1.5">
        <span className="tabular text-[24px] font-semibold leading-none tracking-[-0.035em] text-ink">{shown}</span>
        {attention && value > 0 && <span className="size-1.5 rounded-full bg-amber" aria-label="Needs attention" />}
      </div>
      <p className="mt-1.5 truncate text-[11px] font-medium text-ink-soft">{label}</p>
      <p className="mt-0.5 truncate text-[9.5px] text-faint">{sub}</p>
      <span className="absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-faint opacity-0 transition-opacity group-hover:opacity-100">
        <ArrowUpRight className="size-3.5" />
      </span>
    </button>
  );
}

export default function Overview() {
  const { workspace, mode, live, reloadLive, navigate, requestAsk, openSource, currentUser, pushToast } = useApp();
  const { prefs: uiPrefs, startTour } = useUi();
  const [investigationOpen, setInvestigationOpen] = useState(false);
  const [investigationProject, setInvestigationProject] = useState<string | undefined>();

  const metrics = useMemo(() => workspaceMetrics(workspace), [workspace]);
  const counts = useMemo(() => severityCounts(workspace.risks.filter((r) => r.status !== "Resolved")), [workspace.risks]);
  const openByProject = workspace.projects.map(
    (p) => workspace.issues.filter((i) => i.projectId === p.id && i.status !== "Done").length,
  );
  const blockedByProject = workspace.projects.map(
    (p) => workspace.issues.filter((i) => i.projectId === p.id && i.status === "Blocked").length,
  );
  const depsByProject = workspace.projects.map(
    (p) => projectStats(workspace, p.id).unresolvedDependencies,
  );
  const riskByProject = workspace.projects.map((p) => risksForProject(workspace, p.id).filter((r) => r.status !== "Resolved").length);
  const progressValues = workspace.projects.map((p) => p.progress);

  const atlas =
    [...workspace.projects].sort((a, b) => {
      const rank = (health: string) => (health === "off-track" ? 0 : health === "at-risk" ? 1 : health === "planning" ? 2 : 3);
      const sa = projectStats(workspace, a.id);
      const sb = projectStats(workspace, b.id);
      return rank(a.health) - rank(b.health) || sb.blockedIssues - sa.blockedIssues || sb.unresolvedDependencies - sa.unresolvedDependencies || b.progress - a.progress;
    })[0] ?? null;
  const atlasStats = atlas
    ? projectStats(workspace, atlas.id)
    : { totalIssues: 0, openIssues: 0, blockedIssues: 0, inProgress: 0, done: 0, unresolvedDependencies: 0, openRisks: 0, criticalRisks: 0, docs: 0, decisions: 0 };
  const atlasConfidence = atlas ? projectConfidence(workspace, atlas.id) : 0;
  const atlasRisks = atlas ? risksForProject(workspace, atlas.id).filter((r) => r.status !== "Resolved") : [];

  const priorityRisks = sortRisks(
    workspace.risks.filter((r) => r.status !== "Resolved"),
    "score",
  ).slice(0, 3);

  const decisions = workspace.decisions.slice(0, 3);

  const actions = useMemo(() => {
    const topRisks = [...workspace.risks].filter((risk) => risk.status !== "Resolved").sort((a, b) => riskScore(b) - riskScore(a));
    const firstDependency = workspace.dependencies.find((dependency) => dependency.status !== "Resolved");
    const items = [
      ...topRisks.slice(0, 2).map((risk) => ({
        title: risk.mitigation,
        detail: risk.explanation,
        urgency: riskScore(risk) >= 64 ? "Now" : "This week",
        owner: getPerson(workspace, risk.ownerId),
        action: () => openSource(makeSource("graph", risk.title, `Risk evidence · ${risk.category}`, risk.id)),
      })),
      ...(firstDependency
        ? [
            {
              title: `Confirm the owner and a date for "${firstDependency.name}"`,
              detail: firstDependency.description,
              urgency: "Next" as const,
              owner: getPerson(workspace, firstDependency.ownerId),
              action: () =>
                openSource({
                  id: `graph:${firstDependency.id}`,
                  kind: "graph" as const,
                  title: firstDependency.name,
                  subtitle: `Dependency · ${firstDependency.status}`,
                  entityId: firstDependency.id,
                }),
            },
          ]
        : []),
    ];
    return items.slice(0, 3);
  }, [workspace, navigate, openSource]);

  const startInvestigation = (input: InvestigationInput) => {
    localStore.write("pending-investigation", input);
    navigate("investigations");
  };

  const openInvestigation = (projectId?: string) => {
    setInvestigationProject(projectId);
    setInvestigationOpen(true);
  };

  if (mode === "live" && live.status !== "ready") {
    return (
      <LiveGate
        eyebrow={<>Workspace <span className="text-line-strong">/</span> <span className="text-muted">Overview</span></>}
        title="Overview"
        description="Portfolio health, attention signals and evidence coverage for this workspace."
      />
    );
  }

  return (
    <div className="animate-fade-up">
      <NewInvestigationModal
        open={investigationOpen}
        onClose={() => setInvestigationOpen(false)}
        onStart={startInvestigation}
        defaultProjectId={investigationProject}
      />
      <PageHeader
        eyebrow={
          <>
            <span>Workspace</span>
            <span className="text-line-strong">/</span>
            <span className="text-muted">Overview</span>
            {workspace.demo ? (
              <span className="ml-1 hidden items-center gap-1.5 rounded border border-amber/20 bg-amber/[0.06] px-1.5 py-0.5 text-[8.5px] tracking-[0.1em] text-amber sm:inline-flex">Sample workspace</span>
            ) : (
              <span className="ml-1 hidden items-center gap-1.5 rounded border border-green/25 bg-green/[0.06] px-1.5 py-0.5 text-[8.5px] tracking-[0.1em] text-green sm:inline-flex">Live workspace</span>
            )}
          </>
        }
        title={`${greeting()}, ${currentUser.name.split(" ")[0]}.`}
        description={PERSONA_COPY[uiPrefs.persona]}
        meta={
          <>
            <DemoDataNote>Seeded {workspace.projects.length}-project workspace · updated 12 min ago</DemoDataNote>
            <span className="hidden h-3 w-px bg-line sm:block" />
            <span className="flex items-center gap-1">
              <Network className="size-3 text-violet" /> {metrics.evidenceSources} evidence sources normalized
            </span>
          </>
        }
        actions={
          <>
            <Button size="sm" variant="secondary" leadingIcon={<MessageSquareText className="size-3.5" />} onClick={() => navigate("ask")}>
              Ask ContextPilot
            </Button>
            <Button size="sm" variant="ghost" leadingIcon={<Compass className="size-3.5" />} onClick={startTour} className="hidden sm:inline-flex">
              Tour
            </Button>
            <Button size="sm" variant="primary" leadingIcon={<Sparkles className="size-3.5" />} onClick={() => openInvestigation()}>
              Start investigation
            </Button>
          </>
        }
      />

      {uiPrefs.persona !== "explorer" && <PersonaStrip />}

      <div data-tour="metrics" className="stagger grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-5">
        <MetricCard
          label="Active projects"
          value={metrics.activeProjects}
          sub={`${metrics.atRiskProjects} at risk · ${workspace.projects.length} total`}
          icon={FolderKanban}
          tone="violet"
          bars={progressValues}
          onClick={() => navigate("projects")}
        />
        <MetricCard
          label="Open issues"
          value={metrics.openIssues}
          sub="Across all projects"
          icon={GitBranch}
          tone="blue"
          bars={openByProject}
          onClick={() => navigate("projects")}
        />
        <MetricCard
          label="Blocked issues"
          value={metrics.blockedIssues}
          sub="By status or issue link"
          icon={TriangleAlert}
          tone="rose"
          bars={blockedByProject}
          onClick={() => navigate("graph")}
          attention
        />
        <MetricCard
          label="Unresolved dependencies"
          value={metrics.unresolvedDependencies}
          sub="Blocking issue links"
          icon={Network}
          tone="teal"
          bars={depsByProject}
          onClick={() => navigate("graph")}
          attention
        />
        <MetricCard
          label="High-priority risks"
          value={metrics.highPriorityRisks}
          sub={`${counts.critical} critical · heuristic score ≥ 40`}
          icon={ShieldAlert}
          tone="amber"
          bars={riskByProject}
          onClick={() => navigate("risks")}
          attention
        />
      </div>

      <BlockerTrace />

      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-12">
        <Card className="overflow-hidden xl:col-span-8">
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
            <SectionHeading
              title="Portfolio health"
              description="Delivery signals from issue records and connected context."
            />
            <button
              type="button"
              onClick={() => navigate("projects")}
              className="hidden shrink-0 items-center gap-1 text-[11px] font-medium text-violet hover:text-violet-bright sm:inline-flex"
            >
              All projects <ArrowRight className="size-3" />
            </button>
          </div>
          <div className="hidden grid-cols-[minmax(180px,1.65fr)_84px_minmax(120px,1fr)_56px_64px_70px] gap-3 border-b border-line/70 bg-base-raised/30 px-4 py-1.5 text-[9px] font-semibold uppercase tracking-[0.1em] text-faint sm:grid">
            <span>Project</span>
            <span>Health</span>
            <span>Progress</span>
            <span className="text-right">Open</span>
            <span className="text-right">Blocked</span>
            <span className="text-right">Owner</span>
          </div>
          <div>
            {workspace.projects.map((project) => {
              const stats = projectStats(workspace, project.id);
              const owner = getPerson(workspace, project.ownerId);
              return (
                <button
                  key={project.id}
                  type="button"
                  onClick={() => navigate("project", project.id)}
                  className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-line/60 px-4 py-2.5 text-left transition-colors last:border-b-0 hover:bg-surface-2/40 sm:grid-cols-[minmax(180px,1.65fr)_84px_minmax(120px,1fr)_56px_64px_70px]"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={cn(
                        "flex size-6 shrink-0 items-center justify-center rounded-md border text-[9px] font-semibold",
                        project.health === "at-risk" || project.health === "off-track"
                          ? "border-amber/20 bg-amber/[0.07] text-amber"
                          : "border-line bg-surface-2 text-muted",
                      )}
                    >
                      {project.key.slice(0, 2)}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[12px] font-medium leading-tight text-ink group-hover:text-white">
                        {project.name}
                      </span>
                      <span className="mt-0.5 block truncate text-[9.5px] text-faint">
                        {project.key} · {project.milestones.find((m) => m.status === "at-risk")?.label ?? "Delivery on plan"}
                      </span>
                    </span>
                  </span>
                  <span className="hidden sm:block">
                    <HealthBadge health={project.health} />
                  </span>
                  <span className="hidden items-center gap-2 sm:flex">
                    <Progress
                      value={project.progress}
                      tone={project.health === "off-track" ? "rose" : project.health === "at-risk" ? "amber" : "violet"}
                      height={4}
                      className="max-w-[82px]"
                    />
                    <span className="tabular w-7 text-right text-[10px] text-muted">{project.progress}%</span>
                  </span>
                  <span className="tabular hidden text-right text-[11px] text-ink-soft sm:block">{stats.openIssues}</span>
                  <span className="hidden text-right sm:block">
                    <span
                      className={cn(
                        "tabular inline-flex min-w-[20px] justify-center rounded px-1 py-0.5 text-[10px]",
                        stats.blockedIssues > 0 ? "bg-rose/10 text-rose" : "bg-surface-2 text-faint",
                      )}
                    >
                      {stats.blockedIssues}
                    </span>
                  </span>
                  <span className="hidden justify-end sm:flex">
                    <Avatar person={owner} size={21} />
                  </span>
                  <span className="flex items-center justify-end gap-2 sm:hidden">
                    <HealthBadge health={project.health} />
                    <ChevronRight className="size-3.5 text-faint" />
                  </span>
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-base-raised/20 px-4 py-2.5">
            <span className="flex items-center gap-3 text-[10px] text-faint">
              <span className="flex items-center gap-1"><span className="size-1.5 rounded-full bg-green" /> {workspace.projects.filter((p) => p.health === "on-track").length} on track</span>
              <span className="flex items-center gap-1"><span className="size-1.5 rounded-full bg-amber" /> {workspace.projects.filter((p) => p.health === "at-risk").length} at risk</span>
              <span className="flex items-center gap-1"><span className="size-1.5 rounded-full bg-rose" /> {workspace.projects.filter((p) => p.health === "off-track").length} off track</span>
            </span>
            <DemoDataNote>Derived from seeded records</DemoDataNote>
          </div>
        </Card>

        {atlas && (
        <Card className="relative overflow-hidden xl:col-span-4">
          <div className="flex items-start justify-between gap-2 border-b border-line px-4 py-3">
            <SectionHeading
              title={`${atlas.key} delivery signal`}
              description="Evidence coverage for the project that currently needs the most attention."
              icon={Zap}
            />
            <button
              type="button"
              onClick={() => navigate("project", atlas.id)}
              aria-label={`Open ${atlas.name}`}
              className="rounded-md p-1 text-faint hover:bg-surface-2 hover:text-ink"
            >
              <ArrowUpRight className="size-3.5" />
            </button>
          </div>
          <div className="px-4 pb-3 pt-4">
            <div className="flex items-center gap-4">
              <ConfidenceGauge value={atlasConfidence} label="Evidence coverage" size={116} />
              <div className="min-w-0 flex-1">
                {atlas.health === "on-track" ? (
                  <Badge tone="green" className="mb-1.5">
                    <span className="size-1.5 rounded-full bg-green" /> On track
                  </Badge>
                ) : (
                  <Badge tone={atlas.health === "off-track" ? "rose" : "amber"} className="mb-1.5">
                    <span className={cn("size-1.5 rounded-full", atlas.health === "off-track" ? "bg-rose" : "bg-amber")} />{" "}
                    {atlas.health === "off-track" ? "Off track" : "Needs attention"}
                  </Badge>
                )}
                <p className="text-[13px] font-medium leading-snug text-ink">
                  {atlasStats.blockedIssues > 0
                    ? `${atlasStats.blockedIssues} blocked work item${atlasStats.blockedIssues === 1 ? "" : "s"} need${atlasStats.blockedIssues === 1 ? "s" : ""} a decision`
                    : atlasStats.unresolvedDependencies > 0
                      ? `${atlasStats.unresolvedDependencies} unresolved dependenc${atlasStats.unresolvedDependencies === 1 ? "y" : "ies"} recorded`
                      : "No blocked work or unresolved dependencies are recorded."}
                </p>
                <p className="mt-1 text-[10.5px] leading-relaxed text-muted">
                  {atlasStats.blockedIssues} blocked issue · {atlasStats.unresolvedDependencies} dependencies · {atlasRisks.length} open risks
                </p>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-1.5">
              {[
                { label: "Evidence", value: atlasStats.docs + atlasStats.decisions, hint: "docs + decisions" },
                { label: "Open risks", value: atlasRisks.length, hint: "unresolved" },
                { label: "Coverage", value: `${atlas.progress}%`, hint: "delivery progress" },
              ].map((item) => (
                <div key={item.label} className="rounded-md border border-line bg-base-raised/50 px-2 py-1.5">
                  <p className="tabular text-[13px] font-semibold text-ink">{item.value}</p>
                  <p className="text-[9px] font-medium uppercase tracking-[0.08em] text-faint">{item.label}</p>
                  <p className="text-[8.5px] text-faint/80">{item.hint}</p>
                </div>
              ))}
            </div>
            <div className="mt-3 space-y-1.5">
              {atlasRisks.slice(0, 2).map((risk) => {
                const severity = riskSeverity(risk);
                return (
                  <button
                    key={risk.id}
                    type="button"
                    onClick={() => openSource(makeSource("graph", risk.title, `Risk evidence · ${risk.category}`, risk.id))}
                    className="flex w-full items-start gap-2 rounded-md px-1 py-1 text-left hover:bg-surface-2/70"
                  >
                    <span className={cn("mt-1 size-1.5 shrink-0 rounded-full", SEVERITY_META[severity].dot)} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[10.5px] font-medium text-ink-soft">{risk.title}</span>
                      <span className="block text-[9px] text-faint">
                        {SEVERITY_META[severity].label} · score {riskScore(risk)}/100
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex items-center gap-1.5">
              <Button size="xs" variant="primary" leadingIcon={<Sparkles className="size-3" />} onClick={() => openInvestigation(atlas.id)} className="flex-1">
                Investigate {atlas.key}
              </Button>
              <Button size="xs" variant="secondary" leadingIcon={<Network className="size-3" />} onClick={() => navigate("graph")}>
                Graph
              </Button>
            </div>
          </div>
          <p className="border-t border-line px-4 py-2 text-[9px] leading-relaxed text-faint">
            Coverage = evidence breadth minus open blockers and dependencies. Not a probability of launch or a statistical forecast.
          </p>
        </Card>
        )}
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-12">
        <Card className="xl:col-span-7">
          <div className="flex items-start justify-between gap-3 px-4 py-3">
            <SectionHeading
              title="Needs your attention"
              description="Highest exposure risks, ranked by the transparent MVP score."
              icon={ShieldAlert}
              action={
                <button
                  type="button"
                  onClick={() => navigate("risks")}
                  className="inline-flex items-center gap-1 text-[10.5px] font-medium text-violet hover:text-violet-bright"
                >
                  Risk center <ArrowRight className="size-3" />
                </button>
              }
            />
          </div>
          <div className="border-t border-line">
            {priorityRisks.map((risk) => {
              const severity = riskSeverity(risk);
              const meta = SEVERITY_META[severity];
              const projectKeys = risk.projectIds.map((id) => workspace.projects.find((p) => p.id === id)?.key).filter(Boolean);
              return (
                <button
                  key={risk.id}
                  type="button"
                  onClick={() => openSource(makeSource("graph", risk.title, `Risk evidence · ${risk.category}`, risk.id))}
                  className="group flex w-full items-start gap-3 border-b border-line/60 px-4 py-2.5 text-left last:border-b-0 hover:bg-surface-2/40"
                >
                  <span className={cn("mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md border", meta.tone)}>
                    <TriangleAlert className="size-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11.5px] font-medium text-ink-soft group-hover:text-ink">{risk.title}</span>
                      <Badge tone={severity === "critical" ? "rose" : severity === "high" ? "amber" : "blue"}>{meta.label}</Badge>
                    </span>
                    <span className="mt-0.5 block truncate text-[10px] leading-relaxed text-muted">
                      {projectKeys.join(" · ")} · {risk.consequence}
                    </span>
                    <span className="mt-0.5 flex items-center gap-2 text-[9px] text-faint">
                      <span className="flex items-center gap-1"><FileText className="size-2.5" /> {risk.evidence.length} evidence</span>
                      <span>{risk.issueIds.map((id) => workspace.issues.find((i) => i.id === id)?.key).filter(Boolean).join(", ")}</span>
                    </span>
                  </span>
                  <ArrowUpRight className="mt-1 size-3.5 shrink-0 text-faint opacity-0 transition-opacity group-hover:opacity-100" />
                </button>
              );
            })}
          </div>
        </Card>

        <Card className="xl:col-span-5">
          <div className="flex items-start justify-between gap-3 px-4 py-3">
            <SectionHeading
              title="Recent decisions"
              description="Durable context captured near the work."
              icon={Layers}
              action={
                <button
                  type="button"
                  onClick={() => navigate("graph")}
                  className="inline-flex items-center gap-1 text-[10.5px] font-medium text-violet hover:text-violet-bright"
                >
                  View context <ArrowRight className="size-3" />
                </button>
              }
            />
          </div>
          <div className="border-t border-line">
            {decisions.length === 0 && (
              <EmptyState compact icon={Layers} title="No decision records retrieved" description={workspace.demo ? "No decision is connected to this view." : "Decisions are not detected from live data yet. Connected pages are listed under each project."} />
            )}
            {decisions.map((decision) => {
              const author = getPerson(workspace, decision.authorId);
              const doc = workspace.docs.find((d) => d.id === decision.docId);
              return (
                <div key={decision.id} className="border-b border-line/60 px-4 py-2.5 last:border-b-0">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        doc
                          ? openSource(makeSource("confluence", doc.title, `Confluence · ${doc.space}`, doc.id))
                          : navigate("graph")
                      }
                      className="text-left text-[11.5px] font-medium leading-snug text-ink-soft hover:text-ink"
                    >
                      {decision.title}
                    </button>
                    <Badge tone={decision.status === "Accepted" ? "green" : "violet"} className="shrink-0">
                      {decision.status}
                    </Badge>
                  </div>
                  <p className="mt-1 line-clamp-1 text-[10px] leading-relaxed text-muted">{decision.rationale}</p>
                  <div className="mt-1.5 flex items-center gap-1.5 text-[9px] text-faint">
                    <Avatar person={author} size={15} />
                    <span>{author?.name}</span>
                    <span>·</span>
                    <span>{decision.decidedOn}</span>
                    {doc && (
                      <>
                        <span>·</span>
                        <button
                          type="button"
                          onClick={() => openSource(makeSource("confluence", doc.title, `Confluence · ${doc.space}`, doc.id))}
                          className="flex min-w-0 items-center gap-1 text-teal hover:text-teal/80"
                        >
                          <FileText className="size-2.5 shrink-0" />
                          <span className="max-w-[140px] truncate">{doc.title}</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-12">
        <Card className="xl:col-span-7">
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <SectionHeading
              title="Recommended next actions"
              description="Inferred from the evidence above. Every action stays traceable to context."
              icon={Target}
            />
            <DemoDataNote>Recommendations, not facts</DemoDataNote>
          </div>
          <div className="grid border-t border-line sm:grid-cols-3">
            {actions.length === 0 && (
              <div className="p-5 text-[11.5px] leading-relaxed text-muted">No blocked work or unresolved dependencies are recorded, so there is nothing to escalate right now.</div>
            )}
            {actions.map((action, index) => (
              <button
                key={action.title}
                type="button"
                onClick={action.action}
                className="group flex flex-col gap-2 border-b border-line/70 p-3.5 text-left transition-colors hover:bg-surface-2/40 sm:border-b-0 sm:border-r sm:last:border-r-0"
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="mono text-[9px] text-faint">0{index + 1}</span>
                  <Badge tone={action.urgency === "Now" ? "rose" : action.urgency === "This week" ? "amber" : "neutral"}>
                    {action.urgency}
                  </Badge>
                </span>
                <span className="text-[11.5px] font-medium leading-snug text-ink-soft group-hover:text-ink">{action.title}</span>
                <span className="text-[10px] leading-relaxed text-muted">{action.detail}</span>
                <span className="mt-auto flex items-center gap-1.5 pt-1 text-[9.5px] text-faint">
                  <Avatar person={action.owner} size={15} />
                  {action.owner?.name}
                  <ArrowRight className="ml-auto size-3 text-violet opacity-0 transition-opacity group-hover:opacity-100" />
                </span>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-base-raised/20 px-4 py-2">
            <span className="text-[9.5px] text-faint">No consequential action is written to Atlassian in demo mode.</span>
            <button
              type="button"
              onClick={() => requestAsk("What risks threaten the next release?")}
              className="inline-flex items-center gap-1 text-[10px] font-medium text-violet hover:text-violet-bright"
            >
              Ask for supporting evidence <MessageSquareText className="size-3" />
            </button>
          </div>
        </Card>

        <Card className="xl:col-span-5">
          <div className="flex items-start justify-between gap-3 px-4 py-3">
            <SectionHeading
              title="Recent workspace activity"
              description="Sample events from Jira, Confluence and the context graph."
              icon={Clock3}
            />
            <button
              type="button"
              onClick={() => navigate("graph")}
              className="inline-flex items-center gap-1 text-[10.5px] font-medium text-violet hover:text-violet-bright"
            >
              Explore <ArrowRight className="size-3" />
            </button>
          </div>
          <ol className="border-t border-line px-4 py-2">
            {workspace.activity.slice(0, 5).map((item) => {
              const actor = getPerson(workspace, item.actorId);
              const typeIcon =
                item.type === "confluence" ? FileText : item.type === "decision" ? CheckCircle2 : item.type === "risk" ? ShieldAlert : item.type === "graph" ? Network : GitBranch;
              const TypeIcon = typeIcon;
              return (
                <li key={item.id} className="relative flex gap-2.5 py-1.5">
                  <span className="relative z-10 mt-0.5 flex size-5 items-center justify-center rounded-full border border-line bg-surface-2">
                    <TypeIcon className="size-2.5 text-muted" strokeWidth={1.8} />
                  </span>
                  <button
                    type="button"
                    onClick={() => item.projectId && navigate("project", item.projectId)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <span className="block text-[10.5px] leading-snug text-ink-soft">
                      <span className="font-medium text-ink">{actor?.name}</span> {item.verb}{" "}
                      <span className="text-muted">{item.target}</span>
                    </span>
                    <span className="mt-0.5 flex items-center gap-1.5 text-[9px] text-faint">
                      <span>{item.time}</span>
                      {item.projectId && (
                        <>
                          <span>·</span>
                          <span className="mono">{workspace.projects.find((p) => p.id === item.projectId)?.key}</span>
                        </>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="flex items-center justify-between border-t border-line px-4 py-2 text-[9.5px] text-faint">
            <span className="flex items-center gap-1"><Users className="size-3" /> 8 contributors · 5 teams</span>
            <span className="flex items-center gap-1"><Bot className="size-3" /> Rovo agent scaffolded</span>
          </div>
        </Card>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-3 text-[9.5px] text-faint">
        <span>
          {workspace.name} · {workspace.demo ? "Sample workspace" : "Live workspace"} · {workspace.sampleNote}
        </span>
        <button
          type="button"
          onClick={() => {
            { if (workspace.demo) pushToast({ title: "Overview refreshed", description: "Derived from the current sample records.", tone: "default" }); else reloadLive(); }
          }}
          className="flex items-center gap-1 hover:text-muted"
        >
          <Clock3 className="size-3" /> {workspace.demo ? "Refreshed just now" : live.retrievedAt ? `Retrieved ${formatDateTime(new Date(live.retrievedAt).getTime())}` : "Refresh"}
        </button>
      </div>
    </div>
  );
}


