import type { GraphDataset, GraphEdge, GraphNode, GraphNodeKind, Workspace } from "@/types";
import {
  getDependency,
  getDoc,
  getIssue,
  getPerson,
  getProject,
  getTeam,
  issueSource,
  makeSource,
  projectSource,
} from "@/lib/selectors";

const LANE_X: Record<GraphNodeKind, number> = {
  dependency: -480,
  issue: -250,
  project: 0,
  document: 250,
  decision: 480,
  goal: 700,
  team: 930,
  person: 1150,
};

const KIND_ORDER: GraphNodeKind[] = [
  "project",
  "issue",
  "dependency",
  "document",
  "decision",
  "goal",
  "team",
  "person",
];

function node(
  kind: GraphNodeKind,
  entityId: string,
  label: string,
  subtitle: string,
  projectId?: string,
  status?: string,
): GraphNode {
  return {
    id: `${kind}:${entityId}`,
    kind,
    entityId,
    label,
    subtitle,
    status,
    projectId,
    x: 0,
    y: 0,
    data: { entityId, kind, label, subtitle, status, projectId },
  };
}

function edge(source: string, target: string, label: string, kind: string): GraphEdge {
  return {
    id: `${source}->${target}:${kind}`,
    source,
    target,
    label,
    kind,
  };
}

function primaryProjectForTeam(w: Workspace, teamId: string | undefined): string | undefined {
  if (!teamId) return undefined;
  return w.projects.find((p) => p.teamId === teamId)?.id;
}

/**
 * Normalizes app-specific demo records into the same graph shape produced by the
 * Teamwork Graph adapter. No React Flow nodes are hardcoded: every node and edge
 * below is derived from workspace records.
 */
export function buildGraphDataset(w: Workspace, source: "demo" | "live" = "demo"): GraphDataset {
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const referencedPersonIds = new Set<string>();

  w.projects.forEach((p) => {
    nodes.push(
      node(
        "project",
        p.id,
        p.name,
        `${p.key} · ${p.progress}% complete`,
        p.id,
        p.health,
      ),
    );
    referencedPersonIds.add(p.ownerId);
    nodes.push(node("person", p.ownerId, getPerson(w, p.ownerId)?.name ?? "Unassigned", getPerson(w, p.ownerId)?.role ?? "Project owner", p.id, "accountable"));
    edges.push(edge(`project:${p.id}`, `person:${p.ownerId}`, "owned by", "ownership"));

    const team = getTeam(w, p.teamId);
    if (team) {
      nodes.push(
        node("team", team.id, team.name, `${team.discipline} · ${team.memberIds.length} members`, p.id, "team"),
      );
      edges.push(edge(`project:${p.id}`, `team:${team.id}`, "built by", "team"));
      if (team.leadId) {
        referencedPersonIds.add(team.leadId);
        edges.push(edge(`team:${team.id}`, `person:${team.leadId}`, "led by", "team"));
        if (!nodes.some((n) => n.id === `person:${team.leadId}`)) {
          const lead = getPerson(w, team.leadId);
          nodes.push(node("person", team.leadId, lead?.name ?? team.name, lead?.role ?? "Team lead", p.id, "team"));
        }
      }
    }
  });

  w.issues.forEach((issue) => {
    const project = getProject(w, issue.projectId);
    nodes.push(
      node("issue", issue.id, issue.summary, `${issue.key} · ${issue.status}`, issue.projectId, issue.status),
    );
    edges.push(edge(`project:${issue.projectId}`, `issue:${issue.id}`, "tracks", "work"));
    const assignee = getPerson(w, issue.assigneeId);
    if (assignee) {
      referencedPersonIds.add(assignee.id);
      if (!nodes.some((n) => n.id === `person:${assignee.id}`)) {
        nodes.push(node("person", assignee.id, assignee.name, assignee.role, project?.id, "contributor"));
      }
      edges.push(edge(`issue:${issue.id}`, `person:${assignee.id}`, "assigned to", "ownership"));
    }
    if (issue.dependencyId) {
      const dependency = getDependency(w, issue.dependencyId);
      if (dependency) {
        nodes.push(
          node(
            "dependency",
            dependency.id,
            dependency.name,
            `${dependency.status} · ${dependency.provider}`,
            issue.projectId,
            dependency.status,
          ),
        );
        edges.push(edge(`issue:${issue.id}`, `dependency:${dependency.id}`, "blocked by", "dependency"));
        const depOwner = getPerson(w, dependency.ownerId);
        if (depOwner) {
          referencedPersonIds.add(depOwner.id);
          if (!nodes.some((n) => n.id === `person:${depOwner.id}`)) {
            nodes.push(node("person", depOwner.id, depOwner.name, depOwner.role, issue.projectId, "accountable"));
          }
          edges.push(edge(`dependency:${dependency.id}`, `person:${depOwner.id}`, "accountable", "ownership"));
        }
      }
    }
    issue.linkedDocIds.forEach((docId) => {
      const doc = getDoc(w, docId);
      if (doc && !nodes.some((n) => n.id === `document:${doc.id}`)) {
        nodes.push(
          node("document", doc.id, doc.title, `Confluence · ${doc.space} · v${doc.version}`, issue.projectId, "page"),
        );
      }
      if (doc) edges.push(edge(`document:${doc.id}`, `issue:${issue.id}`, "explains", "knowledge"));
    });
  });

  w.docs.forEach((doc) => {
    if (!nodes.some((n) => n.id === `document:${doc.id}`)) {
      nodes.push(
        node("document", doc.id, doc.title, `Confluence · ${doc.space} · v${doc.version}`, doc.projectIds[0], "page"),
      );
    }
    doc.projectIds.forEach((projectId) => {
      edges.push(edge(`document:${doc.id}`, `project:${projectId}`, "informs", "knowledge"));
    });
    referencedPersonIds.add(doc.authorId);
    if (!nodes.some((n) => n.id === `person:${doc.authorId}`)) {
      const author = getPerson(w, doc.authorId);
      nodes.push(node("person", doc.authorId, author?.name ?? "Unknown author", author?.role ?? "Author", doc.projectIds[0], "contributor"));
    }
    edges.push(edge(`person:${doc.authorId}`, `document:${doc.id}`, "authored", "knowledge"));
  });

  w.decisions.forEach((decision) => {
    nodes.push(
      node("decision", decision.id, decision.title, `${decision.status} · ${decision.decidedOn}`, decision.projectIds[0], decision.status),
    );
    decision.projectIds.forEach((projectId) => {
      edges.push(edge(`decision:${decision.id}`, `project:${projectId}`, "affects", "decision"));
    });
    if (decision.docId) {
      edges.push(edge(`decision:${decision.id}`, `document:${decision.docId}`, "recorded in", "decision"));
    }
    decision.issueIds.forEach((issueId) => {
      if (getIssue(w, issueId)) edges.push(edge(`decision:${decision.id}`, `issue:${issueId}`, "shapes", "decision"));
    });
  });

  w.goals.forEach((goal) => {
    nodes.push(
      node("goal", goal.id, goal.title, `${goal.status} · ${goal.progress}%`, goal.projectId, goal.status),
    );
    edges.push(edge(`goal:${goal.id}`, `project:${goal.projectId}`, "measures", "goal"));
  });

  w.dependencies.forEach((dependency) => {
    if (nodes.some((n) => n.id === `dependency:${dependency.id}`)) return;
    const issue = getIssue(w, dependency.sourceIssueId);
    nodes.push(
      node(
        "dependency",
        dependency.id,
        dependency.name,
        `${dependency.status} · ${dependency.provider}`,
        issue?.projectId,
        dependency.status,
      ),
    );
    if (issue) edges.push(edge(`issue:${issue.id}`, `dependency:${dependency.id}`, "blocked by", "dependency"));
  });

  // Keep only people nodes that are actually connected, and give them a project band.
  w.people.forEach((person) => {
    if (!referencedPersonIds.has(person.id) || nodes.some((n) => n.id === `person:${person.id}`)) return;
    const projectId = primaryProjectForTeam(w, person.teamId);
    nodes.push(node("person", person.id, person.name, person.role, projectId, "contributor"));
  });

  const dedupedNodes = Array.from(new Map(nodes.map((n) => [n.id, n])).values());
  const dedupedEdges = Array.from(new Map(edges.map((e) => [e.id, e])).values());
  const positioned = layoutGraph(dedupedNodes, w);

  return {
    nodes: positioned,
    edges: dedupedEdges,
    generatedAt: new Date().toISOString(),
    source,
    scope: `${w.name} · ${w.projects.length} projects · ${w.issues.length} work items`,
  };
}

/** Category-lane layout grouped by project band, deterministic for a given dataset. */
export function layoutGraph(nodes: GraphNode[], w: Workspace): GraphNode[] {
  const projectOrder = w.projects.map((p) => p.id);
  const groups = new Map<string, GraphNode[]>();
  nodes.forEach((n) => {
    let projectId = n.projectId;
    if (!projectId) {
      if (n.kind === "team") projectId = w.projects.find((p) => p.teamId === n.entityId)?.id;
      if (n.kind === "person") {
        const person = getPerson(w, n.entityId);
        projectId = w.projects.find((p) => p.teamId === person?.teamId)?.id;
      }
    }
    const key = projectId && projectOrder.includes(projectId) ? projectId : "ungrouped";
    groups.set(key, [...(groups.get(key) ?? []), n]);
  });

  const orderedGroupKeys = [...projectOrder.filter((id) => groups.has(id)), ...(groups.has("ungrouped") ? ["ungrouped"] : [])];
  let yCursor = 0;
  const positioned = new Map<string, GraphNode>();

  orderedGroupKeys.forEach((groupId) => {
    const groupNodes = groups.get(groupId) ?? [];
    const nonProject = groupNodes.filter((n) => n.kind !== "project");
    const byLane = new Map<GraphNodeKind, GraphNode[]>();
    nonProject.forEach((n) => byLane.set(n.kind, [...(byLane.get(n.kind) ?? []), n]));

    let maxCount = 1;
    byLane.forEach((list) => {
      maxCount = Math.max(maxCount, list.length);
    });
    const bandHeight = Math.max(250, maxCount * 88 + 96);
    const centerY = yCursor + bandHeight / 2;

    groupNodes.forEach((n) => {
      if (n.kind === "project") {
        positioned.set(n.id, { ...n, x: LANE_X.project, y: centerY - 38 });
        return;
      }
      const lane = byLane.get(n.kind) ?? [];
      const sorted = [...lane].sort((a, b) => a.label.localeCompare(b.label));
      const index = sorted.findIndex((item) => item.id === n.id);
      const y = centerY + (index - (sorted.length - 1) / 2) * 88;
      positioned.set(n.id, { ...n, x: LANE_X[n.kind], y: y - 32 });
    });
    yCursor += bandHeight;
  });

  return nodes.map((n) => positioned.get(n.id) ?? n);
}

export function neighborhood(dataset: GraphDataset, rootIds: string[], depth = 1): Set<string> {
  const visible = new Set(rootIds);
  let frontier = [...rootIds];
  for (let hop = 0; hop < depth; hop += 1) {
    const next: string[] = [];
    dataset.edges.forEach((e) => {
      if (frontier.includes(e.source) && !visible.has(e.target)) {
        visible.add(e.target);
        next.push(e.target);
      }
      if (frontier.includes(e.target) && !visible.has(e.source)) {
        visible.add(e.source);
        next.push(e.source);
      }
    });
    if (next.length === 0) break;
    frontier = next;
  }
  return visible;
}

export function immediateNeighbors(dataset: GraphDataset, nodeId: string): string[] {
  const ids = new Set<string>();
  dataset.edges.forEach((e) => {
    if (e.source === nodeId) ids.add(e.target);
    if (e.target === nodeId) ids.add(e.source);
  });
  return [...ids];
}

export function sliceGraph(dataset: GraphDataset, visibleIds: Set<string>): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const nodes = dataset.nodes.filter((n) => visibleIds.has(n.id));
  const available = new Set(nodes.map((n) => n.id));
  const edges = dataset.edges.filter((e) => available.has(e.source) && available.has(e.target));
  return { nodes, edges };
}

export function filterKinds(dataset: GraphDataset, kinds: Set<GraphNodeKind>, query = ""): GraphDataset {
  const q = query.trim().toLowerCase();
  const nodes = dataset.nodes.filter(
    (n) =>
      kinds.has(n.kind) &&
      (!q || n.label.toLowerCase().includes(q) || n.subtitle.toLowerCase().includes(q) || n.entityId.toLowerCase().includes(q)),
  );
  const ids = new Set(nodes.map((n) => n.id));
  return {
    ...dataset,
    nodes,
    edges: dataset.edges.filter((e) => ids.has(e.source) && ids.has(e.target)),
  };
}

export function connectedEntities(dataset: GraphDataset, nodeId: string): { node: GraphNode; label: string; direction: "in" | "out" }[] {
  const results: { node: GraphNode; label: string; direction: "in" | "out" }[] = [];
  dataset.edges.forEach((e) => {
    if (e.source === nodeId) {
      const target = dataset.nodes.find((n) => n.id === e.target);
      if (target) results.push({ node: target, label: e.label, direction: "out" });
    } else if (e.target === nodeId) {
      const source = dataset.nodes.find((n) => n.id === e.source);
      if (source) results.push({ node: source, label: e.label, direction: "in" });
    }
  });
  return results;
}

export interface GraphNodeDetail {
  typeLabel: string;
  description: string;
  properties: { label: string; value: string }[];
  source?: { title: string; subtitle: string; entityId?: string; kind: string };
}

export function nodeDetail(dataset: GraphDataset, w: Workspace, node: GraphNode): GraphNodeDetail {
  const base = { label: "Node ID", value: node.id };
  switch (node.kind) {
    case "project": {
      const project = getProject(w, node.entityId);
      if (!project) break;
      return {
        typeLabel: "Project",
        description: project.description,
        properties: [
          { label: "Status", value: project.status },
          { label: "Health", value: project.health },
          { label: "Progress", value: `${project.progress}%` },
          { label: "Target date", value: project.targetDate },
          { label: "Owner", value: getPerson(w, project.ownerId)?.name ?? "—" },
          { label: "Team", value: getTeam(w, project.teamId)?.name ?? "—" },
          base,
        ],
        source: projectSource(w, project.id) ?? undefined,
      };
    }
    case "issue": {
      const issue = getIssue(w, node.entityId);
      if (!issue) break;
      return {
        typeLabel: "Jira issue",
        description: issue.description,
        properties: [
          { label: "Status", value: issue.status },
          { label: "Priority", value: issue.priority },
          { label: "Assignee", value: getPerson(w, issue.assigneeId)?.name ?? "—" },
          { label: "Reporter", value: getPerson(w, issue.reporterId)?.name ?? "—" },
          { label: "Updated", value: issue.updated },
          { label: "Dependency", value: issue.dependencyId ? "Yes" : "None" },
          base,
        ],
        source: issueSource(w, issue.id) ?? undefined,
      };
    }
    case "dependency": {
      const dependency = getDependency(w, node.entityId);
      if (!dependency) break;
      return {
        typeLabel: "Dependency",
        description: dependency.description,
        properties: [
          { label: "Status", value: dependency.status },
          { label: "Provider", value: dependency.provider },
          { label: "Accountable", value: getPerson(w, dependency.ownerId)?.name ?? "Unassigned" },
          { label: "Due date", value: dependency.dueDate },
          { label: "Source", value: "Teamwork Graph relation" },
          base,
        ],
        source: {
          title: dependency.name,
          subtitle: `Teamwork Graph · ${dependency.provider}`,
          entityId: dependency.id,
          kind: "graph",
        },
      };
    }
    case "document": {
      const doc = getDoc(w, node.entityId);
      if (!doc) break;
      return {
        typeLabel: "Confluence page",
        description: doc.excerpt,
        properties: [
          { label: "Space", value: doc.space },
          { label: "Version", value: `v${doc.version}` },
          { label: "Updated", value: doc.updated },
          { label: "Author", value: getPerson(w, doc.authorId)?.name ?? "—" },
          { label: "Projects", value: doc.projectIds.map((id) => getProject(w, id)?.key).filter(Boolean).join(", ") },
          base,
        ],
        source: {
          title: doc.title,
          subtitle: `Confluence · ${doc.space} page ${doc.livePageId ?? "(sample)"}`,
          entityId: doc.id,
          kind: "confluence",
        },
      };
    }
    case "decision": {
      const decision = w.decisions.find((d) => d.id === node.entityId);
      if (!decision) break;
      return {
        typeLabel: "Decision",
        description: decision.rationale,
        properties: [
          { label: "Status", value: decision.status },
          { label: "Decided on", value: decision.decidedOn },
          { label: "Author", value: getPerson(w, decision.authorId)?.name ?? "—" },
          { label: "Impact", value: decision.impact },
          { label: "Affects", value: decision.projectIds.map((id) => getProject(w, id)?.key).filter(Boolean).join(", ") },
          base,
        ],
        source: {
          title: decision.title,
          subtitle: `Decision record · ${decision.status}`,
          entityId: decision.id,
          kind: "decision",
        },
      };
    }
    case "goal": {
      const goal = w.goals.find((g) => g.id === node.entityId);
      if (!goal) break;
      return {
        typeLabel: "Goal",
        description: `Quarterly objective owned by ${getPerson(w, goal.ownerId)?.name ?? "an unassigned owner"}.`,
        properties: [
          { label: "Progress", value: `${goal.progress}%` },
          { label: "Status", value: goal.status },
          { label: "Quarter", value: goal.quarter },
          { label: "Owner", value: getPerson(w, goal.ownerId)?.name ?? "—" },
          base,
        ],
        source: makeSource("goal", goal.title, `Goal context · ${goal.quarter}`, goal.id),
      };
    }
    case "person": {
      const person = getPerson(w, node.entityId);
      if (!person) break;
      return {
        typeLabel: "Person",
        description: `${person.role} at ${w.name}. Appears in ${dataset.edges.filter((e) => e.source === node.id || e.target === node.id).length} connected relationships.`,
        properties: [
          { label: "Role", value: person.role },
          { label: "Team", value: getTeam(w, person.teamId)?.name ?? "—" },
          { label: "Email", value: person.email },
          { label: "Source", value: "Atlassian directory (sample)" },
          base,
        ],
        source: makeSource("team", person.name, `Directory profile · ${person.role}`, person.id),
      };
    }
    case "team": {
      const team = getTeam(w, node.entityId);
      if (!team) break;
      return {
        typeLabel: "Team",
        description: `${team.name} owns delivery in ${team.discipline.toLowerCase()} and has ${team.memberIds.length} recorded members.`,
        properties: [
          { label: "Discipline", value: team.discipline },
          { label: "Lead", value: getPerson(w, team.leadId)?.name ?? "—" },
          { label: "Members", value: team.memberIds.map((id) => getPerson(w, id)?.name).filter(Boolean).join(", ") },
          { label: "Source", value: "Atlassian Teams (sample)" },
          base,
        ],
        source: makeSource("team", team.name, "Atlassian team · sample workspace", team.id),
      };
    }
  }
  return {
    typeLabel: "Context node",
    description: "This node was returned by the graph adapter.",
    properties: [base],
  };
}

export function kindLabel(kind: GraphNodeKind): string {
  return KIND_ORDER.includes(kind)
    ? { project: "Project", issue: "Issue", person: "Person", team: "Team", document: "Document", decision: "Decision", goal: "Goal", dependency: "Dependency" }[kind]
    : kind;
}
