import api from "@forge/api";
import { IntegrationError } from "../lib/errors";
import {
  mergeGraphPages,
  normalizeTeamworkGraphResponse,
  type NormalizedGraphEdge,
  type NormalizedGraphNode,
  type NormalizedGraphPage,
} from "../lib/normalizers";
import {
  clampPageSize,
  persistedQueryKey,
  validateAtlassianUrl,
  validateGraphRelationship,
  type GraphRelationship,
} from "../lib/validation";

/**
 * Persisted Cypher query wrapper. The query itself is registered by an Atlassian
 * administrator; the client can only select an allow-listed query key and pass
 * validated variables. Arbitrary Cypher from the browser is never accepted.
 *
 * Operation names follow Atlassian's required `[company]_[operation]` shape.
 */
const PERSISTED_QUERY = `
query contextpilot_entityContext(
  $queryKey: String!
  $queryParams: CypherRequestParams
  $first: Int
  $after: String
) {
  customQuery(queryKey: $queryKey, queryParams: $queryParams, first: $first, after: $after) {
    edges {
      node {
        columns {
          key
          value {
            __typename
            ... on CypherQueryResultListNode {
              nodes {
                id
                data {
                  __typename
                  ... on JiraIssue {
                    key
                    summary
                    webUrl
                    status { name }
                  }
                  ... on ConfluencePage {
                    id
                    title
                    webUrl
                  }
                  ... on AtlassianUser {
                    id
                    name
                  }
                  ... on AtlassianTeam {
                    id
                    displayName
                  }
                  ... on Goal {
                    id
                    name
                  }
                }
              }
            }
          }
        }
      }
    }
    pageInfo {
      hasNextPage
      endCursor
    }
    errors {
      message
      extensions { code }
    }
  }
}`;

const MAX_PAGES = 4;

type TeamworkGraphResponse = Awaited<ReturnType<ReturnType<typeof api.asUser>["requestTeamworkGraph"]>>;

export async function requestTeamworkGraph(
  graphql: string,
  variables: Record<string, unknown>,
): Promise<unknown> {
  let response: TeamworkGraphResponse;
  try {
    response = await api
      .asUser()
      .requestTeamworkGraph(graphql, variables, "contextpilot_entityContext");
  } catch (error) {
    throw new IntegrationError({
      integration: "teamwork-graph",
      code: "NOT_CONFIGURED",
      message:
        "Teamwork Graph could not be reached. Graph access is a Preview capability and may require allow-listing.",
      details: error instanceof Error ? error.message : undefined,
      retryable: true,
    });
  }
  if (!response.ok) {
    throw new IntegrationError({
      integration: "teamwork-graph",
      code: response.status === 401 || response.status === 403 ? "FORBIDDEN" : "UPSTREAM_ERROR",
      status: response.status,
      message: `Teamwork Graph returned HTTP ${response.status}.`,
      retryable: response.status === 429 || response.status >= 500,
    });
  }
  const payload = (await response.json()) as { errors?: Array<{ message?: string }>; data?: unknown };
  // Teamwork Graph can report failures with HTTP 200. Never interpret this as empty data.
  if (Array.isArray(payload.errors) && payload.errors.length > 0) {
    throw new IntegrationError({
      integration: "teamwork-graph",
      code: "PARTIAL_RESULT",
      message: "Teamwork Graph returned errors and its result cannot be treated as complete.",
      details: payload.errors.map((error) => error.message ?? "Unknown graph error").join("; "),
    });
  }
  return payload;
}

/**
 * Executes an allow-listed persisted query with bounded pagination.
 * The UI receives normalized nodes and edges, never raw Cypher payloads.
 */
export async function fetchEntityRelationships(input: {
  entityUrl: string;
  relationship: string;
  first?: number;
}): Promise<NormalizedGraphPage> {
  const entityUrl = validateAtlassianUrl(input.entityUrl);
  const relationship = validateGraphRelationship(input.relationship) as GraphRelationship;
  const queryKey = persistedQueryKey(relationship);
  const first = clampPageSize(input.first);
  const pages: NormalizedGraphPage[] = [];
  let cursor: string | undefined;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const payload = await requestTeamworkGraph(PERSISTED_QUERY, {
      queryKey,
      first,
      after: cursor,
      queryParams: { entityUrl },
    });
    const normalized = normalizeTeamworkGraphResponse(payload);
    pages.push(normalized);
    if (!normalized.hasNextPage || !normalized.cursor || normalized.cursor === cursor) break;
    cursor = normalized.cursor;
  }

  const merged = mergeGraphPages(pages);
  return {
    ...merged,
    hasNextPage: pages.length >= MAX_PAGES && merged.hasNextPage,
    warnings: merged.hasNextPage
      ? [...merged.warnings, `Pagination stopped after ${MAX_PAGES} pages.`]
      : merged.warnings,
  };
}

/** Optional curated-query helper. Query text must come from server-side code only. */
export async function requestCuratedQuery<T>(query: string, variables: Record<string, unknown>, operationName: string): Promise<T> {
  if (!/^contextpilot_[a-zA-Z0-9]+$/.test(operationName)) {
    throw new IntegrationError({
      integration: "teamwork-graph",
      code: "INVALID_INPUT",
      message: "Teamwork Graph operation names must follow the contextpilot_<operation> pattern.",
    });
  }
  const payload = await requestTeamworkGraph(query, variables);
  const result = payload as { data?: T };
  if (!result.data) {
    throw new IntegrationError({
      integration: "teamwork-graph",
      code: "PARTIAL_RESULT",
      message: "The curated Teamwork Graph query returned no data payload.",
    });
  }
  return result.data;
}

export async function testTeamworkGraphConnection(): Promise<{ ok: boolean; detail: string }> {
  try {
    const response = await api.asUser().requestTeamworkGraph(`query contextpilot_echo { echo(myString: "ContextPilot") }`, {}, "contextpilot_echo");
    if (!response.ok) return { ok: false, detail: `Teamwork Graph HTTP ${response.status}` };
    const body = (await response.json()) as { errors?: unknown[]; data?: { echo?: string } };
    if (body.errors?.length) return { ok: false, detail: "Teamwork Graph returned errors for the echo query." };
    if (body.data?.echo !== "ContextPilot") return { ok: false, detail: "Unexpected echo response." };
    return { ok: true, detail: "Teamwork Graph echo query succeeded as the current user." };
  } catch (error) {
    return {
      ok: false,
      detail: error instanceof Error ? error.message : "Teamwork Graph is not available for this app.",
    };
  }
}

/* ---------- best-effort curated context for a single work item ---------- */

export interface IssueGraphResult {
  nodes: NormalizedGraphNode[];
  edges: NormalizedGraphEdge[];
  query: string | null;
  errors: string[];
}

/**
 * Atlassian's curated (pre-registered) Teamwork Graph fields need no
 * administrator setup. Field names follow the published Preview schema; any
 * error is returned verbatim so it can be shown in Settings and corrected.
 */
const ISSUE_CONTEXT_QUERIES: { name: string; graphql: string }[] = [
  {
    name: "jiraWorkItemHierarchy",
    graphql: `query contextpilot_issueHierarchy($id: ID!, $first: Int) {
  jiraWorkItemHierarchy(id: $id, first: $first) {
    edges {
      node {
        __typename
        ... on JiraWorkItem { key summary webUrl }
        ... on Goal { id name }
        ... on ConfluencePage { id title webUrl }
      }
    }
    pageInfo { hasNextPage endCursor }
  }
}`,
  },
  {
    name: "jiraWorkItemGoals",
    graphql: `query contextpilot_issueGoals($id: ID!, $first: Int) {
  jiraWorkItemGoals(id: $id, first: $first) {
    edges { node { __typename ... on Goal { id name } } }
    pageInfo { hasNextPage endCursor }
  }
}`,
  },
];

export async function fetchIssueContextGraph(issueId: string): Promise<IssueGraphResult> {
  if (!/^\d{1,12}$/.test(issueId)) {
    return { nodes: [], edges: [], query: null, errors: ["Invalid Jira issue id for Teamwork Graph."] };
  }
  const ari = `ari:cloud:jira::issue/${issueId}`;
  const attempts = await Promise.allSettled(
    ISSUE_CONTEXT_QUERIES.map(async (candidate) => {
      const payload = await requestTeamworkGraph(candidate.graphql, { id: ari, first: 25 });
      const normalized = normalizeTeamworkGraphResponse(payload);
      return { ...normalized, query: candidate.name };
    }),
  );
  const errors: string[] = [];
  let best: IssueGraphResult = { nodes: [], edges: [], query: null, errors: [] };
  attempts.forEach((attempt, index) => {
    if (attempt.status === "fulfilled") {
      const value = attempt.value;
      if (!best.query && value.nodes.length > 0) {
        best = { nodes: value.nodes, edges: value.edges, query: value.query ?? ISSUE_CONTEXT_QUERIES[index].name, errors: [] };
      }
      errors.push(...value.warnings.map((warning) => `${ISSUE_CONTEXT_QUERIES[index].name}: ${warning}`));
    } else {
      const reason = attempt.reason;
      errors.push(`${ISSUE_CONTEXT_QUERIES[index].name}: ${reason instanceof Error ? reason.message : String(reason)}`);
    }
  });
  return { ...best, errors: [...new Set(errors)].slice(0, 4) };
}
