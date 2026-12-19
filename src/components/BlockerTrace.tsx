import { Fragment, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import {
  ArrowRight,
  BookOpen,
  GitBranch,
  Link2,
  MessageSquareText,
  Network,
  Route,
  Sparkles,
  Target,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { useApp } from "@/store/AppStore";
import { Avatar, Badge, Button, Card } from "@/components/ui";
import {
  dependencySource,
  docSource,
  getDependency,
  getDoc,
  getPerson,
  getProject,
  getTeam,
  issueSource,
  makeSource,
  riskScore,
  riskSeverity,
} from "@/lib/selectors";
import { SEVERITY_META } from "@/lib/risks";
import { humanDue } from "@/lib/format";
import { localStore } from "@/lib/platform";
import type { SourceRef } from "@/types";
import { cn } from "@/utils/cn";

interface Stage {
  key: string;
  label: string;
  icon: LucideIcon;
  color: string;
  title: string;
  body: string;
  meta: string;
  source: SourceRef | null;
  tag?: string;
  tagTone?: "rose" | "amber" | "violet" | "green" | "blue" | "teal" | "neutral";
  missing?: boolean;
}

const TONE = {
  rose: "#f4708b",
  amber: "#f2b75c",
  violet: "#a79fff",
  teal: "#3fd0be",
  green: "#55d6a1",
  muted: "#8694ad",
};

function StageButton({ stage, index, onOpen }: { stage: Stage; index: number; onOpen: (source: SourceRef) => void }) {
  const Icon = stage.icon;
  const interactive = Boolean(stage.source);
  return (
    <button
      type="button"
      onClick={() => stage.source && onOpen(stage.source)}
      disabled={!interactive}
      style={{ animationDelay: `${index * 90}ms` }}
      className={cn(
        "animate-enter group relative flex flex-1 flex-col rounded-xl border p-3 text-left transition-colors md:min-w-[164px]",
        !interactive
          ? "cursor-default border-dashed border-line bg-transparent"
          : "border-line bg-base-raised/50 hover:border-line-strong hover:bg-surface-2/70",
      )}
    >
      <span className="flex items-center justify-between gap-2">
        <span
          className="flex size-6 items-center justify-center rounded-md border"
          style={{ color: stage.color, background: `${stage.color}14`, borderColor: `${stage.color}33` }}
        >
          <Icon className="size-3.5" strokeWidth={1.9} aria-hidden />
        </span>
        <span className="mono text-[10px] text-faint">0{index + 1}</span>
      </span>
      <span className="mt-2.5 block text-[10px] font-medium uppercase tracking-[0.08em] text-faint">{stage.label}</span>
      <span className="mt-1 line-clamp-2 block text-[12.5px] font-semibold leading-snug text-ink">{stage.title}</span>
      <span className="mt-1 line-clamp-3 block text-[11px] leading-relaxed text-muted">{stage.body}</span>
      <span className="mt-auto block pt-2">
        {stage.tag && (
          <Badge tone={stage.tagTone ?? "neutral"} className="mb-1.5">
            {stage.tag}
          </Badge>
        )}
        <span className="flex items-center gap-1 text-[10px] text-faint">
          <span className="truncate transition-colors group-hover:text-muted">{stage.meta}</span>
          {interactive && <ArrowRight className="size-2.5 shrink-0 text-violet opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />}
        </span>
      </span>
    </button>
  );
}

/**
 * Signature interaction: pick a blocked issue and walk the evidence chain from
 * the delivery gate to its accountable owner, the documented decision and a
 * recommended action. Every stage is derived from connected records.
 */
export default function BlockerTrace() {
  const { workspace, openSource, requestAsk, navigate, currentUser, setGraphFocus } = useApp();
  const blocked = useMemo(() => workspace.issues.filter((issue) => issue.status === "Blocked"), [workspace.issues]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const issue = blocked.find((item) => item.id === activeId) ?? blocked[0];
  if (!issue) return null;

  const project = getProject(workspace, issue.projectId);
  const assignee = getPerson(workspace, issue.assigneeId);
  const dependency = issue.dependencyId ? getDependency(workspace, issue.dependencyId) : undefined;
  const owner = dependency ? getPerson(workspace, dependency.ownerId) : undefined;
  const risk = workspace.risks.find((item) => item.status !== "Resolved" && item.issueIds.includes(issue.id));
  const decision =
    workspace.decisions.find((item) => item.issueIds.includes(issue.id)) ??
    workspace.decisions.find((item) => item.projectIds.includes(issue.projectId));
  const doc = getDoc(workspace, decision?.docId) ?? getDoc(workspace, issue.linkedDocIds[0]);

  const stages: Stage[] = [
    {
      key: "issue",
      label: "Blocked work",
      icon: GitBranch,
      color: TONE.rose,
      title: issue.key,
      body: issue.summary,
      meta: `${project?.key ?? ""} · ${assignee?.name ?? "Unassigned"} · ${issue.priority} priority`,
      source: issueSource(workspace, issue.id),
    },
    dependency
      ? {
          key: "gate",
          label: "Delivery gate",
          icon: Link2,
          color: TONE.amber,
          title: dependency.name,
          body: dependency.description,
          meta: `${dependency.provider} · ${dependency.status} · ${humanDue(dependency.dueDate)}`,
          source: dependencySource(workspace, dependency.id),
          tag: dependency.external ? "External provider" : "Internal team",
          tagTone: dependency.external ? "amber" : "blue",
        }
      : {
          key: "gate",
          label: "Delivery gate",
          icon: Link2,
          color: TONE.muted,
          title: "No dependency recorded",
          body: "This issue is marked Blocked but no dependency relationship was retrieved.",
          meta: "Evidence gap",
          source: null,
          missing: true,
        },
    {
      key: "owner",
      label: "Accountable owner",
      icon: UserRound,
      color: owner ? TONE.violet : TONE.muted,
      title: owner?.name ?? "No owner recorded",
      body: owner?.role ?? "The gate has no accountable person in the connected records.",
      meta: owner ? getTeam(workspace, owner.teamId)?.name ?? "No team recorded" : "Ownership gap",
      source: owner ? makeSource("team", owner.name, `Directory profile · ${owner.role}`, owner.id) : null,
      tag: dependency?.external ? "Single owner recorded" : undefined,
      tagTone: "violet",
    },
    {
      key: "knowledge",
      label: "Decision & knowledge",
      icon: BookOpen,
      color: decision || doc ? TONE.teal : TONE.muted,
      title: decision?.title ?? doc?.title ?? "No decision connected",
      body: decision ? decision.rationale : doc ? doc.excerpt : "No decision record or page is linked to this work yet.",
      meta: decision ? `${decision.status} · ${decision.decidedOn}` : doc ? `Confluence · v${doc.version}` : "Evidence gap",
      source:
        (decision?.docId ? docSource(workspace, decision.docId) : null) ??
        (doc ? docSource(workspace, doc.id) : null) ??
        (decision ? makeSource("decision", decision.title, `Decision · ${decision.status}`, decision.id) : null),
    },
    {
      key: "action",
      label: "Recommended action",
      icon: Target,
      color: risk ? TONE.green : TONE.muted,
      title: risk?.mitigation ?? "Confirm the blocking dependency",
      body: risk ? risk.consequence : "No open risk links to this issue. Confirm the gate with its owner before re-planning.",
      meta: risk
        ? `${SEVERITY_META[riskSeverity(risk)].label} exposure · score ${riskScore(risk)}/100 · ${getPerson(workspace, risk.ownerId)?.name ?? "Unassigned"}`
        : "Inferred next step",
      source: risk ? makeSource("graph", risk.title, `Risk evidence · ${risk.category}`, risk.id) : null,
      tag: "Inference",
      tagTone: "violet",
    },
  ];

  const onListKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const index = blocked.findIndex((item) => item.id === issue.id);
    let next = index;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") next = (index + 1) % blocked.length;
    else if (event.key === "ArrowUp" || event.key === "ArrowLeft") next = (index - 1 + blocked.length) % blocked.length;
    else return;
    event.preventDefault();
    setActiveId(blocked[next].id);
    listRef.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus();
  };

  const investigate = () => {
    localStore.write("pending-investigation", { projectId: issue.projectId, issueId: issue.id, createdBy: currentUser.name });
    navigate("investigations");
  };

  return (
    <Card data-tour="trace" className="mb-3 overflow-hidden">
      <div className="flex flex-col justify-between gap-3 border-b border-line bg-[linear-gradient(115deg,rgba(145,138,255,.07),transparent_55%)] px-4 py-3 sm:flex-row sm:items-center">
        <div className="flex min-w-0 items-start gap-2.5">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-md border border-violet/25 bg-violet/10 text-violet">
            <Route className="size-3.5" strokeWidth={1.9} aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 className="text-[13.5px] font-semibold tracking-[-0.01em] text-ink">Why is the work blocked? Follow the evidence chain</h2>
            <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">
              Pick a blocked issue, then walk from its delivery gate to the accountable owner, the documented decision and a recommended action.
            </p>
          </div>
        </div>
        <Badge tone="amber" className="w-fit shrink-0">
          <span className="size-1.5 rounded-full bg-amber" aria-hidden /> {blocked.length} blocked · {workspace.demo ? "sample records" : "live issues"}
        </Badge>
      </div>

      <div className="grid xl:grid-cols-[272px_minmax(0,1fr)]">
        <div className="border-b border-line p-2.5 xl:border-b-0 xl:border-r">
          <p className="eyebrow px-1.5 pb-1.5">Blocked issues</p>
          <div
            ref={listRef}
            role="radiogroup"
            aria-label="Blocked issues"
            onKeyDown={onListKey}
            className="flex gap-1.5 overflow-x-auto pb-1 xl:flex-col xl:overflow-visible xl:pb-0"
          >
            {blocked.map((item) => {
              const active = item.id === issue.id;
              const itemProject = getProject(workspace, item.projectId);
              return (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setActiveId(item.id)}
                  className={cn(
                    "min-w-[190px] rounded-lg border px-2.5 py-2 text-left transition-colors xl:min-w-0",
                    active ? "border-violet/40 bg-violet/[0.08]" : "border-transparent hover:border-line hover:bg-surface-2/60",
                  )}
                >
                  <span className="flex items-center gap-1.5">
                    <span className="size-1.5 shrink-0 rounded-full bg-rose" aria-hidden />
                    <span className="mono text-[10px] text-blue">{item.key}</span>
                    <span className="ml-auto text-[9.5px] text-faint">{itemProject?.key}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-[12px] font-medium leading-snug text-ink-soft">{item.summary}</span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-[10px] text-faint">
                    <Avatar person={getPerson(workspace, item.assigneeId)} size={14} />
                    {getPerson(workspace, item.assigneeId)?.name ?? "Unassigned"} · {item.priority}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="min-w-0 p-3">
          <div key={issue.id} className="flex flex-col md:flex-row md:items-stretch md:overflow-x-auto md:pb-1">
            {stages.map((stage, index) => (
              <Fragment key={stage.key}>
                {index > 0 && (
                  <div aria-hidden className="flex items-center justify-center py-1 md:min-w-[28px] md:flex-1 md:py-0">
                    <span className="cp-trace-link h-6 w-[2px] bg-[linear-gradient(180deg,rgba(145,138,255,.15),rgba(145,138,255,.8))] md:h-[2px] md:w-full md:bg-[linear-gradient(90deg,rgba(145,138,255,.15),rgba(145,138,255,.8))]" />
                  </div>
                )}
                <StageButton stage={stage} index={index} onOpen={openSource} />
              </Fragment>
            ))}
          </div>
          <div className="mt-3 flex flex-col justify-between gap-2 border-t border-line pt-3 sm:flex-row sm:items-center">
            <p className="text-[10px] leading-relaxed text-faint">
              Chain derived from connected Jira, Confluence, graph and risk records. “Recommended action” is an inference — validate before acting.
            </p>
            <div className="flex flex-wrap gap-1.5">
              <Button size="xs" variant="secondary" leadingIcon={<MessageSquareText className="size-3" />} onClick={() => requestAsk(`Why is ${issue.key} blocked?`)}>
                Ask why it's blocked
              </Button>
              <Button
                size="xs"
                variant="secondary"
                leadingIcon={<Network className="size-3" />}
                onClick={() => {
                  setGraphFocus(`issue:${issue.id}`);
                  navigate("graph");
                }}
              >
                Open in graph
              </Button>
              <Button size="xs" variant="primary" leadingIcon={<Sparkles className="size-3" />} onClick={investigate}>
                Investigate
              </Button>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
