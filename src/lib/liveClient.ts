import { hasRealForgeBridge } from "./forgeGuard";
import { localStore } from "./platform";
import { simulatedPayload } from "./liveFixture";
import { generateInvestigation } from "./investigation";
import type { IntegrationHealth, LiveWorkspacePayload } from "./liveTypes";
import type { LiveInvestigationReport } from "@/backend/intelligence";
import type { Investigation, SourceRef, Workspace } from "@/types";

/**
 * Frontend boundary to the Forge backend. Outside Atlassian nothing here
 * contacts a site: the only permitted substitute is the clearly labelled,
 * opt-in simulation used for testing before deployment.
 */

type ResolverResult<T> = { ok: boolean; data?: T; error?: { message?: string } } & Record<string, unknown>;

const OUTSIDE_FORGE =
  "ContextPilot is not running inside Atlassian, so it cannot read a site. Install the app on your site, or switch to the sample workspace.";

export function liveSimulationEnabled(): boolean {
  return !hasRealForgeBridge() && localStore.read<boolean>("live-sim", false) === true;
}

export function setLiveSimulation(enabled: boolean): void {
  if (enabled) localStore.write("live-sim", true);
  else localStore.remove("live-sim");
}

async function invokeResolver<T extends ResolverResult<unknown>>(functionKey: string, payload: Record<string, unknown> | undefined): Promise<T> {
  if (!hasRealForgeBridge()) throw new Error(OUTSIDE_FORGE);
  try {
    const bridge = await import("@forge/bridge");
    return (await bridge.invoke(functionKey, payload)) as T;
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : String(error));
  }
}

async function fetchSiteContext(): Promise<{ siteUrl?: string; accountId?: string }> {
  try {
    const bridge = await import("@forge/bridge");
    const context = (await bridge.view.getContext()) as { siteUrl?: string; accountId?: string } | undefined;
    return {
      siteUrl: typeof context?.siteUrl === "string" ? context.siteUrl : undefined,
      accountId: typeof context?.accountId === "string" ? context.accountId : undefined,
    };
  } catch {
    return {};
  }
}

export async function fetchLiveWorkspace(): Promise<LiveWorkspacePayload> {
  if (!hasRealForgeBridge()) {
    if (!liveSimulationEnabled()) throw new Error(OUTSIDE_FORGE);
    await new Promise((resolve) => window.setTimeout(resolve, 1100));
    return simulatedPayload();
  }
  const site = await fetchSiteContext();
  const result = await invokeResolver<ResolverResult<LiveWorkspacePayload>>("getWorkspaceContext", { siteUrl: site.siteUrl });
  if (!result?.ok || !result.data) {
    throw new Error(result?.error?.message ?? "The workspace request did not return any data.");
  }
  return { ...result.data, accountId: result.data.accountId ?? site.accountId };
}

export async function fetchIntegrationHealth(): Promise<IntegrationHealth> {
  const result = await invokeResolver<ResolverResult<IntegrationHealth>>("getIntegrationHealth", {});
  if (!result?.ok || !result.data) throw new Error(result?.error?.message ?? "Integration checks did not return a result.");
  return result.data;
}

export async function runProjectInvestigation(projectKey: string): Promise<LiveInvestigationReport> {
  const result = await invokeResolver<ResolverResult<LiveInvestigationReport>>("investigateProject", { projectKey });
  if (!result?.ok || !result.data) throw new Error(result?.error?.message ?? "The investigation did not return a report.");
  return result.data;
}

export async function persistInvestigation(report: Investigation): Promise<boolean> {
  if (!hasRealForgeBridge()) return false;
  try {
    const result = await invokeResolver<ResolverResult<never>>("saveInvestigation", { report });
    return Boolean(result?.ok);
  } catch {
    return false;
  }
}

export async function fetchPersistedInvestigations(): Promise<Investigation[]> {
  if (!hasRealForgeBridge()) return [];
  try {
    const result = await invokeResolver<ResolverResult<never>>("listInvestigations", {});
    const reports = Array.isArray(result?.reports) ? (result.reports as Investigation[]) : [];
    return reports.filter((report) => report && typeof report.id === "string");
  } catch {
    return [];
  }
}

/** Maps the backend's live report onto the report view the app already renders. */
export function liveReportToInvestigation(report: LiveInvestigationReport, workspace: Workspace, issueKey?: string): Investigation {
  const project = workspace.projects.find((item) => item.key === report.projectKey);
  const issue = issueKey ? workspace.issues.find((item) => item.key === issueKey) : undefined;
  return {
    id: report.id,
    mode: "live",
    title: issue ? `${issue.key}: ${issue.summary}` : `${report.projectKey}: live context investigation`,
    projectId: project?.id ?? `p-${report.projectKey}`,
    issueId: issue?.id,
    focus: "Backend retrieval as the signed-in user",
    status: report.status === "Partial" ? "Needs review" : "Completed",
    createdAt: report.generatedAt,
    createdBy: "ContextPilot backend",
    confidence: report.confidence,
    confidenceMethod: report.confidenceMethod.replace(/\. Not a probability.*$/i, ""),
    executiveSummary: report.executiveSummary,
    evidence: report.evidence,
    hypotheses: report.hypotheses.map((hypothesis, index) => ({ ...hypothesis, id: `live-hyp-${index}` })),
    dependencies: report.dependencies.map((dependency, index) => ({
      id: `live-dep-${index}`,
      name: dependency.name,
      owner: "See source",
      status: dependency.relationship,
      projectId: project?.id ?? "",
    })),
    impact: report.impact,
    actions: report.actions.map((action) => ({ ...action, owner: "Not assigned by the backend" })),
    sources: report.sources as SourceRef[],
    metrics: {
      issues: report.metrics.issues,
      docs: report.metrics.pages,
      decisions: 0,
      relationships: report.metrics.relationships,
    },
    warnings: report.warnings,
  };
}

/**
 * Runs a live investigation through the backend (the same code path the Rovo
 * agent uses). If the backend call fails, the report is built from the live
 * records already loaded in the app and explicitly marked as such.
 */
export async function runLiveInvestigation(
  workspace: Workspace,
  input: { projectId: string; issueId?: string; createdBy?: string },
): Promise<Investigation> {
  const project = workspace.projects.find((item) => item.id === input.projectId);
  const issue = workspace.issues.find((item) => item.id === input.issueId);
  if (!project) throw new Error("That project is not in the loaded workspace.");
  try {
    const report = await runProjectInvestigation(project.key);
    return liveReportToInvestigation(report, workspace, issue?.key);
  } catch (error) {
    const fallback = generateInvestigation(workspace, {
      projectId: project.id,
      issueId: issue?.id,
      createdBy: input.createdBy,
    });
    return {
      ...fallback,
      mode: "live",
      status: "Needs review",
      warnings: [
        `Backend investigation unavailable: ${error instanceof Error ? error.message : String(error)}. This report was built from the live records already loaded in the app.`,
      ],
    };
  }
}
