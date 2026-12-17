/**
 * Input validation for all backend resolvers and Rovo actions.
 * Never pass raw client strings into JQL, CQL, Cypher or GraphQL.
 */

export const GRAPH_RELATIONSHIPS = [
  "jiraWorkItemGoals",
  "jiraWorkItemDevelopmentArtifacts",
  "atlassianTeamsBySpace",
  "entityContext",
] as const;

export type GraphRelationship = (typeof GRAPH_RELATIONSHIPS)[number];

export const PERSISTED_QUERY_KEYS: Record<string, string> = {
  entityContext: "contextpilot_entity_context",
  jiraWorkItemGoals: "contextpilot_work_item_goals",
  jiraWorkItemDevelopmentArtifacts: "contextpilot_work_item_dev_artifacts",
  atlassianTeamsBySpace: "contextpilot_teams_by_space",
};

export class InputError extends Error {
  readonly field: string;
  constructor(field: string, message: string) {
    super(message);
    this.name = "InputError";
    this.field = field;
  }
}

export function validateIssueKey(value: unknown): string {
  if (typeof value !== "string" || !/^[A-Z][A-Z0-9_]{1,31}-\d+$/.test(value.trim())) {
    throw new InputError("issueKey", "Expected a Jira issue key such as ATLAS-412.");
  }
  return value.trim().toUpperCase();
}

export function validateProjectKey(value: unknown): string {
  if (typeof value !== "string" || !/^[A-Za-z][A-Za-z0-9_]{1,31}$/.test(value.trim())) {
    throw new InputError("projectKey", "Expected a Jira project key (letters, numbers and underscores).");
  }
  return value.trim().toUpperCase();
}

export function validateConfirmation(value: unknown): true {
  if (value !== true) {
    throw new InputError("confirmed", "This action is consequential and requires explicit user confirmation.");
  }
  return true;
}

export function validateConfirmationSummary(value: unknown): string {
  if (typeof value !== "string" || value.trim().length < 8 || value.length > 2000) {
    throw new InputError("confirmationSummary", "Describe the exact change the user approved (8–2000 characters).");
  }
  return value.trim();
}

export function validateAtlassianUrl(value: unknown): string {
  if (typeof value !== "string") throw new InputError("entityUrl", "Provide an Atlassian Cloud URL.");
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new InputError("entityUrl", "Provide a valid absolute URL.");
  }
  if (url.protocol !== "https:" || !/\.atlassian\.net$/i.test(url.hostname)) {
    throw new InputError("entityUrl", "Only https://<site>.atlassian.net URLs are supported.");
  }
  return url.toString();
}

export function validatePageId(value: unknown): string {
  if (typeof value !== "string" || !/^\d{3,25}$/.test(value.trim())) {
    throw new InputError("pageId", "Expected a numeric Confluence page ID.");
  }
  return value.trim();
}

export function validateGraphRelationship(value: unknown): GraphRelationship {
  if (typeof value !== "string" || !GRAPH_RELATIONSHIPS.includes(value as GraphRelationship)) {
    throw new InputError("relationship", `Allow-listed relationships: ${GRAPH_RELATIONSHIPS.join(", ")}.`);
  }
  return value as GraphRelationship;
}

export function persistedQueryKey(relationship: GraphRelationship): string {
  const key = PERSISTED_QUERY_KEYS[relationship];
  if (!key) throw new InputError("relationship", "No persisted query is registered for this relationship.");
  return key;
}

export function clampPageSize(value: unknown, fallback = 20): number {
  const size = typeof value === "number" ? value : Number(value ?? fallback);
  if (!Number.isFinite(size)) return fallback;
  return Math.min(25, Math.max(1, Math.floor(size)));
}

export function sanitizeSearchTerm(value: unknown, max = 160): string {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
}
