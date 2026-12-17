export type Health = "on-track" | "at-risk" | "off-track" | "planning";
export type ProjectStatus = "Active" | "Planning" | "Paused";
export type IssueStatus = "To Do" | "In Progress" | "In Review" | "Blocked" | "Done";
export type Priority = "Highest" | "High" | "Medium" | "Low";
export type RiskSeverity = "critical" | "high" | "medium" | "low";
export type RiskStatus = "Open" | "Monitoring" | "Mitigating" | "Resolved";
export type GraphNodeKind =
  | "project"
  | "issue"
  | "person"
  | "team"
  | "document"
  | "decision"
  | "goal"
  | "dependency";

export interface Person {
  id: string;
  name: string;
  role: string;
  initials: string;
  color: string;
  teamId: string;
  email: string;
}

export interface Team {
  id: string;
  name: string;
  discipline: string;
  leadId: string;
  memberIds: string[];
  color: string;
}

export interface Milestone {
  id: string;
  label: string;
  date: string;
  status: "complete" | "active" | "upcoming" | "at-risk";
}

export interface Project {
  id: string;
  key: string;
  name: string;
  description: string;
  status: ProjectStatus;
  health: Health;
  progress: number;
  teamId: string;
  ownerId: string;
  targetDate: string;
  startDate: string;
  lastUpdated: string;
  goals: string[];
  tags: string[];
  milestones: Milestone[];
  siteUrl?: string;
}

export interface Issue {
  id: string;
  key: string;
  summary: string;
  projectId: string;
  status: IssueStatus;
  priority: Priority;
  type: "Bug" | "Story" | "Task" | "Epic";
  assigneeId: string;
  reporterId: string;
  created: string;
  updated: string;
  labels: string[];
  description: string;
  dependencyId?: string;
  linkedDocIds: string[];
  url?: string;
  /** Original Jira status when ContextPilot normalised the issue to Blocked. */
  jiraStatus?: string;
}

export interface ConfluenceDoc {
  id: string;
  title: string;
  space: string;
  projectIds: string[];
  authorId: string;
  updated: string;
  version: number;
  excerpt: string;
  sections: { heading: string; body: string }[];
  livePageId?: string;
  url?: string;
}

export interface Decision {
  id: string;
  title: string;
  status: "Accepted" | "Proposed" | "Superseded";
  decidedOn: string;
  authorId: string;
  projectIds: string[];
  issueIds: string[];
  docId?: string;
  rationale: string;
  impact: "High" | "Medium" | "Low";
}

export interface Goal {
  id: string;
  title: string;
  projectId: string;
  ownerId: string;
  progress: number;
  quarter: string;
  status: "On track" | "At risk" | "Off track";
}

export interface Dependency {
  id: string;
  name: string;
  description: string;
  sourceIssueId: string;
  provider: string;
  ownerId: string;
  teamId?: string;
  status: "At risk" | "Pending" | "Resolved";
  dueDate: string;
  external: boolean;
}

export interface Risk {
  id: string;
  title: string;
  category: string;
  severity: RiskSeverity;
  status: RiskStatus;
  likelihood: 1 | 2 | 3 | 4 | 5;
  impact: 1 | 2 | 3 | 4 | 5;
  projectIds: string[];
  issueIds: string[];
  ownerId: string;
  explanation: string;
  evidence: string[];
  consequence: string;
  mitigation: string;
  detectedAt: string;
  sourceIds: string[];
  /** Plain-language explanation of how a live risk score was derived. */
  basis?: string;
}

export interface ActivityItem {
  id: string;
  actorId: string;
  verb: string;
  target: string;
  type: "jira" | "confluence" | "decision" | "risk" | "graph" | "team";
  time: string;
  hoursAgo: number;
  projectId?: string;
}

export interface Workspace {
  id: string;
  name: string;
  site: string;
  plan: string;
  currentUserId: string;
  demo: boolean;
  sampleNote: string;
  projects: Project[];
  issues: Issue[];
  people: Person[];
  teams: Team[];
  docs: ConfluenceDoc[];
  decisions: Decision[];
  goals: Goal[];
  dependencies: Dependency[];
  risks: Risk[];
  activity: ActivityItem[];
}

export type SourceKind = "jira" | "confluence" | "graph" | "rovo" | "team" | "decision" | "goal";

export interface SourceRef {
  id: string;
  kind: SourceKind;
  title: string;
  subtitle: string;
  entityId?: string;
  href?: string;
  confidence?: "verified" | "inferred";
}

export interface GraphNodeData extends Record<string, unknown> {
  entityId: string;
  kind: GraphNodeKind;
  label: string;
  subtitle: string;
  status?: string;
  badge?: string;
  projectId?: string;
  degree?: number;
}

export interface GraphNode {
  id: string;
  kind: GraphNodeKind;
  entityId: string;
  label: string;
  subtitle: string;
  status?: string;
  projectId?: string;
  x: number;
  y: number;
  data: GraphNodeData;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  label: string;
  kind: string;
}

export interface GraphDataset {
  nodes: GraphNode[];
  edges: GraphEdge[];
  generatedAt: string;
  source: "demo" | "live";
  scope: string;
}

export interface AskFact {
  text: string;
  sources: SourceRef[];
  category: "jira" | "confluence" | "graph" | "risk";
}

export interface AskInference {
  text: string;
  rationale: string;
}

export interface AskAnswer {
  id: string;
  question: string;
  headline: string;
  status: "grounded" | "partial" | "unavailable";
  confidence: number;
  facts: AskFact[];
  inferences: AskInference[];
  actions: { title: string; detail: string; owner?: string }[];
  caveat: string;
  followUps: string[];
  sources: SourceRef[];
  scope: string;
  createdAt: number;
}

export interface AskMessage {
  id: string;
  role: "user" | "assistant";
  text?: string;
  answer?: AskAnswer;
  at: number;
}

export interface Conversation {
  id: string;
  /** Data source this record belongs to; records never cross between demo and live. */
  mode?: "demo" | "live";
  title: string;
  messages: AskMessage[];
  createdAt: number;
  updatedAt: number;
}

export interface Investigation {
  id: string;
  mode?: "demo" | "live";
  confidenceMethod?: string;
  warnings?: string[];
  title: string;
  projectId: string;
  issueId?: string;
  focus?: string;
  status: "Completed" | "Running" | "Needs review";
  createdAt: string;
  createdBy: string;
  confidence: number;
  executiveSummary: string;
  evidence: { id: string; text: string; sources: SourceRef[] }[];
  hypotheses: {
    id: string;
    text: string;
    confidence: number;
    supports: string[];
    counterpoints: string[];
    label: "Leading hypothesis" | "Hypothesis";
  }[];
  dependencies: { id: string; name: string; owner: string; status: string; projectId: string }[];
  impact: { area: string; level: "High" | "Medium" | "Low"; detail: string }[];
  actions: { title: string; detail: string; owner: string; priority: "Now" | "Next" | "Later" }[];
  sources: SourceRef[];
  metrics: { issues: number; docs: number; decisions: number; relationships: number };
}

export interface Toast {
  id: string;
  title: string;
  description?: string;
  tone: "default" | "success" | "warning" | "danger";
}
