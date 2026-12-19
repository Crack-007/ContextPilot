import api, { route } from "@forge/api";
import { errorFromStatus, isNeedsAuthenticationError, IntegrationError } from "../lib/errors";
import { adfToText, normalizeJiraIssue, type NormalizedIssue } from "../lib/normalizers";
import type { LiveProject } from "../../lib/liveTypes";
import { sanitizeSearchTerm, validateIssueKey, validateProjectKey } from "../lib/validation";

export const ISSUE_FIELDS = [
  "summary",
  "description",
  "status",
  "priority",
  "assignee",
  "reporter",
  "labels",
  "updated",
  "created",
  "issuelinks",
  "project",
  "issuetype",
];

const JSON_HEADERS = { Accept: "application/json", "Content-Type": "application/json" };

async function readJson(response: { ok: boolean; status: number; json: () => Promise<unknown> }, resource: string): Promise<unknown> {
  if (!response.ok) throw errorFromStatus("jira", response.status, resource);
  return response.json();
}

export async function fetchIssue(issueKeyInput: string, siteUrl?: string): Promise<NormalizedIssue> {
  const issueKey = validateIssueKey(issueKeyInput);
  const response = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}?fields=${ISSUE_FIELDS.join(",")}`);
  const raw = await readJson(response, `Jira issue ${issueKey}`);
  return normalizeJiraIssue(raw, siteUrl);
}

/**
 * JQL search as the signed-in user. JQL is always built server-side from
 * validated project or issue keys; raw user text never reaches it.
 */
export async function searchIssues(
  jql: string,
  options: { maxResults?: number; siteUrl?: string; resource?: string } = {},
): Promise<NormalizedIssue[]> {
  const maxResults = Math.min(100, Math.max(1, options.maxResults ?? 50));
  const resource = options.resource ?? "Jira issue search";
  // Prefer the JSON body (no URL-encoding concerns); fall back to GET for sites that reject POST.
  let response = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ jql, maxResults, fields: ISSUE_FIELDS }),
  });
  if (response.status === 404 || response.status === 405) {
    response = await api.asUser().requestJira(
      route`/rest/api/3/search/jql?jql=${jql}&maxResults=${maxResults}&fields=${ISSUE_FIELDS.join(",")}`,
    );
  }
  const raw = (await readJson(response, resource)) as { issues?: unknown[] };
  return (raw.issues ?? []).map((issue) => normalizeJiraIssue(issue, options.siteUrl));
}

export async function fetchProjectIssues(projectKeyInput: string, siteUrl?: string): Promise<NormalizedIssue[]> {
  const projectKey = validateProjectKey(projectKeyInput);
  return searchIssues(`project = "${projectKey}" ORDER BY updated DESC`, {
    maxResults: 50,
    siteUrl,
    resource: `Jira project ${projectKey}`,
  });
}

export async function fetchIssuesByKeys(keys: string[], siteUrl?: string): Promise<NormalizedIssue[]> {
  const validated = [...new Set(keys.map((key) => validateIssueKey(key)))];
  if (!validated.length) return [];
  return searchIssues(`key in (${validated.join(", ")})`, { maxResults: 50, siteUrl, resource: "Jira linked issues" });
}

/** Jira projects browsable by the signed-in user, most recently active first when the site supports it. */
export async function fetchProjects(siteUrl?: string, maxResults = 50): Promise<LiveProject[]> {
  const limit = Math.min(100, Math.max(1, maxResults));
  let response = await api.asUser().requestJira(
    route`/rest/api/3/project/search?maxResults=${limit}&orderBy=-lastIssueUpdatedTime&expand=description,lead`,
  );
  if (!response.ok) {
    response = await api.asUser().requestJira(route`/rest/api/3/project/search?maxResults=${limit}&expand=description,lead`);
  }
  const raw = (await readJson(response, "Jira projects")) as { values?: unknown[] };
  return (raw.values ?? []).flatMap((value) => {
    const input = value as { id?: string; key?: string; name?: string; description?: unknown; lead?: unknown };
    if (!input.id || !input.key) return [];
    const lead = input.lead as { accountId?: string; displayName?: string } | undefined;
    return [
      {
        id: String(input.id),
        key: String(input.key),
        name: input.name ?? String(input.key),
        description: adfToText(input.description),
        lead: lead?.accountId && lead.displayName ? { accountId: lead.accountId, displayName: lead.displayName } : undefined,
        url: siteUrl ? `${siteUrl.replace(/\/$/, "")}/browse/${input.key}` : undefined,
      } satisfies LiveProject,
    ];
  });
}

export interface RemotePageLink {
  title: string;
  url: string;
  pageId?: string;
}

/** Confluence pages attached to an issue as remote links. */
export async function fetchRemotePageLinks(issueKeyInput: string): Promise<RemotePageLink[]> {
  const issueKey = validateIssueKey(issueKeyInput);
  const response = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/remotelink`);
  if (response.status === 403 || response.status === 404) return [];
  const raw = (await readJson(response, `Remote links for ${issueKey}`)) as unknown[];
  return (Array.isArray(raw) ? raw : []).flatMap((value) => {
    const object = (value as { object?: { url?: string; title?: string } })?.object;
    const url = object?.url ?? "";
    if (!/\/wiki\//i.test(url)) return [];
    const pageId = /\/pages\/(\d+)/.exec(url)?.[1] ?? /[?&]pageId=(\d+)/.exec(url)?.[1];
    return [{ title: object?.title?.trim() || url, url, pageId }];
  });
}

/**
 * Consequential write. Explicit user confirmation is enforced by the action
 * boundary; this adapter reports the real API outcome and never assumes success.
 */
export async function addIssueComment(
  issueKeyInput: string,
  comment: string,
): Promise<{ success: boolean; status: number; issueKey: string; commentId?: string; error?: string }> {
  const issueKey = validateIssueKey(issueKeyInput);
  if (!comment.trim() || comment.length > 5000) {
    throw new IntegrationError({
      integration: "jira",
      code: "INVALID_INPUT",
      message: "The comment must contain 1–5000 characters.",
    });
  }
  const response = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({
      body: {
        type: "doc",
        version: 1,
        content: [{ type: "paragraph", content: [{ type: "text", text: comment }] }],
      },
    }),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    return { success: false, status: response.status, issueKey, error: text || `Jira returned HTTP ${response.status}.` };
  }
  const data = (await response.json()) as { id?: string };
  return { success: true, status: response.status, issueKey, commentId: data.id };
}

export async function probeJira(): Promise<{ ok: boolean; detail: string }> {
  try {
    const response = await api.asUser().requestJira(route`/rest/api/3/myself`);
    if (!response.ok) {
      console.error(`[probeJira] Jira returned HTTP ${response.status}.`);
      return { ok: false, detail: `Jira returned HTTP ${response.status}.` };
    }
    return { ok: true, detail: "Current-user Jira access is available." };
  } catch (error) {
    if (isNeedsAuthenticationError(error)) throw error;
    console.error("[probeJira] threw:", error instanceof Error ? `${error.name}: ${error.message}` : error);
    return { ok: false, detail: error instanceof Error ? error.message : "Jira probe failed." };
  }
}

export { sanitizeSearchTerm };
