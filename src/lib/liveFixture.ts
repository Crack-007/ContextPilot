import type { LiveIssue, LiveWorkspacePayload } from "./liveTypes";
import type { NormalizedPage } from "@/backend/lib/normalizers";

/**
 * Opt-in offline simulation of the live API responses, shaped exactly like the
 * payload the Forge resolver returns. It exists so the live data path can be
 * exercised and tested before the app is deployed, and is always labelled.
 */

const DAYS = 86_400_000;

function iso(daysAgo: number): string {
  return new Date(Date.now() - daysAgo * DAYS).toISOString();
}

const person = (accountId: string, displayName: string) => ({ accountId, displayName });

function issue(
  id: string,
  key: string,
  projectId: string,
  projectKey: string,
  summary: string,
  extra: Partial<LiveIssue>,
): LiveIssue {
  return {
    id,
    key,
    summary,
    status: "To Do",
    priority: "Medium",
    labels: [],
    descriptionText: `${summary}. Retrieved from Jira as the signed-in user.`,
    issueLinks: [],
    projectId,
    projectKey,
    projectName: projectKey,
    blockedByStatus: false,
    blockedBy: [],
    blocks: [],
    linkedPages: [],
    created: iso(40),
    updated: iso(3),
    ...extra,
  };
}

export function simulatedPayload(): LiveWorkspacePayload {
  const issues: LiveIssue[] = [
    issue("10001", "PAY-214", "pay", "PAY", "Webhook retries exhaust the payment queue", {
      status: "In Progress",
      priority: "Highest",
      assignee: person("5b2f", "Sam Patel"),
      reporter: person("a91c", "Priya Raman"),
      updated: iso(3),
      labels: ["payments", "reliability"],
      blockedBy: [{ key: "PAY-198", summary: "Rotate signing keys for the webhook provider", description: "is blocked by" }],
      issueLinks: [
        {
          type: "Blocks",
          direction: "inward",
          inward: "is blocked by",
          outward: "blocks",
          issueKey: "PAY-198",
          summary: "Rotate signing keys for the webhook provider",
        },
      ],
    }),
    issue("10002", "PAY-198", "pay", "PAY", "Rotate signing keys for the webhook provider", {
      priority: "High",
      assignee: person("c7d3", "Lena Fischer"),
      updated: iso(12),
      blocks: ["PAY-214"],
      issueLinks: [
        { type: "Blocks", direction: "outward", inward: "is blocked by", outward: "blocks", issueKey: "PAY-214", summary: "Webhook retries exhaust the payment queue" },
      ],
    }),
    issue("10003", "PAY-227", "pay", "PAY", "EU checkout latency regression", {
      status: "Blocked",
      priority: "Highest",
      assignee: person("5b2f", "Sam Patel"),
      updated: iso(26),
      labels: ["checkout", "performance"],
      blockedByStatus: true,
      blocks: ["MOB-88"],
      issueLinks: [
        { type: "Blocks", direction: "outward", inward: "is blocked by", outward: "blocks", issueKey: "MOB-88", summary: "Checkout sheet drops saved cards" },
      ],
    }),
    issue("10004", "PAY-231", "pay", "PAY", "Reconcile failed captures report", {
      status: "In Review",
      assignee: person("a91c", "Priya Raman"),
      updated: iso(1),
      linkedPages: [{ title: "Failed captures reconciliation", url: "https://example.atlassian.net/wiki/spaces/PAY/pages/881", pageId: "881" }],
    }),
    issue("10005", "PAY-190", "pay", "PAY", "Upgrade order service runtime", {
      status: "Done",
      assignee: person("c7d3", "Lena Fischer"),
      updated: iso(9),
    }),
    issue("10006", "PAY-240", "pay", "PAY", "Document idempotency keys", {
      priority: "Low",
      updated: iso(2),
    }),
    issue("10101", "MOB-88", "mob", "MOB", "Checkout sheet drops saved cards", {
      status: "In Progress",
      priority: "High",
      assignee: person("e40a", "Tom Alvarez"),
      updated: iso(5),
      blockedBy: [{ key: "PAY-227", summary: "EU checkout latency regression", description: "is blocked by" }],
      issueLinks: [
        { type: "Blocks", direction: "inward", inward: "is blocked by", outward: "blocks", issueKey: "PAY-227", summary: "EU checkout latency regression" },
      ],
    }),
    issue("10102", "MOB-91", "mob", "MOB", "Biometric sign-in fallback", {
      status: "Done",
      assignee: person("e40a", "Tom Alvarez"),
      updated: iso(20),
    }),
    issue("10103", "MOB-95", "mob", "MOB", "Push consent prompt copy", {
      priority: "Low",
      assignee: person("e40a", "Tom Alvarez"),
      updated: iso(1),
    }),
  ];

  const page = (id: string, title: string, spaceKey: string, version: number, daysAgo: number, author: string, excerpt: string): NormalizedPage => ({
    id,
    title,
    spaceKey,
    version,
    updatedAt: iso(daysAgo),
    author: person(author, author === "5b2f" ? "Sam Patel" : author === "e40a" ? "Tom Alvarez" : "Priya Raman"),
    excerpt,
    url: `https://example.atlassian.net/wiki/spaces/${spaceKey}/pages/${id}`,
  });

  const runbook = page("7701", "Payments platform runbook", "PAY", 8, 4, "5b2f", "Operating guide for the payments platform: queue depth alerts, key rotation and incident escalation.");
  const rotation = page("7702", "Webhook signing key rotation", "PAY", 3, 16, "a91c", "Steps and owners for rotating webhook signing keys without dropping deliveries.");
  const release = page("7703", "Mobile release checklist", "MOB", 12, 2, "e40a", "Release gates for the mobile app, including checkout sheet regression checks.");
  const captures = page("881", "Failed captures reconciliation", "PAY", 2, 6, "a91c", "How to reconcile failed captures and which report to use.");

  return {
    siteUrl: "https://example.atlassian.net",
    accountId: "a91c",
    retrievedAt: new Date().toISOString(),
    simulated: true,
    projects: [
      {
        id: "pay",
        key: "PAY",
        name: "Payments Platform",
        description: "Payment processing, webhooks and reconciliation for all storefronts.",
        lead: person("a91c", "Priya Raman"),
        url: "https://example.atlassian.net/browse/PAY",
      },
      {
        id: "mob",
        key: "MOB",
        name: "Mobile App",
        description: "iOS and Android client applications.",
        lead: person("e40a", "Tom Alvarez"),
        url: "https://example.atlassian.net/browse/MOB",
      },
    ],
    issues,
    relatedIssues: [],
    recentPages: [release, runbook, rotation],
    pagesByIssue: { "10001": [rotation], "10003": [runbook] },
    pagesByProject: { pay: [runbook, rotation, captures], mob: [release] },
    graph: null,
    warnings: ["Teamwork Graph was not queried in this simulation."],
    status: { jira: "ok", confluence: "ok", teamworkGraph: "empty" },
  };
}
