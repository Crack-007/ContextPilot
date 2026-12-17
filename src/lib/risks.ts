import type { Risk, RiskSeverity, Workspace } from "@/types";
import { riskScore, riskSeverity } from "@/lib/selectors";

export const RISK_METHOD = {
  title: "Heuristic exposure score",
  formula: "likelihood (1–5) × impact (1–5) × 4",
  range: "4–100",
  thresholds: [
    { label: "Critical", min: 64, tone: "text-rose" },
    { label: "High", min: 40, tone: "text-amber" },
    { label: "Medium", min: 20, tone: "text-blue" },
    { label: "Low", min: 0, tone: "text-muted" },
  ],
  disclaimer:
    "Deterministic MVP scoring for prioritization. It is not a statistically validated prediction or a probability of failure.",
};

export const SEVERITY_META: Record<RiskSeverity, { label: string; tone: string; dot: string; rank: number }> = {
  critical: { label: "Critical", tone: "text-rose border-rose/30 bg-rose/10", dot: "bg-rose", rank: 4 },
  high: { label: "High", tone: "text-amber border-amber/30 bg-amber/10", dot: "bg-amber", rank: 3 },
  medium: { label: "Medium", tone: "text-blue border-blue/30 bg-blue/10", dot: "bg-blue", rank: 2 },
  low: { label: "Low", tone: "text-muted border-line-strong bg-surface-2", dot: "bg-muted", rank: 1 },
};

export function scoreRisk(risk: Risk): number {
  return riskScore(risk);
}

export function severityOf(risk: Risk): RiskSeverity {
  return riskSeverity(risk);
}

export function sortRisks(risks: Risk[], sort: "score" | "recent" | "project"): Risk[] {
  return [...risks].sort((a, b) => {
    if (sort === "score") return riskScore(b) - riskScore(a);
    if (sort === "recent") return b.detectedAt.localeCompare(a.detectedAt);
    return a.title.localeCompare(b.title);
  });
}

export function riskCounts(w: Workspace): Record<RiskSeverity, number> {
  const counts: Record<RiskSeverity, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  w.risks
    .filter((r) => r.status !== "Resolved")
    .forEach((r) => {
      counts[riskSeverity(r)] += 1;
    });
  return counts;
}
