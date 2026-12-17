import { useMemo, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChevronRight,
  FolderKanban,
  GitBranch,
  LayoutGrid,
  List,
  Network,
  SearchX,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  TriangleAlert,
  Users,
} from "lucide-react";
import { useApp } from "@/store/AppStore";
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  HealthBadge,
  Progress,
  SearchInput,
  Select,
} from "@/components/ui";
import { DemoDataNote, NewInvestigationModal, PageHeader } from "@/components/shared";
import { LiveGate } from "@/components/LiveStatus";
import {
  getPerson,
  getTeam,
  projectStats,
  risksForProject,
  severityCounts,
  workspaceMetrics,
} from "@/lib/selectors";
import { riskScore } from "@/lib/selectors";
import { localStore } from "@/lib/platform";
import type { Health } from "@/types";
import type { InvestigationInput as InvestigationInputType } from "@/lib/investigation";
import { cn } from "@/utils/cn";

type SortMode = "attention" | "progress" | "name" | "target";

const healthRank: Record<Health, number> = { "off-track": 0, "at-risk": 1, planning: 2, "on-track": 3 };

export default function Projects() {
  const { workspace, mode, live, navigate } = useApp();
  const [query, setQuery] = useState("");
  const [health, setHealth] = useState<Health | "all">("all");
  const [team, setTeam] = useState("all");
  const [sort, setSort] = useState<SortMode>("attention");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [investigateOpen, setInvestigateOpen] = useState(false);

  const metrics = useMemo(() => workspaceMetrics(workspace), [workspace]);
  const counts = useMemo(() => severityCounts(workspace.risks.filter((r) => r.status !== "Resolved")), [workspace.risks]);

  const projects = useMemo(() => {
    const q = query.trim().toLowerCase();
    return workspace.projects
      .filter(
        (p) =>
          (!q ||
            `${p.name} ${p.key} ${p.description} ${p.tags.join(" ")}`
              .toLowerCase()
              .includes(q)) &&
          (health === "all" || p.health === health) &&
          (team === "all" || p.teamId === team),
      )
      .sort((a, b) => {
        if (sort === "name") return a.name.localeCompare(b.name);
        if (sort === "progress") return b.progress - a.progress;
        if (sort === "target") return a.targetDate.localeCompare(b.targetDate);
        return healthRank[a.health] - healthRank[b.health] || b.progress - a.progress;
      });
  }, [workspace.projects, query, health, team, sort]);

  const hasFilters = query || health !== "all" || team !== "all" || sort !== "attention";

  const startInvestigation = (input: InvestigationInputType) => {
    localStore.write("pending-investigation", input);
    navigate("investigations");
  };

  if (mode === "live" && live.status !== "ready") {
    return (
      <LiveGate
        eyebrow={<>Workspace <span className="text-line-strong">/</span> <span className="text-muted">Projects</span></>}
        title="Projects"
        description="Explore delivery status, connected context and ownership for each project."
      />
    );
  }

  return (
    <div className="animate-fade-up">
      <NewInvestigationModal
        open={investigateOpen}
        onClose={() => setInvestigateOpen(false)}
        onStart={(input: InvestigationInputType) => startInvestigation(input)}
      />
      <PageHeader
        eyebrow={<>Workspace <span className="text-line-strong">/</span> <span className="text-muted">Projects</span></>}
        title="Project explorer"
        description="Every delivery signal in one place: progress, blockers, ownership, connected knowledge and unresolved dependencies."
        meta={
          <>
            <DemoDataNote>{workspace.projects.length} seeded projects</DemoDataNote>
            <span className="flex items-center gap-1"><GitBranch className="size-3 text-blue" /> {metrics.openIssues} open issues</span>
            <span className="flex items-center gap-1"><Network className="size-3 text-teal" /> {metrics.unresolvedDependencies} unresolved dependencies</span>
            <span className="flex items-center gap-1"><ShieldAlert className="size-3 text-rose" /> {counts.critical + counts.high} high-priority risks</span>
          </>
        }
        actions={
          <Button size="sm" variant="primary" leadingIcon={<Sparkles className="size-3.5" />} onClick={() => setInvestigateOpen(true)}>
            Investigate a project
          </Button>
        }
      />

      <Card className="mb-3">
        <div className="flex flex-col gap-2 px-3 py-2.5 lg:flex-row lg:items-center">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search projects, keys or themes…"
            className="w-full lg:max-w-[300px]"
          />
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="hidden items-center gap-1 pl-1 text-[10px] text-faint sm:flex">
              <SlidersHorizontal className="size-3" /> Filters
            </span>
            <Select value={health} onChange={(e) => setHealth(e.target.value as Health | "all")} aria-label="Filter by health">
              <option value="all">All health</option>
              <option value="on-track">On track</option>
              <option value="at-risk">At risk</option>
              <option value="off-track">Off track</option>
              <option value="planning">Planning</option>
            </Select>
            <Select value={team} onChange={(e) => setTeam(e.target.value)} aria-label="Filter by team">
              <option value="all">All teams</option>
              {workspace.teams.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </Select>
            <Select value={sort} onChange={(e) => setSort(e.target.value as SortMode)} aria-label="Sort projects">
              <option value="attention">Sort: attention</option>
              <option value="progress">Sort: progress</option>
              <option value="target">Sort: target date</option>
              <option value="name">Sort: name</option>
            </Select>
            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setHealth("all");
                  setTeam("all");
                  setSort("attention");
                }}
                className="h-8 rounded-md px-2 text-[10.5px] text-faint hover:bg-surface-2 hover:text-ink"
              >
                Clear
              </button>
            )}
          </div>
          <div className="ml-auto flex items-center gap-1">
            <span className="mr-1 text-[10px] text-faint">
              {projects.length} of {workspace.projects.length}
            </span>
            <div className="flex rounded-lg border border-line bg-base-raised/60 p-0.5">
              <button
                type="button"
                aria-label="Grid view"
                aria-pressed={view === "grid"}
                onClick={() => setView("grid")}
                className={cn("rounded p-1", view === "grid" ? "bg-surface-3 text-ink" : "text-faint hover:text-ink")}
              >
                <LayoutGrid className="size-3.5" />
              </button>
              <button
                type="button"
                aria-label="List view"
                aria-pressed={view === "list"}
                onClick={() => setView("list")}
                className={cn("rounded p-1", view === "list" ? "bg-surface-3 text-ink" : "text-faint hover:text-ink")}
              >
                <List className="size-3.5" />
              </button>
            </div>
          </div>
        </div>
      </Card>

      {projects.length === 0 ? (
        <Card>
          <EmptyState
            icon={SearchX}
            title="No projects match this view"
            description="Adjust the search or filters to reconnect with the project context. Your demo data remains unchanged."
            action={
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setQuery("");
                  setHealth("all");
                  setTeam("all");
                  setSort("attention");
                }}
              >
                Reset filters
              </Button>
            }
          />
        </Card>
      ) : view === "grid" ? (
        <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
          {projects.map((project) => {
            const stats = projectStats(workspace, project.id);
            const owner = getPerson(workspace, project.ownerId);
            const projectTeam = getTeam(workspace, project.teamId);
            const projectRisks = risksForProject(workspace, project.id).filter((r) => r.status !== "Resolved");
            const topRisk = projectRisks.sort((a, b) => riskScore(b) - riskScore(a))[0];
            return (
              <button
                key={project.id}
                type="button"
                onClick={() => navigate("project", project.id)}
                className="card card-hover group flex flex-col p-4 text-left"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-2 text-[10px] font-semibold text-muted">
                      {project.key.slice(0, 2)}
                    </span>
                    <div className="min-w-0">
                      <span className="mono block text-[9px] font-medium tracking-[0.08em] text-faint">{project.key}</span>
                      <span className="mt-0.5 block truncate text-[13px] font-semibold leading-tight text-ink">{project.name}</span>
                    </div>
                  </div>
                  <HealthBadge health={project.health} />
                </div>
                <p className="mt-2.5 line-clamp-2 text-[11px] leading-relaxed text-muted">{project.description}</p>

                <div className="mt-3">
                  <div className="mb-1.5 flex items-center justify-between text-[10px]">
                    <span className="text-faint">Delivery progress</span>
                    <span className="tabular font-medium text-ink-soft">{project.progress}%</span>
                  </div>
                  <Progress
                    value={project.progress}
                    height={5}
                    tone={project.health === "off-track" ? "rose" : project.health === "at-risk" ? "amber" : project.health === "planning" ? "blue" : "violet"}
                  />
                </div>

                <div className="mt-3 grid grid-cols-4 gap-1 rounded-lg border border-line bg-base-raised/50 p-2">
                  {[
                    { label: "Open", value: stats.openIssues, tone: "text-ink-soft" },
                    { label: "Blocked", value: stats.blockedIssues, tone: stats.blockedIssues ? "text-rose" : "text-muted" },
                    { label: "Deps", value: stats.unresolvedDependencies, tone: stats.unresolvedDependencies ? "text-amber" : "text-muted" },
                    { label: "Risks", value: projectRisks.length, tone: projectRisks.length ? "text-amber" : "text-muted" },
                  ].map((stat) => (
                    <div key={stat.label}>
                      <p className={cn("tabular text-[13px] font-semibold leading-tight", stat.tone)}>{stat.value}</p>
                      <p className="truncate text-[8.5px] uppercase tracking-[0.06em] text-faint">{stat.label}</p>
                    </div>
                  ))}
                </div>

                {topRisk ? (
                  <p className="mt-2.5 flex items-start gap-1.5 text-[10px] leading-relaxed text-muted">
                    <TriangleAlert className="mt-0.5 size-3 shrink-0 text-amber" />
                    <span className="line-clamp-1">{topRisk.title}</span>
                  </p>
                ) : (
                  <p className="mt-2.5 flex items-center gap-1.5 text-[10px] text-faint">
                    <span className="size-1.5 rounded-full bg-green" /> No open connected risks
                  </p>
                )}

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-line/70 pt-2.5">
                  <span className="flex min-w-0 items-center gap-2">
                    <Avatar person={owner} size={20} />
                    <span className="min-w-0">
                      <span className="block truncate text-[10px] font-medium text-ink-soft">{owner?.name}</span>
                      <span className="block truncate text-[9px] text-faint">{projectTeam?.name}</span>
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5 text-[9.5px] text-faint">
                    <CalendarDays className="size-3" />
                    {project.targetDate}
                    <ArrowUpRight className="size-3 text-violet opacity-0 transition-opacity group-hover:opacity-100" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="hidden grid-cols-[minmax(180px,1.4fr)_88px_minmax(120px,1fr)_64px_64px_64px_100px_24px] gap-3 border-b border-line bg-base-raised/30 px-4 py-2 text-[9px] font-semibold uppercase tracking-[0.1em] text-faint md:grid">
            <span>Project</span>
            <span>Health</span>
            <span>Progress</span>
            <span className="text-right">Open</span>
            <span className="text-right">Blocked</span>
            <span className="text-right">Deps</span>
            <span>Owner</span>
            <span />
          </div>
          {projects.map((project) => {
            const stats = projectStats(workspace, project.id);
            const owner = getPerson(workspace, project.ownerId);
            return (
              <button
                key={project.id}
                type="button"
                onClick={() => navigate("project", project.id)}
                className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-line/60 px-4 py-2.5 text-left last:border-b-0 hover:bg-surface-2/40 md:grid-cols-[minmax(180px,1.4fr)_88px_minmax(120px,1fr)_64px_64px_64px_100px_24px]"
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-md border border-line bg-surface-2 text-[9px] font-semibold text-muted">
                    {project.key.slice(0, 2)}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[12px] font-medium text-ink">{project.name}</span>
                    <span className="block truncate text-[9.5px] text-faint">{project.key} · {project.tags[0]}</span>
                  </span>
                </span>
                <span className="flex justify-end md:justify-start"><HealthBadge health={project.health} /></span>
                <span className="hidden items-center gap-2 md:flex">
                  <Progress value={project.progress} height={4} className="max-w-[82px]" tone={project.health === "off-track" ? "rose" : project.health === "at-risk" ? "amber" : "violet"} />
                  <span className="tabular w-7 text-[10px] text-muted">{project.progress}%</span>
                </span>
                <span className="tabular hidden text-right text-[11px] text-ink-soft md:block">{stats.openIssues}</span>
                <span className="hidden text-right md:block"><span className={cn("tabular rounded px-1 text-[10px]", stats.blockedIssues ? "bg-rose/10 text-rose" : "text-faint")}>{stats.blockedIssues}</span></span>
                <span className="hidden text-right md:block"><span className={cn("tabular rounded px-1 text-[10px]", stats.unresolvedDependencies ? "bg-amber/10 text-amber" : "text-faint")}>{stats.unresolvedDependencies}</span></span>
                <span className="hidden items-center gap-1.5 md:flex">
                  <Avatar person={owner} size={18} />
                  <span className="truncate text-[10px] text-muted">{owner?.name.split(" ")[0]}</span>
                </span>
                <ChevronRight className="hidden size-3.5 text-faint md:block" />
              </button>
            );
          })}
        </Card>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-base-raised/30 px-3 py-2 text-[9.5px] text-faint">
        <span className="flex items-center gap-1.5">
          <FolderKanban className="size-3" />
          {workspace.demo ? "Project records are derived from the isolated demo workspace. No live Jira projects were queried." : "Projects and counts are retrieved from Jira as the signed-in user; the most recently active projects are analysed in detail."}
        </span>
        <span className="flex items-center gap-3">
          <span className="flex items-center gap-1"><Users className="size-3" /> {workspace.teams.length} fulfilling teams</span>
          <button type="button" onClick={() => navigate("graph")} className="flex items-center gap-1 text-violet hover:text-violet-bright">
            Open context graph <ArrowRight className="size-3" />
          </button>
        </span>
      </div>
    </div>
  );
}
