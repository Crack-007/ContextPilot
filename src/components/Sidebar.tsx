import {
  Bot,
  ChevronRight,
  FolderKanban,
  LayoutDashboard,
  MessageSquareText,
  Network,
  Settings,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { BrandLockup } from "@/components/Brand";
import { useApp, type Page } from "@/store/AppStore";
import { riskCounts } from "@/lib/risks";
import { workspaceMetrics } from "@/lib/selectors";
import { cn } from "@/utils/cn";

const groups: { label: string; items: { page: Page; label: string; icon: typeof LayoutDashboard; hint?: string }[] }[] = [
  {
    label: "Workspace",
    items: [
      { page: "overview", label: "Overview", icon: LayoutDashboard },
      { page: "projects", label: "Projects", icon: FolderKanban },
      { page: "graph", label: "Knowledge Graph", icon: Network },
    ],
  },
  {
    label: "Intelligence",
    items: [
      { page: "investigations", label: "Investigations", icon: Sparkles },
      { page: "ask", label: "Ask ContextPilot", icon: MessageSquareText },
      { page: "risks", label: "Risks", icon: ShieldAlert },
    ],
  },
  {
    label: "Platform",
    items: [
      { page: "rovo", label: "Rovo Agent", icon: Bot },
      { page: "settings", label: "Settings", icon: Settings },
    ],
  },
];

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { route, navigate, workspace, mode, live, investigations, setMode } = useApp();
  const metrics = workspaceMetrics(workspace);
  const counts = riskCounts(workspace);
  const activePage = route.page === "project" ? "projects" : route.page;

  const badgeFor = (page: Page) => {
    if (page === "risks") return counts.critical + counts.high;
    if (page === "investigations") return investigations.length;
    if (page === "graph") return metrics.graphRelationships;
    return undefined;
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-[55px] shrink-0 items-center justify-between border-b border-line px-4">
        <BrandLockup />
        <button
          type="button"
          className="rounded-md p-1 text-muted hover:bg-surface-2 hover:text-ink lg:hidden"
          aria-label="Close navigation"
          onClick={onNavigate}
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="px-3 pt-3">
        <button
          type="button"
          onClick={() => navigate("settings")}
          className="group flex w-full items-center gap-2.5 rounded-lg border border-line bg-base-raised/60 px-2.5 py-2 text-left transition-colors hover:border-line-strong hover:bg-surface-2/70"
        >
          <span className="flex size-7 items-center justify-center rounded-md bg-gradient-to-br from-[#26324f] to-[#161f34] text-[11px] font-semibold text-ink-soft ring-1 ring-line-strong">
            N
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[12px] font-medium text-ink">{workspace.name}</span>
            <span className="flex items-center gap-1.5 text-[10px] text-faint">
              <span
                className={cn("size-1.5 rounded-full", mode === "demo" ? "bg-amber" : live.status === "ready" ? "bg-green" : "bg-line-strong")}
                aria-hidden
              />
              {mode === "demo" ? "Demo workspace" : live.status === "ready" ? "Live workspace" : live.status === "error" ? "Live data unavailable" : "Loading live data"}
            </span>
          </span>
          <ChevronRight className="size-3.5 shrink-0 text-faint transition-transform group-hover:translate-x-0.5" />
        </button>
      </div>

      <nav aria-label="Primary" className="mt-4 flex-1 space-y-5 overflow-y-auto px-2.5 pb-4">
        {groups.map((group) => (
          <div key={group.label}>
            <p className="mb-1.5 px-2 text-[9.5px] font-semibold uppercase tracking-[0.14em] text-faint">{group.label}</p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const active = activePage === item.page;
                const badge = badgeFor(item.page);
                return (
                  <li key={item.page}>
                    <button
                      type="button"
                      aria-current={active ? "page" : undefined}
                      onClick={() => {
                        navigate(item.page);
                        onNavigate?.();
                      }}
                      className={cn(
                        "group relative flex w-full items-center gap-2.5 rounded-md px-2 py-[7px] text-[12px] transition-colors",
                        active
                          ? "bg-gradient-to-r from-[#1b2440] to-[#141d31] font-medium text-ink shadow-[inset_0_1px_0_rgba(255,255,255,.03)]"
                          : "font-normal text-muted hover:bg-surface-2/65 hover:text-ink-soft",
                      )}
                    >
                      {active && (
                        <span className="absolute left-0 top-1/2 h-3.5 w-[2px] -translate-y-1/2 rounded-r bg-violet" aria-hidden />
                      )}
                      <item.icon
                        className={cn("size-[15px] shrink-0", active ? "text-violet-bright" : "text-faint group-hover:text-muted")}
                        strokeWidth={1.85}
                      />
                      <span className="flex-1 truncate text-left">{item.label}</span>
                      {badge !== undefined && badge > 0 && (
                        <span
                          className={cn(
                            "mono rounded px-1 py-[1px] text-[9.5px] leading-4",
                            item.page === "risks"
                              ? "bg-rose/10 text-rose"
                              : active
                                ? "bg-surface-3 text-ink-soft"
                                : "bg-surface-2 text-faint",
                          )}
                        >
                          {badge}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="mx-2.5 mb-3 rounded-lg border border-line bg-base-raised/70 p-3">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.1em] text-faint">
            <span className="size-1.5 rounded-full bg-amber pulse-dot" />
            Data mode
          </span>
          <span className="rounded border border-amber/25 bg-amber/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.08em] text-amber">
            {mode === "demo" ? "Sample" : "Live"}
          </span>
        </div>
        <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
          {mode === "demo"
            ? "Fictional project data, isolated from any Atlassian workspace."
            : live.status === "ready" ? "Projects, issues and knowledge retrieved from this site as you." : live.status === "error" ? "Live data could not be loaded. Sample data is never substituted." : "Loading projects, issues and knowledge from this site."}
        </p>
        <div className="mt-2 flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate("settings")}
            className="text-[10.5px] font-medium text-violet hover:text-violet-bright"
          >
            Integration health
          </button>
          <button
            type="button"
            onClick={() => setMode(mode === "demo" ? "live" : "demo")}
            className="text-[10.5px] text-faint hover:text-ink-soft"
          >
            Switch to {mode === "demo" ? "live" : "demo"}
          </button>
        </div>
      </div>

      <div className="border-t border-line px-4 py-2.5 text-[9.5px] text-faint">
        <span className="mono">v0.9.0 · Forge Custom UI</span>
      </div>
    </div>
  );
}

export function Sidebar() {
  const { mobileNavOpen, setMobileNavOpen } = useApp();
  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[232px] shrink-0 border-r border-line bg-[#090f1b]/95 backdrop-blur-xl lg:block">
        <SidebarContent />
      </aside>
      {mobileNavOpen && (
        <div className="fixed inset-0 z-[90] lg:hidden">
          <button
            type="button"
            aria-label="Close navigation overlay"
            className="absolute inset-0 bg-[#03060d]/70 backdrop-blur-[2px]"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 w-[264px] border-r border-line-strong bg-[#0a111e] shadow-2xl">
            <SidebarContent onNavigate={() => setMobileNavOpen(false)} />
          </div>
        </div>
      )}
    </>
  );
}
