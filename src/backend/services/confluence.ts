import api, { route } from "@forge/api";
import { errorFromStatus, isNeedsAuthenticationError } from "../lib/errors";
import { normalizeConfluencePage, type NormalizedPage } from "../lib/normalizers";
import { sanitizeSearchTerm, validatePageId } from "../lib/validation";

const JSON_HEADERS = { Accept: "application/json", "Content-Type": "application/json" };

/**
 * Permission-scoped CQL search. CQL is built server-side; quoted terms are
 * escaped. Results are what the signed-in user may already see.
 */
export async function searchPages(
  cql: string,
  options: { limit?: number; expand?: string; siteUrl?: string } = {},
): Promise<NormalizedPage[]> {
  const limit = Math.min(25, Math.max(1, options.limit ?? 10));
  const expand = options.expand ?? "version,space";
  let response = await api.asUser().requestConfluence(route`/wiki/rest/api/content/search`, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ cql, limit, expand }),
  });
  if (!response.ok && response.status !== 401 && response.status !== 403) {
    // Older Confluence accepts only GET; Forge's route encodes parameter values.
    response = await api.asUser().requestConfluence(
      route`/wiki/rest/api/content/search?cql=${cql}&limit=${limit}&expand=${expand}`,
    );
  }
  if (!response.ok) throw errorFromStatus("confluence", response.status, "Confluence search");
  const data = (await response.json()) as { results?: unknown[] };
  return (data.results ?? []).map((page) => normalizeConfluencePage(page, options.siteUrl));
}

/** Pages whose text matches a term, newest first. */
export async function searchRelevantPages(queryInput: string, siteUrl?: string): Promise<NormalizedPage[]> {
  const query = sanitizeSearchTerm(queryInput, 160);
  if (query.length < 2) return [];
  const escaped = query.replace(/["\\]/g, "\\$&");
  return searchPages(`type = page AND text ~ "${escaped}" ORDER BY lastmodified DESC`, {
    limit: 12,
    expand: "version,space,body.storage",
    siteUrl,
  });
}

export async function fetchConfluencePage(pageIdInput: string, siteUrl?: string): Promise<NormalizedPage> {
  const pageId = validatePageId(pageIdInput);
  const response = await api.asUser().requestConfluence(route`/wiki/api/v2/pages/${pageId}?body-format=storage`);
  if (!response.ok) throw errorFromStatus("confluence", response.status, `Confluence page ${pageId}`);
  return normalizeConfluencePage(await response.json(), siteUrl);
}

export async function probeConfluence(): Promise<{ ok: boolean; detail: string }> {
  try {
    const response = await api.asUser().requestConfluence(route`/wiki/rest/api/user/current`);
    if (!response.ok) {
      console.error(`[probeConfluence] Confluence returned HTTP ${response.status}.`);
      return { ok: false, detail: `Confluence returned HTTP ${response.status}.` };
    }
    return { ok: true, detail: "Current-user Confluence access is available." };
  } catch (error) {
    // Let Forge's own "Allow access" prompt handle a missing per-product
    // consent instead of reporting it as a permanent, unrecoverable failure.
    if (isNeedsAuthenticationError(error)) throw error;
    // Logged because this detail string is the only diagnostic signal shown
    // in Settings > Setup & diagnostics; without this, forge logs shows
    // nothing at all for a failed probe, since the error never escapes here.
    console.error("[probeConfluence] threw:", error instanceof Error ? `${error.name}: ${error.message}` : error);
    return { ok: false, detail: error instanceof Error ? error.message : "Confluence probe failed." };
  }
}
