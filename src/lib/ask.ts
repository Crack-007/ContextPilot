import type { AskAnswer, AskFact, AskInference, Risk, SourceRef, Workspace } from "@/types";
import {
  compactSources,
  decisionsForProject,
  dependenciesForProject,
  dependenciesForProject as depsForProject,
  docSource,
  docsForProject,
  findIssueInText,
  findProjectInText,
  getDependency,
  getDoc,
  getIssue,
  getPerson,
  getProject,
  issueSource,
  makeSource,
  projectConfidence,
  projectSource,
  projectStats,
  risksForProject,
} from "@/lib/selectors";
import { riskScore, riskSeverity } from "@/lib/selectors";
import { SEVERITY_META } from "@/lib/risks";
import { humanDue } from "@/lib/format";

export interface AskOptions {
  projectId?: string;
  issueId?: string;
}

const targetClause = (project: { targetDate?: string }): string =>
  project.targetDate && project.targetDate !== "not set" ? `, targeting ${project.targetDate}` : "";

const DEMO_CAVEAT =
  "Generated from the labeled demo workspace by a deterministic local reasoning engine. Facts come from seeded records; recommendations are inferences. No live Atlassian request was made and no model was called.";

function uid(): string {
  return `ans-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function scopeFor(w: Workspace, projectId?: string, issueId?: string): string {
  const issue = getIssue(w, issueId);
  if (issue) return `${issue.key} · ${getProject(w, issue.projectId)?.name ?? "Project"}`;
  const project = getProject(w, projectId);
  return project ? `${project.name} · ${project.key}` : "Workspace context";
}

function riskSource(risk: Risk): SourceRef {
  return makeSource(
    "graph",
    risk.title,
    `${SEVERITY_META[riskSeverity(risk)].label} risk · heuristic score ${riskScore(risk)}`,
    risk.id,
  );
}

function baseAnswer(question: string, scope: string): Pick<AskAnswer, "id" | "question" | "scope" | "createdAt" | "caveat"> {
  return { id: uid(), question, scope, createdAt: Date.now(), caveat: DEMO_CAVEAT };
}

export function unavailableAnswer(question: string, reason?: string): AskAnswer {
  return {
    ...baseAnswer(question, "Workspace context"),
    headline: "I couldn’t retrieve enough context to answer safely",
    status: "unavailable",
    confidence: 0,
    facts: [],
    inferences: [],
    actions: [
      {
        title: "Name a project or issue",
        detail: "Try “Why is Atlas delayed?” or “What decisions affect ATLAS-412?” so retrieval can anchor on a record.",
      },
      {
        title: "Check integration health",
        detail: "A live workspace needs Jira, Confluence and Teamwork Graph access. Review Settings → Integrations before retrying.",
      },
    ],
    followUps: ["Why is Atlas delayed?", "What risks threaten the next release?", "Which documents explain the checkout implementation?"],
    sources: [],
    caveat:
      reason ??
      "No matching Jira, Confluence or graph evidence was available for this question. ContextPilot will not invent an answer when context is missing.",
  };
}

function inferConfidence(sources: SourceRef[], base = 52): number {
  return Math.min(94, base + sources.length * 6);
}

function askCore(question: string, w: Workspace, options: AskOptions = {}): AskAnswer {
  const trimmed = question.trim();
  if (!trimmed) return unavailableAnswer(question, "Enter a question to begin an investigation.");
  const lower = trimmed.toLowerCase();

  const project =
    findProjectInText(w, trimmed) ??
    getProject(w, options.projectId) ??
    (/\b(atlas|checkout|payment|commerce)\b/.test(lower) ? getProject(w, "p-atlas") : undefined) ??
    (/\b(nimbus|identity|session|oauth)\b/.test(lower) ? getProject(w, "p-nimbus") : undefined) ??
    (/\b(orbit|mobile|offline)\b/.test(lower) ? getProject(w, "p-orbit") : undefined);
  const issue = findIssueInText(w, trimmed) ?? getIssue(w, options.issueId);
  const effectiveProjectId = issue?.projectId ?? project?.id;
  const resolvedProject = getProject(w, effectiveProjectId) ?? w.projects.find((p) => p.health === "at-risk") ?? w.projects[0];
  const scope = scopeFor(w, effectiveProjectId, issue?.id);

  const isOwner = /\b(who|owner|owns|accountable|responsible|dependency)\b/.test(lower);
  const isDocs = /\b(document|docs|documentation|runbook|spec|implementation|explain)\b/.test(lower);
  const isDecisions = /\b(decision|decisions|adr|decided|affect)\b/.test(lower);
  const isRisks = /\b(risk|risks|threat|threaten|release)\b/.test(lower);
  const isBlocked = /\b(blocked|blocker|stuck|bottleneck)\b/.test(lower);
  const isDelay = /\b(delay|delayed|late|slip|behind|why is this project)\b/.test(lower);
  const isStatus = /\b(status|health|progress|summary|how is|overview)\b/.test(lower);

  if (isOwner) {
    const issueDeps = depsForProject(w, resolvedProject.id);
    const relevant = issue?.dependencyId
      ? issueDeps.filter((d) => d.id === issue.dependencyId)
      : issueDeps.length
        ? issueDeps
        : w.dependencies;
    const unresolved = relevant.filter((d) => d.status !== "Resolved");
    if (unresolved.length === 0) return unavailableAnswer(question);
    const facts: AskFact[] = unresolved.slice(0, 3).map((dependency) => {
      const owner = getPerson(w, dependency.ownerId);
      const sourceIssue = getIssue(w, dependency.sourceIssueId);
      return {
        category: "graph",
        text: `${dependency.name} is owned through ${owner?.name ?? "an unassigned account"} (${owner?.role ?? "no role recorded"}) with ${dependency.provider} as the delivery provider. Status: ${dependency.status}, ${humanDue(dependency.dueDate)}.`,
        sources: compactSources([
          makeSource("graph", dependency.name, `Dependency relation · ${dependency.provider}`, dependency.id),
          sourceIssue ? issueSource(w, sourceIssue.id) : null,
        ]),
      };
    });
    const gapDependency = unresolved.find((d) => d.name.toLowerCase().includes("gateway"));
    const inferences: AskInference[] = [
      {
        text: gapDependency
          ? "Accountability is split between the named internal owner and an external provider. There is no recorded backup owner, which is an ownership gap."
          : "Ownership is recorded, but escalation paths and backup accountability are not represented in the connected context.",
        rationale:
          "Inferred from the dependency record, the linked issue and the absence of a second owner in the demo document set. This is not a confirmed delivery failure.",
      },
    ];
    const actions = unresolved.slice(0, 2).map((d) => ({
      title: `Confirm an accountable owner and dated commitment for ${d.name}`,
      detail: `${getPerson(w, d.ownerId)?.name ?? "Unassigned"} is recorded as accountable. Ask for a named backup and a committed date before the next milestone review.`,
      owner: getPerson(w, d.ownerId)?.name,
    }));
    const sources = compactSources(facts.flatMap((f) => f.sources));
    return {
      ...baseAnswer(question, scope),
      headline: `Accountability for ${unresolved.length} unresolved ${unresolved.length === 1 ? "dependency" : "dependencies"} is traceable — escalation is not`,
      status: "partial",
      confidence: inferConfidence(sources, 46),
      facts,
      inferences,
      actions,
      followUps: ["Why is this project delayed?", "What risks threaten the next release?", "Which decisions affect this dependency?"],
      sources,
    };
  }

  if (isDocs) {
    const relevantDocs = issue
      ? issue.linkedDocIds.map((id) => getDoc(w, id)).filter((d): d is NonNullable<typeof d> => Boolean(d))
      : docsForProject(w, resolvedProject.id);
    if (!relevantDocs.length) return unavailableAnswer(question);
    const facts: AskFact[] = relevantDocs.slice(0, 3).map((doc) => ({
      category: "confluence",
      text: `${doc.title} (${doc.space} space, v${doc.version}, updated ${doc.updated}) — ${doc.excerpt}`,
      sources: compactSources([docSource(w, doc.id)]),
    }));
    const implementationDoc =
      relevantDocs.find((d) => d.title.toLowerCase().includes("adr") || d.title.toLowerCase().includes("runbook")) ??
      relevantDocs[0];
    const inferences: AskInference[] = [
      {
        text: `Start with “${implementationDoc.title}” for the implementation boundary and its documented consequences.`,
        rationale:
          "Inferred from the page excerpt and its connected decision / issue relationships, not from a claim that the page is complete or current.",
      },
    ];
    return {
      ...baseAnswer(question, scope),
      headline: `${relevantDocs.length} connected Confluence ${relevantDocs.length === 1 ? "page explains" : "pages explain"} this work`,
      status: "grounded",
      confidence: inferConfidence(facts.flatMap((f) => f.sources), 60),
      facts,
      inferences,
      actions: [
        {
          title: "Review the document version before decisions",
          detail: `The most recent connected page is v${Math.max(...relevantDocs.map((d) => d.version))}. Confirm the accepted decision still matches the implementation.`,
        },
        {
          title: "Link missing decisions back to the issue",
          detail: "If a page describes a decision without a linked issue, add the relationship so future investigations can retrieve it.",
        },
      ],
      followUps: ["What decisions affect this issue?", "Why is this project delayed?", "Who owns this dependency?"],
      sources: compactSources(facts.flatMap((f) => f.sources)),
    };
  }

  if (isDecisions) {
    const decisions = decisionsForProject(w, resolvedProject.id).filter((d) =>
      issue ? d.issueIds.includes(issue.id) || d.projectIds.includes(issue.projectId) : true,
    );
    if (!decisions.length) return unavailableAnswer(question);
    const facts: AskFact[] = decisions.slice(0, 3).map((decision) => ({
      category: "confluence",
      text: `“${decision.title}” was ${decision.status.toLowerCase()} on ${decision.decidedOn} by ${getPerson(w, decision.authorId)?.name ?? "an unreported author"}. Rationale: ${decision.rationale}`,
      sources: compactSources([docSource(w, decision.docId), makeSource("decision", decision.title, `Decision · ${decision.status}`, decision.id)]),
    }));
    const inferences: AskInference[] = [
      {
        text: "The accepted decisions narrow the delivery scope; the remaining exposure comes from dependencies those decisions intentionally preserved.",
        rationale: "Inferred by comparing accepted decision rationales with unresolved dependencies and blocked issues.",
      },
    ];
    return {
      ...baseAnswer(question, scope),
      headline: `${decisions.length} recorded ${decisions.length === 1 ? "decision affects" : "decisions affect"} this context`,
      status: "grounded",
      confidence: inferConfidence(facts.flatMap((f) => f.sources), 58),
      facts,
      inferences,
      actions: [
        {
          title: "Revalidate the leading decision against the current release date",
          detail: `“${decisions[0].title}” is the highest-impact recorded decision. Check that its assumptions still hold for ${resolvedProject.key}.`,
        },
        {
          title: "Close decision-to-issue traceability gaps",
          detail: "Attach unresolved issues to the decision that shaped them so future context retrieval is complete.",
        },
      ],
      followUps: ["Why is this project delayed?", "Which documents explain this implementation?", "Who owns this dependency?"],
      sources: compactSources(facts.flatMap((f) => f.sources)),
    };
  }

  if (isRisks) {
    const risks = risksForProject(w, resolvedProject.id)
      .filter((r) => r.status !== "Resolved")
      .sort((a, b) => riskScore(b) - riskScore(a));
    const fallback = w.risks.filter((r) => r.status !== "Resolved").sort((a, b) => riskScore(b) - riskScore(a));
    const selected = (risks.length ? risks : fallback).slice(0, 4);
    if (!selected.length) return unavailableAnswer(question);
    const facts: AskFact[] = selected.map((risk) => {
      const linkedIssues = risk.issueIds.map((id) => getIssue(w, id)).filter(Boolean);
      return {
        category: "risk",
        text: `${risk.title} — ${SEVERITY_META[riskSeverity(risk)].label} (heuristic score ${riskScore(risk)}/100). ${risk.explanation}`,
        sources: compactSources([
          riskSource(risk),
          ...linkedIssues.map((i) => (i ? issueSource(w, i.id) : null)),
          docSource(w, risk.sourceIds.find((id) => id.startsWith("doc-"))),
        ]),
      };
    });
    const inferences: AskInference[] = [
      {
        text: `The next release is most exposed if ${selected[0].title.toLowerCase()} remains unmitigated; the current evidence supports prioritizing that over lower-scored risks.`,
        rationale:
          "Inferred from transparent heuristic scores (likelihood × impact × 4) and shared project milestones. Scores rank attention; they are not validated probabilities.",
      },
    ];
    const sources = compactSources(facts.flatMap((f) => f.sources));
    return {
      ...baseAnswer(question, scope),
      headline: `${selected.length} open risks have evidence in this context`,
      status: "grounded",
      confidence: inferConfidence(sources, 56),
      facts,
      inferences,
      actions: selected.slice(0, 2).map((risk) => ({
        title: risk.mitigation,
        detail: `Owner: ${getPerson(w, risk.ownerId)?.name ?? "unassigned"}. Evidence: ${risk.evidence[0]}`,
        owner: getPerson(w, risk.ownerId)?.name,
      })),
      followUps: ["Why is this project delayed?", "Who owns this dependency?", "What decisions affect this issue?"],
      sources,
    };
  }

  if (isDelay || isBlocked || isStatus || project || issue) {
    const stats = projectStats(w, resolvedProject.id);
    const blocked = w.issues.filter((i) => i.projectId === resolvedProject.id && i.status === "Blocked");
    const deps = dependenciesForProject(w, resolvedProject.id).filter((d) => d.status !== "Resolved");
    const risks = risksForProject(w, resolvedProject.id)
      .filter((r) => r.status !== "Resolved")
      .sort((a, b) => riskScore(b) - riskScore(a));
    const statsFacts: AskFact[] = [
      {
        category: "graph",
        text: `${resolvedProject.name} is ${resolvedProject.health.replace("-", " ")} at ${resolvedProject.progress}% complete${targetClause(resolvedProject)}. It has ${stats.openIssues} open issues, ${stats.blockedIssues} blocked and ${stats.unresolvedDependencies} unresolved dependencies.`,
        sources: compactSources([projectSource(w, resolvedProject.id)]),
      },
    ];
    if (blocked.length) {
      statsFacts.push({
        category: "jira",
        text: `${blocked.length} Jira ${blocked.length === 1 ? "issue is" : "issues are"} blocked: ${blocked.map((i) => i.key).join(", ")}. ${blocked[0].summary}${blocked.length > 1 ? " is the highest-priority signal." : " is the blocking signal."}`,
        sources: compactSources(blocked.slice(0, 3).map((i) => issueSource(w, i.id))),
      });
    }
    if (deps.length) {
      statsFacts.push({
        category: "graph",
        text: `${deps.length} unresolved ${deps.length === 1 ? "dependency is" : "dependencies are"} recorded: ${deps.map((d) => `${d.name} (${d.status}, provider ${d.provider}, accountable ${getPerson(w, d.ownerId)?.name ?? "unassigned"})`).join("; ")}.`,
        sources: compactSources([
          ...deps.map((d) => makeSource("graph", d.name, `Dependency · ${d.provider}`, d.id)),
          ...deps.map((d) => issueSource(w, d.sourceIssueId)),
        ]),
      });
    }
    if (risks.length) {
      statsFacts.push({
        category: "risk",
        text: `Highest heuristic risk: “${risks[0].title}” at ${riskScore(risks[0])}/100 (${SEVERITY_META[riskSeverity(risks[0])].label}). ${risks[0].consequence}`,
        sources: compactSources([riskSource(risks[0]), docSource(w, risks[0].sourceIds.find((id) => id.startsWith("doc-")))]),
      });
    }
    const relevantDocs = docsForProject(w, resolvedProject.id);
    if (relevantDocs.length) {
      statsFacts.push({
        category: "confluence",
        text: `Connected documentation includes “${relevantDocs[0].title}” (v${relevantDocs[0].version}) and ${relevantDocs.length - 1} other pages. Latest update: ${relevantDocs[0].updated}.`,
        sources: compactSources(relevantDocs.slice(0, 2).map((d) => docSource(w, d.id))),
      });
    }
    const inferences: AskInference[] = [
      {
        text:
          blocked.length || deps.length
            ? `The delay is most plausibly connected to ${deps[0]?.name ?? blocked[0]?.summary ?? "an unresolved blocker"} rather than to unidentified technical work.`
            : "No blocking evidence is recorded; the reported delay cannot be attributed from available context.",
        rationale:
          "Inferred from the co-occurrence of a blocked issue, unresolved dependency and target milestone. This is a hypothesis to validate, not a confirmed root cause.",
      },
      {
        text: "Addressing the external gate and naming a single accountable owner is the highest-leverage next move.",
        rationale: "Based on the dependency’s external provider, its status, and the elapsed time against the nearest milestone.",
      },
    ];
    const sources = compactSources(statsFacts.flatMap((f) => f.sources));
    return {
      ...baseAnswer(question, scope),
      headline: isDelay
        ? `${resolvedProject.name} is exposed by ${stats.blockedIssues} blocker${stats.blockedIssues === 1 ? "" : "s"} and ${stats.unresolvedDependencies} unresolved dependenc${stats.unresolvedDependencies === 1 ? "y" : "ies"}`
        : `${resolvedProject.name}: ${resolvedProject.health.replace("-", " ")} at ${resolvedProject.progress}%`,
      status: blocked.length || deps.length ? "partial" : "grounded",
      confidence: inferConfidence(sources, 50),
      facts: statsFacts,
      inferences,
      actions: [
        {
          title: deps[0] ? `Escalate “${deps[0].name}” with a dated ask` : "Confirm the current critical path",
          detail: deps[0]
            ? `Ask ${getPerson(w, deps[0].ownerId)?.name ?? "the accountable owner"} for a committed delivery date and a named backup. Provider: ${deps[0].provider}.`
            : "No unresolved dependencies are recorded. Validate the remaining workstream against the target milestone.",
        },
        {
          title: "Run a focused investigation before re-baselining the launch",
          detail: `Use the project investigation workflow for ${resolvedProject.key} to capture evidence, hypotheses and source references for the decision.`,
        },
      ],
      followUps: ["What decisions affect this issue?", "Who owns this dependency?", "What risks threaten the next release?"],
      sources,
    };
  }

  return unavailableAnswer(question);
}

export function confidenceForProject(w: Workspace, projectId: string): number {
  return projectConfidence(w, projectId);
}

export function dependencySummaryForProject(w: Workspace, projectId: string): string {
  const deps = dependenciesForProject(w, projectId).filter((d) => d.status !== "Resolved");
  if (!deps.length) return "No unresolved dependencies recorded.";
  const dep = getDependency(w, deps[0].id);
  return dep ? `${deps.length} unresolved · ${dep.provider}` : `${deps.length} unresolved`;
}

/** Entry point: one evidence engine for the sample workspace and live data, with live-specific guidance. */
export function askContextPilot(question: string, w: Workspace, options: AskOptions = {}): AskAnswer {
  const answer = askCore(question, w, options);
  if (w.demo) return answer;
  const project = w.projects[0];
  const blocked = w.issues.find((issue) => issue.status === "Blocked");
  const followUps = [
    blocked ? `Why is ${blocked.key} blocked?` : "Which work is blocked?",
    project ? `What risks threaten ${project.key}?` : "What risks threaten the next release?",
    "Who owns this dependency?",
  ];
  const actions =
    answer.status === "unavailable"
      ? [
          {
            title: "Name a project or issue",
            detail: project
              ? `Try “Why is ${project.name} delayed?” or “What is blocking ${blocked?.key ?? project.key}?” so retrieval can anchor on a record.`
              : "No project was retrieved yet, so there is nothing to anchor a question on. Reload the workspace from Settings.",
          },
          { title: "Check integration health", detail: "A live workspace needs Jira and Confluence access. Review Settings → Setup & diagnostics." },
        ]
      : answer.actions;
  const unavailable =
    "No retrieved record answered this question. ContextPilot reports missing context rather than filling the gap. Live decision detection is not available yet, so questions about decisions may have no evidence.";
  return {
    ...answer,
    actions,
    followUps,
    caveat:
      answer.status === "unavailable"
        ? unavailable
        : "Generated from live records retrieved from this site as the signed-in user, by a deterministic reasoning engine. Facts cite retrieved records; recommendations are inferences. No model was called and nothing was written to Jira or Confluence.",
  };
}
