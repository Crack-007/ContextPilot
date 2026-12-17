/**
 * Browser-preview persistence adapter with a genuine Forge boundary.
 *
 * In a deployed Forge Custom UI app the same operations are routed through the
 * bridge resolver (`savePreference` / `loadPreferences`), where the backend uses
 * Forge storage. Outside Atlassian we deliberately fall back to localStorage so
 * the demo remains honest, local and isolated from any live workspace data.
 */

import { hasRealForgeBridge } from "@/lib/forgeGuard";

const PREFIX = "contextpilot:v1:";

/** True only inside a genuine Forge Custom UI host (the real bridge was injected). */
export function isForgeShell(): boolean {
  return hasRealForgeBridge();
}

export const localStore = {
  read<T>(key: string, fallback: T): T {
    try {
      const raw = window.localStorage.getItem(PREFIX + key);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  },
  write<T>(key: string, value: T): void {
    try {
      window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
      // Storage can be unavailable in private contexts. The app still works in memory.
    }
  },
  remove(key: string): void {
    try {
      window.localStorage.removeItem(PREFIX + key);
    } catch {
      // no-op
    }
  },
};

export async function loadForgeContext(): Promise<{ forge: boolean; accountId?: string; reason?: string }> {
  if (!isForgeShell()) {
    return { forge: false, reason: "Forge bridge unavailable — running in browser preview" };
  }
  try {
    const bridge = await import("@forge/bridge");
    const context = await bridge.view.getContext();
    return { forge: true, accountId: context?.accountId, reason: "Forge bridge connected" };
  } catch (error) {
    return {
      forge: false,
      reason: error instanceof Error ? error.message : "Forge bridge did not respond",
    };
  }
}

export async function persistPreference(key: string, value: unknown): Promise<"forge" | "local"> {
  localStore.write(`prefs:${key}`, value);
  if (!isForgeShell()) return "local";
  try {
    const bridge = await import("@forge/bridge");
    await bridge.invoke("savePreference", { key, value });
    return "forge";
  } catch {
    return "local";
  }
}

export function readPreference<T>(key: string, fallback: T): T {
  return localStore.read<T>(`prefs:${key}`, fallback);
}

export interface DiagnosticCheck {
  id: string;
  label: string;
  status: "pass" | "warn" | "fail";
  detail: string;
}

export async function runLocalDiagnostics(): Promise<DiagnosticCheck[]> {
  const checks: DiagnosticCheck[] = [];
  const bridge = await loadForgeContext();
  checks.push({
    id: "bridge",
    label: "Forge bridge",
    status: bridge.forge ? "pass" : "warn",
    detail: bridge.forge ? "Custom UI bridge detected." : bridge.reason ?? "No parent Forge frame detected.",
  });
  let storageOk = false;
  try {
    window.localStorage.setItem(`${PREFIX}diagnostic`, "ok");
    storageOk = window.localStorage.getItem(`${PREFIX}diagnostic`) === "ok";
    window.localStorage.removeItem(`${PREFIX}diagnostic`);
  } catch {
    storageOk = false;
  }
  checks.push({
    id: "storage",
    label: "Preference storage",
    status: storageOk ? "pass" : "warn",
    detail: storageOk
      ? "Local preference store reachable. Deployed builds route preferences to Forge storage."
      : "Browser storage is unavailable; preferences will reset on reload.",
  });
  checks.push({
    id: "network",
    label: "Browser network",
    status: navigator.onLine ? "pass" : "fail",
    detail: navigator.onLine ? "Network reports online. No Atlassian requests are made in demo mode." : "Offline — live integrations cannot be reached.",
  });
  checks.push({
    id: "manifest",
    label: "Atlassian scopes",
    status: "warn",
    detail: "Scopes are declared in manifest.yml but require a Forge install and administrator approval.",
  });
  checks.push({
    id: "twg",
    label: "Teamwork Graph",
    status: "warn",
    detail: "Not configured. Add graph scopes and allow-list the app before live retrieval.",
  });
  return checks;
}
