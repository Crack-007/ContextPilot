import { extractBlockers, extractBlocks, isBlockedStatus, type NormalizedIssue, type NormalizedPage } from "../lib/normalizers";
import type { LiveGraph, LiveIssue, LiveProject, LiveWorkspacePayload } from "../../lib/liveTypes";
import { fetchIssuesByKeys, fetchProjectIssues, fetchProjects, fetchRemotePageLinks, type RemotePageLink } from "./jira";
import { searchPages } from "./confluence";
import { fetchIssueContextGraph } from "./teamworkGraph";

/**
 * Assembles the live workspace in one resolver call: Jira projects and issues,
 * Confluence pages connected to projects and blocked work, and Teamwork Graph
 * relationships where the Preview API is available. Every source is optional;
 * failures are reported as warnings and never filled with sample data.
 */

export const ANALYSED_PROJECT_LIMIT = 6;
const BLOCKED_ISSUE_LIMIT = 8;
const GRAPH_ISSUE_LIMIT = 2;

const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));

function annotate(issue: NormalizedIssue, project: { id: string; key: string; name: string }): LiveIssue {
  return {
    ...issue,
    projectId: project.id,
    projectKey: project.key,
    projectName: project.name,
    issuetype: issue.issuetype,
    blockedByStatus: isBlockedStatus(issue.status),
    blockedBy: extractBlockers(issue),
    blocks: extractBlocks(issue),
    linkedPages: [],
  };
}

function emptyPayload(warnings: string[], status: LiveWorkspacePayload["status"]): Omit<LiveWorkspacePayload, "retrievedAt"> {
  return {
    projects: [],
    issues: [],
    relatedIssues: [],
    recentPages: [],
    pagesByIssue: {},
    pagesByProject: {},
    graph: null,
    warnings,
    status,
  };
}

export async function buildWorkspaceContext(options: { siteUrl?: string; accountId?: string; maxProjects?: number; cloudId?: string } = {}): Promise<LiveWorkspacePayload> {
  const warnings: string[] = [];
  const status: LiveWorkspacePayload["status"] = { jira: "error", confluence: "error", teamworkGraph: "error" };
  const retrievedAt = new Date().toISOString();
  const finish = (body: Omit<LiveWorkspacePayload, "retrievedAt">): LiveWorkspacePayload => ({
    ...body,
    siteUrl: options.siteUrl,
    accountId: options.accountId,
    retrievedAt,
  });

  // ---- Jira: projects, then issues for the most recently active ones ----
  let projects: LiveProject[] = [];
  try {
    projects = await fetchProjects(options.siteUrl);
    status.jira = projects.length ? "ok" : "empty";
  } catch (error) {
    warnings.push(`Jira: ${message(error)}`);
    return finish(emptyPayload(warnings, status));
  }
  if (!projects.length) {
    warnings.push("Jira returned no projects visible to the signed-in user.");
    return finish(emptyPayload(warnings, status));
  }

  const focus = projects.slice(0, Math.max(1, options.maxProjects ?? ANALYSED_PROJECT_LIMIT));
  const issueResults = await Promise.allSettled(focus.map((project) => fetchProjectIssues(project.key, options.siteUrl)));
  const issues: LiveIssue[] = [];
  issueResults.forEach((result, index) => {
    if (result.status === "fulfilled") {
      issues.push(...result.value.map((issue) => annotate(issue, focus[index])));
    } else {
      warnings.push(`Jira project ${focus[index].key}: ${message(result.reason)}`);
    }
  });

  // Blocking issues referenced by links but living outside the analysed projects.
  const loadedKeys = new Set(issues.map((issue) => issue.key));
  const missingKeys = [...new Set(issues.flatMap((issue) => issue.blockedBy.map((blocker) => blocker.key)).filter((key) => !loadedKeys.has(key)))].slice(0, 12);
  const relatedIssues: LiveIssue[] = [];
  if (missingKeys.length) {
    try {
      const related = await fetchIssuesByKeys(missingKeys, options.siteUrl);
      relatedIssues.push(...related.map((issue) => annotate(issue, { id: `related:${issue.projectKey ?? "unknown"}`, key: issue.projectKey ?? "Unknown", name: issue.projectKey ?? "Unknown project" })));
    } catch (error) {
      warnings.push(`Jira linked issues: ${message(error)}`);
    }
  }
  const blocked = issues.filter((issue) => issue.blockedBy.length > 0 || issue.blockedByStatus);

  // ---- Confluence: recent pages, pages per project, pages mentioning blocked issues ----
  const focusIds = focus.map((project) => project.id);
  type PageJob = { kind: "recent" } | { kind: "project"; id: string; key: string } | { kind: "issue"; id: string; key: string };
  const pageJobs: PageJob[] = [
    { kind: "recent" },
    ...focus.map((project): PageJob => ({ kind: "project", id: project.id, key: project.key })),
    ...blocked.slice(0, BLOCKED_ISSUE_LIMIT).map((issue): PageJob => ({ kind: "issue", id: issue.id, key: issue.key })),
  ];
  const pageResults = await Promise.allSettled(
    pageJobs.map((job) => {
      if (job.kind === "recent") return searchPages("type = page ORDER BY lastmodified DESC", { limit: 10, siteUrl: options.siteUrl });
      if (job.kind === "project") {
        return searchPages(`type = page AND (space = "${job.key}" OR text ~ "${job.key}") ORDER BY lastmodified DESC`, { limit: 6, siteUrl: options.siteUrl });
      }
      return searchPages(`type = page AND text ~ "${job.key}" ORDER BY lastmodified DESC`, { limit: 4, siteUrl: options.siteUrl });
    }),
  );
  const recentPages: NormalizedPage[] = [];
  const pagesByProject: Record<string, NormalizedPage[]> = {};
  const pagesByIssue: Record<string, NormalizedPage[]> = {};
  let pageFailures = 0;
  pageResults.forEach((result, index) => {
    const job = pageJobs[index];
    if (result.status !== "fulfilled") {
      pageFailures += 1;
      return;
    }
    if (job.kind === "recent") recentPages.push(...result.value);
    else if (job.kind === "project") pagesByProject[job.id] = result.value;
    else pagesByIssue[job.id] = result.value;
  });
  if (pageFailures === pageJobs.length) {
    warnings.push(
      `Confluence: ${message((pageResults[0] as PromiseRejectedResult).reason)}. Install the app on Confluence to connect knowledge.`,
    );
    status.confluence = "error";
  } else {
    if (pageFailures > 0) warnings.push(`Confluence: ${pageFailures} of ${pageJobs.length} page searches failed; some knowledge may be missing.`);
    status.confluence = recentPages.length || Object.values(pagesByProject).some((pages) => pages.length) ? "ok" : "empty";
  }
  focusIds.forEach((id) => {
    if (!pagesByProject[id]) pagesByProject[id] = [];
  });

  // ---- Jira remote links to Confluence pages, for blocked work ----
  const linkResults = await Promise.allSettled(blocked.slice(0, BLOCKED_ISSUE_LIMIT).map((issue) => fetchRemotePageLinks(issue.key)));
  linkResults.forEach((result, index) => {
    if (result.status !== "fulfilled") return;
    const target = blocked[index];
    target.linkedPages = result.value as RemotePageLink[];
  });

  // ---- Teamwork Graph (Preview): best effort, fully reported ----
  let graph: LiveGraph | null = null;
  const graphResults = await Promise.allSettled(
    blocked.slice(0, GRAPH_ISSUE_LIMIT).map((issue) => fetchIssueContextGraph(issue.id, options.cloudId)),
  );
  const graphErrors: string[] = [];
  graphResults.forEach((result) => {
    if (result.status !== "fulfilled") {
      graphErrors.push(message(result.reason));
      return;
    }
    graphErrors.push(...result.value.errors);
    if (result.value.nodes.length) {
      graph = {
        nodes: [...(graph?.nodes ?? []), ...result.value.nodes],
        edges: [...(graph?.edges ?? []), ...result.value.edges],
        query: graph?.query ?? result.value.query,
        errors: [],
      };
    }
  });
  if (graph) {
    status.teamworkGraph = "ok";
  } else {
    status.teamworkGraph = "error";
    warnings.push(`Teamwork Graph: ${graphErrors[0] ?? "no relationships returned"}`);
  }

  return finish({ projects, issues, relatedIssues, recentPages, pagesByIssue, pagesByProject, graph, warnings: [...new Set(warnings)], status });
}
