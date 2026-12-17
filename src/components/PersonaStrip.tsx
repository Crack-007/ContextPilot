import { ArrowRight, Compass, GitBranch, ShieldAlert, Target, type LucideIcon } from "lucide-react";
import { useApp } from "@/store/AppStore";
import { useUi, type Persona } from "@/store/UiStore";
import { docSource, issueSource } from "@/lib/selectors";
import { prefersReducedMotion } from "@/lib/hooks";

export const PERSONAS: { id: Persona; label: string; description: string; icon: LucideIcon }[] = [
  { id: "leader", label: "Engineering leader", description: "Portfolio exposure, blockers and decisions", icon: ShieldAlert },
  { id: "delivery", label: "Product & delivery", description: "Dependencies, ownership and milestones", icon: Target },
  { id: "engineer", label: "Engineer & researcher", description: "Issue context, docs and decisions", icon: GitBranch },
  { id: "explorer", label: "Just exploring", description: "See everything ContextPilot can do", icon: Compass },
];

export const PERSONA_COPY: Record<Persona, string> = {
  leader:
    "Portfolio exposure, blockers and decisions — with the evidence behind every signal, so you can decide what needs attention today.",
  delivery:
    "Dependencies, ownership and milestones across every project, with the context that explains each blocker before you re-plan.",
  engineer:
    "Issue context, connected documentation and the decisions shaping the work — so you can move forward without chasing people for answers.",
  explorer:
    "Here is the organizational context behind delivery — blockers, dependencies, decisions and the evidence behind each signal.",
};

interface QuickAction {
  label: string;
  run: () => void;
}

/** Role-aware quick start. Works for the sample workspace and live data alike. */
export default function PersonaStrip() {
  const { workspace, navigate, openSource, requestAsk } = useApp();
  const { prefs, setWelcomeOpen } = useUi();
  const persona = PERSONAS.find((item) => item.id === prefs.persona) ?? PERSONAS[3];
  const firstProject = workspace.projects[0];
  const focusProject = workspace.projects.find((project) => project.health !== "on-track") ?? firstProject;
  const blocked = workspace.issues.find((issue) => issue.status === "Blocked") ?? workspace.issues[0];
  const page = workspace.docs[0];

  const scrollToTrace = () => {
    document
      .querySelector('[data-tour="trace"]')
      ?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "center" });
  };

  const actions: Record<Persona, QuickAction[]> = {
    leader: [
      { label: "Review critical exposure", run: () => navigate("risks") },
      { label: "See cross-team blockers", run: () => navigate("graph") },
      ...(focusProject ? [{ label: `Open ${focusProject.key}`, run: () => navigate("project", focusProject.id) }] : []),
    ],
    delivery: [
      { label: "Trace blocked work", run: scrollToTrace },
      ...(focusProject ? [{ label: `Decisions for ${focusProject.key}`, run: () => navigate("project", focusProject.id) }] : []),
      { label: "Ask about the next release", run: () => requestAsk("What risks threaten the next release?") },
    ],
    engineer: [
      ...(blocked
        ? [{ label: `Open ${blocked.key} context`, run: () => openSource(issueSource(workspace, blocked.id) ?? { id: `jira:${blocked.key}`, kind: "jira", title: `${blocked.key} · ${blocked.summary}`, subtitle: "Jira issue", entityId: blocked.id }) }]
        : []),
      ...(page ? [{ label: `Read “${page.title.slice(0, 28)}”`, run: () => openSource(docSource(workspace, page.id) ?? { id: `confluence:${page.id}`, kind: "confluence", title: page.title, subtitle: "Confluence page", entityId: page.id }) }] : []),
      { label: "Explore the graph", run: () => navigate("graph") },
    ],
    explorer: [],
  };

  return (
    <section
      aria-label="Your role-based quick start"
      className="animate-enter mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-violet/20 bg-violet/[0.05] px-3 py-2"
    >
      <span className="flex items-center gap-2 text-[11px] text-ink-soft">
        <persona.icon className="size-3.5 text-violet" aria-hidden />
        Your lens: <span className="font-semibold text-ink">{persona.label}</span>
      </span>
      <span className="hidden h-3 w-px bg-line sm:block" aria-hidden />
      <div className="flex flex-wrap gap-1.5">
        {actions[prefs.persona].map((action) => (
          <button
            key={action.label}
            type="button"
            onClick={action.run}
            className="group inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-surface-2/80 px-2.5 py-1 text-[10.5px] font-medium text-ink-soft transition-colors hover:border-violet/50 hover:text-ink"
          >
            {action.label}
            <ArrowRight className="size-2.5 text-faint transition-colors group-hover:text-violet" aria-hidden />
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={() => setWelcomeOpen(true)}
        className="ml-auto text-[10.5px] font-medium text-muted transition-colors hover:text-ink"
      >
        Change role
      </button>
    </section>
  );
}
