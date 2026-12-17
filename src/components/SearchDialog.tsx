import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  BookOpen,
  CornerDownLeft,
  FileText,
  FolderKanban,
  GitBranch,
  LayoutDashboard,
  MessageSquareText,
  Network,
  Search,
  ShieldAlert,
  Sparkles,
  Target,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { useApp, type Page } from "@/store/AppStore";
import { makeSource, riskSeverity } from "@/lib/selectors";
import { SEVERITY_META } from "@/lib/risks";
import { cn } from "@/utils/cn";

interface Result {
  id: string;
  group: string;
  title: string;
  subtitle: string;
  icon: LucideIcon;
  tone: string;
  run: () => void;
}

export function SearchDialog() {
  const {
    searchOpen,
    setSearchOpen,
    workspace,
    navigate,
    openSource,
    mode,
    requestAsk,
  } = useApp();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!searchOpen) return;
    setQuery("");
    setSelected(0);
    const timeout = window.setTimeout(() => inputRef.current?.focus(), 30);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSearchOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.clearTimeout(timeout);
      window.clearTimeout(timeout);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [searchOpen, setSearchOpen]);

  const results = useMemo<Result[]>(() => {
    const nav: Result[] = [
      { page: "overview", label: "Overview", subtitle: "Portfolio health, metrics and priority signals", icon: LayoutDashboard },
      { page: "projects", label: "Projects", subtitle: "Explore projects, ownership and delivery context", icon: FolderKanban },
      { page: "graph", label: "Knowledge Graph", subtitle: "Explore connected work, people and decisions", icon: Network },
      { page: "investigations", label: "Investigations", subtitle: "Evidence-first structured investigation reports", icon: Sparkles },
      { page: "ask", label: "Ask ContextPilot", subtitle: "Conversational context with cited sources", icon: MessageSquareText },
      { page: "risks", label: "Risks", subtitle: "Heuristic risk and impact center", icon: ShieldAlert },
      { page: "rovo", label: "Rovo Agent", subtitle: "Forge agent, actions and confirmation model", icon: Sparkles },
      { page: "settings", label: "Settings", subtitle: "Integration health, scopes and preferences", icon: Network },
    ].map((item) => ({
      id: `nav-${item.page}`,
      group: "Navigate",
      title: item.label,
      subtitle: item.subtitle,
      icon: item.icon,
      tone: "text-violet",
      run: () => navigate(item.page as Page),
    }));

    const q = query.trim().toLowerCase();
    const match = (text: string) => !q || text.toLowerCase().includes(q);
    const entityResults: Result[] = [];
    workspace.projects.forEach((p) => {
      if (!match(`${p.name} ${p.key} ${p.description}`)) return;
      entityResults.push({
        id: `project-${p.id}`,
        group: "Projects",
        title: p.name,
        subtitle: `${p.key} · ${p.health.replace("-", " ")} · ${p.progress}% complete`,
        icon: FolderKanban,
        tone: "text-blue",
        run: () => navigate("project", p.id),
      });
    });
    workspace.issues.forEach((issue) => {
      if (!match(`${issue.key} ${issue.summary} ${issue.labels.join(" ")}`)) return;
      entityResults.push({
        id: `issue-${issue.id}`,
        group: "Jira issues",
        title: `${issue.key} ${issue.summary}`,
        subtitle: `${issue.status} · ${issue.priority} priority · ${workspace.projects.find((p) => p.id === issue.projectId)?.key ?? ""}`,
        icon: GitBranch,
        tone: "text-blue",
        run: () => navigate("project", issue.projectId),
      });
    });
    workspace.docs.forEach((doc) => {
      if (!match(`${doc.title} ${doc.space} ${doc.excerpt}`)) return;
      entityResults.push({
        id: `doc-${doc.id}`,
        group: "Confluence pages",
        title: doc.title,
        subtitle: `${doc.space} space · v${doc.version} · sample source`,
        icon: FileText,
        tone: "text-teal",
        run: () =>
          openSource(makeSource("confluence", doc.title, `Sample Confluence page · ${doc.space}`, doc.id)),
      });
    });
    workspace.risks.forEach((risk) => {
      if (!match(`${risk.title} ${risk.category} ${risk.explanation}`)) return;
      entityResults.push({
        id: `risk-${risk.id}`,
        group: "Risks",
        title: risk.title,
        subtitle: `${SEVERITY_META[riskSeverity(risk)].label} · heuristic score · ${risk.status}`,
        icon: ShieldAlert,
        tone: "text-amber",
        run: () => {
          openSource(makeSource("graph", risk.title, `Risk evidence · ${risk.category}`, risk.id));
        },
      });
    });
    workspace.people.forEach((person) => {
      if (!match(`${person.name} ${person.role}`)) return;
      entityResults.push({
        id: `person-${person.id}`,
        group: "People",
        title: person.name,
        subtitle: person.role,
        icon: UserRound,
        tone: "text-muted",
        run: () => openSource(makeSource("team", person.name, `Directory profile · ${person.role}`, person.id)),
      });
    });
    workspace.goals.forEach((goal) => {
      if (!match(goal.title)) return;
      entityResults.push({
        id: `goal-${goal.id}`,
        group: "Goals",
        title: goal.title,
        subtitle: `${goal.quarter} · ${goal.status} · ${goal.progress}%`,
        icon: Target,
        tone: "text-violet",
        run: () => openSource(makeSource("goal", goal.title, `Goal · ${goal.quarter}`, goal.id)),
      });
    });

    if (!q) {
      const featured: Result[] = [
        {
          id: "ask-why-atlas",
          group: "Suggested action",
          title: "Why is Atlas delayed?",
          subtitle: "Ask ContextPilot using connected evidence",
          icon: MessageSquareText,
          tone: "text-violet",
          run: () => requestAsk("Why is Atlas delayed?"),
        },
        ...entityResults.filter((r) => ["Projects", "Risks"].includes(r.group)).slice(0, 4),
      ];
      return [...nav, ...featured];
    }
    return [...entityResults, ...nav.filter((item) => match(`${item.title} ${item.subtitle}`))];
  }, [query, workspace, navigate, openSource, requestAsk]);

  useEffect(() => {
    setSelected(0);
  }, [query]);

  if (!searchOpen) return null;

  const execute = (result: Result) => {
    result.run();
    setSearchOpen(false);
  };

  const grouped = results.reduce<Record<string, Result[]>>((acc, result) => {
    acc[result.group] = [...(acc[result.group] ?? []), result];
    return acc;
  }, {});
  let runningIndex = -1;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center bg-[#03060d]/70 px-3 pt-[10vh] backdrop-blur-[3px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) setSearchOpen(false);
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search ContextPilot"
        className="animate-enter w-full max-w-[640px] overflow-hidden rounded-xl border border-line-strong bg-[#0c1422] shadow-[0_40px_120px_-30px_rgba(0,0,0,.95)]"
      >
        <div className="flex items-center gap-2.5 border-b border-line px-4">
          <Search className="size-4 shrink-0 text-faint" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setSelected((prev) => Math.min(results.length - 1, prev + 1));
              }
              if (event.key === "ArrowUp") {
                event.preventDefault();
                setSelected((prev) => Math.max(0, prev - 1));
              }
              if (event.key === "Enter" && results[selected]) {
                event.preventDefault();
                execute(results[selected]);
              }
            }}
            placeholder="Search projects, issues, pages, decisions, people…"
            aria-label="Search query"
            className="h-[50px] w-full bg-transparent text-[13px] text-ink placeholder:text-faint focus:outline-none"
          />
          <kbd className="rounded border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[9.5px] text-faint">esc</kbd>
        </div>
        <div className="max-h-[54vh] overflow-y-auto px-2 py-2">
          {results.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <BookOpen className="mx-auto mb-2 size-5 text-faint" />
              <p className="text-[12.5px] font-medium text-ink">No connected context matched “{query}”</p>
              <p className="mx-auto mt-1 max-w-xs text-[11px] leading-relaxed text-muted">
                Try a Jira key such as ATLAS-412, a project name, a Confluence title or a person. Search never substitutes
                demo records for missing live data.
              </p>
            </div>
          ) : (
            Object.entries(grouped).map(([group, items]) => (
              <div key={group} className="mb-1.5">
                <p className="px-2.5 py-1 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-faint">{group}</p>
                <ul>
                  {items.map((item) => {
                    runningIndex += 1;
                    const index = runningIndex;
                    const active = index === selected;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onMouseEnter={() => setSelected(index)}
                          onClick={() => execute(item)}
                          className={cn(
                            "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left",
                            active ? "bg-surface-2" : "hover:bg-surface-2/60",
                          )}
                        >
                          <item.icon className={cn("size-4 shrink-0", item.tone)} strokeWidth={1.8} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[12px] font-medium text-ink-soft">{item.title}</span>
                            <span className="block truncate text-[10.5px] text-faint">{item.subtitle}</span>
                          </span>
                          {active && <CornerDownLeft className="size-3.5 shrink-0 text-faint" />}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
          )}
        </div>
        <div className="flex items-center justify-between border-t border-line bg-base-raised/60 px-4 py-2.5">
          <span className="flex items-center gap-1.5 text-[9.5px] text-faint">
            <span className="size-1.5 rounded-full bg-amber" />
            {mode === "demo" ? "Searching demo workspace · isolated sample data" : "Live search unavailable · no connected workspace"}
          </span>
          <span className="hidden items-center gap-2 text-[9.5px] text-faint sm:flex">
            <span className="flex items-center gap-1">
              <kbd className="rounded border border-line px-1 py-0.5 font-mono">↑</kbd>
              <kbd className="rounded border border-line px-1 py-0.5 font-mono">↓</kbd> navigate
            </span>
            <span className="flex items-center gap-1">
              <ArrowRight className="size-3" /> open
            </span>
          </span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
