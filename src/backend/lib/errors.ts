export type IntegrationCode =
  | "NOT_CONFIGURED"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "RATE_LIMITED"
  | "UPSTREAM_ERROR"
  | "PARTIAL_RESULT"
  | "INVALID_INPUT"
  | "CONFIRMATION_REQUIRED";

export class IntegrationError extends Error {
  readonly code: IntegrationCode;
  readonly status?: number;
  readonly integration: "jira" | "confluence" | "teamwork-graph" | "forge-storage";
  readonly retryable: boolean;
  readonly details?: string;

  constructor(options: {
    code: IntegrationCode;
    message: string;
    integration: IntegrationError["integration"];
    status?: number;
    retryable?: boolean;
    details?: string;
  }) {
    super(options.message);
    this.name = "IntegrationError";
    this.code = options.code;
    this.integration = options.integration;
    this.status = options.status;
    this.retryable = options.retryable ?? false;
    this.details = options.details;
  }
}

export function errorFromStatus(
  integration: IntegrationError["integration"],
  status: number,
  resource: string,
): IntegrationError {
  if (status === 401) {
    return new IntegrationError({
      integration,
      status,
      code: "UNAUTHORIZED",
      message: `Authorization is required to read ${resource}.`,
      retryable: false,
    });
  }
  if (status === 403) {
    return new IntegrationError({
      integration,
      status,
      code: "FORBIDDEN",
      message: `The current user does not have permission to access ${resource}.`,
      retryable: false,
    });
  }
  if (status === 404) {
    return new IntegrationError({
      integration,
      status,
      code: "NOT_FOUND",
      message: `${resource} was not found or is not visible to the current user.`,
      retryable: false,
    });
  }
  if (status === 429) {
    return new IntegrationError({
      integration,
      status,
      code: "RATE_LIMITED",
      message: `The ${integration} API rate limit was reached.`,
      retryable: true,
    });
  }
  return new IntegrationError({
    integration,
    status,
    code: "UPSTREAM_ERROR",
    message: `${integration} returned HTTP ${status} while reading ${resource}.`,
    retryable: status >= 500,
  });
}

/**
 * Forge throws an error named NEEDS_AUTHENTICATION_ERR from asUser() calls
 * when the invoking user hasn't granted that specific product's consent yet.
 * The platform is meant to intercept this error and show its own native
 * "Allow access" prompt in place of the app — but only if it propagates
 * uncaught all the way out of the resolver. Catching it like any other
 * integration failure (as every try/catch around an asUser() call in this
 * codebase otherwise should) traps the user behind a permanent error message
 * with no way to ever grant access.
 */
export function isNeedsAuthenticationError(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && (error as { name?: unknown }).name === "NEEDS_AUTHENTICATION_ERR");
}

export function publicError(error: unknown) {
  if (error instanceof IntegrationError) {
    return {
      ok: false,
      error: {
        code: error.code,
        message: error.message,
        integration: error.integration,
        status: error.status ?? null,
        retryable: error.retryable,
        details: error.details ?? null,
      },
    };
  }
  return {
    ok: false,
    error: {
      code: "UPSTREAM_ERROR",
      message: "Context retrieval failed. No data was fabricated.",
      integration: "forge-storage",
      status: null,
      retryable: false,
      details: error instanceof Error ? error.message : null,
    },
  };
}
