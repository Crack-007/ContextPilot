import { useMemo } from "react";
import {
  ArrowUpRight,
  BookOpen,
  Check,
  Copy,
  FileText,
  GitBranch,
  Network,
  ShieldCheck,
  Target,
  Users,
} from "lucide-react";
import { Badge, Button, Modal } from "@/components/ui";
import { useApp } from "@/store/AppStore";
import {
  getDependency,
  getDoc,
  getIssue,
  getPerson,
  getTeam,
} from "@/lib/selectors";
import type { SourceRef } from "@/types";

const kindIcon: Record<string, typeof FileText> = {
  jira: GitBranch,
  confluence: FileText,
  graph: Network,
  decision: GitBranch,
  goal: Target,
  team: Users,
  rovo: Network,
};

export function SourcePreviewModal() {
  const { sourcePreview, closeSource, workspace, navigate, pushToast } = useApp();
  const source = sourcePreview;

  const content = useMemo(() => {
    if (!source) return null;
    const id = source.entityId ?? "";
    if (id.startsWith("doc-")) {
      const doc = getDoc(workspace, id);
      if (doc) {
        return {
          eyebrow: "Confluence page",
          title: doc.title,
          meta: `${doc.space} space · v${doc.version} · updated ${doc.updated} · ${getPerson(workspace, doc.authorId)?.name ?? "Unknown author"}`,
          body: doc.excerpt,
          sections: doc.sections,
          footerId: doc.id,
          url: doc.url,
          kind: "confluence" as const,
        };
      }
    }
    if (id.startsWith("i-")) {
      const issue = getIssue(workspace, id);
      if (issue) {
        return {
          eyebrow: "Jira work item",
          title: `${issue.key} · ${issue.summary}`,
          meta: `${issue.status} · ${issue.priority} priority · ${getPerson(workspace, issue.assigneeId)?.name ?? "Unassigned"} · updated ${issue.updated}`,
          body: issue.description,
          chips: [issue.type, ...issue.labels],
          footerId: issue.id,
          url: issue.url,
          kind: "jira" as const,
        };
      }
    }
    if (id.startsWith("risk-")) {
      const risk = workspace.risks.find((r) => r.id === id);
      if (risk) {
        return {
          eyebrow: "Risk evidence",
          title: risk.title,
          meta: `${risk.category} · ${getPerson(workspace, risk.ownerId)?.name ?? "Unassigned"} · detected ${risk.detectedAt}`,
          body: risk.explanation,
          bulletTitle: "Observed evidence",
          bullets: risk.evidence,
          kind: "risk" as const,
        };
      }
    }
    if (id.startsWith("dec-")) {
      const decision = workspace.decisions.find((d) => d.id === id);
      if (decision) {
        const doc = getDoc(workspace, decision.docId);
        return {
          eyebrow: "Decision record",
          title: decision.title,
          meta: `${decision.status} · ${decision.decidedOn} · ${getPerson(workspace, decision.authorId)?.name ?? "Unknown"}`,
          body: decision.rationale,
          bulletTitle: "Connected record",
          bullets: doc ? [`Recorded in: ${doc.title} (v${doc.version})`] : ["No source page linked."],
          kind: "decision" as const,
        };
      }
    }
    if (id.startsWith("goal-")) {
      const goal = workspace.goals.find((g) => g.id === id);
      if (goal) {
        return {
          eyebrow: "Goal",
          title: goal.title,
          meta: `${goal.quarter} · ${goal.status} · ${goal.progress}% complete`,
          body: `Owned by ${getPerson(workspace, goal.ownerId)?.name ?? "an unassigned owner"}.`,
          kind: "goal" as const,
        };
      }
    }
    if (id.startsWith("dep-")) {
      const dep = getDependency(workspace, id);
      if (dep) {
        return {
          eyebrow: "Teamwork Graph dependency",
          title: dep.name,
          meta: `${dep.status} · provider ${dep.provider} · accountable ${getPerson(workspace, dep.ownerId)?.name ?? "Unassigned"}`,
          body: dep.description,
          kind: "graph" as const,
        };
      }
    }
    if (id.startsWith("team-")) {
      const team = getTeam(workspace, id);
      if (team) {
        return {
          eyebrow: "Atlassian team",
          title: team.name,
          meta: `${team.discipline} · lead ${getPerson(workspace, team.leadId)?.name ?? "unassigned"}`,
          body: `${team.memberIds.length} members recorded in the sample directory.`,
          kind: "team" as const,
        };
      }
    }
    if (id.startsWith("u-")) {
      const person = getPerson(workspace, id);
      if (person) {
        return {
          eyebrow: "Person",
          title: person.name,
          meta: `${person.role} · ${getTeam(workspace, person.teamId)?.name ?? "No team"}`,
          body: person.email,
          kind: "team" as const,
        };
      }
    }
    const project = workspace.projects.find((p) => p.id === id || p.key === id);
    if (project) {
      return {
        eyebrow: "Project context",
        title: project.name,
        meta: `${project.key} · ${project.health} · ${project.progress}% complete`,
        body: project.description,
        kind: "project" as const,
      };
    }
    return {
      eyebrow: source.kind,
      title: source.title,
      meta: source.subtitle,
      body: "The connected source descriptor is available, but its full record was not returned by this adapter.",
      kind: source.kind,
    };
  }, [source, workspace]);

  if (!source || !content) return null;
  const Icon = kindIcon[content.kind] ?? FileText;

  const copy = async () => {
    const text = `${content.title}\n${content.meta}\n${content.body}`;
    try {
      await navigator.clipboard.writeText(text);
      pushToast({ title: "Source reference copied", tone: "success" });
    } catch {
      pushToast({ title: "Clipboard unavailable", description: "Your browser blocked clipboard access.", tone: "warning" });
    }
  };

  const openRelated = () => {
    const liveUrl = "url" in content ? content.url : undefined;
    if (liveUrl) {
      window.open(liveUrl, "_blank", "noopener,noreferrer");
      return;
    }
    if (content.kind === "jira") {
      const issue = getIssue(workspace, source.entityId);
      if (issue) {
        closeSource();
        navigate("project", issue.projectId);
        return;
      }
    }
    if (content.kind === "confluence" || content.kind === "decision") {
      const doc = getDoc(workspace, source.entityId === "doc-checkout-adr" ? source.entityId : undefined);
      const projectId = doc?.projectIds[0] ?? workspace.projects[0].id;
      closeSource();
      navigate("project", projectId);
      return;
    }
    closeSource();
    navigate("graph");
  };

  return (
    <Modal
      open
      onClose={closeSource}
      title={
        <span className="flex items-center gap-2">
          <Icon className="size-4 text-violet" strokeWidth={1.8} />
          {content.title}
        </span>
      }
      description={content.meta}
      size="lg"
      footer={
        <>
          <Button size="sm" variant="ghost" onClick={copy} leadingIcon={<Copy className="size-3.5" />}>
            Copy reference
          </Button>
          <Button size="sm" variant="secondary" onClick={openRelated} trailingIcon={<ArrowUpRight className="size-3.5" />}>
            {content.kind === "jira" ? ("url" in content && content.url ? "Open in Jira" : "Open project context") : "url" in content && content.url ? "Open in Confluence" : "Open connected context"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={source.kind === "jira" ? "blue" : source.kind === "confluence" ? "teal" : "violet"}>
            {source.kind === "jira" ? "Jira" : source.kind === "confluence" ? "Confluence" : "Context graph"}
          </Badge>
          {workspace.demo ? (
            <Badge tone="neutral">
              <span className="size-1.5 rounded-full bg-amber" />
              Demo/sample source
            </Badge>
          ) : (
            <Badge tone="green">
              <span className="size-1.5 rounded-full bg-green" />
              Live record
            </Badge>
          )}
          <span className="mono text-[10px] text-faint">
            {source.entityId ?? source.id}
            {source.confidence ? ` · ${source.confidence}` : ""}
          </span>
        </div>
        <p className="text-[12.5px] leading-relaxed text-ink-soft">{content.body}</p>
        {"chips" in content && content.chips && (
          <div className="flex flex-wrap gap-1.5">
            {content.chips.map((chip) => (
              <span key={chip} className="rounded border border-line bg-surface-2 px-1.5 py-0.5 text-[10.5px] text-muted">
                {chip}
              </span>
            ))}
          </div>
        )}
        {"sections" in content && content.sections && (
          <div className="space-y-3 border-t border-line pt-4">
            {content.sections.map((section) => (
              <div key={section.heading}>
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">{section.heading}</p>
                <p className="text-[12px] leading-relaxed text-ink-soft">{section.body}</p>
              </div>
            ))}
          </div>
        )}
        {"bullets" in content && content.bullets && (
          <div className="rounded-lg border border-line bg-base-raised/60 p-3">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-faint">
              {"bulletTitle" in content ? content.bulletTitle : "Observed evidence"}
            </p>
            <ul className="space-y-2">
              {content.bullets.map((b) => (
                <li key={b} className="flex gap-2 text-[12px] leading-relaxed text-ink-soft">
                  <Check className="mt-0.5 size-3 shrink-0 text-green" />
                  {b}
                </li>
              ))}
            </ul>
          </div>
        )}
        {workspace.demo ? (
          <div className="flex items-start gap-2 rounded-lg border border-amber/20 bg-amber/[0.06] px-3 py-2.5 text-[11px] leading-relaxed text-amber/90">
            <BookOpen className="mt-0.5 size-3.5 shrink-0" />
            <p>
              This is a seeded demonstration record, not a live Atlassian response. A deployed Forge build opens the source
              through permission-aware Jira and Confluence APIs; unavailable integrations are never silently replaced.
            </p>
          </div>
        ) : (
          <div className="flex items-start gap-2 rounded-lg border border-green/20 bg-green/[0.05] px-3 py-2.5 text-[11px] leading-relaxed text-ink-soft">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-green" />
            <p>Retrieved from this site as the signed-in user. Content is limited to what you are permitted to see.</p>
          </div>
        )}
        {source.kind === "graph" && source.entityId?.startsWith("risk-") && (
          <button
            type="button"
            onClick={() => {
              closeSource();
              navigate("risks");
            }}
            className="text-[11.5px] font-medium text-violet hover:text-violet-bright"
          >
            Open in risk center →
          </button>
        )}
        <div className="flex items-center gap-1.5 text-[10.5px] text-faint">
          <Check className="size-3 text-green" /> Source returned by normalized retrieval adapter
          <span className="ml-auto rounded border border-line bg-surface-2 px-1.5 py-0.5 font-mono">
            source-preview
          </span>
        </div>
      </div>
    </Modal>
  );
}

export function SourcePills({
  sources,
  onOpen,
  max = 3,
}: {
  sources: SourceRef[];
  onOpen: (source: SourceRef) => void;
  max?: number;
}) {
  const seen = new Set<string>();
  const unique = sources.filter((s) => {
    if (seen.has(s.id)) return false;
    seen.add(s.id);
    return true;
  });
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {unique.slice(0, max).map((source) => (
        <button
          key={source.id}
          type="button"
          onClick={() => onOpen(source)}
          className="group inline-flex max-w-full items-center gap-1.5 rounded border border-line bg-surface-2/80 px-1.5 py-1 text-[10.5px] text-muted transition-colors hover:border-violet/40 hover:text-ink"
        >
          {source.kind === "jira" ? (
            <GitBranch className="size-3 shrink-0 text-blue" />
          ) : source.kind === "confluence" ? (
            <FileText className="size-3 shrink-0 text-teal" />
          ) : (
            <Network className="size-3 shrink-0 text-violet" />
          )}
          <span className="truncate">{source.title}</span>
          <ArrowUpRight className="size-2.5 shrink-0 opacity-40 group-hover:opacity-100" />
        </button>
      ))}
      {unique.length > max && (
        <span className="text-[10.5px] text-faint">+{unique.length - max} more</span>
      )}
    </div>
  );
}
