import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { ArrowLeft, ArrowRight, Check, Settings2, Sparkles } from "lucide-react";
import { useApp, type Page } from "@/store/AppStore";
import { useUi } from "@/store/UiStore";
import { Badge, Button, Modal } from "@/components/ui";
import { PERSONAS } from "@/components/PersonaStrip";
import { cn } from "@/utils/cn";

interface TourStep {
  page: Page;
  target?: string;
  title: string;
  body: string;
}

const TOUR: TourStep[] = [
  {
    page: "overview",
    title: "ContextPilot in 60 seconds",
    body: "ContextPilot connects Jira work, Confluence knowledge, decisions, people and dependencies so you can see why work is blocked — with evidence attached to every claim. This is the demo workspace; nothing here touches a live site.",
  },
  {
    page: "overview",
    target: '[data-tour="metrics"]',
    title: "Metrics with a paper trail",
    body: "Every number is derived from connected records, never typed in by hand. Select a metric to open the list behind it.",
  },
  {
    page: "overview",
    target: '[data-tour="trace"]',
    title: "Follow the evidence chain",
    body: "Pick a blocked issue and walk from its delivery gate to the accountable owner, the documented decision and a recommended action. Each step opens its source.",
  },
  {
    page: "graph",
    target: '[data-tour="graph"]',
    title: "Explore the knowledge graph",
    body: "Projects, issues, dependencies, documents, decisions, goals, teams and people in one map. Drag, zoom, filter by category, and select a node to spotlight its relationships and inspect its sources.",
  },
  {
    page: "ask",
    target: '[data-tour="ask"]',
    title: "Ask the context",
    body: "Ask why a project is delayed or who owns a dependency. Facts cite their sources, recommendations are labelled as inference, and missing context is reported — never invented.",
  },
  {
    page: "risks",
    target: '[data-tour="risks"]',
    title: "Risk you can explain",
    body: "A transparent likelihood × impact score orders attention. Open any card for evidence, impact and mitigation. It is a prioritisation heuristic, not a prediction.",
  },
  {
    page: "risks",
    title: "You're ready",
    body: "Switch to the live workspace once the Forge app is installed and approved. Demo data stays clearly labelled and never fills in for a failed live request.",
  },
];

function WelcomeDialog() {
  const { prefs, setPref, setWelcomeOpen, startTour } = useUi();
  return (
    <Modal
      open
      onClose={() => setWelcomeOpen(false)}
      size="md"
      title={
        <span className="flex items-center gap-2">
          <Sparkles className="size-4 text-violet" aria-hidden /> Welcome to ContextPilot
        </span>
      }
      description="Understand the work. Connect the context. Move forward with confidence. Choose a lens so the workspace opens on what matters to you."
      footer={
        <>
          <Button size="sm" variant="ghost" onClick={() => setWelcomeOpen(false)}>
            Skip for now
          </Button>
          <Button size="sm" variant="primary" trailingIcon={<ArrowRight className="size-3.5" />} onClick={startTour}>
            Start the 60-second tour
          </Button>
        </>
      }
    >
      <div role="radiogroup" aria-label="What best describes you?" className="grid gap-2 sm:grid-cols-2">
        {PERSONAS.map((persona) => {
          const active = prefs.persona === persona.id;
          return (
            <button
              key={persona.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setPref("persona", persona.id)}
              className={cn(
                "flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors",
                active
                  ? "border-violet/60 bg-violet/[0.08]"
                  : "border-line bg-base-raised/40 hover:border-line-strong hover:bg-surface-2/60",
              )}
            >
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-md border",
                  active ? "border-violet/40 bg-violet/15 text-violet-bright" : "border-line bg-surface-2 text-muted",
                )}
              >
                <persona.icon className="size-3.5" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[12.5px] font-medium text-ink">{persona.label}</span>
                <span className="mt-0.5 block text-[11px] leading-relaxed text-muted">{persona.description}</span>
              </span>
              {active && <Check className="mt-0.5 size-3.5 shrink-0 text-violet" aria-hidden />}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex items-start gap-2.5 rounded-lg border border-amber/20 bg-amber/[0.05] px-3 py-2.5">
        <Badge tone="amber" className="mt-0.5 shrink-0">
          Demo
        </Badge>
        <p className="text-[11px] leading-relaxed text-muted">
          You start in a clearly labelled sample workspace. Live Jira, Confluence and Teamwork Graph context appears only after
          the Forge app is installed and approved — and demo data never fills in for missing live data.
        </p>
      </div>
    </Modal>
  );
}

const CARD_WIDTH = 340;

function TourOverlay() {
  const { navigate, route } = useApp();
  const { endTour } = useUi();
  const [step, setStep] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const current = TOUR[step];
  const last = step === TOUR.length - 1;

  const measure = useCallback(() => {
    if (!current.target) {
      setRect(null);
      return;
    }
    const element = document.querySelector<HTMLElement>(current.target);
    if (!element) {
      setRect(null);
      return;
    }
    const next = element.getBoundingClientRect();
    setRect(next.width > 0 && next.height > 0 ? next : null);
  }, [current.target]);

  useEffect(() => {
    if (route.page !== current.page) navigate(current.page);
    setRect(null);
    const first = window.setTimeout(measure, 520);
    const second = window.setTimeout(measure, 950);
    window.addEventListener("resize", measure);
    return () => {
      window.clearTimeout(first);
      window.clearTimeout(second);
      window.removeEventListener("resize", measure);
    };
    // Re-measure whenever the step changes; navigation and page mounts settle afterwards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") endTour();
      else if (event.key === "ArrowRight" && !last) {
        event.preventDefault();
        setStep((prev) => Math.min(TOUR.length - 1, prev + 1));
      } else if (event.key === "ArrowLeft" && step > 0) {
        event.preventDefault();
        setStep((prev) => Math.max(0, prev - 1));
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [step, last, endTour]);

  let cardStyle: CSSProperties;
  if (rect) {
    const below = rect.bottom + 12 + 200 <= window.innerHeight;
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - CARD_WIDTH - 12));
    cardStyle = below
      ? { left, top: rect.bottom + 12, width: CARD_WIDTH }
      : { left, bottom: window.innerHeight - rect.top + 12, width: CARD_WIDTH };
  } else {
    cardStyle = { left: "50%", top: "50%", transform: "translate(-50%, -50%)", width: Math.min(CARD_WIDTH, window.innerWidth - 24) };
  }

  return (
    <div className="fixed inset-0 z-[130]" role="dialog" aria-modal="true" aria-label="Guided tour">
      {rect ? (
        <div
          aria-hidden
          className="absolute rounded-xl border border-violet/70 shadow-[0_0_0_9999px_rgba(3,6,13,.78)] transition-all duration-300"
          style={{ top: rect.top - 6, left: rect.left - 6, width: rect.width + 12, height: rect.height + 12 }}
        />
      ) : (
        <div aria-hidden className="absolute inset-0 bg-[#03060d]/80" />
      )}
      <div
        aria-live="polite"
        style={cardStyle}
        className="animate-enter absolute rounded-xl border border-line-strong bg-[#0d1524] p-4 shadow-[0_30px_80px_-20px_rgba(0,0,0,.9)]"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-violet">
            <Sparkles className="size-3" aria-hidden /> Guided tour
          </span>
          <span className="mono text-[10px] text-faint">
            {step + 1} / {TOUR.length}
          </span>
        </div>
        <h2 className="mt-2 text-[15px] font-semibold leading-snug tracking-[-0.01em] text-ink">{current.title}</h2>
        <p className="mt-1.5 text-[12px] leading-relaxed text-muted">{current.body}</p>
        <div className="mt-3 flex items-center gap-1" aria-hidden>
          {TOUR.map((item, index) => (
            <span key={item.title} className={cn("h-1 rounded-full transition-all", index === step ? "w-5 bg-violet" : index < step ? "w-1.5 bg-violet/50" : "w-1.5 bg-line-strong")} />
          ))}
        </div>
        <div className="mt-3 flex items-center justify-between gap-2">
          <button type="button" onClick={endTour} className="text-[11px] text-faint transition-colors hover:text-ink-soft">
            Skip tour
          </button>
          <div className="flex items-center gap-1.5">
            <Button size="xs" variant="ghost" disabled={step === 0} onClick={() => setStep((prev) => Math.max(0, prev - 1))} leadingIcon={<ArrowLeft className="size-3" />}>
              Back
            </Button>
            {last ? (
              <>
                <Button
                  size="xs"
                  variant="secondary"
                  leadingIcon={<Settings2 className="size-3" />}
                  onClick={() => {
                    endTour();
                    navigate("settings");
                  }}
                >
                  Open settings
                </Button>
                <Button size="xs" variant="primary" onClick={endTour}>
                  Done
                </Button>
              </>
            ) : (
              <Button size="xs" variant="primary" trailingIcon={<ArrowRight className="size-3" />} onClick={() => setStep((prev) => prev + 1)}>
                Next
              </Button>
            )}
          </div>
        </div>
        <p className="mt-2 text-[10px] text-faint">Use ← → to move between steps and Esc to exit.</p>
      </div>
    </div>
  );
}

export default function Guidance() {
  const { welcomeOpen, tourOpen } = useUi();
  if (!welcomeOpen && !tourOpen) return null;
  return (
    <>
      {welcomeOpen && <WelcomeDialog />}
      {tourOpen && <TourOverlay />}
    </>
  );
}
