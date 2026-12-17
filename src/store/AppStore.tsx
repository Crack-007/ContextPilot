import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { DEMO_WORKSPACE } from "@/data/demo";
import { askContextPilot, type AskOptions } from "@/lib/ask";
import { seedInvestigations } from "@/lib/investigation";
import { hasRealForgeBridge } from "@/lib/forgeGuard";
import { fetchLiveWorkspace, fetchPersistedInvestigations, persistInvestigation } from "@/lib/liveClient";
import { liveToWorkspace } from "@/lib/liveAdapter";
import { localStore, persistPreference, readPreference } from "@/lib/platform";
import { riskScore } from "@/lib/selectors";
import type { LiveSourceState } from "@/lib/liveTypes";
import type {
  AskAnswer,
  Conversation,
  Investigation,
  RiskStatus,
  SourceRef,
  Toast,
  Workspace,
} from "@/types";

export type AppMode = "demo" | "live";
export type Page =
  | "overview"
  | "projects"
  | "project"
  | "graph"
  | "investigations"
  | "ask"
  | "risks"
  | "rovo"
  | "settings";

export interface Route {
  page: Page;
  id?: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  detail: string;
  time: string;
  read: boolean;
  tone: "critical" | "warning" | "info";
  href: string;
}

export interface Preferences {
  showEdgeLabels: boolean;
  graphDepth: number;
  riskDefaultSort: "score" | "recent" | "project";
}

export interface LiveState {
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
  warnings: string[];
  retrievedAt: string | null;
  simulated: boolean;
  refreshing: boolean;
  sources: { jira: LiveSourceState; confluence: LiveSourceState; teamworkGraph: LiveSourceState } | null;
}

interface AppContextValue {
  workspace: Workspace;
  mode: AppMode;
  setMode: (mode: AppMode) => void;
  route: Route;
  navigate: (page: Page, id?: string) => void;
  currentUser: Workspace["people"][number];
  risks: Workspace["risks"];
  updateRiskStatus: (riskId: string, status: RiskStatus) => void;
  graphFocus: string | null;
  setGraphFocus: (nodeId: string | null) => void;
  investigations: Investigation[];
  addInvestigation: (report: Investigation) => void;
  conversations: Conversation[];
  activeConversationId: string | null;
  activeConversation: Conversation | null;
  setActiveConversation: (id: string) => void;
  newConversation: () => string;
  deleteConversation: (id: string) => void;
  sendQuestion: (question: string, options?: AskOptions) => Promise<AskAnswer | null>;
  askBusy: boolean;
  pendingQuestion: string | null;
  requestAsk: (question: string) => void;
  consumePendingQuestion: () => string | null;
  notifications: NotificationItem[];
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  toasts: Toast[];
  pushToast: (toast: Omit<Toast, "id">) => void;
  dismissToast: (id: string) => void;
  sourcePreview: SourceRef | null;
  openSource: (source: SourceRef) => void;
  closeSource: () => void;
  preferences: Preferences;
  setPreference: <K extends keyof Preferences>(key: K, value: Preferences[K]) => void;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  mobileNavOpen: boolean;
  setMobileNavOpen: (open: boolean) => void;
  live: LiveState;
  reloadLive: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const validPages: Page[] = [
  "overview",
  "projects",
  "project",
  "graph",
  "investigations",
  "ask",
  "risks",
  "rovo",
  "settings",
];

export function routeToPath(route: Route): string {
  if (route.page === "project") return `#/projects/${route.id ?? ""}`;
  if (route.page === "investigations" && route.id) return `#/investigations/${route.id}`;
  return `#/${route.page}`;
}

function parseRoute(): Route {
  if (typeof window === "undefined") return { page: "overview" };
  const raw = window.location.hash.replace(/^#\/?/, "");
  const [page, id] = raw.split("/");
  if (page === "projects" && id) return { page: "project", id };
  if (validPages.includes(page as Page)) return { page: page as Page, id };
  return { page: "overview" };
}

const defaultPreferences: Preferences = {
  showEdgeLabels: true,
  graphDepth: 2,
  riskDefaultSort: "score",
};

/** Placeholder shown only while live data is loading or has failed. Never rendered as content. */
const EMPTY_LIVE_WORKSPACE: Workspace = {
  id: "live-empty",
  name: "Live workspace",
  site: "",
  plan: "Live",
  currentUserId: "u-you",
  demo: false,
  sampleNote: "",
  projects: [],
  issues: [],
  people: [{ id: "u-you", name: "You", role: "Signed-in user", initials: "Y", color: "#918aff", teamId: "", email: "" }],
  teams: [],
  docs: [],
  decisions: [],
  goals: [],
  dependencies: [],
  risks: [],
  activity: [],
};

function initialMode(): AppMode {
  const stored = localStore.read<AppMode | null>("mode", null);
  if (stored === "demo" || stored === "live") return stored;
  // Inside a real Forge install the site's own data is the default; the sample
  // workspace is an explicit choice. In a plain browser only the sample exists.
  return hasRealForgeBridge() ? "live" : "demo";
}

function seedConversations(): Conversation[] {
  const now = Date.now();
  const first = askContextPilot("What decisions affect ATLAS-412?", DEMO_WORKSPACE);
  const second = askContextPilot("Who owns the payment gateway dependency?", DEMO_WORKSPACE);
  return [
    {
      id: "conv-seed-decisions",
      mode: "demo",
      title: "What decisions affect ATLAS-412?",
      createdAt: now - 1000 * 60 * 58,
      updatedAt: now - 1000 * 60 * 54,
      messages: [
        { id: "m1", role: "user", text: "What decisions affect ATLAS-412?", at: now - 1000 * 60 * 58 },
        { id: "m2", role: "assistant", answer: first, at: now - 1000 * 60 * 54 },
      ],
    },
    {
      id: "conv-seed-owners",
      mode: "demo",
      title: "Who owns the payment gateway dependency?",
      createdAt: now - 1000 * 60 * 60 * 26,
      updatedAt: now - 1000 * 60 * 60 * 25,
      messages: [
        { id: "m3", role: "user", text: "Who owns the payment gateway dependency?", at: now - 1000 * 60 * 60 * 26 },
        { id: "m4", role: "assistant", answer: second, at: now - 1000 * 60 * 60 * 25 },
      ],
    },
  ];
}

function seedNotifications(): NotificationItem[] {
  return [
    {
      id: "notice-latency",
      title: "EU checkout latency breached the release threshold",
      detail: "ATLAS-412 reached 912 ms p95. Evidence is linked to the Atlas risk.",
      time: "2h ago",
      read: false,
      tone: "critical",
      href: "#/risks",
    },
    {
      id: "notice-identity",
      title: "Nimbus is waiting on Commerce Platform",
      detail: "Consumer session cutover still has no committed migration window.",
      time: "4h ago",
      read: false,
      tone: "warning",
      href: "#/projects/p-nimbus",
    },
    {
      id: "notice-graph",
      title: "New context relationship recorded",
      detail: "Helios token contract now informs the Atlas checkout workstream.",
      time: "yesterday",
      read: false,
      tone: "info",
      href: "#/graph",
    },
    {
      id: "notice-risk",
      title: "Offline sync risk is under monitoring",
      detail: "ORBIT-311 remains blocked pending the mobile SDK sign-off.",
      time: "yesterday",
      read: true,
      tone: "warning",
      href: "#/risks",
    },
  ];
}

/** Live notifications are derived from what was actually retrieved. */
function deriveLiveNotifications(workspace: Workspace): NotificationItem[] {
  const items: NotificationItem[] = [];
  [...workspace.risks]
    .sort((a, b) => riskScore(b) - riskScore(a))
    .slice(0, 2)
    .forEach((risk) => {
      const issue = workspace.issues.find((item) => item.id === risk.issueIds[0]);
      items.push({
        id: `live-risk-${risk.id}`,
        title: risk.title,
        detail: risk.evidence[0] ?? risk.explanation,
        time: issue?.updated ? `updated ${issue.updated}` : "recently",
        read: false,
        tone: riskScore(risk) >= 40 ? "critical" : "warning",
        href: "#/risks",
      });
    });
  const unresolved = workspace.dependencies.filter((dependency) => dependency.status !== "Resolved").length;
  if (unresolved > 0) {
    items.push({
      id: "live-dependencies",
      title: `${unresolved} unresolved blocking dependenc${unresolved === 1 ? "y" : "ies"}`,
      detail: "Each blocked issue is linked to its recorded blocker, or flagged when no cause is recorded.",
      time: "this retrieval",
      read: true,
      tone: "info",
      href: "#/graph",
    });
  }
  return items;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<AppMode>(initialMode);
  const [route, setRoute] = useState<Route>(parseRoute);
  const [riskOverrides, setRiskOverrides] = useState<Record<string, RiskStatus>>(() =>
    localStore.read<Record<string, RiskStatus>>("risk-overrides", {}),
  );
  const [investigations, setInvestigations] = useState<Investigation[]>(() => {
    const stored = localStore.read<Investigation[] | null>("investigations", null);
    if (stored?.length) return stored;
    const seeded = seedInvestigations(DEMO_WORKSPACE).map((report) => ({ ...report, mode: "demo" as const }));
    localStore.write("investigations", seeded);
    return seeded;
  });
  const [allConversations, setAllConversations] = useState<Conversation[]>(() => {
    const stored = localStore.read<Conversation[] | null>("conversations", null);
    if (stored?.length) return stored;
    const seeded = seedConversations();
    localStore.write("conversations", seeded);
    return seeded;
  });
  const [activeConversationId, setActiveConversationId] = useState<string | null>(() => allConversations[0]?.id ?? null);
  const [askBusy, setAskBusy] = useState(false);
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>(() =>
    localStore.read<NotificationItem[]>("notifications:demo", seedNotifications()),
  );
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [sourcePreview, setSourcePreview] = useState<SourceRef | null>(null);
  const [graphFocus, setGraphFocus] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [preferences, setPreferences] = useState<Preferences>({
    ...defaultPreferences,
    ...readPreference<Partial<Preferences>>("workspace", {}),
  });

  // ---- live workspace ----
  const [liveWorkspace, setLiveWorkspace] = useState<Workspace | null>(null);
  const [live, setLive] = useState<LiveState>({
    status: "idle",
    error: null,
    warnings: [],
    retrievedAt: null,
    simulated: false,
    refreshing: false,
    sources: null,
  });
  const liveRequest = useRef(0);
  const mergedPersisted = useRef(false);

  const loadLive = useCallback(async (keepData = false) => {
    const requestId = ++liveRequest.current;
    setLive((prev) => ({
      ...prev,
      status: keepData && prev.status === "ready" ? "ready" : "loading",
      error: null,
      refreshing: true,
    }));
    try {
      const payload = await fetchLiveWorkspace();
      if (requestId !== liveRequest.current) return;
      setLiveWorkspace(liveToWorkspace(payload));
      setLive({
        status: "ready",
        error: null,
        warnings: payload.warnings ?? [],
        retrievedAt: payload.retrievedAt,
        simulated: Boolean(payload.simulated),
        refreshing: false,
        sources: payload.status,
      });
    } catch (error) {
      if (requestId !== liveRequest.current) return;
      setLive((prev) => ({
        ...prev,
        status: "error",
        error: error instanceof Error ? error.message : String(error),
        refreshing: false,
      }));
    }
  }, []);

  useEffect(() => {
    if (mode === "live" && live.status === "idle") void loadLive();
  }, [mode, live.status, loadLive]);

  useEffect(() => {
    if (mode !== "live" || mergedPersisted.current) return;
    mergedPersisted.current = true;
    void fetchPersistedInvestigations().then((reports) => {
      if (!reports.length) return;
      setInvestigations((prev) => {
        const known = new Set(prev.map((report) => report.id));
        return [...reports.filter((report) => !known.has(report.id)).map((report) => ({ ...report, mode: "live" as const })), ...prev];
      });
    });
  }, [mode]);

  const reloadLive = useCallback(() => {
    void loadLive(true);
  }, [loadLive]);

  useEffect(() => {
    const onHashChange = () => setRoute(parseRoute());
    window.addEventListener("hashchange", onHashChange);
    if (!window.location.hash) {
      window.history.replaceState(null, "", "#/overview");
    }
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  // Notifications never cross between the sample workspace and live data.
  useEffect(() => {
    if (mode === "demo") {
      setNotifications(localStore.read<NotificationItem[]>("notifications:demo", seedNotifications()));
      return;
    }
    if (live.status === "ready" && liveWorkspace) setNotifications(deriveLiveNotifications(liveWorkspace));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, live.status, liveWorkspace]);

  const navigate = useCallback((page: Page, id?: string) => {
    const next = routeToPath({ page, id });
    setMobileNavOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (window.location.hash === next) {
      setRoute({ page, id });
    } else {
      window.location.hash = next;
    }
  }, []);

  const setMode = useCallback(
    (next: AppMode) => {
      setModeState(next);
      localStore.write("mode", next);
      setToasts((prev) =>
        prev.slice(-2).concat([
          {
            id: `toast-${Date.now()}`,
            title: next === "live" ? "Live workspace selected" : "Sample workspace active",
            description:
              next === "live"
                ? "Reading projects, issues and knowledge from this site as you."
                : "Sample data is kept separate from live workspace data.",
            tone: next === "live" ? "default" : "default",
          },
        ]),
      );
    },
    [],
  );

  const pushToast = useCallback((toast: Omit<Toast, "id">) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    setToasts((prev) => [...prev.slice(-2), { ...toast, id }]);
    window.setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4800);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const demoWorkspace = useMemo<Workspace>(
    () => ({
      ...DEMO_WORKSPACE,
      risks: DEMO_WORKSPACE.risks.map((risk) =>
        riskOverrides[risk.id] ? { ...risk, status: riskOverrides[risk.id] } : risk,
      ),
    }),
    [riskOverrides],
  );
  const workspace = useMemo<Workspace>(
    () => (mode === "live" ? (liveWorkspace ?? EMPTY_LIVE_WORKSPACE) : demoWorkspace),
    [mode, liveWorkspace, demoWorkspace],
  );

  const updateRiskStatus = useCallback(
    (riskId: string, status: RiskStatus) => {
      setRiskOverrides((prev) => {
        const next = { ...prev, [riskId]: status };
        localStore.write("risk-overrides", next);
        return next;
      });
      const risk = workspace.risks.find((r) => r.id === riskId);
      pushToast({
        title: `Risk marked ${status.toLowerCase()}`,
        description: risk
          ? workspace.demo
            ? `“${risk.title}” · sample workspace only. No Jira record was modified.`
            : `“${risk.title}” · kept in this app for this browser; no Jira field was changed.`
          : undefined,
        tone: status === "Resolved" ? "success" : "default",
      });
    },
    [pushToast, workspace],
  );

  const addInvestigation = useCallback(
    (report: Investigation) => {
      const tagged = report.mode ? report : { ...report, mode };
      setInvestigations((prev) => {
        const next = [tagged, ...prev];
        localStore.write("investigations", next);
        return next;
      });
      if (tagged.mode === "live") void persistInvestigation(tagged);
      pushToast({
        title: `${report.id} completed`,
        description: `${report.evidence.length} evidence items · ${report.sources.length} sources`,
        tone: "success",
      });
    },
    [mode, pushToast],
  );

  const persistConversations = useCallback((next: Conversation[]) => {
    setAllConversations(next);
    localStore.write("conversations", next);
  }, []);

  const conversations = useMemo(
    () => allConversations.filter((conversation) => (conversation.mode ?? "demo") === mode),
    [allConversations, mode],
  );
  const activeConversation = conversations.find((conversation) => conversation.id === activeConversationId) ?? null;

  const newConversation = useCallback(() => {
    const id = `conv-${Date.now()}`;
    const conversation: Conversation = {
      id,
      mode,
      title: "New conversation",
      messages: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    persistConversations([conversation, ...allConversations]);
    setActiveConversationId(id);
    return id;
  }, [allConversations, mode, persistConversations]);

  const deleteConversation = useCallback(
    (id: string) => {
      const next = allConversations.filter((conversation) => conversation.id !== id);
      persistConversations(next);
      if (activeConversationId === id) setActiveConversationId(next.find((item) => (item.mode ?? "demo") === mode)?.id ?? null);
      pushToast({ title: "Conversation removed", tone: "default" });
    },
    [activeConversationId, allConversations, mode, persistConversations, pushToast],
  );

  const sendQuestion = useCallback(
    async (question: string, options?: AskOptions): Promise<AskAnswer | null> => {
      const trimmed = question.trim();
      if (!trimmed || askBusy) return null;
      setAskBusy(true);
      const convId = activeConversation?.mode === mode ? activeConversation.id : `conv-${Date.now()}`;
      const userMessage = { id: `msg-${Date.now()}`, role: "user" as const, text: trimmed, at: Date.now() };
      setAllConversations((prev) => {
        const existing = prev.find((conversation) => conversation.id === convId);
        const updated: Conversation = existing
          ? {
              ...existing,
              title: existing.messages.length === 0 ? trimmed.slice(0, 52) : existing.title,
              messages: [...existing.messages, userMessage],
              updatedAt: Date.now(),
            }
          : {
              id: convId,
              mode,
              title: trimmed.slice(0, 52),
              messages: [userMessage],
              createdAt: Date.now(),
              updatedAt: Date.now(),
            };
        const next = existing ? prev.map((conversation) => (conversation.id === convId ? updated : conversation)) : [updated, ...prev];
        localStore.write("conversations", next);
        return next;
      });
      setActiveConversationId(convId);
      await new Promise((resolve) => window.setTimeout(resolve, 850));
      const answer = askContextPilot(trimmed, workspace, options);
      const assistantMessage = { id: `msg-${Date.now()}-a`, role: "assistant" as const, answer, at: Date.now() };
      setAllConversations((prev) => {
        const next = prev.map((conversation) =>
          conversation.id === convId ? { ...conversation, messages: [...conversation.messages, assistantMessage], updatedAt: Date.now() } : conversation,
        );
        localStore.write("conversations", next);
        return next;
      });
      setAskBusy(false);
      return answer;
    },
    [activeConversation, askBusy, mode, workspace],
  );

  const requestAsk = useCallback(
    (question: string) => {
      setPendingQuestion(question);
      navigate("ask");
    },
    [navigate],
  );

  const consumePendingQuestion = useCallback(() => {
    const value = pendingQuestion;
    setPendingQuestion(null);
    return value;
  }, [pendingQuestion]);

  const markNotificationRead = useCallback((id: string) => {
    setNotifications((prev) => prev.map((item) => (item.id === id ? { ...item, read: true } : item)));
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((item) => ({ ...item, read: true })));
  }, []);

  const setPreference = useCallback(<K extends keyof Preferences>(key: K, value: Preferences[K]) => {
    setPreferences((prev) => {
      const next = { ...prev, [key]: value };
      localStore.write("prefs:workspace", next);
      void persistPreference("workspace", next);
      return next;
    });
  }, []);

  const value: AppContextValue = {
    workspace,
    mode,
    setMode,
    route,
    navigate,
    currentUser: workspace.people.find((person) => person.id === workspace.currentUserId) ?? workspace.people[0] ?? EMPTY_LIVE_WORKSPACE.people[0],
    risks: workspace.risks,
    updateRiskStatus,
    graphFocus,
    setGraphFocus,
    investigations: investigations.filter((report) => (report.mode ?? "demo") === mode),
    addInvestigation,
    conversations,
    activeConversationId: activeConversation?.id ?? null,
    activeConversation,
    setActiveConversation: setActiveConversationId,
    newConversation,
    deleteConversation,
    sendQuestion,
    askBusy,
    pendingQuestion,
    requestAsk,
    consumePendingQuestion,
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    toasts,
    pushToast,
    dismissToast,
    sourcePreview,
    openSource: setSourcePreview,
    closeSource: () => setSourcePreview(null),
    preferences,
    setPreference,
    searchOpen,
    setSearchOpen,
    mobileNavOpen,
    setMobileNavOpen,
    live,
    reloadLive,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used within AppProvider");
  return ctx;
}
