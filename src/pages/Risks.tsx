import { useMemo, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  GitBranch,
  Info,
  MessageSquareText,
  Network,
  RefreshCw,
  SearchX,
  ShieldAlert,
  Sparkles,
  Target,
  TriangleAlert,
  XCircle,
} from "lucide-react";
import { useApp } from "@/store/AppStore";
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  Progress,
  SearchInput,
  SectionHeading,
  Select,
} from "@/components/ui";
import { DemoDataNote, NewInvestigationModal, PageHeader } from "@/components/shared";
import { LiveGate } from "@/components/LiveStatus";
import { getPerson, getProject, riskScore, riskSeverity } from "@/lib/selectors";
import { RISK_METHOD, SEVERITY_META, riskCounts, sortRisks } from "@/lib/risks";
import { localStore } from "@/lib/platform";
import type { RiskSeverity, RiskStatus } from "@/types";
import type { InvestigationInput } from "@/lib/investigation";
import { cn } from "@/utils/cn";

type StatusFilter = "active" | "all" | RiskStatus;

const statusOptions: RiskStatus[] = ["Open", "Monitoring", "Mitigating", "Resolved"];

const statusTone: Record<RiskStatus, string> = {
  Open: "border-rose/25 bg-rose/10 text-rose",
  Monitoring: "border-blue/25 bg-blue/10 text-blue",
  Mitigating: "border-amber/25 bg-amber/10 text-amber",
  Resolved: "border-green/25 bg-green/10 text-green",
};

function ExposureMap({ risks }: { risks: ReturnType<typeof useApp>["risks"] }) {
  const cells: { likelihood: number; impact: number; risks: typeof risks }[] = [];
  for (let likelihood = 5; likelihood >= 1; likelihood -= 1) {
    for (let impact = 1; impact <= 5; impact += 1) {
      cells.push({
        likelihood,
        impact,
        risks: risks.filter((r) => r.likelihood === likelihood && r.impact === impact && r.status !== "Resolved"),
      });
    }
  }
  return (
    <div>
      <div className="flex gap-2">
        <div className="flex h-[132px] flex-col justify-between pb-4 text-[8px] text-faint">
          <span>Likely 5</span>
          <span>3</span>
          <span>Rare 1</span>
        </div>
        <div className="flex-1">
          <div className="grid grid-cols-5 gap-1">
            {cells.map((cell) => {
              const score = cell.likelihood * cell.impact * 4;
              const tone = score >= 64 ? "bg-rose/25 border-rose/30" : score >= 40 ? "bg-amber/20 border-amber/25" : score >= 20 ? "bg-blue/15 border-blue/20" : "bg-surface-2 border-line";
              return (
                <div
                  key={`${cell.likelihood}-${cell.impact}`}
                  className={cn("relative flex h-[24px] items-center justify-center rounded border", tone)}
                  title={`Likelihood ${cell.likelihood} × impact ${cell.impact} = score ${score}${cell.risks.length ? `\n${cell.risks.map((r) => r.title).join("\n")}` : ""}`}
                >
                  {cell.risks.length > 0 ? (
                    <span className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-[#0b1320] px-1 text-[8.5px] font-semibold text-ink ring-1 ring-white/10">
                      {cell.risks.length}
                    </span>
                  ) : (
                    <span className="size-1 rounded-full bg-white/10" />
                  )}
                </div>
              );
            })}
          </div>
          <div className="mt-1.5 grid grid-cols-5 gap-1 text-center text-[8px] text-faint">
            <span>Impact 1</span><span>2</span><span>3</span><span>4</span><span>5 Severe</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Risks() {
  const { workspace, risks, mode, live, navigate, requestAsk, updateRiskStatus, preferences } = useApp();
  const [query, setQuery] = useState("");
  const [projectFilter, setProjectFilter] = useState("all");
  const [severityFilter, setSeverityFilter] = useState<RiskSeverity | "all">("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("active");
  const [sort, setSort] = useState<"score" | "recent" | "project">(preferences.riskDefaultSort);
  const [expandedId, setExpandedId] = useState<string | null>("risk-eu-latency");
  const [investigationOpen, setInvestigationOpen] = useState(false);
  const [investigationProject, setInvestigationProject] = useState<string | undefined>();
  const [refreshing, setRefreshing] = useState(false);

  const counts = riskCounts(workspace);
  const openRisks = risks.filter((r) => r.status !== "Resolved");
  const averageScore = openRisks.length ? Math.round(openRisks.reduce((sum, risk) => sum + riskScore(risk), 0) / openRisks.length) : 0;
  const affectedProjectCount = new Set(openRisks.flatMap((risk) => risk.projectIds)).size;
  const evidenceCount = openRisks.reduce((sum, risk) => sum + risk.evidence.length, 0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const result = risks.filter((risk) => {
      const statusMatches =
        statusFilter === "all" ? true : statusFilter === "active" ? risk.status !== "Resolved" : risk.status === statusFilter;
      return (
        statusMatches &&
        (severityFilter === "all" || riskSeverity(risk) === severityFilter) &&
        (projectFilter === "all" || risk.projectIds.includes(projectFilter)) &&
        (!q || `${risk.title} ${risk.category} ${risk.explanation} ${risk.evidence.join(" ")}`.toLowerCase().includes(q))
      );
    });
    return sortRisks(result, sort);
  }, [risks, query, projectFilter, severityFilter, statusFilter, sort]);

  const startInvestigation = (input: InvestigationInput) => {
    localStore.write("pending-investigation", input);
    navigate("investigations");
  };

  const openRiskInvestigation = (projectId?: string) => {
    setInvestigationProject(projectId);
    setInvestigationOpen(true);
  };

  const resetFilters = () => {
    setQuery("");
    setProjectFilter("all");
    setSeverityFilter("all");
    setStatusFilter("active");
    setSort("score");
  };

  const severityData = (["critical", "high", "medium", "low"] as RiskSeverity[]).map((severity) => ({
    severity,
    count: counts[severity],
  }));
  const total = severityData.reduce((sum, item) => sum + item.count, 0);
  let running = 0;
  const gradient = severityData
    .map((item) => {
      const start = total ? (running / total) * 360 : 0;
      running += item.count;
      const end = total ? (running / total) * 360 : 0;
      const colors = { critical: "#f4708b", high: "#f2b75c", medium: "#58a6ff", low: "#5f6d87" };
      return `${colors[item.severity]} ${start}deg ${end}deg`;
    })
    .join(", ");

  const refresh = () => {
    setRefreshing(true);
    window.setTimeout(() => {
      setRefreshing(false);
      setSort("score");
    }, 550);
  };

  if (mode === "live" && live.status !== "ready") {
    return (
      <LiveGate
        eyebrow={<>Workspace <span className="text-line-strong">/</span> <span className="text-muted">Risks</span></>}
        title="Risks"
        description="Severity, evidence and mitigation for connected delivery risks."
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
        eyebrow={<>Intelligence <span className="text-line-strong">/</span> <span className="text-muted">Risks</span></>}
        title="Risk & impact center"
        description="Deterministic exposure signals, supported by citable evidence. Scores prioritize attention; they are not statistically validated predictions."
        meta={
          <>
            <DemoDataNote>{openRisks.length} open sample risks</DemoDataNote>
            <span className="flex items-center gap-1"><ShieldAlert className="size-3 text-rose" /> {counts.critical} critical</span>
            <span className="flex items-center gap-1"><TriangleAlert className="size-3 text-amber" /> {counts.high} high</span>
            <span className="flex items-center gap-1"><Network className="size-3 text-teal" /> {affectedProjectCount} projects affected</span>
          </>
        }
        actions={
          <>
            <Button size="sm" variant="secondary" leadingIcon={<MessageSquareText className="size-3.5" />} onClick={() => requestAsk("What risks threaten the next release?")}>
              Ask about risks
            </Button>
            <Button size="sm" variant="primary" leadingIcon={<Sparkles className="size-3.5" />} onClick={() => openRiskInvestigation(openRisks[0]?.projectIds[0])}>
              Investigate exposure
            </Button>
          </>
        }
      />

      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { severity: "critical" as RiskSeverity, label: "Critical exposure", icon: XCircle, hint: "score ≥ 64" },
          { severity: "high" as RiskSeverity, label: "High exposure", icon: TriangleAlert, hint: "score 40–63" },
          { severity: "medium" as RiskSeverity, label: "Medium exposure", icon: ShieldAlert, hint: "score 20–39" },
          { severity: "low" as RiskSeverity, label: "Low exposure", icon: CheckCircle2, hint: "score < 20" },
        ].map((item) => {
          const active = severityFilter === item.severity;
          return (
            <button
              key={item.severity}
              type="button"
              aria-pressed={active}
              onClick={() => setSeverityFilter(active ? "all" : item.severity)}
              className={cn(
                "card card-hover flex items-center gap-3 px-3.5 py-3 text-left",
                active && "border-violet/40 bg-violet/[0.04]",
              )}
            >
              <span className={cn("flex size-8 items-center justify-center rounded-lg border", SEVERITY_META[item.severity].tone)}>
                <item.icon className="size-4" strokeWidth={1.8} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="tabular block text-[20px] font-semibold leading-none tracking-[-0.03em] text-ink">{counts[item.severity]}</span>
                <span className="mt-1 block text-[10.5px] font-medium text-ink-soft">{item.label}</span>
                <span className="block text-[8.5px] text-faint">{item.hint}</span>
              </span>
              <span className="text-[9px] text-faint">{active ? "Filtered" : "Filter"}</span>
            </button>
          );
        })}
      </div>

      <Card className="mt-3 mb-3">
        <div className="flex flex-col gap-2 px-3 py-2.5 lg:flex-row lg:items-center">
          <SearchInput value={query} onChange={setQuery} placeholder="Search risks and evidence…" className="w-full lg:max-w-[260px]" />
          <Select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)} aria-label="Filter by project">
            <option value="all">All projects</option>
            {workspace.projects.map((p) => <option key={p.id} value={p.id}>{p.key} — {p.name}</option>)}
          </Select>
          <Select value={severityFilter} onChange={(e) => setSeverityFilter(e.target.value as RiskSeverity | "all")} aria-label="Filter by severity">
            <option value="all">All severities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </Select>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as StatusFilter)} aria-label="Filter by status">
            <option value="active">Active risks</option>
            <option value="all">All statuses</option>
            {statusOptions.map((status) => <option key={status} value={status}>{status}</option>)}
          </Select>
          <Select value={sort} onChange={(e) => setSort(e.target.value as "score" | "recent" | "project")} aria-label="Sort risks">
            <option value="score">Sort: exposure score</option>
            <option value="recent">Sort: most recent</option>
            <option value="project">Sort: title</option>
          </Select>
          <div className="ml-auto flex items-center gap-1.5">
            <span className="text-[10px] text-faint">{filtered.length} shown</span>
            {(query || projectFilter !== "all" || severityFilter !== "all" || statusFilter !== "active" || sort !== "score") && (
              <button type="button" onClick={resetFilters} className="h-8 px-2 text-[10.5px] text-faint hover:text-ink">Clear</button>
            )}
            <button
              type="button"
              onClick={refresh}
              className="flex h-8 items-center gap-1.5 rounded-md px-2 text-[10.5px] text-muted hover:bg-surface-2 hover:text-ink"
            >
              <RefreshCw className={cn("size-3", refreshing && "animate-spin")} /> Re-rank
            </button>
          </div>
        </div>
      </Card>

      <div className="grid gap-3 xl:grid-cols-12">
        <div className="space-y-2.5 xl:col-span-8">
          {filtered.length === 0 ? (
            <Card>
              <EmptyState
                icon={SearchX}
                title="No risks match this evidence view"
                description="Try another severity or status. ContextPilot does not manufacture a risk when retrieval returns no evidence."
                action={<Button size="sm" variant="secondary" onClick={resetFilters}>Reset risk filters</Button>}
              />
            </Card>
          ) : (
            filtered.map((risk) => {
              const severity = riskSeverity(risk);
              const meta = SEVERITY_META[severity];
              const score = riskScore(risk);
              const expanded = expandedId === risk.id;
              const owner = getPerson(workspace, risk.ownerId);
              const affected = risk.projectIds.map((id) => getProject(workspace, id)).filter(Boolean);
              return (
                <Card key={risk.id} className={cn("overflow-hidden transition-colors", expanded && "border-line-strong")}>
                  <button
                    type="button"
                    onClick={() => setExpandedId(expanded ? null : risk.id)}
                    aria-expanded={expanded}
                    className="flex w-full items-start gap-3 px-4 py-3 text-left"
                  >
                    <span className={cn("mt-0.5 flex size-8 shrink-0 flex-col items-center justify-center rounded-lg border font-semibold leading-none", meta.tone)}>
                      <span className="tabular text-[13px]">{score}</span>
                      <span className="mt-0.5 text-[6.5px] font-medium uppercase tracking-[0.06em] opacity-80">score</span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[12.5px] font-medium leading-snug text-ink">{risk.title}</span>
                        <Badge tone={severity === "critical" ? "rose" : severity === "high" ? "amber" : severity === "medium" ? "blue" : "neutral"}>{meta.label}</Badge>
                        <span className={cn("rounded border px-1.5 py-0.5 text-[9px] font-medium", statusTone[risk.status])}>{risk.status}</span>
                      </span>
                      <span className="mt-1 block line-clamp-2 text-[10.5px] leading-relaxed text-muted">{risk.explanation}</span>
                      <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[9px] text-faint">
                        <span className="flex items-center gap-1">{affected.map((p) => <Badge key={p?.id} tone="neutral">{p?.key}</Badge>)}</span>
                        <span className="flex items-center gap-1"><GitBranch className="size-2.5 text-blue" /> {risk.issueIds.map((id) => workspace.issues.find((i) => i.id === id)?.key).filter(Boolean).join(", ")}</span>
                        <span>{risk.category}</span>
                        <span className="flex items-center gap-1"><Avatar person={owner} size={13} /> {owner?.name}</span>
                        <span className="flex items-center gap-1"><Info className="size-2.5" /> {risk.evidence.length} evidence items</span>
                      </span>
                    </span>
                    <ChevronDown className={cn("mt-1 size-4 shrink-0 text-faint transition-transform", expanded && "rotate-180")} />
                  </button>
                  {expanded && (
                    <div className="animate-enter border-t border-line px-4 py-3.5">
                      <div className="grid gap-4 md:grid-cols-2">
                        <div>
                          <p className="mb-2 flex items-center gap-1.5 text-[9.5px] font-semibold uppercase tracking-[0.1em] text-faint">
                            <CheckCircle2 className="size-3 text-green" /> Observed evidence
                          </p>
                          <ul className="space-y-1.5">
                            {risk.evidence.map((item) => (
                              <li key={item} className="flex gap-2 text-[10.5px] leading-relaxed text-ink-soft">
                                <span className="mt-[6px] size-1 shrink-0 rounded-full bg-green/80" /> {item}
                              </li>
                            ))}
                          </ul>
                          <div className="mt-2.5 flex flex-wrap gap-1.5">
                            {risk.sourceIds.map((sourceId) => {
                              const source =
                                sourceId.startsWith("doc-")
                                  ? workspace.docs.find((d) => d.id === sourceId)
                                  : workspace.issues.find((i) => i.id === sourceId);
                              if (!source) return null;
                              return (
                                <button
                                  key={sourceId}
                                  type="button"
                                  onClick={() => navigate("project", "title" in source ? source.projectIds[0] : source.projectId)}
                                  className="flex items-center gap-1 rounded border border-line bg-surface-2 px-1.5 py-0.5 text-[9px] text-muted hover:border-violet/40 hover:text-ink"
                                >
                                  {"space" in source ? <Network className="size-2.5 text-teal" /> : <GitBranch className="size-2.5 text-blue" />}
                                  {"space" in source ? source.title : source.key}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        <div>
                          <p className="mb-2 flex items-center gap-1.5 text-[9.5px] font-semibold uppercase tracking-[0.1em] text-faint">
                            <Target className="size-3 text-violet" /> Potential impact
                          </p>
                          <p className="text-[10.5px] leading-relaxed text-ink-soft">{risk.consequence}</p>
                          <p className="mb-2 mt-3 flex items-center gap-1.5 text-[9.5px] font-semibold uppercase tracking-[0.1em] text-faint">
                            <Sparkles className="size-3 text-violet" /> Recommended mitigation
                          </p>
                          <p className="text-[10.5px] leading-relaxed text-ink-soft">{risk.mitigation}</p>
                        </div>
                      </div>

                      {risk.basis && (
            <p className="mb-3 rounded-md border border-violet/20 bg-violet/[0.05] px-2.5 py-2 text-[10px] leading-relaxed text-ink-soft">
              <span className="font-semibold text-violet">How this score was derived: </span>
              {risk.basis}
            </p>
          )}
          <div className="mt-3 grid gap-3 rounded-lg border border-line bg-base-raised/40 p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-center">
                        <div>
                          <div className="mb-1 flex justify-between text-[9px]"><span className="text-faint">Likelihood</span><span className="text-ink-soft">{risk.likelihood}/5</span></div>
                          <Progress value={(risk.likelihood / 5) * 100} height={3} tone="blue" />
                        </div>
                        <div>
                          <div className="mb-1 flex justify-between text-[9px]"><span className="text-faint">Impact</span><span className="text-ink-soft">{risk.impact}/5</span></div>
                          <Progress value={(risk.impact / 5) * 100} height={3} tone="amber" />
                        </div>
                        <div className="text-[9px] text-faint sm:text-right">
                          <span className="mono block text-[10px] text-ink-soft">{risk.likelihood} × {risk.impact} × 4 = {score}</span>
                          Heuristic, not a probability
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[9.5px] text-faint">Status</span>
                          <Select
                            value={risk.status}
                            onChange={(event) => updateRiskStatus(risk.id, event.target.value as RiskStatus)}
                            aria-label={`Update status for ${risk.title}`}
                            className="[&_select]:h-7 [&_select]:text-[10px]"
                          >
                            {statusOptions.map((status) => <option key={status} value={status}>{status}</option>)}
                          </Select>
                        </div>
                        <Button size="xs" variant="secondary" leadingIcon={<Sparkles className="size-3" />} onClick={() => openRiskInvestigation(risk.projectIds[0])}>
                          Investigate affected project
                        </Button>
                        <Button size="xs" variant="ghost" leadingIcon={<MessageSquareText className="size-3" />} onClick={() => requestAsk(`What risks threaten ${getProject(workspace, risk.projectIds[0])?.name ?? "the next release"}?`)}>
                          Ask for context
                        </Button>
                        <span className="ml-auto flex items-center gap-1 text-[8.5px] text-faint">
                          <span className="size-1.5 rounded-full bg-amber" /> Status changes are kept in this app only; no Jira field is changed
                        </span>
                      </div>
                    </div>
                  )}
                </Card>
              );
            })
          )}
          <div className="flex items-center justify-between rounded-lg border border-line bg-base-raised/30 px-3 py-2 text-[9.5px] text-faint">
            <span>Risk scores are recomputed from likelihood × impact × 4. No predictive model was used.</span>
            <button type="button" onClick={() => navigate("graph")} className="flex items-center gap-1 text-violet hover:text-violet-bright">
              Trace evidence <ArrowRight className="size-3" />
            </button>
          </div>
        </div>

        <div className="space-y-3 xl:col-span-4">
          <Card data-tour="risks" className="xl:sticky xl:top-[71px]">
            <div className="border-b border-line px-4 py-3">
              <SectionHeading title="Exposure overview" description="Distribution of open risks across this sample workspace." icon={ShieldAlert} />
            </div>
            <div className="px-4 py-4">
              <div className="flex items-center gap-4">
                <div
                  className="relative flex size-[94px] shrink-0 items-center justify-center rounded-full"
                  style={{ background: total ? `conic-gradient(${gradient})` : "#1b263c" }}
                  role="img"
                  aria-label={`${total} open risks by severity`}
                >
                  <div className="flex size-[70px] flex-col items-center justify-center rounded-full border border-line bg-[#0d1524]">
                    <span className="tabular text-[20px] font-semibold leading-none text-ink">{total}</span>
                    <span className="mt-0.5 text-[8px] uppercase tracking-[0.08em] text-faint">open</span>
                  </div>
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  {severityData.map((item) => (
                    <div key={item.severity} className="flex items-center gap-2">
                      <span className={cn("size-1.5 shrink-0 rounded-full", SEVERITY_META[item.severity].dot)} />
                      <span className="flex-1 capitalize text-[10px] text-muted">{item.severity}</span>
                      <span className="tabular text-[10.5px] font-medium text-ink-soft">{item.count}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-1.5">
                <div className="rounded-md border border-line bg-base-raised/50 p-2.5">
                  <p className="tabular text-[16px] font-semibold leading-none text-ink">{averageScore}</p>
                  <p className="mt-1 text-[8.5px] uppercase tracking-[0.08em] text-faint">Avg. score</p>
                </div>
                <div className="rounded-md border border-line bg-base-raised/50 p-2.5">
                  <p className="tabular text-[16px] font-semibold leading-none text-ink">{evidenceCount}</p>
                  <p className="mt-1 text-[8.5px] uppercase tracking-[0.08em] text-faint">Evidence items</p>
                </div>
              </div>
              <div className="mt-4">
                <p className="mb-2 text-[9.5px] font-semibold uppercase tracking-[0.1em] text-faint">Exposure map</p>
                <ExposureMap risks={risks} />
              </div>
            </div>
            <div className="border-t border-line px-4 py-2.5">
              <button type="button" onClick={() => navigate("projects")} className="flex w-full items-center justify-between text-[10.5px] font-medium text-violet hover:text-violet-bright">
                Review affected projects <ArrowRight className="size-3" />
              </button>
            </div>
          </Card>

          <Card>
            <div className="flex items-start justify-between gap-2 border-b border-line px-4 py-3">
              <SectionHeading title={RISK_METHOD.title} description="Transparent by design." icon={Info} />
              <Badge tone="amber">MVP</Badge>
            </div>
            <div className="px-4 py-3">
              <div className="rounded-md border border-line bg-base-raised/50 px-2.5 py-2">
                <p className="mono text-[10.5px] text-ink-soft">{RISK_METHOD.formula}</p>
                <p className="mt-1 text-[9px] text-faint">Produces a bounded score from {RISK_METHOD.range}.</p>
              </div>
              <div className="mt-2.5 space-y-1.5">
                {RISK_METHOD.thresholds.map((item) => (
                  <div key={item.label} className="flex items-center justify-between text-[10px]">
                    <span className="flex items-center gap-1.5">
                      <span className={cn("size-1.5 rounded-full", SEVERITY_META[item.label.toLowerCase() as RiskSeverity].dot)} />
                      <span className={item.tone}>{item.label}</span>
                    </span>
                    <span className="mono text-[9.5px] text-faint">{item.label === "Critical" ? "64–100" : item.label === "High" ? "40–63" : item.label === "Medium" ? "20–39" : "4–19"}</span>
                  </div>
                ))}
              </div>
              <p className="mt-3 rounded-md border border-line bg-base-raised/40 px-2.5 py-2 text-[9.5px] leading-relaxed text-faint">
                {RISK_METHOD.disclaimer}
              </p>
              {!workspace.demo && (
                <p className="mt-2 text-[9.5px] leading-relaxed text-faint">
                  For live data, impact comes from the Jira priority and likelihood from how long the blocked issue has gone without an update and whether its blocking cause is recorded.
                
              </p>
              )}
            </div>
          </Card>

          <Card>
            <div className="border-b border-line px-4 py-3">
              <SectionHeading title="Evidence coverage" description="What supports these signals." icon={Network} />
            </div>
            <div className="space-y-2 px-4 py-3 text-[10px]">
              {[
                { label: "Jira issues referenced", value: new Set(openRisks.flatMap((r) => r.issueIds)).size, icon: GitBranch },
                { label: "Confluence sources", value: new Set(openRisks.flatMap((r) => r.sourceIds.filter((id) => id.startsWith("doc-")))).size, icon: Network },
                { label: "Projects affected", value: affectedProjectCount, icon: Target },
                { label: "Unresolved dependencies", value: workspace.dependencies.filter((d) => d.status !== "Resolved").length, icon: Network },
              ].map((item) => (
                <div key={item.label} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-faint"><item.icon className="size-3" /> {item.label}</span>
                  <span className="tabular font-medium text-ink-soft">{item.value}</span>
                </div>
              ))}
            </div>
            <div className="border-t border-line px-4 py-2">
              <button type="button" onClick={() => navigate("investigations")} className="flex w-full items-center justify-between text-[10.5px] font-medium text-violet hover:text-violet-bright">
                Start evidence review <ArrowUpRight className="size-3" />
              </button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
