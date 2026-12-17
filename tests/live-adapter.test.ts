import { describe, expect, it } from "vitest";
import { extractBlockers, isBlockedStatus } from "../src/backend/lib/normalizers";
import { simulatedPayload } from "../src/lib/liveFixture";
import {
  liveRiskInputs,
  liveToWorkspace,
  mapPriority,
  mapStatus,
  projectHealth,
} from "../src/lib/liveAdapter";
import { liveReportToInvestigation } from "../src/lib/liveClient";
import { askContextPilot } from "../src/lib/ask";
import { generateInvestigation } from "../src/lib/investigation";
import { projectStats, riskScore, workspaceMetrics } from "../src/lib/selectors";
import { buildGraphDataset } from "../src/lib/graph";
import type { LiveInvestigationReport } from "../src/backend/intelligence";

describe("blocked detection", () => {
  it("recognises blocked status names without matching unrelated statuses", () => {
    expect(isBlockedStatus("Blocked")).toBe(true);
    expect(isBlockedStatus("Impediment")).toBe(true);
    expect(isBlockedStatus("On Hold")).toBe(true);
    expect(isBlockedStatus("In Progress")).toBe(false);
    expect(isBlockedStatus("Done")).toBe(false);
    expect(isBlockedStatus(undefined)).toBe(false);
  });

  it("extracts only inward blocking links", () => {
    const issue = {
      issueLinks: [
        { type: "Blocks", direction: "inward" as const, inward: "is blocked by", outward: "blocks", issueKey: "PAY-198", summary: "Rotate keys" },
        { type: "Blocks", direction: "outward" as const, inward: "is blocked by", outward: "blocks", issueKey: "MOB-88", summary: "Mobile" },
        { type: "Relates", direction: "inward" as const, inward: "relates to", outward: "relates to", issueKey: "X-1" },
      ],
    };
    expect(extractBlockers(issue)).toEqual([{ key: "PAY-198", summary: "Rotate keys", description: "is blocked by" }]);
  });
});

describe("live mapping helpers", () => {
  it("maps Jira priorities and statuses onto the app's scale", () => {
    expect(mapPriority("Highest")).toBe("Highest");
    expect(mapPriority("P2")).toBe("High");
    expect(mapPriority("Lowest")).toBe("Low");
    expect(mapPriority(undefined)).toBe("Medium");
    expect(mapStatus("Blocked")).toBe("Blocked");
    expect(mapStatus("Code Review")).toBe("In Review");
    expect(mapStatus("Released", "done")).toBe("Done");
    expect(mapStatus("Open", "new")).toBe("To Do");
  });

  it("derives a transparent risk score from priority, staleness and recorded cause", () => {
    const fresh = liveRiskInputs({ priority: "Low", updated: new Date().toISOString(), causeRecorded: true });
    expect(fresh).toMatchObject({ likelihood: 2, impact: 2 });
    expect(fresh.basis).toContain("Impact 2/5 from Low priority");
    const stale = liveRiskInputs({ priority: "Highest", updated: new Date(Date.now() - 40 * 86_400_000).toISOString(), causeRecorded: false });
    expect(stale).toMatchObject({ likelihood: 5, impact: 5 });
    expect(stale.basis).toContain("no recorded blocking cause");
  });

  it("derives project health from blocked work and unresolved dependencies", () => {
    expect(projectHealth({ total: 0, blocked: 0, unresolved: 0, highOpen: 0 })).toBe("planning");
    expect(projectHealth({ total: 10, blocked: 0, unresolved: 0, highOpen: 1 })).toBe("on-track");
    expect(projectHealth({ total: 10, blocked: 1, unresolved: 0, highOpen: 1 })).toBe("at-risk");
    expect(projectHealth({ total: 10, blocked: 3, unresolved: 0, highOpen: 1 })).toBe("off-track");
  });
});

describe("live workspace adapter", () => {
  const workspace = liveToWorkspace(simulatedPayload());

  it("marks the workspace as live and keeps sample data out", () => {
    expect(workspace.demo).toBe(false);
    expect(workspace.site).toBe("example.atlassian.net");
    expect(workspace.name).toBe("Example");
    expect(workspace.projects.map((project) => project.key)).toEqual(["PAY", "MOB"]);
  });

  it("treats issues with a blocking link or a blocked status as blocked", () => {
    const blocked = workspace.issues.filter((issue) => issue.status === "Blocked").map((issue) => issue.key).sort();
    expect(blocked).toEqual(["MOB-88", "PAY-214", "PAY-227"]);
    const byLink = workspace.issues.find((issue) => issue.key === "PAY-214");
    expect(byLink?.jiraStatus).toBe("In Progress");
    expect(byLink?.dependencyId).toBe("dep-10001-0");
  });

  it("derives one dependency per recorded blocker and flags missing causes", () => {
    const names = workspace.dependencies.map((dependency) => dependency.name);
    expect(names.some((name) => name.startsWith("PAY-198:"))).toBe(true);
    expect(names).toContain("Blocking cause not recorded");
    const crossTeam = workspace.dependencies.find((dependency) => dependency.sourceIssueId === "i-10101");
    expect(crossTeam?.external).toBe(true);
    const metrics = workspaceMetrics(workspace);
    expect(metrics.blockedIssues).toBe(3);
    expect(metrics.unresolvedDependencies).toBe(3);
  });

  it("derives risks only from blocked issues, with an explanation of the score", () => {
    expect(workspace.risks).toHaveLength(3);
    workspace.risks.forEach((risk) => {
      expect(risk.basis).toMatch(/Impact \d\/5 from/);
      expect(risk.evidence.length).toBeGreaterThanOrEqual(2);
      expect(risk.issueIds.every((id) => workspace.issues.some((issue) => issue.id === id))).toBe(true);
    });
    expect(workspace.risks.map((risk) => riskScore(risk)).sort((a, b) => b - a)[0]).toBeLessThanOrEqual(100);
  });

  it("connects people, pages and projects without inventing records", () => {
    expect(workspace.people.some((person) => person.id === "u-a91c")).toBe(true);
    expect(workspace.currentUserId).toBe("u-a91c");
    expect(workspace.docs.some((doc) => doc.id === "doc-7702")).toBe(true);
    const pay = workspace.projects.find((project) => project.key === "PAY");
    expect(pay && projectStats(workspace, pay.id).docs).toBeGreaterThanOrEqual(2);
    expect(workspace.decisions).toEqual([]);
    expect(workspace.activity.length).toBeGreaterThan(0);
  });

  it("produces a graph whose edges only connect existing nodes", () => {
    const dataset = buildGraphDataset(workspace);
    const ids = new Set(dataset.nodes.map((node) => node.id));
    expect(dataset.nodes.length).toBeGreaterThan(10);
    dataset.edges.forEach((edge) => {
      expect(ids.has(edge.source)).toBe(true);
      expect(ids.has(edge.target)).toBe(true);
    });
  });

  it("answers questions with cited live facts and live-specific guidance", () => {
    const answer = askContextPilot("Why is PAY-214 blocked?", workspace);
    expect(answer.status).not.toBe("unavailable");
    expect(answer.facts.every((fact) => fact.sources.length > 0)).toBe(true);
    expect(answer.followUps.join(" ")).not.toMatch(/Atlas/);
    expect(answer.caveat).toContain("live records");
    const missing = askContextPilot("What decisions affect PAY-214?", workspace);
    expect(missing.status).toBe("unavailable");
    expect(missing.caveat).toContain("decision detection");
  });

  it("builds an investigation from live records with evidence-linked hypotheses", () => {
    const report = generateInvestigation(workspace, { projectId: "p-pay", issueId: "i-10001" });
    expect(report.evidence.length).toBeGreaterThan(0);
    report.hypotheses.forEach((hypothesis) => hypothesis.supports.forEach((id) => expect(report.evidence.some((item) => item.id === id)).toBe(true)));
  });
});

describe("backend report mapping", () => {
  it("maps a backend live report onto the report view and flags partial retrieval", () => {
    const workspace = liveToWorkspace(simulatedPayload());
    const report: LiveInvestigationReport = {
      id: "live-inv-1",
      title: "PAY: live context investigation",
      projectKey: "PAY",
      requestedBy: "u-a91c",
      generatedAt: "2026-07-15T09:00:00.000Z",
      status: "Partial",
      confidence: 50,
      confidenceMethod: "Heuristic evidence coverage. Not a probability of any hypothesis or delivery outcome.",
      executiveSummary: "Live context retrieval for PAY returned 6 Jira issues and 0 Confluence pages.",
      evidence: [{ id: "ev-1", text: "PAY-214 is blocked.", sources: [{ id: "jira:10001", kind: "jira", title: "PAY-214", subtitle: "Blocked", entityId: "PAY-214" }] }],
      hypotheses: [],
      dependencies: [],
      impact: [{ area: "Delivery", level: "Medium", detail: "No blocked item retrieved." }],
      actions: [{ title: "Review", detail: "Check pages.", priority: "Next" }],
      sources: [{ id: "jira:10001", kind: "jira", title: "PAY-214", subtitle: "Blocked", entityId: "PAY-214" }],
      metrics: { issues: 6, pages: 0, graphNodes: 0, relationships: 0 },
      warnings: ["Confluence retrieval unavailable: install the app on Confluence."],
      availability: { jira: true, confluence: false, teamworkGraph: false },
    };
    const mapped = liveReportToInvestigation(report, workspace, "PAY-214");
    expect(mapped.mode).toBe("live");
    expect(mapped.status).toBe("Needs review");
    expect(mapped.title).toContain("PAY-214");
    expect(mapped.projectId).toBe("p-pay");
    expect(mapped.warnings).toHaveLength(1);
    expect(mapped.confidenceMethod).not.toMatch(/probability/i);
  });
});
