import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCircle2,
  CircleAlert,
  Clock3,
  Copy,
  Download,
  FileJson,
  FileText,
  GitBranch,
  Info,
  Layers,
  Loader2,
  MessageSquareText,
  Network,
  Play,
  Plus,
  ShieldAlert,
  Sparkles,
  Target,
  Users,
} from "lucide-react";
import { useApp } from "@/store/AppStore";
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  Progress,
  SectionHeading,
} from "@/components/ui";
import { DemoDataNote, LoadingSteps, NewInvestigationModal, PageHeader } from "@/components/shared";
import { LiveGate } from "@/components/LiveStatus";
import { runLiveInvestigation } from "@/lib/liveClient";
import { SourcePills } from "@/components/SourcePreview";
import { generateInvestigation, reportToMarkdown, type InvestigationInput } from "@/lib/investigation";
import { getPerson, getProject } from "@/lib/selectors";
import { downloadFile, formatDateTime } from "@/lib/format";
import { localStore } from "@/lib/platform";
import type { Investigation } from "@/types";
import { cn } from "@/utils/cn";

const retrievalSteps = [
  "Retrieving connected Jira work items",
  "Reading Confluence knowledge and decision records",
  "Traversing Teamwork Graph relationships",
  "Synthesizing evidence and confidence",
];

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 60_000) return "just now";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return `${Math.floor(diff / 86_400_000)}d ago`;
}

function ReportSection({
  title,
  description,
  icon: Icon,
  tone = "default",
  action,
  children,
}: {
  title: string;
  description?: string;
  icon: typeof FileText;
  tone?: "default" | "amber";
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card className={cn(tone === "amber" && "border-amber/25")}>
      <div className={cn("flex items-start justify-between gap-3 border-b px-4 py-3", tone === "amber" ? "border-amber/20 bg-amber/[0.04]" : "border-line")}>
        <SectionHeading
          title={title}
          description={description}
          icon={Icon}
        />
        {action}
      </div>
      <div className="px-4 py-3.5">{children}</div>
    </Card>
  );
}

function ReportView({ report, onFollowUp }: { report: Investigation; onFollowUp: () => void }) {
  const { workspace, openSource, setGraphFocus, navigate, pushToast } = useApp();
  const [plannedActions, setPlannedActions] = useState<Set<string>>(new Set());
  const project = getProject(workspace, report.projectId);
  const issue = workspace.issues.find((i) => i.id === report.issueId);
  const owner = getPerson(workspace, project?.ownerId);

  const copyReport = async () => {
    try {
      await navigator.clipboard.writeText(reportToMarkdown(report, workspace));
      pushToast({ title: "Investigation copied", description: "Markdown report copied to the clipboard.", tone: "success" });
    } catch {
      pushToast({ title: "Clipboard unavailable", description: "Use Export report to download the report instead.", tone: "warning" });
    }
  };

  const exportReport = () => {
    downloadFile(`${report.id.toLowerCase()}-investigation.md`, reportToMarkdown(report, workspace), "text/markdown");
    pushToast({ title: "Report exported", description: `${report.id}.md downloaded.`, tone: "success" });
  };

  const toggleAction = (title: string) => {
    setPlannedActions((prev) => {
      const next = new Set(prev);
      if (next.has(title)) next.delete(title);
      else next.add(title);
      return next;
    });
  };

  const openGraph = () => {
    setGraphFocus(`project:${report.projectId}`);
    navigate("graph");
  };

  return (
    <div className="animate-fade-up space-y-3">
      <Card>
        <div className="border-b border-line px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="green"><CheckCircle2 className="size-2.5" /> {report.status}</Badge>
            <span className="mono text-[9.5px] text-faint">{report.id}</span>
            <span className="text-[9.5px] text-faint">· {timeAgo(report.createdAt)}</span>
            {report.focus && <Badge tone="neutral">Focus: {report.focus}</Badge>}
            <span className="ml-auto flex items-center gap-1 text-[9px] text-faint">
              <Clock3 className="size-2.5" /> {formatDateTime(new Date(report.createdAt).getTime())}
            </span>
          </div>
          <h2 className="mt-2 text-[17px] font-semibold leading-snug tracking-[-0.02em] text-ink">{report.title}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[10px]">
            <span className="flex items-center gap-1"><Avatar person={owner} size={16} /> {project?.name}</span>
            {issue && <span className="mono flex items-center gap-1 text-blue"><GitBranch className="size-2.5" /> {issue.key}</span>}
            <span className="flex items-center gap-1 text-faint"><Users className="size-3" /> {report.createdBy}</span>
            <DemoDataNote>Evidence report · sample workspace</DemoDataNote>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="xs" variant="secondary" leadingIcon={<MessageSquareText className="size-3" />} onClick={onFollowUp}>Ask a follow-up</Button>
            <Button size="xs" variant="ghost" leadingIcon={<Network className="size-3" />} onClick={openGraph}>Open context graph</Button>
          </div>
          <div className="flex items-center gap-1.5">
            <Button size="xs" variant="ghost" leadingIcon={<Copy className="size-3" />} onClick={copyReport}>Copy report</Button>
            <Button size="xs" variant="ghost" leadingIcon={<Download className="size-3" />} onClick={exportReport}>Export</Button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-px overflow-hidden border-t border-line bg-line sm:grid-cols-4">
          {[
            { label: "Evidence confidence", value: `${report.confidence}%`, hint: "source coverage" },
            { label: "Jira issues", value: report.metrics.issues, hint: "connected" },
            { label: "Confluence pages", value: report.metrics.docs, hint: "retrieved" },
            { label: "Relationships", value: report.sources.length + report.dependencies.length, hint: "normalized" },
          ].map((metric) => (
            <div key={metric.label} className="bg-surface px-3 py-2.5">
              <p className="tabular text-[16px] font-semibold leading-none text-ink">{metric.value}</p>
              <p className="mt-1 text-[9px] font-medium uppercase tracking-[0.07em] text-faint">{metric.label}</p>
              <p className="text-[8.5px] text-faint/80">{metric.hint}</p>
            </div>
          ))}
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
          <SectionHeading title="Executive summary" description="What the retrieved evidence supports — and what it does not." icon={Sparkles} />
          <div className="flex shrink-0 items-center gap-2">
            <span className="mono text-[10px] text-ink-soft">{report.confidence}%</span>
            <div className="w-20"><Progress value={report.confidence} height={4} tone={report.confidence >= 70 ? "green" : "amber"} /></div>
          </div>
        </div>
        <div className="px-4 py-3.5">
          <p className="text-[12px] leading-relaxed text-ink-soft">{report.executiveSummary}</p>
          <div className="mt-2.5 flex items-start gap-1.5 rounded-md border border-line bg-base-raised/40 px-2.5 py-2 text-[9.5px] leading-relaxed text-faint">
            <Info className="mt-0.5 size-3 shrink-0" />
            {report.confidenceMethod ?? "Confidence is evidence coverage: 42 + 5 per evidence item + up to 12 for document coverage, capped at 93."} It is not a probability that a hypothesis is true.
          </div>
        </div>
      </Card>

      {report.warnings && report.warnings.length > 0 && (
        <div className="mb-3 rounded-lg border border-amber/25 bg-amber/[0.05] px-3 py-2 text-[10.5px] leading-relaxed text-amber/90">
          <p className="font-medium">Retrieval notes</p>
          <ul className="mt-1 space-y-0.5">
            {report.warnings.map((warning) => (
              <li key={warning}>• {warning}</li>
            ))}
          </ul>
        </div>
      )}

      <ReportSection title="Observed evidence" description="Facts retrieved from connected records." icon={CheckCircle2}>
        <ol className="space-y-3">
          {report.evidence.map((item, index) => (
            <li key={item.id} className="flex gap-2.5">
              <span className="mono mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border border-line bg-surface-2 text-[8.5px] text-faint">
                {String(index + 1).padStart(2, "0")}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] leading-relaxed text-ink-soft">{item.text}</p>
                {item.sources.length > 0 && <div className="mt-1.5"><SourcePills sources={item.sources} onOpen={openSource} max={3} /></div>}
              </div>
            </li>
          ))}
        </ol>
      </ReportSection>

      <ReportSection
        title="Root cause hypotheses"
        description="Inference only. No root cause is asserted without confirmatory evidence."
        icon={CircleAlert}
        tone="amber"
        action={<Badge tone="amber">Not confirmed</Badge>}
      >
        {report.hypotheses.length === 0 ? (
          <div className="flex items-start gap-2 text-[11px] leading-relaxed text-muted">
            <Info className="mt-0.5 size-3.5 shrink-0 text-amber" />
            The retrieved records do not support a specific root-cause hypothesis. ContextPilot will not invent one.
            Add a connected dependency or provide a focused investigation question.
          </div>
        ) : (
          <div className="space-y-3">
            {report.hypotheses.map((hypothesis) => (
              <div key={hypothesis.id} className="rounded-lg border border-line bg-base-raised/35 p-3">
                <div className="flex items-center justify-between gap-2">
                  <Badge tone={hypothesis.label === "Leading hypothesis" ? "amber" : "neutral"}>{hypothesis.label}</Badge>
                  <span className="mono text-[9px] text-faint">{hypothesis.confidence}% heuristic confidence</span>
                </div>
                <p className="mt-2 text-[11.5px] leading-relaxed text-ink-soft">{hypothesis.text}</p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <div>
                    <p className="mb-1 text-[8.5px] font-semibold uppercase tracking-[0.08em] text-faint">Supporting evidence</p>
                    <div className="flex flex-wrap gap-1">
                      {hypothesis.supports.map((id) => {
                        const ev = report.evidence.find((e) => e.id === id);
                        return (
                          <span key={id} className="rounded border border-green/20 bg-green/[0.06] px-1.5 py-0.5 text-[8.5px] text-green/90">
                            {ev ? ev.id.replace("ev-", "") : id}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <p className="mb-1 text-[8.5px] font-semibold uppercase tracking-[0.08em] text-faint">What would challenge it</p>
                    <p className="text-[9.5px] leading-relaxed text-muted">{hypothesis.counterpoints[0]}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </ReportSection>

      <div className="grid gap-3 lg:grid-cols-2">
        <ReportSection title="Connected dependencies" description="Gates extracted from graph relationships." icon={Network}>
          {report.dependencies.length === 0 ? (
            <p className="text-[10.5px] text-muted">No unresolved dependency was retrieved.</p>
          ) : (
            <div className="space-y-1.5">
              {report.dependencies.map((dependency) => (
                <button
                  key={dependency.id}
                  type="button"
                  onClick={() => openSource({ id: `graph:${dependency.id}`, kind: "graph", title: dependency.name, subtitle: `Dependency · ${dependency.status}`, entityId: dependency.id })}
                  className="flex w-full items-center gap-2 rounded-md border border-line bg-base-raised/40 px-2.5 py-2 text-left hover:border-line-strong"
                >
                  <Network className="size-3 shrink-0 text-amber" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[10.5px] font-medium text-ink-soft">{dependency.name}</span>
                    <span className="block text-[9px] text-faint">Accountable: {dependency.owner}</span>
                  </span>
                  <Badge tone={dependency.status === "At risk" ? "rose" : "amber"}>{dependency.status}</Badge>
                </button>
              ))}
            </div>
          )}
        </ReportSection>

        <ReportSection title="Potential impact" description="What is at stake if the exposure is left unmanaged." icon={Target}>
          <div className="space-y-2">
            {report.impact.map((impact) => (
              <div key={impact.area} className="flex items-start gap-2">
                <Badge tone={impact.level === "High" ? "rose" : impact.level === "Medium" ? "amber" : "neutral"} className="mt-0.5 shrink-0">{impact.level}</Badge>
                <div>
                  <p className="text-[10.5px] font-medium text-ink-soft">{impact.area}</p>
                  <p className="mt-0.5 text-[9.5px] leading-relaxed text-muted">{impact.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </ReportSection>
      </div>

      <ReportSection
        title="Recommended actions"
        description="Inferred next steps. Marking an item here is a local planning aid only."
        icon={Play}
        action={
          plannedActions.size > 0 ? <Badge tone="violet">{plannedActions.size} planned this session</Badge> : undefined
        }
      >
        <div className="space-y-2">
          {report.actions.map((action) => {
            const planned = plannedActions.has(action.title);
            return (
              <div key={action.title} className={cn("flex items-start gap-2.5 rounded-lg border p-2.5 transition-colors", planned ? "border-green/25 bg-green/[0.04]" : "border-line bg-base-raised/35")}>
                <button
                  type="button"
                  aria-pressed={planned}
                  onClick={() => toggleAction(action.title)}
                  className={cn(
                    "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border transition-colors",
                    planned ? "border-green/40 bg-green/15 text-green" : "border-line-strong bg-surface-2 text-transparent hover:text-faint",
                  )}
                  aria-label={`${planned ? "Unmark" : "Mark"} action: ${action.title}`}
                >
                  <Check className="size-2.5" />
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-[11px] font-medium text-ink-soft">{action.title}</p>
                    <Badge tone={action.priority === "Now" ? "rose" : action.priority === "Next" ? "amber" : "neutral"}>{action.priority}</Badge>
                  </div>
                  <p className="mt-0.5 text-[9.5px] leading-relaxed text-muted">{action.detail}</p>
                  <p className="mt-1 flex items-center gap-1 text-[9px] text-faint"><Avatar person={workspace.people.find((p) => p.name === action.owner)} size={13} /> {action.owner}</p>
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-[9px] text-faint">
          <ShieldAlert className="size-3 text-amber" /> No Jira write occurs in this preview. Deployed Rovo actions require explicit confirmation before consequential updates.
        </p>
      </ReportSection>

      <ReportSection
        title="Source references"
        description={`${report.sources.length} records were normalized across Jira, Confluence and the context graph.`}
        icon={BookOpen}
      >
        <div className="grid gap-1.5 sm:grid-cols-2">
          {report.sources.map((source, index) => (
            <button
              key={`${source.id}-${index}`}
              type="button"
              onClick={() => openSource(source)}
              className="group flex items-center gap-2 rounded-md border border-line bg-base-raised/40 px-2.5 py-2 text-left hover:border-violet/40"
            >
              <span className={cn("flex size-5 shrink-0 items-center justify-center rounded border", source.kind === "jira" ? "border-blue/20 bg-blue/[0.07] text-blue" : source.kind === "confluence" ? "border-teal/20 bg-teal/[0.07] text-teal" : "border-violet/20 bg-violet/[0.07] text-violet")}>
                {source.kind === "jira" ? <GitBranch className="size-2.5" /> : source.kind === "confluence" ? <FileText className="size-2.5" /> : <Network className="size-2.5" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[10px] font-medium text-ink-soft">{source.title}</span>
                <span className="block truncate text-[8.5px] text-faint">{source.subtitle}</span>
              </span>
              <ArrowUpRight className="size-3 shrink-0 text-faint opacity-0 group-hover:opacity-100" />
            </button>
          ))}
        </div>
      </ReportSection>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line/70 py-2 text-[9px] text-faint">
        <span className="flex items-center gap-1.5">
          <FileJson className="size-3" /> Structured report · {report.id} · generated from demo records
        </span>
        <span className="flex items-center gap-3">
          <button type="button" onClick={copyReport} className="flex items-center gap-1 hover:text-ink-soft"><Copy className="size-3" /> Copy</button>
          <button type="button" onClick={exportReport} className="flex items-center gap-1 hover:text-ink-soft"><Download className="size-3" /> Export markdown</button>
        </span>
      </div>
    </div>
  );
}

export default function Investigations() {
  const { workspace, investigations, addInvestigation, navigate, route, requestAsk, mode, live } = useApp();
  const [selectedId, setSelectedId] = useState<string | null>(route.id ?? investigations[0]?.id ?? null);
  const [modalOpen, setModalOpen] = useState(false);
  const [running, setRunning] = useState<InvestigationInput | null>(null);
  const [step, setStep] = useState(0);
  const [liveFailure, setLiveFailure] = useState<string | null>(null);
  const pendingConsumed = useRef(false);

  const selected = useMemo(
    () => investigations.find((report) => report.id === selectedId) ?? null,
    [investigations, selectedId],
  );

  useEffect(() => {
    if (route.id) setSelectedId(route.id);
  }, [route.id]);

  useEffect(() => {
    if (pendingConsumed.current) return;
    pendingConsumed.current = true;
    const pending = localStore.read<InvestigationInput | null>("pending-investigation", null);
    if (pending?.projectId) {
      localStore.remove("pending-investigation");
      setRunning(pending);
    }
  }, []);

  useEffect(() => {
    if (!running) return;
    setStep(0);
    setLiveFailure(null);
    if (!workspace.demo) {
      let cancelled = false;
      const timers = [1, 2, 3].map((value, index) => window.setTimeout(() => setStep(value), 700 * (index + 1)));
      runLiveInvestigation(workspace, running)
        .then((report) => {
          if (cancelled) return;
          addInvestigation(report);
          setSelectedId(report.id);
          setRunning(null);
          navigate("investigations", report.id);
        })
        .catch((error) => {
          if (cancelled) return;
          setLiveFailure(error instanceof Error ? error.message : String(error));
          setRunning(null);
        });
      return () => {
        cancelled = true;
        timers.forEach((timer) => window.clearTimeout(timer));
      };
    }
    const timers: number[] = [];
    [1, 2, 3].forEach((next, index) => {
      timers.push(window.setTimeout(() => setStep(next), 560 * (index + 1)));
    });
    const finalTimer = window.setTimeout(() => {
      const report = generateInvestigation(workspace, running);
      addInvestigation(report);
      setSelectedId(report.id);
      setRunning(null);
      navigate("investigations", report.id);
    }, 2350);
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      window.clearTimeout(finalTimer);
    };
  }, [running, workspace, addInvestigation, navigate]);

  if (mode === "live" && live.status !== "ready") {
    return (
      <LiveGate
        eyebrow={<>Workspace <span className="text-line-strong">/</span> <span className="text-muted">Investigations</span></>}
        title="Investigations"
        description="Structured investigations that separate observed evidence from hypotheses."
      />
    );
  }

  return (
    <div className="animate-fade-up">
      <NewInvestigationModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onStart={(input) => setRunning(input)}
      />
      <PageHeader
        eyebrow={<>Intelligence <span className="text-line-strong">/</span> <span className="text-muted">Investigations</span></>}
        title="Investigations"
        description="Start with a project or issue. Retrieve the connected context, test hypotheses and leave with an evidence-backed recommendation."
        meta={
          <>
            <DemoDataNote>{investigations.length} retained reports</DemoDataNote>
            <span className="flex items-center gap-1"><CheckCircle2 className="size-3 text-green" /> Every finding has sources</span>
            <span className="flex items-center gap-1"><CircleAlert className="size-3 text-amber" /> Hypotheses are never presented as facts</span>
          </>
        }
        actions={
          <Button size="sm" variant="primary" leadingIcon={<Plus className="size-3.5" />} onClick={() => setModalOpen(true)}>
            New investigation
          </Button>
        }
      />

      {liveFailure && (
        <Card className="mb-3 border-rose/25">
          <div className="flex items-start gap-3 px-4 py-3">
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-rose" />
            <div className="min-w-0 flex-1">
              <p className="text-[12px] font-medium text-ink">The live investigation could not run</p>
              <p className="mt-0.5 text-[10.5px] leading-relaxed text-muted">{liveFailure}</p>
            </div>
            <Button size="xs" variant="secondary" onClick={() => setLiveFailure(null)}>Dismiss</Button>
          </div>
        </Card>
      )}
      {running && (
        <Card className="mb-3 overflow-hidden border-violet/25">
          <div className="flex items-center gap-3 border-b border-violet/20 bg-violet/[0.05] px-4 py-3">
            <span className="flex size-7 items-center justify-center rounded-lg border border-violet/25 bg-violet/10 text-violet">
              <Loader2 className="size-4 animate-spin" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[12px] font-medium text-ink">
                Investigating {getProject(workspace, running.projectId)?.name ?? "project"}
              </p>
              <p className="text-[10px] text-muted">
                Reading connected evidence only. No root cause will be asserted without support.
              </p>
            </div>
            <Badge tone="violet">Retrieving context</Badge>
          </div>
          <div className="grid gap-4 px-4 py-4 md:grid-cols-[1fr_1.3fr]">
            <LoadingSteps step={step} steps={retrievalSteps} />
            <div className="rounded-lg border border-line bg-base-raised/40 p-3">
              <div className="mb-1.5 flex justify-between text-[9.5px]">
                <span className="text-faint">Evidence pipeline</span>
                <span className="mono text-ink-soft">{Math.min(100, Math.round(((step + 1) / 4) * 100))}%</span>
              </div>
              <Progress value={((step + 1) / 4) * 100} height={5} />
              <div className="mt-2.5 flex items-center gap-1.5 text-[9px] text-faint">
                <FileText className="size-2.5" /> {workspace.demo ? "Demo adapter · local evidence synthesis, no platform request" : live.simulated ? "Simulated API responses · not from a site" : "Live retrieval · Forge backend as you"}
              </div>
            </div>
          </div>
        </Card>
      )}

      <div className="grid gap-3 xl:grid-cols-12">
        <div className="xl:col-span-3">
          <Card className="xl:sticky xl:top-[71px]">
            <div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
              <div>
                <p className="text-[11.5px] font-semibold text-ink">History</p>
                <p className="text-[9px] text-faint">{investigations.length} retained reports</p>
              </div>
              <button
                type="button"
                aria-label="New investigation"
                onClick={() => setModalOpen(true)}
                className="rounded-md border border-line bg-surface-2 p-1.5 text-muted hover:border-line-strong hover:text-ink"
              >
                <Plus className="size-3.5" />
              </button>
            </div>
            <div className="max-h-[calc(100vh-190px)] overflow-y-auto p-1.5">
              {investigations.map((report) => {
                const project = getProject(workspace, report.projectId);
                const active = report.id === selectedId;
                return (
                  <button
                    key={report.id}
                    type="button"
                    onClick={() => setSelectedId(report.id)}
                    className={cn(
                      "mb-1 w-full rounded-lg border px-2.5 py-2 text-left transition-colors",
                      active ? "border-violet/30 bg-violet/[0.07]" : "border-transparent hover:border-line hover:bg-surface-2/60",
                    )}
                  >
                    <span className="flex items-center gap-1.5">
                      <span className={cn("size-1.5 rounded-full", active ? "bg-violet" : "bg-green/70")} />
                      <span className="mono text-[8.5px] text-faint">{report.id}</span>
                      <span className="ml-auto text-[8px] text-faint">{timeAgo(report.createdAt)}</span>
                    </span>
                    <span className="mt-1 block line-clamp-2 text-[10.5px] font-medium leading-snug text-ink-soft">{report.title}</span>
                    <span className="mt-1 flex items-center gap-2 text-[8.5px] text-faint">
                      <span className="mono">{project?.key}</span>
                      <span>·</span>
                      <span>{report.evidence.length} evidence</span>
                      <span className="ml-auto">{report.confidence}%</span>
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="border-t border-line px-3.5 py-2">
              <button type="button" onClick={() => requestAsk("Which documents explain the checkout implementation?")} className="flex w-full items-center justify-between text-[10px] font-medium text-violet hover:text-violet-bright">
                Ask instead <MessageSquareText className="size-3" />
              </button>
            </div>
          </Card>
        </div>

        <div className="xl:col-span-9">
          {selected ? (
            <ReportView
              report={selected}
              onFollowUp={() => requestAsk(`Why is ${getProject(workspace, selected.projectId)?.name ?? "this project"} delayed?`)}
            />
          ) : (
            <Card>
              <EmptyState
                icon={Sparkles}
                title="Start an evidence-first investigation"
                description="Select a project or an issue. ContextPilot will retrieve connected Jira work, Confluence pages, decisions and Teamwork Graph relationships, then structure what is known."
                action={<Button size="sm" variant="primary" leadingIcon={<Play className="size-3.5" />} onClick={() => setModalOpen(true)}>Start investigation</Button>}
              />
              <div className="grid gap-px border-t border-line bg-line sm:grid-cols-3">
                {[
                  { title: "Executive summary", detail: "A decision-ready overview of the connected context." },
                  { title: "Evidence + hypotheses", detail: "Citations for facts, explicit labels for inference." },
                  { title: "Recommended actions", detail: "Next steps with accountable owners, never silent writes." },
                ].map((item) => (
                  <div key={item.title} className="bg-surface px-3.5 py-3">
                    <p className="text-[10.5px] font-medium text-ink-soft">{item.title}</p>
                    <p className="mt-0.5 text-[9.5px] leading-relaxed text-muted">{item.detail}</p>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-base-raised/30 px-3 py-2 text-[9.5px] text-faint">
        <span className="flex items-center gap-1.5"><Layers className="size-3" /> Investigation reports are persisted locally for this preview. A Forge install persists derived data in app storage.</span>
        <span className="flex items-center gap-1.5"><ArrowRight className="size-3" /> Evidence links open a permission-aware source preview.</span>
      </div>
    </div>
  );
}
