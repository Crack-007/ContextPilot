import { buildLiveInvestigation } from "./intelligence";
import { IntegrationError, publicError } from "./lib/errors";
import {
  validateConfirmation,
  validateConfirmationSummary,
  validateGraphRelationship,
  validateIssueKey,
  validateProjectKey,
  clampPageSize,
} from "./lib/validation";
import { addIssueComment, fetchIssue, fetchProjectIssues } from "./services/jira";
import { searchRelevantPages } from "./services/confluence";
import { fetchEntityRelationships } from "./services/teamworkGraph";

interface ActionRequest {
  payload?: Record<string, unknown>;
  context?: { accountId?: string; siteUrl?: string; [key: string]: unknown };
}

function actor(request: ActionRequest): string {
  const accountId = request.context?.accountId;
  if (!accountId) {
    throw new IntegrationError({
      integration: "forge-storage",
      code: "UNAUTHORIZED",
      message: "No invoking Atlassian user was found for this action.",
    });
  }
  return accountId;
}

/**
 * GET action: investigate a project using current-user Jira and Confluence access.
 * Graph relationships are intentionally not fabricated when graph retrieval was
 * not part of this action.
 */
export async function investigateProject(request: ActionRequest) {
  try {
    const accountId = actor(request);
    const projectKey = validateProjectKey(request.payload?.projectKey);
    const warnings: string[] = [];
    let issues: Awaited<ReturnType<typeof fetchProjectIssues>> = [];
    let pages: Awaited<ReturnType<typeof searchRelevantPages>> = [];
    try {
      issues = await fetchProjectIssues(projectKey, request.context?.siteUrl);
    } catch (error) {
      warnings.push(error instanceof Error ? error.message : "Jira retrieval failed.");
    }
    try {
      pages = await searchRelevantPages(projectKey, request.context?.siteUrl);
    } catch (error) {
      warnings.push(error instanceof Error ? error.message : "Confluence retrieval failed.");
    }
    if (issues.length === 0 && pages.length === 0) {
      return {
        success: false,
        error: {
          code: "NO_CONTEXT",
          message:
            "No authorized Jira or Confluence context was retrieved. No investigation report was generated and no root cause is asserted.",
        },
        warnings,
      };
    }
    const data = buildLiveInvestigation({
      projectKey,
      requestedBy: accountId,
      issues,
      pages,
      graphRequested: false,
      warnings,
    });
    return {
      success: true,
      data,
      warnings,
      note:
        "Teamwork Graph relationships were not traversed in this action. Use lookup-graph-relationship for permission-scoped relationship retrieval.",
    };
  } catch (error) {
    return publicError(error);
  }
}

/** GET action: resolve one Jira issue plus relevant Confluence context. */
export async function getIssueContext(request: ActionRequest) {
  try {
    actor(request);
    const issueKey = validateIssueKey(request.payload?.issueKey);
    const issue = await fetchIssue(issueKey, request.context?.siteUrl);
    let pages: Awaited<ReturnType<typeof searchRelevantPages>> = [];
    let warning: string | null = null;
    try {
      pages = await searchRelevantPages(issueKey, request.context?.siteUrl);
    } catch (error) {
      warning = error instanceof Error ? error.message : "Confluence retrieval failed.";
    }
    return {
      success: true,
      issue,
      pages,
      warning,
      note: warning
        ? "Jira context was retrieved; Confluence context is unavailable. The result is partial and must not be read as proof that no page exists."
        : "All context was retrieved as the invoking user.",
    };
  } catch (error) {
    return publicError(error);
  }
}

/** GET action: relationship lookup via allow-listed Teamwork Graph persisted queries. */
export async function lookupGraphRelationship(request: ActionRequest) {
  try {
    actor(request);
    const entityUrl = typeof request.payload?.entityUrl === "string" ? request.payload.entityUrl : "";
    const relationship = validateGraphRelationship(request.payload?.relationship);
    const first = clampPageSize(request.payload?.first);
    const data = await fetchEntityRelationships({ entityUrl, relationship, first });
    return {
      success: true,
      data,
      note: "Results are filtered by the invoking user's Atlassian permissions. Pagination is bounded.",
    };
  } catch (error) {
    return publicError(error);
  }
}

/**
 * UPDATE action: Jira comment update with an explicit confirmation gate.
 * Never reports success unless Jira returns a successful status.
 */
export async function proposeJiraUpdate(request: ActionRequest) {
  try {
    actor(request);
    const issueKey = validateIssueKey(request.payload?.issueKey);
    if (request.payload?.confirmed !== true) {
      return {
        success: false,
        requiresConfirmation: true,
        proposedChange: {
          action: "Add comment to Jira issue",
          issueKey,
          comment: typeof request.payload?.comment === "string" ? request.payload.comment.slice(0, 5000) : "",
        },
        message:
          "The write was not performed. Ask the user to confirm the exact target and comment, then call this action again with confirmed=true and a confirmation summary.",
      };
    }
    validateConfirmation(request.payload?.confirmed);
    const confirmationSummary = validateConfirmationSummary(request.payload?.confirmationSummary);
    const fields = request.payload?.fields;
    if (fields && typeof fields === "object" && Object.keys(fields).length > 0) {
      return {
        success: false,
        error: {
          code: "UNSUPPORTED_UPDATE",
          message:
            "Arbitrary Jira field updates are not enabled. Only issue comments are supported until an explicit allow-list is configured.",
        },
      };
    }
    const comment = request.payload?.comment;
    if (typeof comment !== "string" || !comment.trim()) {
      return {
        success: false,
        error: { code: "INVALID_INPUT", message: "A comment is required for this update." },
      };
    }
    const result = await addIssueComment(issueKey, comment);
    if (!result.success) {
      return {
        success: false,
        operation: "jira.issue.comment",
        issueKey,
        httpStatus: result.status,
        confirmedSummary: confirmationSummary,
        error: { code: "UPSTREAM_REJECTED", message: result.error ?? "Jira rejected the update." },
        message: "The update did not succeed. No change should be reported to the user.",
      };
    }
    return {
      success: true,
      operation: "jira.issue.comment",
      issueKey,
      httpStatus: result.status,
      commentId: result.commentId ?? null,
      confirmedSummary: confirmationSummary,
      completedAt: new Date().toISOString(),
      message: "Jira accepted the comment. The result includes the real API status.",
    };
  } catch (error) {
    return publicError(error);
  }
}
