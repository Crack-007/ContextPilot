import type { Investigation, SourceRef, Workspace } from "@/types";
import {
  compactSources,
  decisionsForProject,
  dependenciesForProject,
  docSource,
  docsForProject,
  getDependency,
  getIssue,
  getPerson,
  getProject,
  issueSource,
  projectSource,
  risksForProject,
} from "@/lib/selectors";
import { riskScore, riskSeverity } from "@/lib/selectors";
import { SEVERITY_META } from "@/lib/risks";

type EvidenceItem = Investigation["evidence"][number];

function newId(): string {
  return `INV-${Math.floor(100 + Math.random() * 899)}`;
}

export interface InvestigationInput {
  projectId: string;
  issueId?: string;
  focus?: string;
  createdBy?: string;
}

/**
 * Builds an evidence-first investigation report from connected records.
 * Hypotheses are explicitly labelled and never presented as confirmed root causes.
 */
export function generateInvestigation(w: Workspace, input: InvestigationInput): Investigation {
  const project = getProject(w, input.projectId) ?? w.projects[0];
  const issue = getIssue(w, input.issueId);
  const issues = w.issues.filter((i) => i.projectId === project.id);
  const docs = docsForProject(w, project.id);
  const decisions = decisionsForProject(w, project.id);
  const dependencies = dependenciesForProject(w, project.id);
  const unresolved = dependencies.filter((d) => d.status !== "Resolved");
  const risks = risksForProject(w, project.id)
    .filter((r) => r.status !== "Resolved")
    .sort((a, b) => riskScore(b) - riskScore(a));
  const blocked = issues.filter((i) => i.status === "Blocked");

  const evidence: EvidenceItem[] = [];
  const sources: SourceRef[] = [];

  const projectEvidence: EvidenceItem = {
    id: "ev-project",
    text: `${project.name} is ${project.health.replace("-", " ")} at ${project.progress}% complete with ${project.targetDate && project.targetDate !== "not set" ? `a ${project.targetDate} target` : "no target date"}. ${issues.filter((i) => i.status !== "Done").length} of ${issues.length} connected issues remain open.`,
    sources: compactSources([projectSource(w, project.id)]),
  };
  evidence.push(projectEvidence);
  sources.push(...projectEvidence.sources);

  if (issue) {
    const issueEv: EvidenceItem = {
      id: "ev-issue",
      text: `${issue.key} is ${issue.status} (${issue.priority} priority) and assigned to ${getPerson(w, issue.assigneeId)?.name ?? "an unassigned owner"}. ${issue.description}`,
      sources: compactSources([issueSource(w, issue.id), ...issue.linkedDocIds.map((id) => docSource(w, id))]),
    };
    evidence.push(issueEv);
    sources.push(...issueEv.sources);
  }

  if (blocked.length) {
    const ev: EvidenceItem = {
      id: "ev-blocked",
      text: `${blocked.length} connected ${blocked.length === 1 ? "issue is" : "issues are"} blocked: ${blocked.map((i) => `${i.key} (${i.summary})`).join("; ")}.`,
      sources: compactSources(blocked.map((i) => issueSource(w, i.id))),
    };
    evidence.push(ev);
    sources.push(...ev.sources);
  }

  unresolved.forEach((dependency) => {
    const ev: EvidenceItem = {
      id: `ev-dep-${dependency.id}`,
      text: `Dependency “${dependency.name}” is ${dependency.status.toLowerCase()}, provided by ${dependency.provider}, and owned through ${getPerson(w, dependency.ownerId)?.name ?? "an unassigned account"}. ${dependency.dueDate ? `Due ${dependency.dueDate}.` : ""} ${dependency.description}`,
      sources: compactSources([
        {
          id: `graph:${dependency.id}`,
          kind: "graph",
          title: dependency.name,
          subtitle: `Dependency · ${dependency.provider}`,
          entityId: dependency.id,
        },
        issueSource(w, dependency.sourceIssueId),
      ]),
    };
    evidence.push(ev);
    sources.push(...ev.sources);
  });

  if (risks.length) {
    const top = risks[0];
    const ev: EvidenceItem = {
      id: "ev-risk",
      text: `“${top.title}” is the highest heuristic exposure at ${riskScore(top)}/100 (${SEVERITY_META[riskSeverity(top)].label}), with ${risks.length} open connected ${risks.length === 1 ? "risk" : "risks"}. ${top.explanation}`,
      sources: compactSources([docSource(w, top.sourceIds.find((id) => id.startsWith("doc-"))), ...top.issueIds.map((id) => issueSource(w, id))]),
    };
    evidence.push(ev);
    sources.push(...ev.sources);
  }

  if (docs.length) {
    const latest = docs[0];
    const ev: EvidenceItem = {
      id: "ev-docs",
      text: `Retrieved ${docs.length} connected Confluence ${docs.length === 1 ? "page" : "pages"}. Latest: “${latest.title}” (v${latest.version}, updated ${latest.updated}). The page is connected to ${latest.projectIds.length} project context${latest.projectIds.length === 1 ? "" : "s"}.`,
      sources: compactSources(docs.slice(0, 3).map((d) => docSource(w, d.id))),
    };
    evidence.push(ev);
    sources.push(...ev.sources);
  }

  if (decisions.length) {
    const ev: EvidenceItem = {
      id: "ev-decisions",
      text: `${decisions.length} related ${decisions.length === 1 ? "decision is" : "decisions are"} recorded. Most recent: “${decisions[0].title}” (${decisions[0].status}, ${decisions[0].decidedOn}) — ${decisions[0].rationale}`,
      sources: compactSources(decisions.slice(0, 2).map((d) => docSource(w, d.docId))),
    };
    evidence.push(ev);
    sources.push(...ev.sources);
  }

  let leadingOwnerGap = false;
  let actionableDependency = unresolved[0];
  if (issue?.dependencyId) {
    actionableDependency = getDependency(w, issue.dependencyId) ?? actionableDependency;
    leadingOwnerGap = true;
  }
  const gatewayDependency = unresolved.find((d) => /gateway|certification/i.test(d.name));
  if (gatewayDependency) {
    leadingOwnerGap = true;
    actionableDependency = actionableDependency ?? gatewayDependency;
  }

  const hypotheses: Investigation["hypotheses"] = [];
  if (actionableDependency) {
    const isExternal = actionableDependency.external;
    const supportIds = [`ev-dep-${actionableDependency.id}`, "ev-project"];
    if (riskSourceExists(risks, actionableDependency.name)) supportIds.push("ev-risk");
    hypotheses.push({
      id: "hyp-dependency",
      text: `Delivery exposure is most strongly associated with “${actionableDependency.name}”, an unresolved ${isExternal ? "external" : "internal"} dependency provided by ${actionableDependency.provider}.`,
      confidence: isExternal ? 68 : 61,
      supports: supportIds,
      counterpoints: [
        "No committed provider delivery date is present in the retrieved context, so causality cannot be confirmed.",
        "Work-item cycle-time history was not available to rule out concurrent delivery friction.",
      ],
      label: "Leading hypothesis",
    });
  }
  if (leadingOwnerGap) {
    hypotheses.push({
      id: "hyp-ownership",
      text: "An ownership gap may be slowing escalation: accountability is recorded through one owner, and a backup path is not represented in the connected records.",
      confidence: 54,
      supports: unresolved.map((d) => `ev-dep-${d.id}`).slice(0, 3),
      counterpoints: ["A backup owner may exist outside the connected documents and Teamwork Graph relationships."],
      label: "Hypothesis",
    });
  }
  if (risks.length > 1) {
    hypotheses.push({
      id: "hyp-risk-cluster",
      text: "Multiple open risks share dependency and ownership themes, suggesting the release may be constrained by coordination rather than isolated technical defects.",
      confidence: 48,
      supports: ["ev-risk", "ev-project"],
      counterpoints: ["Risk categories overlap by design in this seeded workspace; the clustering is heuristic."],
      label: "Hypothesis",
    });
  }

  const topDependency = actionableDependency;
  const impact: Investigation["impact"] = [];
  if (topDependency) {
    impact.push({
      area: "Delivery milestone",
      level: project.health === "off-track" ? "High" : "Medium",
      detail: `“${topDependency.name}” gates the next milestone${project.milestones.find((m) => m.status === "at-risk") ? ` (${project.milestones.find((m) => m.status === "at-risk")?.label})` : ""}. Fragile plan.`,
    });
  }
  impact.push({
    area: "Cross-team coordination",
    level: unresolved.length >= 2 ? "High" : unresolved.length ? "Medium" : "Low",
    detail: unresolved.length
      ? `${unresolved.length} unresolved ${unresolved.length === 1 ? "dependency requires" : "dependencies require"} coordination across ${new Set(unresolved.map((d) => d.provider)).size} provider ${new Set(unresolved.map((d) => d.provider)).size === 1 ? "group" : "groups"}.`
      : "No unresolved dependencies are connected to this scope.",
  });
  if (risks[0]) {
    impact.push({
      area: "Customer / business",
      level: risks[0].impact >= 4 ? "High" : risks[0].impact >= 3 ? "Medium" : "Low",
      detail: risks[0].consequence,
    });
  }
  if (docs.length && decisions.length) {
    impact.push({
      area: "Decision quality",
      level: "Low",
      detail: `${docs.length} documents and ${decisions.length} decisions provide retained context for re-planning; no source gap is currently recorded.`,
    });
  }

  const actions: Investigation["actions"] = [];
  if (topDependency) {
    actions.push({
      title: `Escalate ${topDependency.name} with a dated request`,
      detail: `Ask ${getPerson(w, topDependency.ownerId)?.name ?? "the accountable owner"} and ${topDependency.provider} for a committed date, a named backup owner and the impact of a two-week slip.`,
      owner: getPerson(w, topDependency.ownerId)?.name ?? "Unassigned",
      priority: "Now",
    });
  }
  if (risks[0]) {
    actions.push({
      title: risks[0].mitigation,
      detail: `Mitigation for “${risks[0].title}”. Re-score the risk after evidence is updated; scores are heuristic, not validated probabilities.`,
      owner: getPerson(w, risks[0].ownerId)?.name ?? "Unassigned",
      priority: risks[0].status === "Open" ? "Now" : "Next",
    });
  }
  if (blocked.length) {
    actions.push({
      title: `Resolve or re-scope ${blocked.map((i) => i.key).join(", ")}`,
      detail: "Convert each blocker into a named dependency with an accountable provider and a review date. Do not mark resolved without recorded evidence.",
      owner: getPerson(w, blocked[0].assigneeId)?.name ?? "Unassigned",
      priority: "Next",
    });
  }
  actions.push({
    title: "Validate the leading hypothesis in the next review",
    detail: "Confirm whether the dependency or the work itself is driving the delay. If neither can be evidenced, do not re-baseline on assumption alone.",
    owner: getPerson(w, project.ownerId)?.name ?? "Unassigned",
    priority: "Later",
  });

  const evidenceCount = evidence.length;
  const confidence = Math.min(93, 42 + evidenceCount * 5 + Math.min(12, docs.length * 2));
  const milestoneRisk = project.milestones.find((m) => m.status === "at-risk");
  const executiveSummary = [
    `${project.name} is ${project.health.replace("-", " ")} at ${project.progress}% complete with ${project.targetDate} as its target.`,
    blocked.length
      ? `${blocked.length} connected ${blocked.length === 1 ? "issue is" : "issues are"} blocked${topDependency ? ` and the strongest recorded dependency is “${topDependency.name}”` : ""}.`
      : topDependency
        ? `No connected issue is currently marked Blocked; the main recorded exposure is “${topDependency.name}” (${topDependency.provider}), which is ${topDependency.status.toLowerCase()}.`
        : "No blocked issue or unresolved dependency was retrieved for this scope.",
    milestoneRisk ? `The nearest at-risk milestone is “${milestoneRisk.label}” (${milestoneRisk.date}).` : "",
    "The evidence supports a delivery-coordination hypothesis. It does not establish a confirmed root cause.",
  ]
    .filter(Boolean)
    .join(" ");

  const uniqueSources = compactSources(sources);

  return {
    id: newId(),
    title: issue ? `${issue.key}: ${issue.summary}` : `${project.name}: release readiness`,
    projectId: project.id,
    issueId: issue?.id,
    focus: input.focus,
    status: "Completed",
    createdAt: new Date().toISOString(),
    createdBy: input.createdBy ?? "Maya Chen",
    confidence,
    executiveSummary,
    evidence,
    hypotheses,
    dependencies: unresolved.map((d) => ({
      id: d.id,
      name: d.name,
      owner: getPerson(w, d.ownerId)?.name ?? "Unassigned",
      status: d.status,
      projectId: project.id,
    })),
    impact,
    actions,
    sources: uniqueSources,
    metrics: {
      issues: issues.length,
      docs: docs.length,
      decisions: decisions.length,
      relationships: uniqueSources.length + dependencies.length + issues.length,
    },
  };
}

function riskSourceExists(risks: Workspace["risks"], dependencyName: string): boolean {
  return risks.some((risk) =>
    risk.title.toLowerCase().includes(dependencyName.toLowerCase().split(" ")[0]) ||
    risk.explanation.toLowerCase().includes(dependencyName.toLowerCase()),
  );
}

export function seedInvestigations(w: Workspace): Investigation[] {
  const reports = [
    generateInvestigation(w, { projectId: "p-atlas", issueId: "i-412", createdBy: "Maya Chen" }),
    generateInvestigation(w, { projectId: "p-nimbus", issueId: "i-142", createdBy: "Daniel Okafor" }),
    generateInvestigation(w, { projectId: "p-orbit", issueId: "i-311", createdBy: "Tom Alvarez", focus: "Offline reconciliation" }),
    generateInvestigation(w, { projectId: "p-relay", createdBy: "Elias Berg", focus: "Data contract governance" }),
  ];
  return reports.map((report, index) => ({
    ...report,
    createdAt: new Date(Date.now() - index * 26 * 3_600_000).toISOString(),
  }));
}

export function investigationSummaryLine(inv: Investigation, w: Workspace): string {
  const project = getProject(w, inv.projectId);
  return project ? `${project.key} · ${inv.evidence.length} evidence items` : `${inv.evidence.length} evidence items`;
}

export function reportToMarkdown(report: Investigation, w: Workspace): string {
  const project = getProject(w, report.projectId);
  const lines = [
    `# ${report.title}`,
    "",
    `**ContextPilot investigation ${report.id}** · ${report.status} · ${report.confidence}% evidence confidence`,
    `Project: ${project?.name ?? report.projectId} · Created by ${report.createdBy}`,
    "",
    "## Executive summary",
    report.executiveSummary,
    "",
    "## Observed evidence",
    ...report.evidence.map((e, i) => `${i + 1}. ${e.text}`),
    "",
    "## Root cause hypotheses",
    ...(report.hypotheses.length
      ? report.hypotheses.map(
          (h) =>
            `- **${h.label}: ${h.text}** (confidence ${h.confidence}%)\n  Counterpoints: ${h.counterpoints.join(" ")}`,
        )
      : ["No sufficiently supported root cause hypothesis was formed from available evidence."]),
    "",
    "## Connected dependencies",
    ...(report.dependencies.length
      ? report.dependencies.map((d) => `- ${d.name} · ${d.owner} · ${d.status}`)
      : ["No unresolved dependencies retrieved."]),
    "",
    "## Potential impact",
    ...report.impact.map((i) => `- **${i.area} (${i.level})** — ${i.detail}`),
    "",
    "## Recommended actions",
    ...report.actions.map((a) => `- [${a.priority}] **${a.title}** — ${a.detail} (owner: ${a.owner})`),
    "",
    "## Source references",
    ...report.sources.map((s, i) => `${i + 1}. [${s.kind}] ${s.title} — ${s.subtitle}`),
    "",
    `_(report.mode === "live" ? "Live data retrieved from the site as the signed-in user." : "Demo workspace data. No live Atlassian request was made.")} Confidence is a deterministic coverage signal, not a statistical prediction._`,
  ];
  return lines.join("\n");
}
