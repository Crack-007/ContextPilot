import { useEffect, useRef, useState } from "react";
import {
  Bell,
  Check,
  ChevronDown,
  CircleHelp,
  Command,
  Compass,
  Keyboard,
  Type,
  LifeBuoy,
  Menu,
  Plug,
  Search,
  Settings,
  ShieldCheck,
  UserRound,
  WifiOff,
} from "lucide-react";
import { useApp, type Page } from "@/store/AppStore";
import { useUi } from "@/store/UiStore";
import { Avatar, Badge, IconButton, Segmented } from "@/components/ui";
import { BrandLockup } from "@/components/Brand";
import { cn } from "@/utils/cn";

function useDismiss(open: boolean, close: () => void, ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close, ref]);
}

function goHref(href: string, navigate: (page: Page, id?: string) => void) {
  const raw = href.replace(/^#\//, "");
  const [page, id] = raw.split("/");
  if (page === "projects") navigate("project", id);
  else navigate(page as Page, id);
}

function ShortcutsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  const shortcuts = [
    { keys: ["⌘", "K"], label: "Search the workspace" },
    { keys: ["G", "O"], label: "Go to Overview" },
    { keys: ["G", "P"], label: "Go to Projects" },
    { keys: ["G", "K"], label: "Go to Knowledge Graph" },
    { keys: ["G", "R"], label: "Go to Risks" },
    { keys: ["Esc"], label: "Close dialogs and popovers" },
  ];
  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-[#03060d]/70 p-4" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-title"
        className="animate-enter w-full max-w-md rounded-xl border border-line-strong bg-[#0d1524] shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 id="shortcuts-title" className="flex items-center gap-2 text-[13px] font-semibold text-ink">
            <Keyboard className="size-4 text-violet" /> Keyboard shortcuts
          </h2>
          <IconButton label="Close shortcuts" onClick={onClose}>
            <span className="text-lg leading-none">×</span>
          </IconButton>
        </div>
        <div className="space-y-1 px-4 py-3">
          {shortcuts.map((item) => (
            <div key={item.label} className="flex items-center justify-between py-1.5">
              <span className="text-[12px] text-muted">{item.label}</span>
              <span className="flex gap-1">
                {item.keys.map((key) => (
                  <kbd
                    key={key}
                    className="min-w-[22px] rounded border border-line-strong bg-surface-2 px-1.5 py-0.5 text-center font-mono text-[10px] text-ink-soft"
                  >
                    {key}
                  </kbd>
                ))}
              </span>
            </div>
          ))}
        </div>
        <div className="border-t border-line px-4 py-2.5 text-[10.5px] text-faint">
          Navigation shortcuts work when focus is not inside a text field.
        </div>
      </div>
    </div>
  );
}

export function TopBar() {
  const {
    workspace,
    mode,
    setMode,
    navigate,
    currentUser,
    notifications,
    markAllNotificationsRead,
    markNotificationRead,
    setSearchOpen,
    setMobileNavOpen,
    live,
  } = useApp();
  const { prefs: uiPrefs, setPref: setUiPref, startTour } = useUi();
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [displayOpen, setDisplayOpen] = useState(false);
  const displayRef = useRef<HTMLDivElement>(null);
  useDismiss(displayOpen, () => setDisplayOpen(false), displayRef);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const notificationsRef = useRef<HTMLDivElement>(null);
  useDismiss(workspaceOpen, () => setWorkspaceOpen(false), workspaceRef);
  useDismiss(profileOpen, () => setProfileOpen(false), profileRef);
  useDismiss(notificationsOpen, () => setNotificationsOpen(false), notificationsRef);
  const unread = notifications.filter((n) => !n.read).length;

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line bg-[#080d18]/92 backdrop-blur-xl">
        <div className="flex h-[55px] items-center gap-2 px-3 sm:px-4 lg:px-6">
          <button
            type="button"
            aria-label="Open navigation"
            className="rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-ink lg:hidden"
            onClick={() => setMobileNavOpen(true)}
          >
            <Menu className="size-[18px]" />
          </button>
          <span className="lg:hidden">
            <BrandLockup compact />
          </span>

          <div className="relative hidden lg:block" ref={workspaceRef}>
            <button
              type="button"
              aria-expanded={workspaceOpen}
              aria-haspopup="menu"
              onClick={() => setWorkspaceOpen((prev) => !prev)}
              className="flex h-8 items-center gap-2 rounded-lg border border-transparent px-2 text-left transition-colors hover:border-line hover:bg-surface-2/60"
            >
              <span className="flex size-5 items-center justify-center rounded bg-gradient-to-br from-[#293656] to-[#172137] text-[9px] font-semibold text-ink-soft ring-1 ring-line-strong">
                N
              </span>
              <span className="text-[12px] font-medium text-ink">{workspace.name}</span>
              {mode === "demo" ? (
                <Badge tone="amber" className="py-0 text-[9px]">
                  Demo
                </Badge>
              ) : (
                <Badge tone={live.status === "ready" ? "green" : "neutral"} className="py-0 text-[9px]">
                  {live.status === "ready" ? "Live" : live.status === "error" ? "Unavailable" : "Loading"}
                </Badge>
              )}
              <ChevronDown className={cn("size-3.5 text-faint transition-transform", workspaceOpen && "rotate-180")} />
            </button>
            {workspaceOpen && (
              <div
                role="menu"
                className="animate-enter absolute left-0 top-[calc(100%+8px)] w-[318px] overflow-hidden rounded-xl border border-line-strong bg-[#0d1524] shadow-[0_24px_60px_-20px_rgba(0,0,0,.8)]"
              >
                <div className="border-b border-line px-3.5 py-3">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-faint">Workspace context</p>
                  <p className="mt-1.5 text-[12.5px] font-medium text-ink">{workspace.site}</p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-muted">
                    <WifiOff className="size-3 text-amber" />
                    {mode === "demo" ? "No Atlassian connection · isolated sample data" : live.status === "ready" ? "Connected as you · data retrieved from this site" : "No Atlassian connection · live retrieval unavailable"}
                  </p>
                </div>
                <div className="p-1.5">
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={mode === "demo"}
                    onClick={() => {
                      setMode("demo");
                      setWorkspaceOpen(false);
                    }}
                    className={cn(
                      "flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-surface-2",
                      mode === "demo" && "bg-surface-2/80",
                    )}
                  >
                    <span className="mt-0.5 flex size-6 items-center justify-center rounded-md border border-amber/25 bg-amber/10 text-amber">
                      <ShieldCheck className="size-3.5" />
                    </span>
                    <span className="flex-1">
                      <span className="flex items-center gap-1.5 text-[12px] font-medium text-ink">
                        Demo workspace {mode === "demo" && <Check className="size-3 text-violet" />}
                      </span>
                      <span className="mt-0.5 block text-[10.5px] leading-relaxed text-muted">
                        Seeded context for Northstar Labs. Fully interactive, visibly labelled.
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={mode === "live"}
                    onClick={() => {
                      setMode("live");
                      setWorkspaceOpen(false);
                    }}
                    className={cn(
                      "mt-0.5 flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-surface-2",
                      mode === "live" && "bg-surface-2/80",
                    )}
                  >
                    <span className="mt-0.5 flex size-6 items-center justify-center rounded-md border border-line bg-surface-2 text-muted">
                      <Plug className="size-3.5" />
                    </span>
                    <span className="flex-1">
                      <span className="flex items-center gap-1.5 text-[12px] font-medium text-ink">
                        Live workspace {mode === "live" && <Check className="size-3 text-violet" />}
                      </span>
                      <span className="mt-0.5 block text-[10.5px] leading-relaxed text-muted">
                        Requires Forge install, graph allow-listing and site authorization.
                      </span>
                    </span>
                  </button>
                </div>
                <div className="border-t border-line p-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      navigate("settings");
                      setWorkspaceOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-[11.5px] font-medium text-violet hover:bg-surface-2"
                  >
                    <Settings className="size-3.5" /> Manage integrations & data
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="group ml-1 flex h-8 min-w-0 flex-1 items-center gap-2 rounded-lg border border-line bg-base-raised/60 px-2.5 text-left transition-colors hover:border-line-strong hover:bg-surface-2/70 sm:ml-2 sm:max-w-[340px] lg:ml-4"
            aria-label="Search workspace"
          >
            <Search className="size-3.5 shrink-0 text-faint" strokeWidth={1.9} />
            <span className="min-w-0 flex-1 truncate text-[11.5px] text-faint">
              <span className="hidden sm:inline">Search projects, issues, docs…</span>
              <span className="sm:hidden">Search workspace</span>
            </span>
            <span className="hidden items-center gap-0.5 rounded border border-line bg-surface-2 px-1 py-0.5 sm:flex">
              <Command className="size-2.5 text-faint" />
              <span className="font-mono text-[9px] text-faint">K</span>
            </span>
          </button>

          <div className="ml-auto flex items-center gap-0.5 sm:gap-1">
            <span className="mr-1 hidden rounded-md border border-amber/20 bg-amber/[0.06] px-2 py-1 text-[9.5px] font-medium uppercase tracking-[0.08em] text-amber xl:inline-flex">
              {mode === "demo" ? "Demo data" : live.status === "ready" ? "Live data" : live.status === "error" ? "Live unavailable" : "Loading"}
            </span>
            <div className="relative hidden sm:block" ref={displayRef}>
              <button
                type="button"
                aria-label="Display and accessibility"
                aria-expanded={displayOpen}
                onClick={() => setDisplayOpen((prev) => !prev)}
                className={cn(
                  "inline-flex size-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink",
                  displayOpen && "bg-surface-2 text-ink",
                )}
              >
                <Type className="size-[16px]" strokeWidth={1.8} />
              </button>
              {displayOpen && (
                <div
                  role="dialog"
                  aria-label="Display and accessibility"
                  className="animate-enter absolute right-0 top-[calc(100%+8px)] w-[280px] space-y-3 rounded-xl border border-line-strong bg-[#0d1524] p-3 shadow-[0_24px_60px_-20px_rgba(0,0,0,.85)]"
                >
                  <div>
                    <p className="text-[11.5px] font-semibold text-ink">Display & accessibility</p>
                    <p className="mt-0.5 text-[10.5px] leading-relaxed text-muted">Applies instantly across the workspace and is remembered on this device.</p>
                  </div>
                  <Segmented
                    label="Text size"
                    value={uiPrefs.textSize}
                    onChange={(value) => setUiPref("textSize", value)}
                    options={[
                      { value: "standard", label: "Standard" },
                      { value: "large", label: "Large" },
                    ]}
                  />
                  <Segmented
                    label="Contrast"
                    value={uiPrefs.highContrast ? "high" : "standard"}
                    onChange={(value) => setUiPref("highContrast", value === "high")}
                    options={[
                      { value: "standard", label: "Standard" },
                      { value: "high", label: "High" },
                    ]}
                  />
                  <Segmented
                    label="Motion"
                    value={uiPrefs.reducedMotion ? "reduced" : "full"}
                    onChange={(value) => setUiPref("reducedMotion", value === "reduced")}
                    options={[
                      { value: "full", label: "Full" },
                      { value: "reduced", label: "Reduced" },
                    ]}
                  />
                  <div className="border-t border-line pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDisplayOpen(false);
                        startTour();
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[11.5px] text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                    >
                      <Compass className="size-3.5 text-violet" aria-hidden /> Replay the guided tour
                    </button>
                  </div>
                </div>
              )}
            </div>
            <IconButton label="Help and keyboard shortcuts" onClick={() => setShortcutsOpen(true)} className="hidden sm:inline-flex">
              <CircleHelp className="size-[16px]" strokeWidth={1.8} />
            </IconButton>

            <div className="relative" ref={notificationsRef}>
              <button
                type="button"
                aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
                aria-expanded={notificationsOpen}
                onClick={() => setNotificationsOpen((prev) => !prev)}
                className={cn(
                  "relative inline-flex size-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink",
                  notificationsOpen && "bg-surface-2 text-ink",
                )}
              >
                <Bell className="size-[16px]" strokeWidth={1.8} />
                {unread > 0 && (
                  <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-rose ring-2 ring-[#080d18]" />
                )}
              </button>
              {notificationsOpen && (
                <div className="animate-enter absolute right-0 top-[calc(100%+8px)] w-[min(360px,calc(100vw-24px))] overflow-hidden rounded-xl border border-line-strong bg-[#0d1524] shadow-[0_24px_60px_-20px_rgba(0,0,0,.85)]">
                  <div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
                    <span className="flex items-center gap-2 text-[12px] font-semibold text-ink">
                      Notifications
                      {unread > 0 && <Badge tone="rose">{unread} new</Badge>}
                    </span>
                    <button
                      type="button"
                      onClick={markAllNotificationsRead}
                      disabled={unread === 0}
                      className="text-[10.5px] text-muted hover:text-ink disabled:opacity-40"
                    >
                      Mark all read
                    </button>
                  </div>
                  <ul className="max-h-[340px] overflow-y-auto p-1.5">
                    {notifications.map((notice) => (
                      <li key={notice.id}>
                        <button
                          type="button"
                          onClick={() => {
                            markNotificationRead(notice.id);
                            goHref(notice.href, navigate);
                            setNotificationsOpen(false);
                          }}
                          className={cn(
                            "flex w-full gap-2.5 rounded-lg px-2.5 py-2.5 text-left transition-colors hover:bg-surface-2",
                            !notice.read && "bg-surface-2/45",
                          )}
                        >
                          <span
                            className={cn(
                              "mt-1.5 size-1.5 shrink-0 rounded-full",
                              notice.tone === "critical" ? "bg-rose" : notice.tone === "warning" ? "bg-amber" : "bg-blue",
                            )}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block text-[11.5px] font-medium leading-snug text-ink-soft">{notice.title}</span>
                            <span className="mt-0.5 block text-[10.5px] leading-relaxed text-muted">{notice.detail}</span>
                            <span className="mt-1 block font-mono text-[9px] text-faint">{notice.time}</span>
                          </span>
                          {!notice.read && <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-violet" />}
                        </button>
                      </li>
                    ))}
                  </ul>
                  <div className="flex items-center gap-1.5 border-t border-line px-3.5 py-2 text-[9.5px] text-faint">
                    <ShieldCheck className="size-3" /> Demo notifications from sample data. No live polling.
                  </div>
                </div>
              )}
            </div>

            <div className="mx-1 hidden h-5 w-px bg-line sm:block" />

            <div className="relative" ref={profileRef}>
              <button
                type="button"
                aria-label="Open user menu"
                aria-expanded={profileOpen}
                onClick={() => setProfileOpen((prev) => !prev)}
                className="flex h-8 items-center gap-2 rounded-lg px-1 transition-colors hover:bg-surface-2"
              >
                <Avatar person={currentUser} size={25} />
                <span className="hidden text-left md:block">
                  <span className="block text-[11px] font-medium leading-tight text-ink">{currentUser.name}</span>
                  <span className="block text-[9px] leading-tight text-faint">Demo account</span>
                </span>
                <ChevronDown className="hidden size-3 text-faint md:block" />
              </button>
              {profileOpen && (
                <div className="animate-enter absolute right-0 top-[calc(100%+8px)] w-[248px] overflow-hidden rounded-xl border border-line-strong bg-[#0d1524] shadow-[0_24px_60px_-20px_rgba(0,0,0,.8)]">
                  <div className="flex items-center gap-2.5 border-b border-line px-3 py-3">
                    <Avatar person={currentUser} size={32} />
                    <div className="min-w-0">
                      <p className="truncate text-[12px] font-medium text-ink">{currentUser.name}</p>
                      <p className="truncate text-[10px] text-faint">{currentUser.email}</p>
                    </div>
                  </div>
                  <div className="p-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        navigate("settings");
                        setProfileOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[11.5px] text-muted hover:bg-surface-2 hover:text-ink"
                    >
                      <UserRound className="size-3.5" /> Workspace & profile
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        navigate("settings");
                        setProfileOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[11.5px] text-muted hover:bg-surface-2 hover:text-ink"
                    >
                      <Plug className="size-3.5" /> Integration health
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        startTour();
                        setProfileOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[11.5px] text-muted hover:bg-surface-2 hover:text-ink"
                    >
                      <Compass className="size-3.5" /> Guided tour
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShortcutsOpen(true);
                        setProfileOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[11.5px] text-muted hover:bg-surface-2 hover:text-ink"
                    >
                      <Keyboard className="size-3.5" /> Keyboard shortcuts
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        navigate("settings");
                        setProfileOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[11.5px] text-muted hover:bg-surface-2 hover:text-ink"
                    >
                      <LifeBuoy className="size-3.5" /> Support & setup docs
                    </button>
                  </div>
                  <div className="border-t border-line px-3 py-2 text-[9.5px] leading-relaxed text-faint">
                    Authenticated via Atlassian Forge in a deployed install. This preview uses no credentials.
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>
      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </>
  );
}
