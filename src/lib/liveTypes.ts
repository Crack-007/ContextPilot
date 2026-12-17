import type {
  NormalizedGraphEdge,
  NormalizedGraphNode,
  NormalizedIssue,
  NormalizedPage,
  NormalizedPerson,
} from "@/backend/lib/normalizers";

/**
 * Shape of the live workspace payload returned by the `getWorkspaceContext`
 * resolver and consumed by `liveToWorkspace`. Shared by backend and frontend.
 */

export interface LiveBlocker {
  key: string;
  summary?: string;
  description: string;
}

export interface LiveIssue extends NormalizedIssue {
  projectId: string;
  projectKey: string;
  projectName: string;
  issuetype?: string;
  created?: string;
  /** True when the Jira status itself means "blocked". */
  blockedByStatus: boolean;
  /** Blockers recorded through Jira issue links. */
  blockedBy: LiveBlocker[];
  /** Issue keys this issue is recorded as blocking. */
  blocks: string[];
  /** Confluence pages linked from the issue (Jira remote links or page mentions). */
  linkedPages: { title: string; url: string; pageId?: string }[];
}

export interface LiveProject {
  id: string;
  key: string;
  name: string;
  description: string;
  lead?: NormalizedPerson;
  url?: string;
}

export interface LiveGraph {
  nodes: NormalizedGraphNode[];
  edges: NormalizedGraphEdge[];
  /** Name of the Teamwork Graph query that returned data, if any. */
  query: string | null;
  /** Raw errors from queries that were attempted, surfaced for diagnostics. */
  errors: string[];
}

export type LiveSourceState = "ok" | "error" | "empty";

export interface LiveWorkspacePayload {
  siteUrl?: string;
  accountId?: string;
  retrievedAt: string;
  /** True only for the opt-in offline simulation of live API responses. */
  simulated?: boolean;
  projects: LiveProject[];
  /** Issues belonging to the analysed projects. */
  issues: LiveIssue[];
  /** Blocking issues referenced by links that live outside the analysed projects. */
  relatedIssues: LiveIssue[];
  recentPages: NormalizedPage[];
  pagesByIssue: Record<string, NormalizedPage[]>;
  pagesByProject: Record<string, NormalizedPage[]>;
  graph: LiveGraph | null;
  warnings: string[];
  status: { jira: LiveSourceState; confluence: LiveSourceState; teamworkGraph: LiveSourceState };
}

export interface IntegrationHealth {
  checkedAt: string;
  integrations: Record<
    "jira" | "confluence" | "teamworkGraph" | "forgeStorage",
    { available: boolean; detail: string; mode: string }
  >;
}
