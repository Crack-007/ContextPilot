import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Check, CircleAlert, Info, Loader2, Play, Sparkles } from "lucide-react";
import { useApp } from "@/store/AppStore";
import { Badge, Button, Modal, Select, Textarea } from "@/components/ui";
import { cn } from "@/utils/cn";

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  meta,
}: {
  eyebrow: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  meta?: ReactNode;
}) {
  return (
    <div className="flex flex-col justify-between gap-4 pb-5 md:flex-row md:items-end">
      <div className="min-w-0">
        <div className="mb-1.5 flex items-center gap-2 text-[9.5px] font-semibold uppercase tracking-[0.13em] text-faint">
          {eyebrow}
        </div>
        <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.025em] text-ink sm:text-[25px]">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-[12px] leading-relaxed text-muted">{description}</p>}
        {meta && <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[10.5px] text-faint">{meta}</div>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Labels the data source. Shows the sample-data label only for the sample workspace. */
export function DemoDataNote({ children, className }: { children?: ReactNode; className?: string }) {
  const { workspace } = useApp();
  if (!workspace.demo) {
    return (
      <span className={cn("inline-flex items-center gap-1.5 text-[10px] text-green/90", className)}>
        <span className="size-1.5 rounded-full bg-green" aria-hidden />
        Live data · {workspace.site}
      </span>
    );
  }
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-[10px] text-faint", className)}>
      <span className="size-1.5 rounded-full bg-amber" aria-hidden />
      {children ?? "Sample data · demo workspace"}
    </span>
  );
}

export function NewInvestigationModal({
  open,
  onClose,
  onStart,
  defaultProjectId,
  defaultIssueId,
}: {
  open: boolean;
  onClose: () => void;
  onStart: (input: { projectId: string; issueId?: string; focus?: string; createdBy?: string }) => void;
  defaultProjectId?: string;
  defaultIssueId?: string;
}) {
  const { workspace, currentUser } = useApp();
  const [projectId, setProjectId] = useState(defaultProjectId ?? workspace.projects[0]?.id ?? "");
  const [issueId, setIssueId] = useState(defaultIssueId ?? "");
  const [focus, setFocus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setProjectId(defaultProjectId ?? workspace.projects[0]?.id ?? "");
      setIssueId(defaultIssueId ?? "");
      setFocus("");
      setError("");
    }
  }, [open, defaultProjectId, defaultIssueId, workspace.projects]);

  const issues = useMemo(() => workspace.issues.filter((i) => i.projectId === projectId), [workspace.issues, projectId]);
  const project = workspace.projects.find((p) => p.id === projectId);

  const run = () => {
    if (!projectId) {
      setError(workspace.projects.length ? "Choose a project to anchor the investigation." : "No project is available yet. Load the workspace first.");
      return;
    }
    onStart({ projectId, issueId: issueId || undefined, focus: focus.trim() || undefined, createdBy: currentUser.name });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        <span className="flex items-center gap-2">
          <Sparkles className="size-4 text-violet" /> Start an investigation
        </span>
      }
      description="Retrieve connected work items, knowledge, decisions, ownership and relationships. Findings separate observed evidence from hypotheses."
      footer={
        <>
          <Button size="sm" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button size="sm" variant="primary" leadingIcon={<Play className="size-3.5" />} onClick={run} disabled={!projectId}>
            Run investigation
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-medium text-ink-soft">Project</span>
            <Select
              value={projectId}
              onChange={(event) => {
                setProjectId(event.target.value);
                setIssueId("");
              }}
              className="w-full"
              aria-label="Investigation project"
            >
              {workspace.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.key} — {p.name}
                </option>
              ))}
            </Select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-medium text-ink-soft">
              Focus issue <span className="font-normal text-faint">(optional)</span>
            </span>
            <Select value={issueId} onChange={(event) => setIssueId(event.target.value)} className="w-full" aria-label="Focus issue">
              <option value="">Whole project scope</option>
              {issues.map((issue) => (
                <option key={issue.id} value={issue.id}>
                  {issue.key} — {issue.summary.slice(0, 48)}
                </option>
              ))}
            </Select>
          </label>
        </div>
        <label className="block">
          <span className="mb-1.5 block text-[11px] font-medium text-ink-soft">
            Investigation question <span className="font-normal text-faint">(optional)</span>
          </span>
          <Textarea
            value={focus}
            onChange={(event) => setFocus(event.target.value)}
            placeholder="What specific decision or delivery question should the evidence answer?"
            className="min-h-[64px]"
          />
        </label>
        {project && (
          <div className="rounded-lg border border-line bg-base-raised/60 px-3 py-2.5 text-[10.5px] leading-relaxed text-muted">
            <span className="font-medium text-ink-soft">{project.name}</span> · {project.progress}% complete ·{" "}
            {issues.filter((i) => i.status === "Blocked").length} blocked issues · {issues.length} connected work items.
          </div>
        )}
        {error && (
          <p className="flex items-center gap-1.5 text-[11px] text-rose">
            <CircleAlert className="size-3.5" /> {error}
          </p>
        )}
        <p className="flex items-start gap-1.5 text-[10px] leading-relaxed text-faint">
          <Info className="mt-0.5 size-3 shrink-0" />
          ContextPilot does not assert a root cause without supporting evidence. Confidence reflects source coverage, not a
          statistical prediction.
        </p>
      </div>
    </Modal>
  );
}

export function ConfidenceGauge({
  value,
  label = "Evidence coverage",
  size = 132,
  tone = "#918aff",
}: {
  value: number;
  label?: string;
  size?: number;
  tone?: string;
}) {
  const radius = 40;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (value / 100) * circumference;
  return (
    <div className="relative inline-flex flex-col items-center justify-center" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" width={size} height={size} className="-rotate-90">
        <circle cx="50" cy="50" r={radius} fill="none" stroke="#1b263c" strokeWidth="7" />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke={tone}
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-700"
        />
      </svg>
      <div className="absolute flex flex-col items-center pt-0.5">
        <span className="tabular text-[24px] font-semibold leading-none tracking-[-0.03em] text-ink">{value}</span>
        <span className="mt-1 max-w-[92px] text-center text-[8.5px] font-medium uppercase leading-tight tracking-[0.08em] text-faint">
          {label}
        </span>
      </div>
    </div>
  );
}

export function LoadingSteps({ step, steps }: { step: number; steps: string[] }) {
  return (
    <div className="space-y-2.5">
      {steps.map((label, index) => {
        const done = index < step;
        const active = index === step;
        return (
          <div key={label} className="flex items-center gap-2.5">
            <span
              className={cn(
                "flex size-4 items-center justify-center rounded-full border",
                done
                  ? "border-green/30 bg-green/10 text-green"
                  : active
                    ? "border-violet/40 bg-violet/10 text-violet"
                    : "border-line bg-surface-2 text-faint",
              )}
            >
              {done ? <Check className="size-2.5" /> : active ? <Loader2 className="size-2.5 animate-spin" /> : <span className="size-1 rounded-full bg-current" />}
            </span>
            <span className={cn("text-[11.5px]", done ? "text-ink-soft" : active ? "font-medium text-ink" : "text-faint")}>{label}</span>
          </div>
        );
      })}
    </div>
  );
}

export function SeverityLegend() {
  return null;
}

export function ExternalSourceNotice() {
  return (
    <span className="inline-flex items-center gap-1 text-[9.5px] text-faint">
      <Info className="size-2.5" /> Links open the source in Jira or Confluence where one was retrieved
    </span>
  );
}

export function RefreshButton({ onClick, label = "Refresh" }: { onClick: () => void; label?: string }) {
  return (
    <Button size="sm" variant="ghost" leadingIcon={<Loader2 className="size-3" />} onClick={onClick}>
      {label}
    </Button>
  );
}

export function InlineLink({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 text-[11px] font-medium text-violet transition-colors hover:text-violet-bright"
    >
      {children}
    </button>
  );
}

export { Badge };
