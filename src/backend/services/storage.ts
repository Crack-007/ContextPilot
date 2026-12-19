import { kvs } from "@forge/kvs";
import type { Investigation } from "../../types";

/**
 * Forge storage is only used for app-specific preferences and derived data.
 * Storage keys are namespaced per Atlassian user so one user's derived context
 * cannot be read by another user through the app.
 */

export interface StoredPreferences {
  showEdgeLabels: boolean;
  graphDepth: number;
  riskDefaultSort: "score" | "recent" | "project";
}

const DEFAULT_PREFERENCES: StoredPreferences = {
  showEdgeLabels: true,
  graphDepth: 2,
  riskDefaultSort: "score",
};

function preferenceKey(accountId: string): string {
  return `contextpilot:${accountId}:preferences`;
}

function investigationKey(accountId: string, reportId: string): string {
  return `contextpilot:${accountId}:investigation:${reportId}`;
}

export async function getPreferences(accountId: string): Promise<StoredPreferences> {
  const stored = await kvs.get<Partial<StoredPreferences>>(preferenceKey(accountId));
  return { ...DEFAULT_PREFERENCES, ...(stored ?? {}) };
}

export async function savePreference(
  accountId: string,
  key: keyof StoredPreferences,
  value: StoredPreferences[keyof StoredPreferences],
): Promise<StoredPreferences> {
  const current = await getPreferences(accountId);
  const next = { ...current, [key]: value };
  await kvs.set(preferenceKey(accountId), next);
  return next;
}

export async function saveInvestigation(accountId: string, report: Investigation): Promise<{ persisted: boolean; key: string }> {
  const key = investigationKey(accountId, report.id);
  await kvs.set(key, {
    ...report,
    persistedAt: new Date().toISOString(),
    ownerAccountId: accountId,
  });
  return { persisted: true, key };
}

export async function getInvestigation(accountId: string, reportId: string): Promise<Investigation | undefined> {
  return kvs.get<Investigation>(investigationKey(accountId, reportId));
}

export async function deleteInvestigation(accountId: string, reportId: string): Promise<void> {
  await kvs.delete(investigationKey(accountId, reportId));
}

export async function probeStorage(accountId: string): Promise<{ ok: boolean; detail: string }> {
  try {
    const key = `contextpilot:${accountId}:diagnostic`;
    await kvs.set(key, { at: new Date().toISOString() });
    const result = await kvs.get<{ at?: string }>(key);
    await kvs.delete(key);
    if (!result?.at) console.error("[probeStorage] write succeeded but read did not return the written value.");
    return result?.at ? { ok: true, detail: "Forge storage read/write succeeded." } : { ok: false, detail: "Forge storage read did not return the written value." };
  } catch (error) {
    console.error("[probeStorage] threw:", error instanceof Error ? `${error.name}: ${error.message}` : error);
    return { ok: false, detail: error instanceof Error ? error.message : "Forge storage is unavailable." };
  }
}

/* ---------- index helpers for listing stored investigations ---------- */

function investigationIndexKey(accountId: string): string {
  return `contextpilot:${accountId}:investigations:index`;
}

const MAX_STORED_INVESTIGATIONS = 25;

/** Persists a report and keeps a bounded, most-recent-first index for the account. */
export async function saveInvestigationIndexed(accountId: string, report: Investigation): Promise<{ persisted: boolean; key: string }> {
  const result = await saveInvestigation(accountId, report);
  const index = (await kvs.get<string[]>(investigationIndexKey(accountId))) ?? [];
  const next = [report.id, ...index.filter((id) => id !== report.id)].slice(0, MAX_STORED_INVESTIGATIONS);
  await kvs.set(investigationIndexKey(accountId), next);
  return result;
}

export async function listInvestigations(accountId: string): Promise<Investigation[]> {
  const ids = (await kvs.get<string[]>(investigationIndexKey(accountId))) ?? [];
  if (!ids.length) return [];
  const reports = await Promise.all(ids.map((id) => kvs.get<Investigation>(investigationKey(accountId, id))));
  return reports.filter((report): report is Investigation => Boolean(report));
}
