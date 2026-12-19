import api from "@forge/api";
import { IntegrationError, isNeedsAuthenticationError } from "../lib/errors";
import {
  mergeGraphPages,
  normalizeCuratedConnection,
  normalizeTeamworkGraphResponse,
  type NormalizedGraphEdge,
  type NormalizedGraphNode,
  type NormalizedGraphPage,
} from "../lib/normalizers";
import {
  buildJiraWorkItemAri,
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

/**
 * The operation name passed here must match the `query <name>(...)` name
 * embedded in `graphql` itself — Teamwork Graph resolves the operation by
 * name, and a mismatch fails with "Unknown operation" even though the regex
 * shape (`contextpilot_<operation>`) is satisfied. Callers must pass the
 * exact name their query text declares.
 */
export async function requestTeamworkGraph(
  graphql: string,
  variables: Record<string, unknown>,
  operationName: string = "contextpilot_entityContext",
): Promise<unknown> {
  let response: TeamworkGraphResponse;
  try {
    response = await api.asUser().requestTeamworkGraph(graphql, variables, operationName);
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
  const payload = await requestTeamworkGraph(query, variables, operationName);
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
    if (!response.ok) {
      console.error(`[testTeamworkGraphConnection] Teamwork Graph HTTP ${response.status}`);
      return { ok: false, detail: `Teamwork Graph HTTP ${response.status}` };
    }
    const body = (await response.json()) as { errors?: unknown[]; data?: { echo?: string } };
    if (body.errors?.length) {
      console.error("[testTeamworkGraphConnection] echo query returned errors:", JSON.stringify(body.errors));
      return { ok: false, detail: "Teamwork Graph returned errors for the echo query." };
    }
    if (body.data?.echo !== "ContextPilot") return { ok: false, detail: "Unexpected echo response." };
    return { ok: true, detail: "Teamwork Graph echo query succeeded as the current user." };
  } catch (error) {
    if (isNeedsAuthenticationError(error)) throw error;
    console.error(
      "[testTeamworkGraphConnection] threw:",
      error instanceof Error ? `${error.name}: ${error.message}` : error,
    );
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
const ISSUE_CONTEXT_QUERIES: { name: string; operationName: string; relationship: string; graphql: string }[] = [
  {
    name: "jiraWorkItemHierarchy",
    operationName: "contextpilot_issueHierarchy",
    relationship: "related work item",
    graphql: `query contextpilot_issueHierarchy($id: ID!, $first: Int) {
  jiraWorkItemHierarchy(id: $id, first: $first, kinds: [BLOCKED_BY, BLOCKS, PARENT]) {
    edges {
      node {
        __typename
        ... on JiraWorkItem { id title status { name } }
      }
    }
    pageInfo { hasNextPage endCursor }
  }
}`,
  },
  {
    name: "jiraWorkItemGoals",
    operationName: "contextpilot_issueGoals",
    relationship: "linked goal",
    graphql: `query contextpilot_issueGoals($id: ID!, $first: Int) {
  jiraWorkItemGoals(id: $id, first: $first) {
    edges { node { __typename ... on AtlassianGoal { id name } } }
    pageInfo { hasNextPage endCursor }
  }
}`,
  },
];

/**
 * Curated Teamwork Graph queries for one Jira work item. Each query is
 * isolated with Promise.allSettled and its results are merged, so one
 * unavailable query (missing scope, schema change) never hides the others —
 * it is reported in `errors` instead.
 */
export async function fetchIssueContextGraph(issueId: string, cloudId?: string): Promise<IssueGraphResult> {
  const ari = buildJiraWorkItemAri(issueId, cloudId);
  if (!ari) {
    return {
      nodes: [],
      edges: [],
      query: null,
      errors: [
        cloudId
          ? "Invalid Jira issue id for Teamwork Graph."
          : "Teamwork Graph needs the site's cloud ID, which was not available in this request.",
      ],
    };
  }
  const attempts = await Promise.allSettled(
    ISSUE_CONTEXT_QUERIES.map(async (candidate) => {
      const payload = await requestTeamworkGraph(candidate.graphql, { id: ari, first: 25 }, candidate.operationName);
      const normalized = normalizeCuratedConnection(payload, candidate.name, ari, candidate.relationship);
      return { ...normalized, query: candidate.name };
    }),
  );
  const errors: string[] = [];
  const queriesUsed: string[] = [];
  let best: IssueGraphResult = { nodes: [], edges: [], query: null, errors: [] };
  attempts.forEach((attempt, index) => {
    if (attempt.status === "fulfilled") {
      const value = attempt.value;
      if (value.nodes.length > 0) {
        queriesUsed.push(ISSUE_CONTEXT_QUERIES[index].name);
        best = {
          nodes: [...best.nodes, ...value.nodes],
          edges: [...best.edges, ...value.edges],
          query: queriesUsed.join(", "),
          errors: [],
        };
      }
      errors.push(...value.warnings.map((warning) => `${ISSUE_CONTEXT_QUERIES[index].name}: ${warning}`));
    } else {
      const reason = attempt.reason;
      errors.push(`${ISSUE_CONTEXT_QUERIES[index].name}: ${reason instanceof Error ? reason.message : String(reason)}`);
    }
  });
  return { ...best, errors: [...new Set(errors)].slice(0, 4) };
}
