import { describe, expect, it } from "vitest";
import {
  InputError,
  buildJiraWorkItemAri,
  clampPageSize,
  persistedQueryKey,
  sanitizeSearchTerm,
  validateAtlassianUrl,
  validateConfirmation,
  validateConfirmationSummary,
  validateGraphRelationship,
  validateIssueKey,
  validatePageId,
  validateProjectKey,
} from "../src/backend/lib/validation";
import {
  normalizeConfluencePage,
  normalizeCuratedConnection,
  normalizeJiraIssue,
  normalizeTeamworkGraphResponse,
  mergeGraphPages,
} from "../src/backend/lib/normalizers";
import { errorFromStatus, IntegrationError, isNeedsAuthenticationError, publicError } from "../src/backend/lib/errors";
import { buildLiveInvestigation } from "../src/backend/intelligence";

describe("Forge input validation", () => {
  it("accepts valid Atlassian identifiers and rejects malformed input", () => {
    expect(validateIssueKey("ATLAS-412")).toBe("ATLAS-412");
    expect(validateProjectKey("atlas")).toBe("ATLAS");
    expect(validatePageId("782340012")).toBe("782340012");
    expect(validateAtlassianUrl("https://northstar.atlassian.net/browse/ATLAS-412")).toContain("atlassian.net");
    expect(() => validateIssueKey("ATLAS OR 1=1")).toThrow(InputError);
    expect(() => validateIssueKey("atlas-412")).toThrow(InputError);
    expect(() => validateProjectKey("no spaces")).toThrow(InputError);
    expect(() => validateAtlassianUrl("https://evil.example.com/x")).toThrow(InputError);
    expect(() => validateAtlassianUrl("javascript:alert(1)")).toThrow(InputError);
  });

  it("rejects unconfirmed consequential writes", () => {
    expect(() => validateConfirmation(false)).toThrow(InputError);
    expect(validateConfirmation(true)).toBe(true);
    expect(validateConfirmationSummary("Add a summary comment to ATLAS-412")).toContain("ATLAS-412");
    expect(() => validateConfirmationSummary("short")).toThrow(InputError);
  });

  it("allow-lists graph relationships and bounds page size", () => {
    expect(validateGraphRelationship("entityContext")).toBe("entityContext");
    expect(() => validateGraphRelationship("MATCH (n) DETACH DELETE n")).toThrow(InputError);
    expect(persistedQueryKey("entityContext")).toMatch(/^contextpilot_/);
    expect(clampPageSize(1000)).toBe(25);
    expect(clampPageSize(0)).toBe(1);
    expect(clampPageSize(undefined, 12)).toBe(12);
    expect(sanitizeSearchTerm("  ATLAS-412\u0000 bad ")).toBe("ATLAS-412  bad");
  });

  it("builds a site-scoped Jira work item ARI for Teamwork Graph, never a double-colon placeholder", () => {
    expect(buildJiraWorkItemAri("412", "a436116f-02ce-4520-8fbb-7301462a1674")).toBe(
      "ari:cloud:jira:a436116f-02ce-4520-8fbb-7301462a1674:issue/412",
    );
    // No cloud ID available: report it clearly rather than send an unresolvable ARI.
    expect(buildJiraWorkItemAri("412", undefined)).toBeNull();
    expect(buildJiraWorkItemAri("412", "")).toBeNull();
    expect(buildJiraWorkItemAri("not-numeric", "site-1")).toBeNull();
  });
});

describe("Jira normalization", () => {
  const fixture = {
    id: "101",
    key: "ATLAS-412",
    fields: {
      summary: "Checkout p95 latency",
      description: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "Latency is above the objective." }] }],
      },
      status: { name: "Blocked", statusCategory: { name: "In Progress" } },
      priority: { name: "Highest" },
      assignee: { accountId: "acc-1", displayName: "Sam Patel" },
      reporter: { accountId: "acc-2", displayName: "Lena Fischer" },
      labels: ["checkout", "performance"],
      project: { key: "ATLAS" },
      issuelinks: [
        {
          type: { name: "Blocks" },
          outwardIssue: { key: "PAY-88", fields: { summary: "Gateway certification" } },
        },
      ],
      updated: "2026-07-14T09:00:00Z",
    },
  };

  it("maps raw Jira fields to the normalized issue model", () => {
    const issue = normalizeJiraIssue(fixture, "https://northstar.atlassian.net");
    expect(issue.key).toBe("ATLAS-412");
    expect(issue.status).toBe("Blocked");
    expect(issue.assignee?.displayName).toBe("Sam Patel");
    expect(issue.descriptionText).toContain("Latency");
    expect(issue.issueLinks[0].issueKey).toBe("PAY-88");
    expect(issue.url).toContain("/browse/ATLAS-412");
  });

  it("handles sparse responses without inventing values", () => {
    const issue = normalizeJiraIssue({ key: "ATLAS-1" });
    expect(issue.summary).toBe("(no summary returned)");
    expect(issue.assignee).toBeUndefined();
    expect(issue.labels).toEqual([]);
  });
});

describe("Confluence normalization", () => {
  it("normalizes pages and preserves version metadata", () => {
    const page = normalizeConfluencePage(
      {
        id: "782340012",
        title: "ADR-014: Event-driven checkout",
        space: { key: "ENG" },
        version: { number: 7, createdAt: "2026-07-13" },
        body: { storage: { value: "<p>Accepted decision.</p>" } },
      },
      "https://northstar.atlassian.net",
    );
    expect(page.id).toBe("782340012");
    expect(page.spaceKey).toBe("ENG");
    expect(page.version).toBe(7);
    expect(page.url).toContain("/wiki/pages/");
  });
});

describe("Teamwork Graph normalization", () => {
  it("normalizes nodes, edges, pagination and partial errors", () => {
    const raw = {
      data: {
        customQuery: {
          edges: [
            {
              node: {
                columns: [
                  {
                    key: "source",
                    value: { id: "issue:1", nodes: [{ id: "issue:1", data: { __typename: "JiraIssue", summary: "Blocked checkout" } }] },
                  },
                  {
                    key: "target",
                    value: { id: "team:1", nodes: [{ id: "team:1", data: { __typename: "AtlassianTeam", displayName: "Commerce" } }] },
                  },
                  { key: "relationship", value: "atlassian_user_assigned" },
                ],
              },
            },
          ],
          pageInfo: { hasNextPage: true, endCursor: "cursor-1" },
          errors: [{ message: "Partial graph warning" }],
        },
      },
    };
    const normalized = normalizeTeamworkGraphResponse(raw);
    expect(normalized.nodes).toHaveLength(2);
    expect(normalized.edges[0]).toEqual({
      source: "issue:1",
      target: "team:1",
      relationship: "atlassian_user_assigned",
    });
    expect(normalized.hasNextPage).toBe(true);
    expect(normalized.warnings).toContain("Partial graph warning");

    const merged = mergeGraphPages([normalized, normalized]);
    expect(merged.nodes).toHaveLength(2);
    expect(merged.edges).toHaveLength(1);
    expect(merged.warnings).toHaveLength(1);
  });

  it("does not interpret an errors-only payload as empty successful data", () => {
    const normalized = normalizeTeamworkGraphResponse({ errors: [{ message: "User is not permitted to query this organization" }] });
    expect(normalized.nodes).toHaveLength(0);
    expect(normalized.warnings[0]).toMatch(/not permitted/);
  });

  it("normalizes a curated query's plain Relay connection, a different shape to customQuery/cypherQuery", () => {
    const raw = {
      data: {
        jiraWorkItemHierarchy: {
          edges: [
            { node: { __typename: "JiraWorkItem", id: "10001", title: "Payment gateway certification", status: { name: "Blocked" } } },
          ],
          pageInfo: { hasNextPage: false, endCursor: null },
        },
      },
    };
    const normalized = normalizeCuratedConnection(raw, "jiraWorkItemHierarchy", "ari:cloud:jira:site-1:issue/412", "related work item");
    expect(normalized.nodes).toHaveLength(1);
    expect(normalized.nodes[0]).toMatchObject({ id: "10001", type: "JiraWorkItem", label: "Payment gateway certification" });
    expect(normalized.edges).toEqual([{ source: "ari:cloud:jira:site-1:issue/412", target: "10001", relationship: "related work item" }]);
    expect(normalized.hasNextPage).toBe(false);
  });

  it("ignores an empty or differently-shaped curated connection instead of throwing", () => {
    expect(normalizeCuratedConnection({}, "jiraWorkItemGoals", "root", "linked goal").nodes).toHaveLength(0);
    // A customQuery-shaped payload has no top-level "jiraWorkItemGoals" field, so it normalizes to empty too.
    const cypherShaped = { data: { customQuery: { edges: [] } } };
    expect(normalizeCuratedConnection(cypherShaped, "jiraWorkItemGoals", "root", "linked goal").nodes).toHaveLength(0);
  });

  it("maps upstream statuses to explicit error codes", () => {
    expect(errorFromStatus("jira", 401, "issue").code).toBe("UNAUTHORIZED");
    expect(errorFromStatus("confluence", 404, "page").code).toBe("NOT_FOUND");
    expect(errorFromStatus("teamwork-graph", 429, "graph").retryable).toBe(true);
    expect(errorFromStatus("jira", 500, "issue").retryable).toBe(true);
    const publicShape = publicError(new IntegrationError({ integration: "jira", code: "FORBIDDEN", message: "No access" }));
    expect(publicShape.ok).toBe(false);
    expect(publicShape.error.code).toBe("FORBIDDEN");
  });

  it("recognizes Forge's own missing-consent error so it can be let through instead of swallowed", () => {
    // Real shape confirmed from forge logs: `NEEDS_AUTHENTICATION_ERR: Authentication Required`.
    expect(isNeedsAuthenticationError({ name: "NEEDS_AUTHENTICATION_ERR", message: "Authentication Required" })).toBe(true);
    expect(isNeedsAuthenticationError(new IntegrationError({ integration: "confluence", code: "UNAUTHORIZED", message: "x" }))).toBe(false);
    expect(isNeedsAuthenticationError(new Error("some other failure"))).toBe(false);
    expect(isNeedsAuthenticationError(null)).toBe(false);
    expect(isNeedsAuthenticationError("a plain string")).toBe(false);
  });
});

describe("live investigation report", () => {
  it("contains no root-cause hypothesis when no blocked evidence is retrieved", () => {
    const report = buildLiveInvestigation({
      projectKey: "ATLAS",
      requestedBy: "account-1",
      issues: [normalizeJiraIssue({ key: "ATLAS-1", fields: { summary: "Docs", status: { name: "In Progress" } } })],
      pages: [normalizeConfluencePage({ id: "1", title: "Plan" })],
      graphRequested: false,
    });
    expect(report.hypotheses).toHaveLength(0);
    expect(report.executiveSummary).toContain("No demo data was substituted");
    expect(report.availability.teamworkGraph).toBe(false);
    expect(report.confidenceMethod).toContain("Not a probability");
  });

  it("labels a blocked-item association as a hypothesis, not confirmed causality", () => {
    const report = buildLiveInvestigation({
      projectKey: "ATLAS",
      requestedBy: "account-1",
      issues: [normalizeJiraIssue({ key: "ATLAS-2", fields: { summary: "Checkout", status: { name: "Blocked" } } })],
      pages: [],
      graphRequested: true,
    });
    expect(report.hypotheses[0].label).toBe("Leading hypothesis");
    expect(report.hypotheses[0].text).toContain("may be");
    expect(report.evidence.every((item) => item.sources.length > 0)).toBe(true);
  });
});
