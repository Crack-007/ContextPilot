import type {
  ConfluenceDoc,
  Dependency,
  Issue,
  Person,
  Project,
  Risk,
  RiskSeverity,
  SourceRef,
  Team,
  Workspace,
} from "@/types";

export const getPerson = (w: Workspace, id: string | undefined): Person | undefined =>
  w.people.find((p) => p.id === id);

export const getTeam = (w: Workspace, id: string | undefined): Team | undefined =>
  w.teams.find((t) => t.id === id);

export const getProject = (w: Workspace, id: string | undefined): Project | undefined =>
  w.projects.find((p) => p.id === id);

export const getIssue = (w: Workspace, id: string | undefined): Issue | undefined =>
  w.issues.find((i) => i.id === id);

export const getDoc = (w: Workspace, id: string | undefined): ConfluenceDoc | undefined =>
  w.docs.find((d) => d.id === id);

export const getDependency = (w: Workspace, id: string | undefined): Dependency | undefined =>
  w.dependencies.find((d) => d.id === id);

export const issuesForProject = (w: Workspace, projectId: string): Issue[] =>
  w.issues.filter((i) => i.projectId === projectId);

export const docsForProject = (w: Workspace, projectId: string): ConfluenceDoc[] =>
  w.docs.filter((d) => d.projectIds.includes(projectId));

export const decisionsForProject = (w: Workspace, projectId: string): Workspace["decisions"] =>
  w.decisions.filter((d) => d.projectIds.includes(projectId));

export const goalsForProject = (w: Workspace, projectId: string): Workspace["goals"] =>
  w.goals.filter((g) => g.projectId === projectId);

export const risksForProject = (w: Workspace, projectId: string): Risk[] =>
  w.risks.filter((r) => r.projectIds.includes(projectId));

export const dependenciesForProject = (w: Workspace, projectId: string): Dependency[] => {
  const issueIds = new Set(issuesForProject(w, projectId).map((i) => i.id));
  return w.dependencies.filter((d) => issueIds.has(d.sourceIssueId));
};

export interface ProjectStats {
  totalIssues: number;
  openIssues: number;
  blockedIssues: number;
  inProgress: number;
  done: number;
  unresolvedDependencies: number;
  openRisks: number;
  criticalRisks: number;
  docs: number;
  decisions: number;
}

export function projectStats(w: Workspace, projectId: string): ProjectStats {
  const issues = issuesForProject(w, projectId);
  const deps = dependenciesForProject(w, projectId);
  const risks = risksForProject(w, projectId).filter((r) => r.status !== "Resolved");
  return {
    totalIssues: issues.length,
    openIssues: issues.filter((i) => i.status !== "Done").length,
    blockedIssues: issues.filter((i) => i.status === "Blocked").length,
    inProgress: issues.filter((i) => i.status === "In Progress" || i.status === "In Review").length,
    done: issues.filter((i) => i.status === "Done").length,
    unresolvedDependencies: deps.filter((d) => d.status !== "Resolved").length,
    openRisks: risks.length,
    criticalRisks: risks.filter((r) => riskScore(r) >= 64).length,
    docs: docsForProject(w, projectId).length,
    decisions: decisionsForProject(w, projectId).length,
  };
}

/** Deterministic heuristic, documented in the Risk Center. Not a statistical prediction. */
export function riskScore(risk: Pick<Risk, "likelihood" | "impact">): number {
  return risk.likelihood * risk.impact * 4;
}

export function severityFromScore(score: number): RiskSeverity {
  if (score >= 64) return "critical";
  if (score >= 40) return "high";
  if (score >= 20) return "medium";
  return "low";
}

export function riskSeverity(risk: Risk): RiskSeverity {
  return severityFromScore(riskScore(risk));
}

export interface WorkspaceMetrics {
  activeProjects: number;
  totalProjects: number;
  openIssues: number;
  blockedIssues: number;
  unresolvedDependencies: number;
  highPriorityRisks: number;
  atRiskProjects: number;
  totalRisks: number;
  evidenceSources: number;
  graphRelationships: number;
}

export function workspaceMetrics(w: Workspace): WorkspaceMetrics {
  const active = w.projects.filter((p) => p.status === "Active");
  const unresolved = w.dependencies.filter((d) => d.status !== "Resolved");
  return {
    activeProjects: active.length,
    totalProjects: w.projects.length,
    openIssues: w.issues.filter((i) => i.status !== "Done").length,
    blockedIssues: w.issues.filter((i) => i.status === "Blocked").length,
    unresolvedDependencies: unresolved.length,
    highPriorityRisks: w.risks.filter(
      (r) => r.status !== "Resolved" && ["critical", "high"].includes(riskSeverity(r)),
    ).length,
    atRiskProjects: w.projects.filter((p) => p.health === "at-risk" || p.health === "off-track").length,
    totalRisks: w.risks.filter((r) => r.status !== "Resolved").length,
    evidenceSources: w.issues.length + w.docs.length + w.decisions.length,
    graphRelationships: w.projects.length * 3 + w.issues.length * 2 + w.docs.length,
  };
}

/**
 * A transparent "context confidence" signal based only on demo/live records:
 * weighted evidence coverage minus open delivery signals.
 */
export function projectConfidence(w: Workspace, projectId: string): number {
  const stats = projectStats(w, projectId);
  const coverage = Math.min(18, stats.docs * 3 + stats.decisions * 2);
  const deliveryPenalty =
    stats.blockedIssues * 9 + stats.unresolvedDependencies * 4 + stats.criticalRisks * 7 + stats.openRisks * 2;
  return Math.max(12, Math.min(96, 78 + coverage - deliveryPenalty));
}

export function projectHealthLabel(health: Project["health"]): string {
  switch (health) {
    case "on-track":
      return "On track";
    case "at-risk":
      return "At risk";
    case "off-track":
      return "Off track";
    default:
      return "Planning";
  }
}

export function severityCounts(risks: Risk[]): Record<RiskSeverity, number> {
  const counts: Record<RiskSeverity, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  risks.forEach((r) => {
    counts[riskSeverity(r)] += 1;
  });
  return counts;
}

export function makeSource(
  kind: SourceRef["kind"],
  title: string,
  subtitle: string,
  entityId?: string,
): SourceRef {
  return { id: `${kind}:${entityId ?? title}`, kind, title, subtitle, entityId };
}

export function issueSource(w: Workspace, issueId: string): SourceRef | null {
  const issue = getIssue(w, issueId);
  if (!issue) return null;
  return makeSource("jira", `${issue.key} · ${issue.summary}`, `Sample Jira issue · ${issue.status}`, issue.id);
}

export function docSource(w: Workspace, docId: string | undefined): SourceRef | null {
  const doc = getDoc(w, docId);
  if (!doc) return null;
  return makeSource(
    "confluence",
    doc.title,
    `Sample Confluence page · ${doc.space} · v${doc.version}`,
    doc.id,
  );
}

export function dependencySource(w: Workspace, depId: string): SourceRef | null {
  const dep = getDependency(w, depId);
  if (!dep) return null;
  return makeSource("graph", dep.name, `Teamwork Graph dependency · ${dep.status}`, dep.id);
}

export function projectSource(w: Workspace, projectId: string): SourceRef | null {
  const project = getProject(w, projectId);
  if (!project) return null;
  return makeSource("graph", project.name, `Project context · ${project.key}`, project.id);
}

export function compactSources(sources: (SourceRef | null)[]): SourceRef[] {
  const seen = new Set<string>();
  return sources.filter((s): s is SourceRef => {
    if (!s || seen.has(s.id)) return false;
    seen.add(s.id);
    return true;
  });
}

export function findProjectInText(w: Workspace, text: string): Project | undefined {
  const haystack = text.toLowerCase();
  return (
    w.projects.find((p) => haystack.includes(p.name.toLowerCase())) ??
    w.projects.find((p) => haystack.includes(p.key.toLowerCase())) ??
    w.projects.find((p) => {
      const short = p.name.split(" ")[0].toLowerCase();
      return short.length > 3 && haystack.includes(short);
    })
  );
}

export function findIssueInText(w: Workspace, text: string): Issue | undefined {
  const haystack = text.toUpperCase();
  return w.issues.find((i) => haystack.includes(i.key));
}
