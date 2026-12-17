import { isBlockedStatus } from "@/backend/lib/normalizers";
import type { LiveIssue, LiveWorkspacePayload } from "./liveTypes";
import { severityFromScore } from "./selectors";
import type {
  ActivityItem,
  ConfluenceDoc,
  Dependency,
  Health,
  Issue,
  IssueStatus,
  Person,
  Priority,
  Project,
  Risk,
  Workspace,
} from "@/types";

/**
 * Converts live Jira / Confluence / Teamwork Graph records into the same
 * workspace model the whole interface already renders. Every number shown on
 * screen is derived here from retrieved records; nothing is invented.
 */

const PALETTE = ["#7c6cf2", "#4c9bff", "#3fd0be", "#f2b75c", "#f4708b", "#9b8cff", "#55d6a1", "#58a6ff"];

const initialsOf = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("") || "?";

const colorFor = (id: string): string =>
  PALETTE[[...id].reduce((sum, char) => sum + char.charCodeAt(0), 0) % PALETTE.length];

const datePart = (iso?: string): string => (iso ? iso.slice(0, 10) : "");

export function daysSince(iso: string | undefined, now = Date.now()): number | null {
  if (!iso) return null;
  const time = Date.parse(iso);
  return Number.isFinite(time) ? Math.max(0, Math.floor((now - time) / 86_400_000)) : null;
}

export function mapPriority(name: string | undefined): Priority {
  const value = (name ?? "").toLowerCase();
  if (/highest|blocker|p1|critical|urgent/.test(value)) return "Highest";
  if (/high|p2|major/.test(value)) return "High";
  if (/low|lowest|p4|minor|trivial/.test(value)) return "Low";
  return "Medium";
}

export function mapStatus(statusName: string | undefined, statusCategory?: string): IssueStatus {
  if (isBlockedStatus(statusName)) return "Blocked";
  const name = (statusName ?? "").toLowerCase();
  if (/review|qa|reviewing|verification|testing/.test(name)) return "In Review";
  const category = (statusCategory ?? "").toLowerCase();
  if (/done|complete|closed|resolved/.test(category) || /done|closed|released|complete/.test(name)) return "Done";
  if (/progress|in development|active|reopened/.test(name) || category === "indeterminate") return "In Progress";
  return "To Do";
}

function mapIssueType(name: string | undefined): Issue["type"] {
  const value = (name ?? "").toLowerCase();
  if (/sub-task|subtask/.test(value)) return "Task";
  if (/bug|defect|incident/.test(value)) return "Bug";
  if (/story|spike/.test(value)) return "Story";
  if (/epic/.test(value)) return "Epic";
  return "Task";
}

export function projectHealth(stats: {
  total: number;
  blocked: number;
  unresolved: number;
  highOpen: number;
}): Health {
  if (stats.total === 0) return "planning";
  if (stats.blocked >= 3 || (stats.blocked >= 1 && stats.unresolved >= 3)) return "off-track";
  if (stats.blocked >= 1 || stats.unresolved >= 1 || stats.highOpen >= 5) return "at-risk";
  return "on-track";
}

export interface LiveRiskBasis {
  likelihood: 1 | 2 | 3 | 4 | 5;
  impact: 1 | 2 | 3 | 4 | 5;
  basis: string;
}

/**
 * Deterministic inputs for the live risk score (likelihood × impact × 4):
 * impact comes from Jira priority, likelihood from how long the blocked issue
 * has gone without an update and whether its blocking cause is recorded.
 */
export function liveRiskInputs(input: {
  priority?: string;
  updated?: string;
  causeRecorded: boolean;
  now?: number;
}): LiveRiskBasis {
  const priority = mapPriority(input.priority);
  const impact = ({ Highest: 5, High: 4, Medium: 3, Low: 2 } as const)[priority];
  const days = daysSince(input.updated, input.now);
  let likelihood: 1 | 2 | 3 | 4 | 5 = 2;
  if (days !== null && days > 7) likelihood = 3;
  if (days !== null && days > 21) likelihood = 4;
  if (!input.causeRecorded && likelihood < 5) likelihood = (likelihood + 1) as LiveRiskBasis["likelihood"];
  const staleness =
    days === null
      ? "no update timestamp"
      : `${days} day${days === 1 ? "" : "s"} without an update`;
  return {
    likelihood,
    impact,
    basis: `Impact ${impact}/5 from ${priority} priority. Likelihood ${likelihood}/5 from ${staleness}${
      input.causeRecorded ? "" : " and no recorded blocking cause"
    }.`,
  };
}

const ago = (iso: string, now = Date.now()): string => {
  const days = daysSince(iso, now);
  if (days === null) return "recently";
  if (days < 1) return "today";
  if (days < 30) return `${days}d ago`;
  return datePart(iso);
};

export function liveToWorkspace(payload: LiveWorkspacePayload): Workspace {
  const now = Date.now();
  const people = new Map<string, Person>();

  const addPerson = (
    person: { accountId?: string; displayName?: string; email?: string } | undefined,
    role?: string,
  ): string => {
    if (!person?.accountId || !person.displayName) return "";
    const id = `u-${person.accountId}`;
    const existing = people.get(id);
    if (!existing) {
      people.set(id, {
        id,
        name: person.displayName,
        role: role ?? "Atlassian user",
        initials: initialsOf(person.displayName),
        color: colorFor(person.accountId),
        teamId: "",
        email: person.email ?? "",
      });
    } else if (role && existing.role === "Atlassian user") {
      existing.role = role;
    }
    return id;
  };

  payload.projects.forEach((project) => addPerson(project.lead, "Project lead"));
  const issueRecords: LiveIssue[] = [...payload.issues, ...payload.relatedIssues];
  issueRecords.forEach((issue) => {
    addPerson(issue.assignee, "Assignee");
    addPerson(issue.reporter, "Reporter");
  });
  [...payload.recentPages, ...Object.values(payload.pagesByIssue).flat(), ...Object.values(payload.pagesByProject).flat()].forEach(
    (page) => addPerson(page.author, "Page author"),
  );

  let currentUserId = payload.accountId ? `u-${payload.accountId}` : "";
  if (currentUserId && !people.has(currentUserId)) {
    addPerson({ accountId: payload.accountId, displayName: "You" }, "Signed-in user");
    people.get(currentUserId)!.initials = "You".slice(0, 1);
  }
  if (!currentUserId || !people.has(currentUserId)) {
    currentUserId = [...people.keys()][0] ?? "";
  }
  if (!currentUserId) {
    addPerson({ accountId: "unknown", displayName: "No users retrieved" }, "No assignee information");
    currentUserId = "u-unknown";
  }

  // ---- documents ----
  const docs: ConfluenceDoc[] = [];
  const docIndex = new Map<string, number>();
  const addPage = (page: { id: string; title: string; spaceKey?: string; version?: number; updatedAt?: string; author?: { accountId?: string }; excerpt: string; url?: string }, projectIds: string[]): string => {
    const id = `doc-${page.id}`;
    const existing = docIndex.get(id);
    if (existing !== undefined) {
      projectIds.forEach((projectId) => {
        if (!docs[existing].projectIds.includes(projectId)) docs[existing].projectIds.push(projectId);
      });
      return id;
    }
    docIndex.set(id, docs.length);
    docs.push({
      id,
      title: page.title,
      space: page.spaceKey ?? "Confluence",
      projectIds,
      authorId: page.author?.accountId ? `u-${page.author.accountId}` : "",
      updated: datePart(page.updatedAt),
      version: page.version ?? 1,
      excerpt: page.excerpt,
      sections: [],
      livePageId: page.id,
      url: page.url,
    });
    return id;
  };

  payload.projects.forEach((project) => {
    (payload.pagesByProject[project.id] ?? []).forEach((page) => addPage(page, [`p-${project.id}`]));
  });
  payload.recentPages.forEach((page) => {
    const mentioned = payload.projects
      .filter((project) => new RegExp(`\\b${project.key}\\b`, "i").test(`${page.title} ${page.excerpt}`))
      .map((project) => `p-${project.id}`);
    addPage(page, mentioned);
  });

  // ---- issues ----
  const issues: Issue[] = payload.issues.map((item) => {
    const pages = payload.pagesByIssue[item.id] ?? [];
    const remoteDocs = item.linkedPages.map((ref, index) => {
      const refId = ref.pageId ? `doc-${ref.pageId}` : `doc-link-${item.id}-${index}`;
      if (!docIndex.has(refId)) {
        docIndex.set(refId, docs.length);
        docs.push({
          id: refId,
          title: ref.title,
          space: ref.pageId ? "Confluence" : "Confluence link",
          projectIds: [`p-${item.projectId}`],
          authorId: "",
          updated: datePart(item.updated),
          version: 1,
          excerpt: `Linked from ${item.key} in Jira. The page body was not retrieved, only the link.`,
          sections: [],
          livePageId: ref.pageId,
          url: ref.url,
        });
      }
      return refId;
    });
    const blocked = item.blockedBy.length > 0 || item.blockedByStatus;
    return {
      id: `i-${item.id}`,
      key: item.key,
      summary: item.summary,
      projectId: `p-${item.projectId}`,
      status: blocked ? "Blocked" : mapStatus(item.status, item.statusCategory),
      jiraStatus: item.status,
      priority: mapPriority(item.priority),
      type: mapIssueType(item.issuetype),
      assigneeId: addPerson(item.assignee, "Assignee"),
      reporterId: addPerson(item.reporter, "Reporter"),
      created: datePart(item.created),
      updated: datePart(item.updated),
      labels: item.labels,
      description: item.descriptionText,
      dependencyId: blocked ? (item.blockedBy.length ? `dep-${item.id}-0` : `dep-${item.id}`) : undefined,
      linkedDocIds: [...pages.map((page) => addPage(page, [`p-${item.projectId}`])), ...remoteDocs],
      url: item.url,
    };
  });

  const issueByKey = new Map<string, LiveIssue>(issueRecords.map((item) => [item.key, item]));
  const blockedItems = payload.issues.filter((item) => item.blockedBy.length > 0 || item.blockedByStatus);

  // ---- dependencies (one per recorded blocker, or one "cause not recorded" entry) ----
  const dependencies: Dependency[] = [];
  blockedItems.forEach((item) => {
    if (item.blockedBy.length === 0) {
      dependencies.push({
        id: `dep-${item.id}`,
        name: "Blocking cause not recorded",
        description: `“${item.key}” is in the “${item.status}” status but has no “is blocked by” issue link, so the cause cannot be traced from Jira.`,
        sourceIssueId: `i-${item.id}`,
        provider: "Jira status",
        ownerId: item.assignee?.accountId ? `u-${item.assignee.accountId}` : "",
        status: "Pending",
        dueDate: "",
        external: false,
      });
      return;
    }
    item.blockedBy.forEach((blocker, index) => {
      const detail = issueByKey.get(blocker.key);
      const resolved = detail ? mapStatus(detail.status, detail.statusCategory) === "Done" : false;
      const stale = detail ? (daysSince(detail.updated, now) ?? 0) > 14 : true;
      dependencies.push({
        id: `dep-${item.id}-${index}`,
        name: detail?.summary ? `${blocker.key}: ${detail.summary}` : `Blocked by ${blocker.key}`,
        description: `“${item.key}” ${blocker.description} ${blocker.key}${
          detail ? ` — ${detail.summary}.` : ". The blocking issue was not retrieved, so its owner and status are unknown."
        }`,
        sourceIssueId: `i-${item.id}`,
        provider: detail ? `${detail.projectKey} · Jira issue link` : "Jira issue link",
        ownerId: detail?.assignee?.accountId ? `u-${detail.assignee.accountId}` : "",
        status: resolved ? "Resolved" : stale ? "At risk" : "Pending",
        dueDate: "",
        external: detail ? detail.projectId !== item.projectId : true,
      });
    });
  });

  // ---- projects ----
  const issuesByProject = new Map<string, Issue[]>();
  issues.forEach((issue) => issuesByProject.set(issue.projectId, [...(issuesByProject.get(issue.projectId) ?? []), issue]));
  const projects: Project[] = payload.projects.map((project) => {
    const projectIssues = issuesByProject.get(`p-${project.id}`) ?? [];
    const blocked = projectIssues.filter((issue) => issue.status === "Blocked").length;
    const open = projectIssues.filter((issue) => issue.status !== "Done").length;
    const highOpen = projectIssues.filter((issue) => issue.status !== "Done" && issue.priority !== "Low" && issue.priority !== "Medium").length;
    const unresolved = dependencies.filter(
      (dependency) => dependency.status !== "Resolved" && projectIssues.some((issue) => issue.id === dependency.sourceIssueId),
    ).length;
    const lastUpdated = projectIssues.map((issue) => issue.updated).filter(Boolean).sort().pop();
    return {
      id: `p-${project.id}`,
      key: project.key,
      name: project.name,
      description: project.description || "No project description in Jira.",
      status: "Active",
      health: projectHealth({ total: projectIssues.length, blocked, unresolved, highOpen }),
      progress: projectIssues.length ? Math.round(((projectIssues.length - open) / projectIssues.length) * 100) : 0,
      teamId: "",
      ownerId: project.lead?.accountId ? `u-${project.lead.accountId}` : "",
      targetDate: "not set",
      startDate: "",
      lastUpdated: lastUpdated ? ago(lastUpdated, now) : "no recent issue activity",
      goals: [],
      tags: ["Jira project", `${projectIssues.length} analysed issues`],
      milestones: [],
      siteUrl: project.url,
    };
  });

  // ---- risks derived from blocked work ----
  const risks: Risk[] = blockedItems
    .map((item): Risk => {
      const causeRecorded = item.blockedBy.length > 0;
      const inputs = liveRiskInputs({ priority: item.priority, updated: item.updated, causeRecorded, now });
      const pages = (payload.pagesByIssue[item.id] ?? []).length + item.linkedPages.length;
      const days = daysSince(item.updated, now);
      return {
        id: `risk-${item.id}`,
        title: `${item.key} is blocked: ${item.summary}`,
        category: causeRecorded ? "Dependency" : "Ownership",
        severity: severityFromScore(inputs.likelihood * inputs.impact * 4),
        status: "Open",
        likelihood: inputs.likelihood,
        impact: inputs.impact,
        projectIds: [`p-${item.projectId}`],
        issueIds: [`i-${item.id}`],
        ownerId: item.assignee?.accountId ? `u-${item.assignee.accountId}` : "",
        explanation: causeRecorded
          ? `“${item.key}” is blocked by ${item.blockedBy.map((blocker) => blocker.key).join(", ")} through a Jira issue link and was last updated ${ago(item.updated ?? "", now)}.`
          : `“${item.key}” is in the “${item.status}” status but no blocking issue link is recorded, so the cause cannot be traced from Jira.`,
        evidence: [
          `${item.key} · ${item.priority ?? "No"} priority · ${item.assignee?.displayName ?? "Unassigned"} · Jira status: ${item.status}`,
          causeRecorded
            ? `Blocking link: ${item.blockedBy.map((blocker) => `${blocker.key} (${blocker.description})`).join("; ")}.`
            : "No “is blocked by” issue link is recorded on this issue.",
          pages > 0
            ? `${pages} connected Confluence page${pages === 1 ? "" : "s"} found.`
            : "No Confluence page mentioning this issue was found in the retrieved results.",
        ],
        consequence: `Work on “${item.summary}” cannot be confirmed as unblocked until ${
          causeRecorded ? "the blocking issue is resolved" : "the blocking cause is identified and recorded"
        }.`,
        mitigation: causeRecorded
          ? `Ask the owner of ${item.blockedBy[0].key} for a resolution date, then re-check ${item.key}.`
          : `Ask ${item.assignee?.displayName ?? "the assignee"} what ${item.key} is waiting on and record it as a “blocks” issue link.`,
        detectedAt: datePart(item.updated) || datePart(new Date(now).toISOString()),
        sourceIds: [`i-${item.id}`, ...(payload.pagesByIssue[item.id] ?? []).map((page) => `doc-${page.id}`)],
        basis: inputs.basis,
        ...(days === null ? {} : {}),
      };
    })
    .sort((a, b) => b.likelihood * b.impact - a.likelihood * a.impact);

  // ---- goals from Teamwork Graph, when the query returned any ----
  const goals: Workspace["goals"] = (payload.graph?.nodes ?? [])
    .filter((node) => /goal/i.test(node.type))
    .map((node) => {
      const linkedIssue = (payload.graph?.edges ?? []).find((edge) => edge.source === node.id || edge.target === node.id);
      const issue = linkedIssue ? issueByAri(linkedIssue, payload.issues) : undefined;
      return {
        id: `goal-${node.id}`,
        title: node.label,
        projectId: issue ? `p-${issue.projectId}` : projects[0]?.id ?? "",
        ownerId: "",
        progress: 0,
        quarter: "Teamwork Graph",
        status: "On track" as const,
      };
    });

  // ---- activity ----
  const activity: ActivityItem[] = [
    ...payload.issues
      .filter((issue) => issue.updated)
      .sort((a, b) => (b.updated ?? "").localeCompare(a.updated ?? ""))
      .slice(0, 6)
      .map(
        (issue): ActivityItem => ({
          id: `act-${issue.id}`,
          actorId: issue.assignee?.accountId ? `u-${issue.assignee.accountId}` : issue.reporter?.accountId ? `u-${issue.reporter.accountId}` : "",
          verb: "updated",
          target: `${issue.key} · ${issue.summary}`,
          type: "jira",
          time: ago(issue.updated ?? "", now),
          hoursAgo: Math.round(((daysSince(issue.updated, now) ?? 0) * 24)),
          projectId: `p-${issue.projectId}`,
        }),
      ),
    ...payload.recentPages.slice(0, 3).map(
      (page): ActivityItem => ({
        id: `act-doc-${page.id}`,
        actorId: page.author?.accountId ? `u-${page.author.accountId}` : "",
        verb: "edited",
        target: page.title,
        type: "confluence",
        time: ago(page.updatedAt ?? "", now),
        hoursAgo: Math.round((daysSince(page.updatedAt, now) ?? 0) * 24),
      }),
    ),
  ].sort((a, b) => a.hoursAgo - b.hoursAgo);

  let hostname = "";
  try {
    hostname = payload.siteUrl ? new URL(payload.siteUrl).hostname : "";
  } catch {
    hostname = "";
  }
  const siteLabel = hostname.replace(/\.atlassian\.net$/i, "");
  const workspaceName = siteLabel
    ? siteLabel
        .split(/[-_.\s]+/)
        .filter(Boolean)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(" ")
    : "Live workspace";

  return {
    id: payload.simulated ? "live-simulated" : `live:${hostname || "site"}`,
    name: workspaceName,
    site: hostname || "Atlassian Cloud",
    plan: payload.simulated ? "Simulation" : "Live",
    currentUserId,
    demo: false,
    sampleNote: payload.simulated
      ? "Simulated live data: sample API responses, not retrieved from a site."
      : "Live data retrieved from this site as the signed-in user.",
    projects,
    issues,
    people: [...people.values()],
    teams: [],
    docs,
    decisions: [],
    goals,
    dependencies,
    risks,
    activity,
  };
}

function issueByAri(edge: { source: string; target: string }, issues: LiveIssue[]): LiveIssue | undefined {
  const idOf = (value: string): string => {
    const match = /(?:issue\/|^)(\d+)$/.exec(value);
    return match ? match[1] : value.replace(/^i-/, "");
  };
  return issues.find((issue) => issue.id === idOf(edge.source) || issue.id === idOf(edge.target));
}

/** Counts used by the Overview metrics, shared with tests. */
export function liveIssueIsBlocked(item: Pick<LiveIssue, "blockedBy" | "blockedByStatus">): boolean {
  return item.blockedBy.length > 0 || item.blockedByStatus;
}
