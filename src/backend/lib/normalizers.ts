/**
 * Pure normalization adapters. These are deliberately free of Forge imports so
 * they can be unit-tested and reused by resolvers and Rovo actions.
 */

export interface NormalizedPerson {
  accountId: string;
  displayName: string;
  email?: string;
}

export interface NormalizedIssueLink {
  type: string;
  inward?: string;
  outward?: string;
  direction: "inward" | "outward";
  issueKey?: string;
  summary?: string;
}

export interface NormalizedIssue {
  id: string;
  key: string;
  summary: string;
  status: string;
  statusCategory?: string;
  priority?: string;
  assignee?: NormalizedPerson;
  reporter?: NormalizedPerson;
  labels: string[];
  descriptionText: string;
  updated?: string;
  projectKey?: string;
  issuetype?: string;
  issueLinks: NormalizedIssueLink[];
  url?: string;
}

export interface NormalizedPage {
  id: string;
  title: string;
  spaceKey?: string;
  version?: number;
  updatedAt?: string;
  author?: NormalizedPerson;
  excerpt: string;
  url?: string;
}

export interface NormalizedGraphNode {
  id: string;
  type: string;
  label: string;
  data: Record<string, unknown>;
}

export interface NormalizedGraphEdge {
  source: string;
  target: string;
  relationship: string;
}

export interface NormalizedGraphPage {
  nodes: NormalizedGraphNode[];
  edges: NormalizedGraphEdge[];
  cursor?: string;
  hasNextPage: boolean;
  warnings: string[];
}

type UnknownRecord = Record<string, unknown>;

function record(value: unknown): UnknownRecord {
  return value && typeof value === "object" ? (value as UnknownRecord) : {};
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function graphRef(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  const input = record(value);
  return text(input.id) ?? text(input.identity) ?? text(input.key);
}

function person(value: unknown): NormalizedPerson | undefined {
  const input = record(value);
  const accountId = text(input.accountId);
  const displayName = text(input.displayName) ?? text(input.name);
  if (!accountId || !displayName) return undefined;
  return { accountId, displayName, email: text(input.emailAddress) ?? text(input.email) };
}

/** Converts Atlassian Document Format (or plain text) into searchable text. */
export function adfToText(value: unknown): string {
  if (typeof value === "string") return value;
  const walk = (node: unknown): string => {
    const input = record(node);
    if (typeof input.text === "string") return input.text;
    if (Array.isArray(input.content)) return input.content.map(walk).join(" ");
    return "";
  };
  return walk(value).replace(/\s+/g, " ").trim();
}

export function normalizeJiraIssue(raw: unknown, siteUrl?: string): NormalizedIssue {
  const input = record(raw);
  const fields = record(input.fields);
  const status = record(fields.status);
  const priority = record(fields.priority);
  const project = record(fields.project);
  const links = Array.isArray(fields.issuelinks) ? fields.issuelinks : [];
  const key = text(input.key) ?? "UNKNOWN-0";
  return {
    id: text(input.id) ?? key,
    key,
    summary: text(fields.summary) ?? "(no summary returned)",
    status: text(status.name) ?? "Unknown",
    statusCategory: text(record(status.statusCategory).name),
    priority: text(priority.name),
    assignee: person(fields.assignee),
    reporter: person(fields.reporter),
    labels: Array.isArray(fields.labels) ? fields.labels.filter((label): label is string => typeof label === "string") : [],
    descriptionText: adfToText(fields.description).slice(0, 4000),
    updated: text(fields.updated),
    projectKey: text(project.key),
    issuetype: text(record(fields.issuetype).name),
    issueLinks: links.flatMap((link) => {
      const item = record(link);
      const type = text(record(item.type).name) ?? "relates to";
      const inwardDescription = text(record(item.type).inward);
      const outwardDescription = text(record(item.type).outward);
      const result: NormalizedIssueLink[] = [];
      const outward = record(item.outwardIssue);
      if (text(outward.key)) {
        result.push({ type, direction: "outward", issueKey: text(outward.key), summary: text(record(outward.fields).summary), inward: inwardDescription, outward: outwardDescription });
      }
      const inward = record(item.inwardIssue);
      if (text(inward.key)) {
        result.push({ type, direction: "inward", issueKey: text(inward.key), summary: text(record(inward.fields).summary), inward: inwardDescription, outward: outwardDescription });
      }
      return result;
    }),
    url: siteUrl && /^[A-Z][A-Z0-9_]+-\d+$/.test(key) ? `${siteUrl.replace(/\/$/, "")}/browse/${key}` : undefined,
  };
}

export function normalizeConfluencePage(raw: unknown, siteUrl?: string): NormalizedPage {
  const input = record(raw);
  const version = record(input.version);
  const space = record(input.space);
  const body = record(input.body);
  const storage = record(body.storage);
  const excerpt =
    text(input.excerpt) ??
    adfToText(storage.value).slice(0, 500) ??
    "(no body returned)";
  return {
    id: text(input.id) ?? "unknown",
    title: text(input.title) ?? "(untitled page)",
    spaceKey: text(space.key) ?? text(record(input.spaceId).key),
    version: typeof version.number === "number" ? version.number : undefined,
    updatedAt: text(version.createdAt) ?? text(input.lastModified),
    author: person(record(version.by)),
    excerpt: excerpt.slice(0, 700),
    url: siteUrl && text(input.id) ? `${siteUrl.replace(/\/$/, "")}/wiki/pages/${text(input.id)}` : undefined,
  };
}

/**
 * Normalizes the Teamwork Graph cypherQuery -> columns -> nodes response.
 * Returns warnings instead of treating partial failures as empty data.
 */
export function normalizeTeamworkGraphResponse(raw: unknown): NormalizedGraphPage {
  const input = record(raw);
  const data = record(input.data);
  const query = record(data.customQuery ?? data.cypherQuery);
  const edges = Array.isArray(query.edges) ? query.edges : [];
  const nodes = new Map<string, NormalizedGraphNode>();
  const graphEdges: NormalizedGraphEdge[] = [];

  edges.forEach((edge) => {
    const edgeRecord = record(edge);
    const node = record(edgeRecord.node);
    const columns = Array.isArray(node.columns) ? node.columns : [];
    const values: UnknownRecord = {};
    columns.forEach((column) => {
      const columnRecord = record(column);
      const key = text(columnRecord.key);
      const value = columnRecord.value;
      if (!key) return;
      values[key] = value;
      const list = record(value);
      const listNodes = Array.isArray(list.nodes) ? list.nodes : [];
      listNodes.forEach((rawNode) => {
        const item = record(rawNode);
        const id = text(item.id);
        if (!id) return;
        const nodeData = record(item.data);
        const type = text(nodeData.__typename) ?? "Unknown";
        const label =
          text(nodeData.summary) ??
          text(nodeData.title) ??
          text(nodeData.displayName) ??
          text(nodeData.name) ??
          id;
        nodes.set(id, { id, type, label, data: nodeData });
      });
    });
    const source = graphRef(values.source) ?? graphRef(values.from);
    const target = graphRef(values.target) ?? graphRef(values.to);
    const relationship = text(values.relationship) ?? text(values.type);
    if (source && target) {
      graphEdges.push({ source, target, relationship: relationship ?? "connected to" });
    }
  });

  const pageInfo = record(query.pageInfo);
  const errors = Array.isArray(input.errors) ? input.errors : Array.isArray(query.errors) ? query.errors : [];
  const warnings = errors.map((error) => text(record(error).message) ?? "Teamwork Graph returned a partial error.");

  return {
    nodes: [...nodes.values()],
    edges: graphEdges,
    cursor: text(pageInfo.endCursor),
    hasNextPage: pageInfo.hasNextPage === true,
    warnings,
  };
}

/**
 * Normalizes a curated Teamwork Graph query response: `data[field].edges[].node`,
 * a plain Relay connection whose node is a typed union selected by `__typename`.
 * This is a different shape to the customQuery/cypherQuery columns response
 * handled by normalizeTeamworkGraphResponse above — curated queries return no
 * pre-built relationship edges, so one synthetic edge is created from `rootId`
 * to each node, labelled with `relationship`.
 */
export function normalizeCuratedConnection(
  raw: unknown,
  field: string,
  rootId: string,
  relationship: string,
): NormalizedGraphPage {
  const input = record(raw);
  const data = record(input.data);
  const connection = record(data[field]);
  const edges = Array.isArray(connection.edges) ? connection.edges : [];
  const nodes = new Map<string, NormalizedGraphNode>();
  const graphEdges: NormalizedGraphEdge[] = [];

  edges.forEach((edge) => {
    const node = record(record(edge).node);
    const id = text(node.id);
    if (!id) return;
    const type = text(node.__typename) ?? "Unknown";
    const label = text(node.title) ?? text(node.name) ?? text(node.displayName) ?? text(node.summary) ?? id;
    nodes.set(id, { id, type, label, data: node });
    graphEdges.push({ source: rootId, target: id, relationship });
  });

  const pageInfo = record(connection.pageInfo);
  const errorsRaw = Array.isArray(input.errors) ? input.errors : [];
  const warnings = errorsRaw.map((error) => text(record(error).message) ?? "Teamwork Graph returned a partial error.");

  return {
    nodes: [...nodes.values()],
    edges: graphEdges,
    cursor: text(pageInfo.endCursor),
    hasNextPage: pageInfo.hasNextPage === true,
    warnings,
  };
}

export function mergeGraphPages(pages: NormalizedGraphPage[]): NormalizedGraphPage {
  const nodes = new Map<string, NormalizedGraphNode>();
  const edges = new Map<string, NormalizedGraphEdge>();
  const warnings: string[] = [];
  pages.forEach((page) => {
    page.nodes.forEach((node) => nodes.set(node.id, node));
    page.edges.forEach((edge) => edges.set(`${edge.source}->${edge.target}:${edge.relationship}`, edge));
    warnings.push(...page.warnings);
  });
  const last = pages[pages.length - 1];
  return {
    nodes: [...nodes.values()],
    edges: [...edges.values()],
    cursor: last?.cursor,
    hasNextPage: last?.hasNextPage ?? false,
    warnings: [...new Set(warnings)],
  };
}

/** Status names that mean "cannot progress" on most Jira sites. */
export function isBlockedStatus(statusName: string | undefined): boolean {
  return Boolean(statusName && /blocked|impediment|on hold|stalled|waiting/i.test(statusName));
}

export interface IssueBlocker {
  key: string;
  summary?: string;
  /** The link description as it reads on the blocked issue, e.g. "is blocked by". */
  description: string;
}

/** Blockers recorded through Jira issue links (inward links of a "Blocks"-style type). */
export function extractBlockers(issue: Pick<NormalizedIssue, "issueLinks">): IssueBlocker[] {
  return issue.issueLinks
    .filter(
      (link) =>
        link.direction === "inward" &&
        Boolean(link.issueKey) &&
        (/block|imped/i.test(link.inward ?? "") || /block|imped/i.test(link.type)),
    )
    .map((link) => ({ key: link.issueKey ?? "", summary: link.summary, description: link.inward?.trim() || "is blocked by" }));
}

/** Issue keys this issue is recorded as blocking (outward "blocks" links). */
export function extractBlocks(issue: Pick<NormalizedIssue, "issueLinks">): string[] {
  return issue.issueLinks
    .filter((link) => link.direction === "outward" && Boolean(link.issueKey) && /block|imped/i.test(link.outward ?? "") )
    .map((link) => link.issueKey ?? "");
}
