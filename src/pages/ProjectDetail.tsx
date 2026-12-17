import { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  Circle,
  FileText,
  Flag,
  GitBranch,
  Layers,
  MessageSquareText,
  Network,
  SearchX,
  ShieldAlert,
  Sparkles,
  Target,
  TriangleAlert,
  Users,
} from "lucide-react";
import { useApp } from "@/store/AppStore";
import {
  Avatar,
  AvatarStack,
  Badge,
  Button,
  Card,
  EmptyState,
  HealthBadge,
  Progress,
  SearchInput,
  SectionHeading,
  Select,
  Tabs,
} from "@/components/ui";
import { ConfidenceGauge, DemoDataNote, ExternalSourceNotice, NewInvestigationModal } from "@/components/shared";
import { LiveGate } from "@/components/LiveStatus";
import {
  decisionsForProject,
  dependenciesForProject,
  docSource,
  docsForProject,
  getDependency,
  getDoc,
  getIssue,
  getPerson,
  getProject,
  getTeam,
  goalsForProject,
  issueSource,
  issuesForProject,
  projectConfidence,
  projectStats,
  risksForProject,
} from "@/lib/selectors";
import { riskScore, riskSeverity } from "@/lib/selectors";
import { SEVERITY_META } from "@/lib/risks";
import { localStore } from "@/lib/platform";
import type { IssueStatus } from "@/types";
import type { InvestigationInput } from "@/lib/investigation";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/utils/cn";

type ProjectTab = "overview" | "issues" | "knowledge" | "relationships" | "decisions";

const statusTone: Record<IssueStatus, string> = {
  "To Do": "border-line-strong bg-surface-2 text-muted",
  "In Progress": "border-blue/25 bg-blue/10 text-blue",
  "In Review": "border-violet/25 bg-violet/10 text-violet-bright",
  Blocked: "border-rose/25 bg-rose/10 text-rose",
  Done: "border-green/25 bg-green/10 text-green",
};

export default function ProjectDetail() {
  const { route, workspace, mode, live, navigate, requestAsk, openSource, setGraphFocus } = useApp();
  const project = getProject(workspace, route.id);
  const [tab, setTab] = useState<ProjectTab>("overview");
  const [investigationOpen, setInvestigationOpen] = useState(false);
  const [issueQuery, setIssueQuery] = useState("");
  const [issueStatus, setIssueStatus] = useState<IssueStatus | "all">("all");

  const data = useMemo(() => {
    if (!project) return null;
    const issues = issuesForProject(workspace, project.id);
    const docs = docsForProject(workspace, project.id);
    const decisions = decisionsForProject(workspace, project.id);
    const goals = goalsForProject(workspace, project.id);
    const dependencies = dependenciesForProject(workspace, project.id);
    const risks = risksForProject(workspace, project.id).filter((r) => r.status !== "Resolved");
    const team = getTeam(workspace, project.teamId);
    const owner = getPerson(workspace, project.ownerId);
    const stats = projectStats(workspace, project.id);
    const confidence = projectConfidence(workspace, project.id);
    return { issues, docs, decisions, goals, dependencies, risks, team, owner, stats, confidence };
  }, [project, workspace]);

  if (mode === "live" && live.status !== "ready") {
    return (
      <LiveGate
        eyebrow={<>Workspace <span className="text-line-strong">/</span> <span className="text-muted">Project</span></>}
        title="Project"
        description="Loading project context from Jira and Confluence."
      />
    );
  }

  if (!project || !data) {
    return (
      <div className="mx-auto max-w-2xl py-16">
        <EmptyState
          icon={SearchX}
          title="Project context not found"
          description={`No project matched “${route.id ?? "unknown"}”. Demo records may have changed, or the link is incomplete.`}
          action={<Button size="sm" variant="primary" onClick={() => navigate("projects")}>Back to projects</Button>}
        />
      </div>
    );
  }

  const { issues, docs, decisions, goals, dependencies, risks, team, owner, stats, confidence } = data;
  const blockedIssues = issues.filter((i) => i.status === "Blocked");
  const filteredIssues = issues.filter((issue) => {
    const q = issueQuery.trim().toLowerCase();
    return (
      (!q || `${issue.key} ${issue.summary} ${issue.labels.join(" ")}`.toLowerCase().includes(q)) &&
      (issueStatus === "all" || issue.status === issueStatus)
    );
  });

  const startInvestigation = (input: InvestigationInput) => {
    localStore.write("pending-investigation", input);
    navigate("investigations");
  };

  const openGraph = () => {
    setGraphFocus(`project:${project.id}`);
    navigate("graph");
  };

  return (
    <div className="animate-fade-up">
      <NewInvestigationModal
        open={investigationOpen}
        onClose={() => setInvestigationOpen(false)}
        onStart={startInvestigation}
        defaultProjectId={project.id}
        defaultIssueId={blockedIssues[0]?.id}
      />
      <div className="mb-3 flex flex-wrap items-center gap-1.5 text-[10.5px] text-faint">
        <button type="button" onClick={() => navigate("projects")} className="flex items-center gap-1 hover:text-ink-soft">
          <ArrowLeft className="size-3" /> Projects
        </button>
        <span className="text-line-strong">/</span>
        <span className="mono text-muted">{project.key}</span>
        <DemoDataNote className="ml-auto">Demo project record</DemoDataNote>
      </div>

      <div className="flex flex-col justify-between gap-4 pb-5 lg:flex-row lg:items-start">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.025em] text-ink sm:text-[25px]">{project.name}</h1>
            <HealthBadge health={project.health} />
            <Badge tone="neutral">{project.status}</Badge>
          </div>
          <p className="mt-1.5 max-w-2xl text-[12px] leading-relaxed text-muted">{project.description}</p>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 text-[10.5px]">
            <span className="flex items-center gap-1.5">
              <Avatar person={owner} size={19} />
              <span className="text-ink-soft">{owner?.name}</span>
              <span className="text-faint">· project owner</span>
            </span>
            <span className="flex items-center gap-1.5 text-muted">
              <Users className="size-3 text-faint" /> {team?.name}
            </span>
            <span className="flex items-center gap-1.5 text-muted">
              <CalendarDays className="size-3 text-faint" /> Target {project.targetDate}
            </span>
            {risks.length > 0 && (
              <span className="flex items-center gap-1.5 text-amber">
                <TriangleAlert className="size-3" /> {risks.length} open risk{risks.length === 1 ? "" : "s"}
              </span>
            )}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button size="sm" variant="ghost" leadingIcon={<MessageSquareText className="size-3.5" />} onClick={() => requestAsk(`Why is ${project.name} delayed?`)}>
            Ask
          </Button>
          <Button size="sm" variant="secondary" leadingIcon={<Network className="size-3.5" />} onClick={openGraph}>
            Graph context
          </Button>
          <Button size="sm" variant="primary" leadingIcon={<Sparkles className="size-3.5" />} onClick={() => setInvestigationOpen(true)}>
            Investigate
          </Button>
        </div>
      </div>

      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {[
          { label: "Open issues", value: stats.openIssues, sub: `${issues.length} connected`, tab: "issues" as ProjectTab, tone: "text-ink" },
          { label: "Blocked", value: stats.blockedIssues, sub: "needs evidence", tab: "issues" as ProjectTab, tone: stats.blockedIssues ? "text-rose" : "text-ink" },
          { label: "Dependencies", value: stats.unresolvedDependencies, sub: "unresolved", tab: "relationships" as ProjectTab, tone: stats.unresolvedDependencies ? "text-amber" : "text-ink" },
          { label: "Knowledge", value: stats.docs, sub: "Confluence pages", tab: "knowledge" as ProjectTab, tone: "text-teal" },
          { label: "Decisions", value: stats.decisions, sub: "recorded", tab: "decisions" as ProjectTab, tone: "text-violet-bright" },
        ].map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => setTab(item.tab)}
            className="card card-hover px-3 py-2.5 text-left"
          >
            <span className={cn("tabular block text-[18px] font-semibold leading-none tracking-[-0.03em]", item.tone)}>{item.value}</span>
            <span className="mt-1.5 block text-[10px] font-medium text-ink-soft">{item.label}</span>
            <span className="block text-[9px] text-faint">{item.sub}</span>
          </button>
        ))}
      </div>

      <div className="mb-3 flex items-center justify-between gap-2 border-b border-line">
        <Tabs
          tabs={[
            { id: "overview", label: "Overview" },
            { id: "issues", label: "Jira issues", count: issues.length },
            { id: "knowledge", label: "Knowledge", count: docs.length },
            { id: "relationships", label: "Relationships", count: dependencies.length },
            { id: "decisions", label: "Decisions", count: decisions.length },
          ]}
          value={tab}
          onChange={(next) => setTab(next as ProjectTab)}
          className="pb-1.5"
        />
        <span className="hidden text-[9.5px] text-faint sm:block">Updated {project.lastUpdated}</span>
      </div>

      {tab === "overview" && (
        <div className="grid gap-3 xl:grid-cols-12">
          <Card className="xl:col-span-8">
            <div className="border-b border-line px-4 py-3">
              <SectionHeading title="Delivery summary" description="Observed progress, milestones and success measures." icon={Target} />
            </div>
            <div className="px-4 py-4">
              <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-[10.5px]">
                    <span className="text-muted">Delivery progress</span>
                    <span className="tabular font-medium text-ink">{project.progress}%</span>
                  </div>
                  <Progress value={project.progress} height={6} tone={project.health === "off-track" ? "rose" : project.health === "at-risk" ? "amber" : "violet"} />
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {project.tags.map((tag) => <Badge key={tag} tone="neutral">{tag}</Badge>)}
                  </div>
                </div>
                <div className="flex items-center gap-4 sm:border-l sm:border-line sm:pl-4">
                  <div>
                    <p className="eyebrow">Start</p>
                    <p className="mt-1 text-[11px] font-medium text-ink-soft">{project.startDate}</p>
                  </div>
                  <div>
                    <p className="eyebrow">Target</p>
                    <p className="mt-1 text-[11px] font-medium text-ink-soft">{project.targetDate}</p>
                  </div>
                </div>
              </div>

              <div className="mt-4 grid gap-3 lg:grid-cols-2">
                <div className="rounded-lg border border-line bg-base-raised/40 p-3">
                  <p className="mb-2.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.09em] text-faint">
                    <Flag className="size-3" /> Milestones
                  </p>
                  <ol className="space-y-2.5">
                    {project.milestones.map((milestone, index) => (
                      <li key={milestone.id} className="relative flex gap-2.5">
                        {index < project.milestones.length - 1 && <span className="absolute left-[5px] top-3.5 h-[calc(100%+4px)] w-px bg-line" />}
                        <span
                          className={cn(
                            "relative z-10 mt-0.5 flex size-3 shrink-0 items-center justify-center rounded-full border",
                            milestone.status === "complete"
                              ? "border-green/40 bg-green/15 text-green"
                              : milestone.status === "at-risk"
                                ? "border-amber/40 bg-amber/15"
                                : milestone.status === "active"
                                  ? "border-violet/40 bg-violet/15"
                                  : "border-line-strong bg-surface-2",
                          )}
                        >
                          {milestone.status === "complete" ? <Check className="size-2" /> : milestone.status === "at-risk" ? <TriangleAlert className="size-2 text-amber" /> : <Circle className="size-1 fill-current text-faint" />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className={cn("block text-[11px] leading-tight", milestone.status === "at-risk" ? "font-medium text-amber" : "text-ink-soft")}>{milestone.label}</span>
                          <span className="mt-0.5 block text-[9px] text-faint">{milestone.date} · {milestone.status.replace("-", " ")}</span>
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
                <div className="rounded-lg border border-line bg-base-raised/40 p-3">
                  <p className="mb-2.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.09em] text-faint">
                    <Target className="size-3" /> Goals
                  </p>
                  <div className="space-y-2.5">
                    {goals.map((goal) => (
                      <button
                        key={goal.id}
                        type="button"
                        onClick={() => openSource({ id: `goal:${goal.id}`, kind: "goal", title: goal.title, subtitle: `${goal.quarter} · ${goal.status}`, entityId: goal.id })}
                        className="group block w-full text-left"
                      >
                        <span className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-ink-soft group-hover:text-ink">{goal.title}</span>
                          <Badge tone={goal.status === "On track" ? "green" : goal.status === "At risk" ? "amber" : "rose"}>{goal.status}</Badge>
                        </span>
                        <span className="mt-1 flex items-center gap-2">
                          <Progress value={goal.progress} height={3} tone={goal.status === "Off track" ? "rose" : goal.status === "At risk" ? "amber" : "violet"} className="flex-1" />
                          <span className="tabular w-7 text-right text-[9px] text-faint">{goal.progress}%</span>
                        </span>
                      </button>
                    ))}
                    {goals.length === 0 && <p className="text-[10.5px] text-faint">No connected goals.</p>}
                  </div>
                </div>
              </div>
            </div>
          </Card>

          <div className="space-y-3 xl:col-span-4">
            <Card>
              <div className="border-b border-line px-4 py-3">
                <SectionHeading title="Team ownership" description="Accountability recorded in the context graph." icon={Users} />
              </div>
              <div className="px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <Avatar person={owner} size={32} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-medium text-ink">{owner?.name}</p>
                    <p className="truncate text-[10px] text-faint">{owner?.role} · project owner</p>
                  </div>
                  <Badge tone="violet">Accountable</Badge>
                </div>
                <div className="mt-3 border-t border-line/70 pt-3">
                  <p className="mb-1.5 text-[9.5px] font-semibold uppercase tracking-[0.1em] text-faint">Fulfilling team</p>
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[11.5px] font-medium text-ink-soft">{team?.name}</p>
                      <p className="text-[9.5px] text-faint">{team?.discipline} · lead {getPerson(workspace, team?.leadId)?.name}</p>
                    </div>
                    <AvatarStack people={(team?.memberIds ?? []).map((id) => getPerson(workspace, id)).filter(Boolean).map((p) => p!)} max={3} size={20} />
                  </div>
                </div>
                <div className="mt-3 space-y-1.5">
                  {[
                    { role: "Delivery accountability", person: owner?.name ?? "Unassigned" },
                    { role: "Dependency escalation", person: getPerson(workspace, dependencies[0]?.ownerId)?.name ?? "No owner recorded" },
                    { role: "Knowledge stewardship", person: getPerson(workspace, docs[0]?.authorId)?.name ?? "No author recorded" },
                  ].map((item) => (
                    <div key={item.role} className="flex items-center justify-between gap-2 text-[10px]">
                      <span className="text-faint">{item.role}</span>
                      <span className="text-ink-soft">{item.person}</span>
                    </div>
                  ))}
                </div>
              </div>
            </Card>
            <Card>
              <div className="border-b border-line px-4 py-3">
                <SectionHeading title="Context coverage" description="Evidence density, not a forecast." icon={Layers} />
              </div>
              <div className="flex items-center gap-4 px-4 py-4">
                <ConfidenceGauge value={confidence} label="Coverage" size={98} />
                <div className="min-w-0 flex-1 space-y-1.5 text-[10px]">
                  <div className="flex justify-between gap-2"><span className="text-faint">Jira issues</span><span className="text-ink-soft">{issues.length}</span></div>
                  <div className="flex justify-between gap-2"><span className="text-faint">Confluence pages</span><span className="text-ink-soft">{docs.length}</span></div>
                  <div className="flex justify-between gap-2"><span className="text-faint">Decisions</span><span className="text-ink-soft">{decisions.length}</span></div>
                  <div className="flex justify-between gap-2"><span className="text-faint">Graph relations</span><span className="text-ink-soft">{dependencies.length + decisions.length + issues.length}</span></div>
                </div>
              </div>
              <div className="border-t border-line px-4 py-2">
                <button type="button" onClick={() => setInvestigationOpen(true)} className="flex w-full items-center justify-between text-[10.5px] font-medium text-violet hover:text-violet-bright">
                  Investigate missing context <ArrowRight className="size-3" />
                </button>
              </div>
            </Card>
          </div>

          <Card className="xl:col-span-7">
            <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
              <SectionHeading title="Dependency exposure" description="Recorded gates and the accountable owner." icon={Network} />
              <button type="button" onClick={() => setTab("relationships")} className="text-[10.5px] font-medium text-violet hover:text-violet-bright">All dependencies</button>
            </div>
            <div>
              {dependencies.slice(0, 3).map((dependency) => (
                <button
                  key={dependency.id}
                  type="button"
                  onClick={() => openSource({ id: `graph:${dependency.id}`, kind: "graph", title: dependency.name, subtitle: `${dependency.status} · ${dependency.provider}`, entityId: dependency.id })}
                  className="flex w-full items-start gap-3 border-b border-line/60 px-4 py-2.5 text-left last:border-b-0 hover:bg-surface-2/40"
                >
                  <span className={cn("mt-0.5 flex size-5 shrink-0 items-center justify-center rounded border", dependency.status === "At risk" ? "border-rose/25 bg-rose/10 text-rose" : dependency.status === "Resolved" ? "border-green/25 bg-green/10 text-green" : "border-amber/25 bg-amber/10 text-amber")}>
                    <Network className="size-2.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[11px] font-medium text-ink-soft">{dependency.name}</span>
                    <span className="mt-0.5 block truncate text-[9.5px] text-faint">{dependency.provider} · {getPerson(workspace, dependency.ownerId)?.name} · due {dependency.dueDate}</span>
                  </span>
                  <Badge tone={dependency.status === "Resolved" ? "green" : dependency.status === "At risk" ? "rose" : "amber"}>{dependency.status}</Badge>
                </button>
              ))}
              {dependencies.length === 0 && <EmptyState compact icon={Network} title="No dependencies recorded" description="No graph relationship connects this project to an external gate." />}
            </div>
          </Card>

          <Card className="xl:col-span-5">
            <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
              <SectionHeading title="Decision trail" description="Accepted and proposed context." icon={GitBranch} />
              <button type="button" onClick={() => setTab("decisions")} className="text-[10.5px] font-medium text-violet hover:text-violet-bright">View all</button>
            </div>
            <div>
              {decisions.slice(0, 2).map((decision) => (
                <button
                  key={decision.id}
                  type="button"
                  onClick={() => openSource({ id: `decision:${decision.id}`, kind: "decision", title: decision.title, subtitle: `${decision.status} · ${decision.decidedOn}`, entityId: decision.id })}
                  className="block w-full border-b border-line/60 px-4 py-2.5 text-left last:border-b-0 hover:bg-surface-2/40"
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="text-[11px] font-medium leading-snug text-ink-soft">{decision.title}</span>
                    <Badge tone={decision.status === "Accepted" ? "green" : "violet"}>{decision.status}</Badge>
                  </span>
                  <span className="mt-1 line-clamp-2 block text-[9.5px] leading-relaxed text-faint">{decision.rationale}</span>
                  <span className="mt-1 block text-[9px] text-faint">{getPerson(workspace, decision.authorId)?.name} · {decision.decidedOn}</span>
                </button>
              ))}
              {decisions.length === 0 && <EmptyState compact icon={GitBranch} title="No decisions connected" description="No decision record is linked to this project yet." />}
            </div>
          </Card>
        </div>
      )}

      {tab === "issues" && (
        <div>
          <div className="mb-2.5 flex flex-wrap items-center gap-2">
            <SearchInput value={issueQuery} onChange={setIssueQuery} placeholder="Search Jira issues…" className="w-full sm:max-w-[280px]" />
            <Select value={issueStatus} onChange={(e) => setIssueStatus(e.target.value as IssueStatus | "all")} aria-label="Filter issue status">
              <option value="all">All statuses</option>
              <option value="Blocked">Blocked</option>
              <option value="In Progress">In progress</option>
              <option value="In Review">In review</option>
              <option value="To Do">To do</option>
              <option value="Done">Done</option>
            </Select>
            <span className="ml-auto text-[10px] text-faint">{filteredIssues.length} work items · {workspace.demo ? "sample Jira records" : "retrieved from Jira"}</span>
          </div>
          <Card className="overflow-hidden">
            {filteredIssues.length === 0 ? (
              <EmptyState icon={SearchX} title="No issues match this filter" description="Clear the issue search or status filter to see all connected work items." />
            ) : (
              filteredIssues.map((issue) => (
                <button
                  key={issue.id}
                  type="button"
                  onClick={() => {
                    const source = issueSource(workspace, issue.id);
                    if (source) openSource(source);
                  }}
                  className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-line/60 px-4 py-2.5 text-left last:border-b-0 hover:bg-surface-2/40 sm:grid-cols-[76px_minmax(0,1fr)_92px_84px_92px_auto]"
                >
                  <span className="mono hidden text-[10px] text-blue sm:block">{issue.key}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-[11.5px] font-medium text-ink-soft group-hover:text-ink">{issue.summary}</span>
                    <span className="mt-0.5 flex items-center gap-1.5">
                      <span className="sm:hidden mono text-[9px] text-blue">{issue.key}</span>
                      <span className="text-[9px] text-faint">{issue.type} · {issue.priority} priority</span>
                      {issue.dependencyId && <span className="flex items-center gap-1 text-[9px] text-amber"><TriangleAlert className="size-2.5" /> dependency</span>}
                    </span>
                  </span>
                  <span className={cn("hidden w-fit rounded border px-1.5 py-0.5 text-[9.5px] font-medium sm:block", statusTone[issue.status])}>{issue.status}</span>
                  <span className="hidden items-center gap-1.5 sm:flex">
                    <Avatar person={getPerson(workspace, issue.assigneeId)} size={18} />
                    <span className="truncate text-[9.5px] text-muted">{getPerson(workspace, issue.assigneeId)?.name.split(" ")[0]}</span>
                  </span>
                  <span className="hidden truncate text-[9px] text-faint sm:block">{issue.updated}</span>
                  <span className="text-[10px] text-faint sm:hidden"><Badge tone={issue.status === "Blocked" ? "rose" : "neutral"}>{issue.status}</Badge></span>
                  <ArrowUpRight className="hidden size-3.5 text-faint opacity-0 group-hover:opacity-100 sm:block" />
                </button>
              ))
            )}
          </Card>
          <div className="mt-2 flex justify-between text-[9.5px] text-faint">
            <span>Click an issue to preview its connected context.</span>
            <ExternalSourceNotice />
          </div>
        </div>
      )}

      {tab === "knowledge" && (
        <div>
          {docs.length === 0 ? (
            <Card><EmptyState icon={FileText} title="No connected documentation" description="No Confluence page is linked to this project. Connect a space or link a page to improve evidence coverage." /></Card>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {docs.map((doc) => (
                <Card key={doc.id} className="flex flex-col">
                  <div className="flex items-start gap-2.5 border-b border-line px-4 py-3">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-md border border-teal/20 bg-teal/[0.07] text-teal"><FileText className="size-3.5" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[12px] font-medium leading-snug text-ink">{doc.title}</p>
                      <p className="mt-0.5 text-[9.5px] text-faint">{doc.space} space · v{doc.version} · updated {doc.updated}</p>
                    </div>
                    <Badge tone="teal">Connected</Badge>
                  </div>
                  <p className="px-4 py-3 text-[11px] leading-relaxed text-muted">{doc.excerpt}</p>
                  <div className="mt-auto flex items-center justify-between border-t border-line/70 px-4 py-2">
                    <span className="flex items-center gap-1.5 text-[9.5px] text-faint">
                      <Avatar person={getPerson(workspace, doc.authorId)} size={16} />
                      {getPerson(workspace, doc.authorId)?.name}
                    </span>
                    <Button
                      size="xs"
                      variant="ghost"
                      leadingIcon={<FileText className="size-3" />}
                      onClick={() => {
                        const source = docSource(workspace, doc.id);
                        if (source) openSource(source);
                      }}
                    >
                      Preview page
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}
          <div className="mt-2 flex justify-end"><ExternalSourceNotice /></div>
        </div>
      )}

      {tab === "relationships" && (
        <div className="grid gap-3 xl:grid-cols-12">
          <Card className="xl:col-span-7">
            <div className="border-b border-line px-4 py-3">
              <SectionHeading title="Delivery dependencies" description="Who or what must act before this project can progress." icon={Network} />
            </div>
            <div>
              {dependencies.map((dependency) => {
                const sourceIssue = getIssue(workspace, dependency.sourceIssueId);
                const dep = getDependency(workspace, dependency.id);
                return (
                  <button
                    key={dependency.id}
                    type="button"
                    onClick={() => openSource({ id: `graph:${dependency.id}`, kind: "graph", title: dependency.name, subtitle: `${dependency.status} · ${dependency.provider}`, entityId: dependency.id })}
                    className="block w-full border-b border-line/60 px-4 py-3 text-left last:border-b-0 hover:bg-surface-2/40"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[11.5px] font-medium text-ink-soft">{dependency.name}</p>
                      <Badge tone={dependency.status === "Resolved" ? "green" : dependency.status === "At risk" ? "rose" : "amber"}>{dependency.status}</Badge>
                    </div>
                    <p className="mt-1 text-[10px] leading-relaxed text-muted">{dependency.description}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[9px] text-faint">
                      <span className="flex items-center gap-1"><Avatar person={getPerson(workspace, dependency.ownerId)} size={14} /> {getPerson(workspace, dependency.ownerId)?.name}</span>
                      <span>Provider: {dependency.provider}</span>
                      <span>Due {dependency.dueDate}</span>
                      {sourceIssue && <span className="mono text-blue">{sourceIssue.key}</span>}
                      {dep?.external && <Badge tone="neutral">External</Badge>}
                    </div>
                  </button>
                );
              })}
              {dependencies.length === 0 && <EmptyState icon={Network} title="No dependency relationships" description="No unresolved delivery gate was retrieved for this project." />}
            </div>
          </Card>
          <div className="space-y-3 xl:col-span-5">
            <Card>
              <div className="border-b border-line px-4 py-3">
                <SectionHeading title="Teams & people" description="Ownership and accountability nearby." icon={Users} />
              </div>
              <div className="px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex size-7 items-center justify-center rounded-md border border-violet/20 bg-violet/[0.08] text-[10px] text-violet">{team?.name.slice(0, 1)}</span>
                    <div>
                      <p className="text-[11.5px] font-medium text-ink-soft">{team?.name}</p>
                      <p className="text-[9px] text-faint">{team?.memberIds.length} recorded members</p>
                    </div>
                  </div>
                  <Badge tone="violet">Fulfilling team</Badge>
                </div>
                <div className="mt-3 space-y-1.5">
                  {[owner, getPerson(workspace, team?.leadId), ...(team?.memberIds ?? []).map((id) => getPerson(workspace, id))].filter((p, i, arr) => p && arr.findIndex((q) => q?.id === p.id) === i).slice(0, 4).map((person) => person && (
                    <button
                      key={person.id}
                      type="button"
                      onClick={() => openSource({ id: `team:${person.id}`, kind: "team", title: person.name, subtitle: person.role, entityId: person.id })}
                      className="flex w-full items-center gap-2 rounded-md px-1 py-1 text-left hover:bg-surface-2/60"
                    >
                      <Avatar person={person} size={21} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[10.5px] text-ink-soft">{person.name}</span>
                        <span className="block truncate text-[9px] text-faint">{person.role}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </Card>
            <Card>
              <div className="border-b border-line px-4 py-3">
                <SectionHeading title="Graph entry point" description="Explore this project's full connected context." icon={Network} />
              </div>
              <div className="px-4 py-3">
                <p className="text-[10.5px] leading-relaxed text-muted">
                  {issues.length + docs.length + decisions.length + dependencies.length + goals.length} connected records are normalized for this project. Select any node to inspect its source and relationships.
                </p>
                <Button size="sm" variant="secondary" className="mt-3 w-full" leadingIcon={<Network className="size-3.5" />} onClick={openGraph}>
                  Open knowledge graph
                </Button>
              </div>
            </Card>
          </div>
        </div>
      )}

      {tab === "decisions" && (
        <div>
          {decisions.length === 0 ? (
            <Card><EmptyState icon={GitBranch} title="No connected decision records" description="ContextPilot could not retrieve a decision that affects this project. Do not infer one from activity alone." /></Card>
          ) : (
            <div className="space-y-2.5">
              {decisions.map((decision) => {
                const doc = getDoc(workspace, decision.docId);
                return (
                  <Card key={decision.id} className="p-4">
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                      <div className="flex min-w-0 gap-3">
                        <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md border border-violet/20 bg-violet/[0.07] text-violet"><GitBranch className="size-3.5" /></span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-[12.5px] font-medium text-ink">{decision.title}</h3>
                            <Badge tone={decision.status === "Accepted" ? "green" : decision.status === "Superseded" ? "neutral" : "violet"}>{decision.status}</Badge>
                            <Badge tone="neutral">{decision.impact} impact</Badge>
                          </div>
                          <p className="mt-1.5 max-w-3xl text-[11px] leading-relaxed text-muted">{decision.rationale}</p>
                          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[9.5px] text-faint">
                            <span className="flex items-center gap-1.5"><Avatar person={getPerson(workspace, decision.authorId)} size={15} /> {getPerson(workspace, decision.authorId)?.name}</span>
                            <span>{decision.decidedOn}</span>
                            <span>{decision.projectIds.map((id) => workspace.projects.find((p) => p.id === id)?.key).filter(Boolean).join(" · ")}</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1.5">
                        {doc && (
                          <Button size="xs" variant="ghost" leadingIcon={<FileText className="size-3" />} onClick={() => {
                            const source = docSource(workspace, doc.id);
                            if (source) openSource(source);
                          }}>
                            {doc.space} · v{doc.version}
                          </Button>
                        )}
                        {decision.issueIds.length > 0 && (
                          <span className="mono flex items-center gap-1 text-[9px] text-blue">
                            <GitBranch className="size-2.5" /> {decision.issueIds.map((id) => getIssue(workspace, id)?.key).filter(Boolean).join(", ")}
                          </span>
                        )}
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
          <div className="mt-3 flex items-center justify-between rounded-lg border border-line bg-base-raised/30 px-3 py-2 text-[9.5px] text-faint">
            <span>Decision records come from connected Confluence pages and are not inferred from Jira history alone.</span>
            <button type="button" onClick={() => requestAsk(`What decisions affect ${blockedIssues[0]?.key ?? project.key}?`)} className="flex items-center gap-1 text-violet hover:text-violet-bright">
              Ask about decisions <MessageSquareText className="size-3" />
            </button>
          </div>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-3 text-[9.5px] text-faint">
        <span>{workspace.demo ? "Project data shown from the isolated sample workspace · no live Jira API request made." : `Project data retrieved from Jira as the signed-in user${live.retrievedAt ? ` ${formatDateTime(new Date(live.retrievedAt).getTime())}` : ""}.`}</span>
        <span className="flex items-center gap-2">
          <span className="flex items-center gap-1"><ShieldAlert className="size-3" /> Max exposure {risks.length ? Math.max(...risks.map(riskScore)) : 0}/100</span>
          <span className={cn("flex items-center gap-1", riskSeverity(risks[0] ?? workspace.risks[0]) === "critical" && risks.length > 0 ? "text-rose" : "text-faint")}>
            {risks.length ? `${SEVERITY_META[riskSeverity(risks[0])].label} risk connected` : "No open risk"}
          </span>
        </span>
      </div>
    </div>
  );
}
