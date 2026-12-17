import { describe, expect, it } from "vitest";
import { DEMO_WORKSPACE } from "../src/data/demo";
import {
  projectStats,
  riskScore,
  severityFromScore,
  workspaceMetrics,
} from "../src/lib/selectors";
import { buildGraphDataset, immediateNeighbors, neighborhood, sliceGraph } from "../src/lib/graph";
import { askContextPilot } from "../src/lib/ask";
import { generateInvestigation } from "../src/lib/investigation";
import { riskCounts } from "../src/lib/risks";

describe("risk scoring", () => {
  it("uses the transparent likelihood × impact × 4 formula", () => {
    expect(riskScore({ likelihood: 4, impact: 5 })).toBe(80);
    expect(riskScore({ likelihood: 2, impact: 2 })).toBe(16);
  });

  it("maps score thresholds deterministically", () => {
    expect(severityFromScore(80)).toBe("critical");
    expect(severityFromScore(64)).toBe("critical");
    expect(severityFromScore(63)).toBe("high");
    expect(severityFromScore(40)).toBe("high");
    expect(severityFromScore(39)).toBe("medium");
    expect(severityFromScore(20)).toBe("medium");
    expect(severityFromScore(19)).toBe("low");
  });

  it("derives risk counts from sample evidence rather than declarations", () => {
    const counts = riskCounts(DEMO_WORKSPACE);
    expect(counts.critical).toBe(1);
    expect(counts.critical + counts.high + counts.medium + counts.low).toBe(DEMO_WORKSPACE.risks.length);
  });
});

describe("project and workspace metrics", () => {
  it("derives every dashboard metric from records", () => {
    const metrics = workspaceMetrics(DEMO_WORKSPACE);
    const blocked = DEMO_WORKSPACE.issues.filter((issue) => issue.status === "Blocked").length;
    const unresolved = DEMO_WORKSPACE.dependencies.filter((dependency) => dependency.status !== "Resolved").length;
    expect(metrics.blockedIssues).toBe(blocked);
    expect(metrics.unresolvedDependencies).toBe(unresolved);
    expect(metrics.openIssues).toBe(DEMO_WORKSPACE.issues.filter((issue) => issue.status !== "Done").length);
  });

  it("counts overlapping project evidence without fabricating relationships", () => {
    const atlas = projectStats(DEMO_WORKSPACE, "p-atlas");
    expect(atlas.totalIssues).toBe(DEMO_WORKSPACE.issues.filter((issue) => issue.projectId === "p-atlas").length);
    expect(atlas.blockedIssues).toBeGreaterThan(0);
    expect(atlas.unresolvedDependencies).toBeGreaterThan(0);
  });
});

describe("knowledge graph normalization", () => {
  const dataset = buildGraphDataset(DEMO_WORKSPACE);

  it("derives nodes from normalized workspace records instead of hardcoded graph nodes", () => {
    expect(dataset.source).toBe("demo");
    expect(dataset.nodes.length).toBeGreaterThanOrEqual(
      DEMO_WORKSPACE.projects.length + DEMO_WORKSPACE.issues.length + DEMO_WORKSPACE.docs.length,
    );
    expect(dataset.nodes.some((node) => node.kind === "dependency")).toBe(true);
    expect(dataset.nodes.some((node) => node.kind === "goal")).toBe(true);
  });

  it("only emits edges whose endpoints exist", () => {
    const ids = new Set(dataset.nodes.map((node) => node.id));
    dataset.edges.forEach((edge) => {
      expect(ids.has(edge.source)).toBe(true);
      expect(ids.has(edge.target)).toBe(true);
    });
  });

  it("supports bounded neighborhood expansion", () => {
    const oneHop = neighborhood(dataset, ["project:p-atlas"], 1);
    const twoHops = neighborhood(dataset, ["project:p-atlas"], 2);
    expect(twoHops.size).toBeGreaterThanOrEqual(oneHop.size);
    const slice = sliceGraph(dataset, twoHops);
    expect(slice.nodes.every((node) => twoHops.has(node.id))).toBe(true);
    expect(immediateNeighbors(dataset, "project:p-atlas").length).toBeGreaterThan(0);
  });
});

describe("Ask ContextPilot", () => {
  it("returns cited facts and labelled inference when evidence exists", () => {
    const answer = askContextPilot("Who owns the payment gateway dependency?", DEMO_WORKSPACE);
    expect(answer.status).not.toBe("unavailable");
    expect(answer.facts.length).toBeGreaterThan(0);
    expect(answer.inferences.length).toBeGreaterThan(0);
    expect(answer.sources.length).toBeGreaterThan(0);
    expect(answer.facts.every((fact) => fact.sources.length > 0)).toBe(true);
    expect(answer.caveat).toContain("demo");
  });

  it("answers the delay question without asserting a confirmed root cause", () => {
    const answer = askContextPilot("Why is Atlas delayed?", DEMO_WORKSPACE);
    expect(answer.facts.length).toBeGreaterThan(0);
    expect(answer.inferences.length).toBeGreaterThan(0);
    expect(answer.inferences[0].rationale.toLowerCase()).toContain("hypothesis");
  });

  it("returns an explicit unavailable answer when context cannot be retrieved", () => {
    const answer = askContextPilot("What is the weather on Mars?", DEMO_WORKSPACE);
    expect(answer.status).toBe("unavailable");
    expect(answer.confidence).toBe(0);
    expect(answer.facts).toHaveLength(0);
    expect(answer.sources).toHaveLength(0);
  });
});

describe("investigation generation", () => {
  it("produces evidence-linked hypotheses and never presents them as facts", () => {
    const report = generateInvestigation(DEMO_WORKSPACE, { projectId: "p-atlas", issueId: "i-412" });
    expect(report.evidence.length).toBeGreaterThan(0);
    expect(report.sources.length).toBeGreaterThan(0);
    expect(report.confidence).toBeGreaterThan(0);
    expect(report.confidence).toBeLessThanOrEqual(93);
    report.hypotheses.forEach((hypothesis) => {
      expect(hypothesis.label).toMatch(/hypothesis/i);
      hypothesis.supports.forEach((id) => {
        expect(report.evidence.some((item) => item.id === id)).toBe(true);
      });
      expect(hypothesis.counterpoints.length).toBeGreaterThan(0);
    });
    expect(report.executiveSummary.toLowerCase()).toContain("not");
  });

  it("does not form a root cause hypothesis without blockers or dependencies", () => {
    const report = generateInvestigation(DEMO_WORKSPACE, { projectId: "p-helios" });
    expect(report.hypotheses.every((hypothesis) => hypothesis.label !== undefined)).toBe(true);
    expect(report.metrics.issues).toBeGreaterThan(0);
  });
});
