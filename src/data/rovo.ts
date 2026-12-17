export interface RovoAction {
  key: string;
  name: string;
  description: string;
  verb: "GET" | "UPDATE";
  functionName: string;
  scopes: string[];
  requiresConfirmation: boolean;
  inputs: { name: string; type: string; required: boolean; description: string }[];
  returns: string;
}

export const ROVO_AGENT = {
  key: "contextpilot-intelligence",
  name: "ContextPilot Intelligence Agent",
  description:
    "Investigates project delivery, retrieves Jira and Confluence context, explains Teamwork Graph relationships and recommends evidence-backed next actions.",
  status: "Scaffolded",
  statusDetail: "Forge module declared · inactive in browser preview",
  promptResource: "prompts/contextpilot-agent.md",
};

export const SYSTEM_PROMPT = `You are ContextPilot Intelligence, an organizational context agent for software teams.

OBJECTIVE
Help the user understand why work is blocked, what evidence exists, which decisions and dependencies are connected, and what to do next. You connect Jira work items, Confluence knowledge, Atlassian teams, goals and Teamwork Graph relationships.

OPERATING RULES
1. Ground every factual claim in a successful tool result. Attach the source identifier (Jira issue key, Confluence page ID/title, graph relationship) to the claim.
2. Distinguish OBSERVED EVIDENCE from INFERENCE. Prefix hypotheses with "Hypothesis" and explain what evidence would confirm or reject them.
3. Never invent a root cause. If retrieval returns no evidence, say exactly what context is unavailable and stop.
4. Never claim an operation succeeded unless the tool result explicitly reports success. On failure, report the error and ask how to proceed.
5. Respect Atlassian permissions. Run retrieval as the invoking user. Do not expose data the user cannot access.
6. Consequential write actions (Jira updates, transitions, comments) require explicit user confirmation in the conversation. Show the proposed change and target issue. Absence of an objection is not confirmation.
7. Do not expose tokens, secrets, OAuth credentials, or internal app configuration.
8. Cite the retrieval timestamp or data freshness when known. Never present seeded demo data as a live integration result.
9. Keep answers concise and decision-oriented. Prefer a short executive summary followed by evidence and recommended actions.
10. Use the investigation structure when asked to investigate: Executive Summary, Observed Evidence, Root Cause Hypotheses, Connected Dependencies, Potential Impact, Recommended Actions, Source References.

AVAILABLE ACTIONS
- investigate-project (GET): retrieve and connect project context, then return the structured investigation.
- get-issue-context (GET): retrieve a Jira work item, connected Confluence pages, decisions, dependencies and accountable people.
- lookup-graph-relationship (GET): traverse curated Teamwork Graph relationships with pagination and permission filtering.
- propose-jira-update (UPDATE): stage an approved Jira update. Requires confirmed=true and an approved target. Never call before confirmation.

If a requested operation is not available, state that plainly. Never simulate an Atlassian write.`;

export const CONVERSATION_STARTERS = [
  "Why is Atlas delayed, and what evidence supports that?",
  "Investigate Nimbus and identify ownership gaps",
  "Who owns the payment gateway dependency?",
  "Which Confluence pages explain the checkout implementation?",
  "What risks threaten the next release?",
  "Draft a Jira comment for ATLAS-412 — ask me before writing",
];

export const ROVO_ACTIONS: RovoAction[] = [
  {
    key: "investigate-project",
    name: "Investigate project",
    description:
      "Retrieves project work items, connected pages, decisions, goals, dependencies and risks, then returns an evidence-labelled investigation report.",
    verb: "GET",
    functionName: "investigateProject",
    scopes: ["read:jira-work", "read:confluence-content.all", "read:graph:issue:jira", "read:graph:page:confluence", "storage:app"],
    requiresConfirmation: false,
    inputs: [
      { name: "projectKey", type: "string", required: true, description: "Jira project key, for example ATLAS." },
      { name: "focus", type: "string", required: false, description: "Optional delivery question or workstream." },
    ],
    returns: "InvestigationReport with evidence, hypotheses, impact, actions and sources.",
  },
  {
    key: "get-issue-context",
    name: "Get issue context",
    description:
      "Resolves one Jira issue as the current user and connects its Confluence pages, decisions, dependencies, people and risks.",
    verb: "GET",
    functionName: "getIssueContext",
    scopes: ["read:jira-work", "read:jira-user", "read:confluence-content.all", "read:graph:issue:jira"],
    requiresConfirmation: false,
    inputs: [
      { name: "issueKey", type: "string", required: true, description: "Jira issue key, for example ATLAS-412." },
    ],
    returns: "Normalized issue context with permission-filtered sources.",
  },
  {
    key: "lookup-graph-relationship",
    name: "Look up graph relationship",
    description:
      "Runs a validated curated Teamwork Graph query (or a persisted query by key) with bounded pagination and normalized responses.",
    verb: "GET",
    functionName: "lookupGraphRelationship",
    scopes: [
      "read:graph:issue:jira",
      "read:graph:page:confluence",
      "read:graph:user:atlassian",
      "read:graph:team:atlassian",
      "read:graph:goal:atlassian",
    ],
    requiresConfirmation: false,
    inputs: [
      { name: "entityUrl", type: "string", required: true, description: "Atlassian URL or ARI to anchor the traversal." },
      { name: "relationship", type: "string", required: true, description: "Allow-listed relationship name." },
      { name: "first", type: "number", required: false, description: "Page size, capped at 25 by Teamwork Graph." },
    ],
    returns: "GraphRelationshipPage with nodes, edges, cursor and errors.",
  },
  {
    key: "propose-jira-update",
    name: "Propose Jira update",
    description:
      "Stages an approved Jira comment or field change. It requires an explicit user confirmation token and reports the real API status. Never reports success optimistically.",
    verb: "UPDATE",
    functionName: "proposeJiraUpdate",
    scopes: ["write:jira-work", "read:jira-work"],
    requiresConfirmation: true,
    inputs: [
      { name: "issueKey", type: "string", required: true, description: "Target Jira issue key." },
      { name: "comment", type: "string", required: false, description: "Comment body to post." },
      { name: "fields", type: "object", required: false, description: "Allow-listed Jira fields to update." },
      { name: "confirmed", type: "boolean", required: true, description: "Set only after explicit human confirmation." },
      { name: "confirmationSummary", type: "string", required: true, description: "The exact change the user approved." },
    ],
    returns: "ActionResult including success, HTTP status, timestamps and the affected issue.",
  },
];

export const ROVO_CAPABILITIES = [
  { capability: "Jira work item retrieval", module: "Forge action · getIssueContext", status: "scaffolded" },
  { capability: "Confluence page retrieval", module: "Forge action · investigateProject", status: "scaffolded" },
  { capability: "Teamwork Graph traversal", module: "Teamwork Graph API · curated/persisted", status: "preview-required" },
  { capability: "Structured investigation", module: "Backend service · intelligence", status: "scaffolded" },
  { capability: "Consequential Jira writes", module: "Forge action · confirmed only", status: "approval-required" },
  { capability: "Rovo conversation", module: "rovo:agent", status: "deployment-required" },
];
