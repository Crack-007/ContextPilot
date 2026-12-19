import Resolver from "@forge/resolver";
import { buildLiveInvestigation } from "./intelligence";
import { publicError, IntegrationError } from "./lib/errors";
import { sanitizeSearchTerm, validateAtlassianUrl, validateProjectKey } from "./lib/validation";
import { fetchIssue, fetchProjectIssues, probeJira } from "./services/jira";
import { probeConfluence, searchRelevantPages } from "./services/confluence";
import { fetchEntityRelationships, testTeamworkGraphConnection } from "./services/teamworkGraph";
import { buildWorkspaceContext } from "./services/workspaceContext";
import {
  getPreferences,
  listInvestigations,
  probeStorage,
  saveInvestigationIndexed,
  savePreference,
  type StoredPreferences,
} from "./services/storage";
import type { Investigation } from "../types";

type AccountContext = { accountId?: string; siteUrl?: string; cloudId?: string; [key: string]: unknown };

function accountIdOf(context: AccountContext): string | undefined {
  return typeof context.accountId === "string" && context.accountId ? context.accountId : undefined;
}

/**
 * Forge supplies `context.cloudId` on every Jira/Confluence resolver
 * invocation. Teamwork Graph needs it to build site-scoped ARIs
 * (ari:cloud:jira:{cloudId}:issue/{id}) — the graph is reported unavailable,
 * never queried with a guessed or missing site, when it's absent.
 */
function cloudIdOf(context: AccountContext): string | undefined {
  return typeof context.cloudId === "string" && context.cloudId ? context.cloudId : undefined;
}

function requireAccountId(context: AccountContext): string {
  const accountId = accountIdOf(context);
  if (!accountId) {
    throw new IntegrationError({
      integration: "forge-storage",
      code: "UNAUTHORIZED",
      message: "No authenticated Atlassian user was found for this request.",
    });
  }
  return accountId;
}

const resolver = new Resolver();

resolver.define("getPreferences", async ({ context }) => {
  const accountId = requireAccountId(context as AccountContext);
  return { ok: true, preferences: await getPreferences(accountId) };
});

resolver.define<{ key?: unknown; value?: unknown }>("savePreference", async ({ payload, context }) => {
  const accountId = requireAccountId(context as AccountContext);
  const allowed: Array<keyof StoredPreferences> = ["showEdgeLabels", "graphDepth", "riskDefaultSort"];
  if (typeof payload?.key !== "string" || !allowed.includes(payload.key as keyof StoredPreferences)) {
    return publicError(new IntegrationError({ integration: "forge-storage", code: "INVALID_INPUT", message: "Preference key is not allowed." }));
  }
  const key = payload.key as keyof StoredPreferences;
  const value = payload.value;
  const valid =
    (key === "showEdgeLabels" && typeof value === "boolean") ||
    (key === "graphDepth" && [1, 2, 3].includes(Number(value))) ||
    (key === "riskDefaultSort" && ["score", "recent", "project"].includes(String(value)));
  if (!valid) {
    return publicError(new IntegrationError({ integration: "forge-storage", code: "INVALID_INPUT", message: "Preference value is invalid." }));
  }
  return { ok: true, preferences: await savePreference(accountId, key, value as never) };
});

/** Everything the workspace screens need, retrieved once as the signed-in user. */
resolver.define<{ siteUrl?: unknown }>("getWorkspaceContext", async ({ payload, context }) => {
  const ctx = context as AccountContext;
  try {
    const siteUrl = typeof payload?.siteUrl === "string" && payload.siteUrl ? validateAtlassianUrl(payload.siteUrl) : undefined;
    return { ok: true, data: await buildWorkspaceContext({ siteUrl, accountId: accountIdOf(ctx), cloudId: cloudIdOf(ctx) }) };
  } catch (error) {
    return publicError(error);
  }
});

resolver.define<{ projectKey?: string; includeGraph?: boolean }>("investigateProject", async ({ payload, context }) => {
  const accountId = accountIdOf(context as AccountContext);
  try {
    const projectKey = validateProjectKey(payload?.projectKey);
    const warnings: string[] = [];
    let issues: Awaited<ReturnType<typeof fetchProjectIssues>> = [];
    let pages: Awaited<ReturnType<typeof searchRelevantPages>> = [];
    try {
      issues = await fetchProjectIssues(projectKey, (context as AccountContext).siteUrl);
    } catch (error) {
      warnings.push(`Jira retrieval unavailable: ${error instanceof Error ? error.message : "unknown error"}`);
    }
    try {
      pages = await searchRelevantPages(projectKey);
    } catch (error) {
      warnings.push(`Confluence retrieval unavailable: ${error instanceof Error ? error.message : "unknown error"}`);
    }
    if (issues.length === 0 && pages.length === 0) {
      return {
        ...publicError(
          new IntegrationError({
            integration: "jira",
            code: "NOT_CONFIGURED",
            message: "No authorized Jira or Confluence context was retrieved. No investigation was generated.",
          }),
        ),
        warnings,
      };
    }
    const report = buildLiveInvestigation({
      projectKey,
      requestedBy: accountId ?? "unknown",
      issues,
      pages,
      graphRequested: false,
      warnings,
    });
    return { ok: true, data: report, warnings };
  } catch (error) {
    return publicError(error);
  }
});

resolver.define<{ issueKey?: string; pageQuery?: string }>("getIssueContext", async ({ payload, context }) => {
  requireAccountId(context as AccountContext);
  try {
    const issue = await fetchIssue(String(payload?.issueKey ?? ""), (context as AccountContext).siteUrl);
    const query = sanitizeSearchTerm(payload?.pageQuery ?? issue.key);
    let pages: Awaited<ReturnType<typeof searchRelevantPages>> = [];
    let warning: string | null = null;
    try {
      pages = await searchRelevantPages(query);
    } catch (error) {
      warning = error instanceof Error ? error.message : "Confluence retrieval failed.";
    }
    return { ok: true, issue, pages, warning };
  } catch (error) {
    return publicError(error);
  }
});

resolver.define<{ entityUrl?: string; relationship?: string; first?: number }>("lookupGraphRelationship", async ({ payload, context }) => {
  requireAccountId(context as AccountContext);
  try {
    const result = await fetchEntityRelationships({
      entityUrl: String(payload?.entityUrl ?? ""),
      relationship: String(payload?.relationship ?? ""),
      first: payload?.first,
    });
    return { ok: true, data: result };
  } catch (error) {
    return publicError(error);
  }
});

resolver.define("getIntegrationHealth", async ({ context }) => {
  const accountId = accountIdOf(context as AccountContext) ?? "anonymous";
  const [jira, confluence, graph, storage] = await Promise.all([
    probeJira(),
    probeConfluence(),
    testTeamworkGraphConnection(),
    accountId !== "anonymous" ? probeStorage(accountId) : Promise.resolve({ ok: false, detail: "No signed-in user in this request." }),
  ]);
  return {
    ok: true,
    // Nested under `data`, matching every other resolver's contract.
    // liveClient.ts's fetchIntegrationHealth() reads result.data and treats a
    // missing `data` as a failed call — returning the payload flat here meant
    // this call failed with a generic "did not return a result" error on
    // every single invocation, regardless of what the probes actually found.
    data: {
      checkedAt: new Date().toISOString(),
      integrations: {
        jira: { available: jira.ok, detail: jira.detail, mode: "as user" },
        confluence: { available: confluence.ok, detail: confluence.detail, mode: "as user" },
        teamworkGraph: { available: graph.ok, detail: graph.detail, mode: "as user · preview" },
        forgeStorage: { available: storage.ok, detail: storage.detail, mode: "account-scoped" },
      },
    },
  };
});

resolver.define<{ report?: Investigation }>("saveInvestigation", async ({ payload, context }) => {
  const accountId = requireAccountId(context as AccountContext);
  const report = payload?.report;
  if (!report || typeof report.id !== "string" || typeof report.executiveSummary !== "string") {
    return publicError(new IntegrationError({ integration: "forge-storage", code: "INVALID_INPUT", message: "Investigation report is invalid." }));
  }
  try {
    return { ok: true, ...(await saveInvestigationIndexed(accountId, report)) };
  } catch (error) {
    return publicError(error);
  }
});

resolver.define("listInvestigations", async ({ context }) => {
  const accountId = requireAccountId(context as AccountContext);
  try {
    return { ok: true, reports: await listInvestigations(accountId) };
  } catch (error) {
    return publicError(error);
  }
});

export const handler = resolver.getDefinitions();
