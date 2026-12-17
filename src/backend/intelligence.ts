import type { SourceRef } from "../types";
import type { NormalizedGraphPage, NormalizedIssue, NormalizedPage } from "./lib/normalizers";

/**
 * Builds a live investigation report only from records returned by authorized
 * Jira, Confluence and Teamwork Graph calls. It never fills gaps with demo data.
 */

export interface LiveEvidence {
  id: string;
  text: string;
  sources: SourceRef[];
}

export interface LiveHypothesis {
  label: "Leading hypothesis" | "Hypothesis";
  text: string;
  confidence: number;
  supports: string[];
  counterpoints: string[];
}

export interface LiveDependency {
  name: string;
  relationship: string;
  sourceNode: string;
  targetNode: string;
}

export interface LiveInvestigationReport {
  id: string;
  title: string;
  projectKey: string;
  requestedBy: string;
  generatedAt: string;
  status: "Completed" | "Partial";
  confidence: number;
  confidenceMethod: string;
  executiveSummary: string;
  evidence: LiveEvidence[];
  hypotheses: LiveHypothesis[];
  dependencies: LiveDependency[];
  impact: { area: string; level: "High" | "Medium" | "Low"; detail: string }[];
  actions: { title: string; detail: string; priority: "Now" | "Next" | "Later" }[];
  sources: SourceRef[];
  metrics: { issues: number; pages: number; graphNodes: number; relationships: number };
  warnings: string[];
  availability: { jira: boolean; confluence: boolean; teamworkGraph: boolean };
}

function uniqueSources(sources: SourceRef[]): SourceRef[] {
  const map = new Map<string, SourceRef>();
  sources.forEach((source) => map.set(source.id, source));
  return [...map.values()];
}

function issueSource(issue: NormalizedIssue): SourceRef {
  return {
    id: `jira:${issue.id}`,
    kind: "jira",
    title: `${issue.key} · ${issue.summary}`,
    subtitle: `${issue.status}${issue.priority ? ` · ${issue.priority} priority` : ""}`,
    entityId: issue.key,
    href: issue.url,
    confidence: "verified",
  };
}

function pageSource(page: NormalizedPage): SourceRef {
  return {
    id: `confluence:${page.id}`,
    kind: "confluence",
    title: page.title,
    subtitle: `Confluence${page.spaceKey ? ` · ${page.spaceKey}` : ""}${page.version ? ` · v${page.version}` : ""}`,
    entityId: page.id,
    href: page.url,
    confidence: "verified",
  };
}

export function buildLiveInvestigation(input: {
  projectKey: string;
  requestedBy: string;
  issues: NormalizedIssue[];
  pages: NormalizedPage[];
  graph?: NormalizedGraphPage;
  graphRequested: boolean;
  warnings?: string[];
}): LiveInvestigationReport {
  const sources: SourceRef[] = [
    ...input.issues.map(issueSource),
    ...input.pages.map(pageSource),
    ...(input.graph?.nodes ?? []).map((node) => ({
      id: `graph:${node.id}`,
      kind: "graph" as const,
      title: node.label,
      subtitle: `Teamwork Graph · ${node.type}`,
      entityId: node.id,
      confidence: "verified" as const,
    })),
  ];
  const unique = uniqueSources(sources);
  const blocked = input.issues.filter((issue) => /blocked/i.test(issue.status));
  const completed = input.issues.filter((issue) => /done|complete|closed/i.test(issue.statusCategory ?? issue.status));
  const evidence: LiveEvidence[] = [];

  if (input.issues.length > 0) {
    evidence.push({
      id: "ev-issues",
      text: `${input.issues.length} Jira work items were retrieved for ${input.projectKey}. ${blocked.length} are currently marked Blocked; ${completed.length} are in a completed status category.`,
      sources: input.issues.slice(0, 8).map(issueSource),
    });
  }
  blocked.slice(0, 4).forEach((issue) => {
    evidence.push({
      id: `ev-blocked-${issue.id}`,
      text: `${issue.key} is blocked: “${issue.summary}”. Assignee: ${issue.assignee?.displayName ?? "unassigned"}; reporter: ${issue.reporter?.displayName ?? "not returned"}.`,
      sources: [issueSource(issue)],
    });
  });
  if (input.pages.length > 0) {
    evidence.push({
      id: "ev-pages",
      text: `${input.pages.length} connected Confluence pages were retrieved through a permission-scoped search. Latest returned page: “${input.pages[0].title}”.`,
      sources: input.pages.slice(0, 6).map(pageSource),
    });
  }
  if (input.graph && input.graph.nodes.length > 0) {
    evidence.push({
      id: "ev-graph",
      text: `Teamwork Graph returned ${input.graph.nodes.length} related nodes and ${input.graph.edges.length} relationships for this context. ${input.graph.warnings.length ? `${input.graph.warnings.length} partial warnings were returned.` : "No graph warnings were returned."}`,
      sources: unique.filter((source) => source.kind === "graph").slice(0, 6),
    });
  }

  const evidenceIds = evidence.map((item) => item.id);
  const hypotheses: LiveHypothesis[] = blocked.length > 0
    ? [
        {
          label: "Leading hypothesis",
          text: `Blocked work items may be constraining delivery in ${input.projectKey}. The strongest observed signal is ${blocked[0].key}, “${blocked[0].summary}”.`,
          confidence: 52,
          supports: evidenceIds.filter((id) => id.includes("blocked") || id === "ev-issues"),
          counterpoints: [
            "A blocked status alone does not identify causality; dependency owner and due date must be confirmed.",
            "Work-item history and cycle time were not retrieved, so delivery friction cannot be ruled out.",
          ],
        },
      ]
    : [];
  const dependencyLinks = input.issues.flatMap((issue) =>
    issue.issueLinks.map((link) => ({
      name: `${link.type} ${link.issueKey ?? "linked issue"}`,
      relationship: link.type,
      sourceNode: issue.key,
      targetNode: link.issueKey ?? "unknown",
    })),
  );
  const graphDependencies: LiveDependency[] = (input.graph?.edges ?? []).map((edge) => ({
    name: `${edge.relationship} (${edge.source} → ${edge.target})`,
    relationship: edge.relationship,
    sourceNode: edge.source,
    targetNode: edge.target,
  }));
  const dependencies = [...dependencyLinks, ...graphDependencies].slice(0, 20);
  const confidence = Math.min(
    88,
    32 +
      Math.min(18, input.issues.length * 2) +
      Math.min(14, input.pages.length * 3) +
      Math.min(20, (input.graph?.nodes.length ?? 0) * 2) +
      Math.min(4, evidence.length),
  );
  const graphNote = input.graphRequested
    ? input.graph
      ? `Teamwork Graph traversal returned ${input.graph.nodes.length} nodes and ${input.graph.edges.length} relationships.`
      : "Teamwork Graph traversal failed or was unavailable; relationship completeness is unknown. No absence of dependencies is inferred."
    : "Teamwork Graph traversal was not requested for this action, so relationship completeness is unknown.";

  return {
    id: `live-inv-${Date.now()}`,
    title: `${input.projectKey}: live context investigation`,
    projectKey: input.projectKey,
    requestedBy: input.requestedBy,
    generatedAt: new Date().toISOString(),
    status: input.warnings?.length || input.issues.length === 0 ? "Partial" : "Completed",
    confidence,
    confidenceMethod:
      "Heuristic evidence coverage: base 32 + retrieved issues × 2 (cap 18) + retrieved pages × 3 (cap 14) + graph nodes × 2 (cap 20) + evidence items (cap 4), capped at 88. Not a probability of any hypothesis or delivery outcome.",
    executiveSummary: [
      `Live context retrieval for ${input.projectKey} returned ${input.issues.length} Jira issues and ${input.pages.length} Confluence pages.`,
      blocked.length > 0
        ? `${blocked.length} Jira work item${blocked.length === 1 ? " is" : "s are"} currently marked Blocked; this is an observed delivery signal, not a confirmed root cause.`
        : "No retrieved Jira work item is currently marked Blocked. This does not establish that delivery is unconstrained.",
      graphNote,
      "No demo data was substituted. Confirm any hypothesis with the accountable workstream before changing scope or dates.",
    ].join(" "),
    evidence,
    hypotheses,
    dependencies,
    impact: [
      ...(blocked.length > 0
        ? [{ area: "Delivery", level: "High" as const, detail: `${blocked.length} blocked work item${blocked.length === 1 ? " requires" : "s require"} review before the next delivery commitment.` }]
        : [{ area: "Delivery", level: "Medium" as const, detail: "No blocked item was retrieved, but delivery risk cannot be ruled out from status alone." }]),
      {
        area: "Evidence quality",
        level: confidence >= 65 ? ("Low" as const) : ("Medium" as const),
        detail: `Coverage uses ${unique.length} sources. ${input.graphRequested && !input.graph ? "Graph relationships are unavailable, so connected ownership and dependencies may be missing." : "Source availability is recorded in this report."}`,
      },
    ],
    actions: [
      ...(blocked[0]
        ? [{
            title: `Confirm the blocking dependency for ${blocked[0].key}`,
            detail: "Ask the accountable owner for the dependency, target date and escalation path. Do not change the issue status without evidence of resolution.",
            priority: "Now" as const,
          }]
        : []),
      {
        title: input.pages.length ? "Review the retrieved decision and implementation pages" : "Find and connect the relevant Confluence knowledge",
        detail: input.pages.length
          ? `Start with “${input.pages[0].title}”, then confirm that its accepted decision still matches the current implementation.`
          : "No connected page was returned. Linking the decision record improves future retrieval; absence of a result is not proof that no page exists.",
        priority: "Next" as const,
      },
      {
        title: "Record the validated cause, not the hypothesis",
        detail: "Update the investigation with a dated, source-backed conclusion before it is used for planning. ContextPilot will not assert a root cause it cannot evidence.",
        priority: "Later" as const,
      },
    ],
    sources: unique,
    metrics: {
      issues: input.issues.length,
      pages: input.pages.length,
      graphNodes: input.graph?.nodes.length ?? 0,
      relationships: (input.graph?.edges.length ?? 0) + dependencyLinks.length,
    },
    warnings: [
      ...(input.warnings ?? []),
      ...(input.graph?.warnings ?? []),
      ...(input.graphRequested && !input.graph ? ["Teamwork Graph relationships were not available."] : []),
    ],
    availability: {
      jira: input.issues.length > 0,
      confluence: input.pages.length > 0,
      teamworkGraph: Boolean(input.graph),
    },
  };
}
