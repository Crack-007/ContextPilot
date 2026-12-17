/**
 * Forge Custom UI bridge guard.
 *
 * `@forge/bridge` throws "Unable to establish a connection with the Custom UI
 * bridge" from deep inside its module initialisation whenever it is evaluated
 * outside an Atlassian product. Because the production build inlines that
 * package, this guard runs before anything else and installs a well-behaved
 * fallback when — and only when — Atlassian has not injected the real bridge.
 *
 * In a genuine Forge iframe the host defines `window.__bridge` before app code
 * runs, so this module does nothing there and every call still reaches Atlassian.
 */

type CallBridge = (type: string, payload?: unknown, options?: unknown) => Promise<unknown>;

interface BridgeHost {
  callBridge?: CallBridge;
}

const host = globalThis as typeof globalThis & {
  __bridge?: BridgeHost;
  __contextPilotRealBridge?: boolean;
};

function install(): void {
  if (host.__contextPilotRealBridge !== undefined) return;
  const real = typeof host.__bridge?.callBridge === "function";
  host.__contextPilotRealBridge = real;
  if (real) return;

  const fallback: CallBridge = (type) =>
    Promise.reject(
      new Error(
        `ContextPilot is running outside Atlassian Forge, so the "${type}" bridge call is unavailable in this preview.`,
      ),
    );
  host.__bridge = { callBridge: fallback };
}

install();

/** True only when Atlassian injected the Custom UI bridge before this app started. */
export function hasRealForgeBridge(): boolean {
  return host.__contextPilotRealBridge === true;
}
