import { useMemo, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  ClipboardCheck,
  Code2,
  Copy,
  Database,
  ExternalLink,
  FileText,
  GitBranch,
  Info,
  KeyRound,
  LockKeyhole,
  MessageSquareText,
  Network,
  Play,
  ShieldCheck,
  Sparkles,
  Terminal,
  Wand2,
  XCircle,
} from "lucide-react";
import { useApp } from "@/store/AppStore";
import { Badge, Button, Card, SectionHeading } from "@/components/ui";
import { DemoDataNote, PageHeader } from "@/components/shared";
import {
  CONVERSATION_STARTERS,
  ROVO_ACTIONS,
  ROVO_AGENT,
  ROVO_CAPABILITIES,
  SYSTEM_PROMPT,
  type RovoAction,
} from "@/data/rovo";
import { cn } from "@/utils/cn";

const verbTone = { GET: "blue", UPDATE: "amber" } as const;

const manifestSnippet = `modules:
  rovo:agent:
    - key: contextpilot-intelligence
      name: ContextPilot Intelligence Agent
      description: Investigates project delivery and explains connected context.
      prompt: resource:agentPrompt;contextpilot-agent.md
      conversationStarters:
        - Why is Atlas delayed, and what evidence supports that?
        - Investigate Nimbus and identify ownership gaps
        - Who owns the payment gateway dependency?
        - What risks threaten the next release?
      actions:
        - investigate-project
        - get-issue-context
        - lookup-graph-relationship
        - propose-jira-update
  action:
    - key: investigate-project
      function: rovoActions
      actionVerb: GET
    - key: get-issue-context
      function: rovoActions
      actionVerb: GET
    - key: lookup-graph-relationship
      function: rovoActions
      actionVerb: GET
    - key: propose-jira-update
      function: rovoActions
      actionVerb: UPDATE`;

type FieldValue = string | boolean;

function validateAction(action: RovoAction, fields: Record<string, FieldValue>): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  action.inputs.forEach((input) => {
    const value = fields[input.name];
    const missing = input.required && (value === undefined || value === "" || value === false);
    if (missing) {
      if (input.name === "confirmed") {
        errors.push("Explicit confirmation is required before this action can be requested.");
      } else {
        errors.push(`${input.name} is required.`);
      }
    }
    if (input.name === "issueKey" && typeof value === "string" && value && !/^[A-Z][A-Z0-9_]+-\d+$/.test(value)) {
      errors.push("issueKey must look like ATLAS-412.");
    }
    if (input.name === "projectKey" && typeof value === "string" && value && !/^[A-Z][A-Z0-9_]+$/.test(value)) {
      errors.push("projectKey must be an uppercase Jira project key.");
    }
    if (input.name === "entityUrl" && typeof value === "string" && value && !/^https:\/\/[a-z0-9.-]+\.atlassian\.net\//i.test(value)) {
      errors.push("entityUrl must be an Atlassian Cloud URL.");
    }
  });
  return { ok: errors.length === 0, errors };
}

export default function RovoAgent() {
  const { navigate, pushToast, workspace } = useApp();
  const [selectedActionKey, setSelectedActionKey] = useState(ROVO_ACTIONS[0].key);
  const [fields, setFields] = useState<Record<string, FieldValue>>({});
  const [validation, setValidation] = useState<{ ok: boolean; errors: string[] } | null>(null);
  const [promptOpen, setPromptOpen] = useState(false);
  const [selectedStarter, setSelectedStarter] = useState<string | null>(null);
  const action = ROVO_ACTIONS.find((item) => item.key === selectedActionKey) ?? ROVO_ACTIONS[0];

  const lastSync = useMemo(() => new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" }), []);

  const copy = async (text: string, title: string) => {
    try {
      await navigator.clipboard.writeText(text);
      pushToast({ title, tone: "success" });
    } catch {
      pushToast({ title: "Clipboard unavailable", description: "Select the text manually instead.", tone: "warning" });
    }
  };

  const attempt = () => {
    const result = validateAction(action, fields);
    setValidation(result);
    if (!result.ok) return;
    pushToast({
      title: "Action not executed",
      description: "The Forge runtime is not detected in this browser preview. No Atlassian request was made.",
      tone: "warning",
    });
  };

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow={<>Platform <span className="text-line-strong">/</span> <span className="text-muted">Rovo Agent</span></>}
        title="ContextPilot Intelligence Agent"
        description="A Forge Rovo agent for project investigation, issue context, dependency explanation and approved Jira updates. Prepared for deployment; inactive in this browser preview."
        meta={
          <>
            <Badge tone="violet"><Sparkles className="size-2.5" /> rovo:agent</Badge>
            <Badge tone="neutral">Scaffolded · not deployed</Badge>
            <DemoDataNote>{ROVO_ACTIONS.length} reusable actions · {CONVERSATION_STARTERS.length} starters</DemoDataNote>
          </>
        }
        actions={
          <>
            <Button size="sm" variant="secondary" leadingIcon={<Copy className="size-3.5" />} onClick={() => copy(manifestSnippet, "Manifest module copied")}>
              Copy module
            </Button>
            <Button size="sm" variant="primary" leadingIcon={<Terminal className="size-3.5" />} onClick={() => navigate("settings")}>
              Setup & deploy
            </Button>
          </>
        }
      />

      <div className="grid gap-3 xl:grid-cols-12">
        <Card className="overflow-hidden xl:col-span-8">
          <div className="relative border-b border-line bg-[radial-gradient(600px_200px_at_15%_-20%,rgba(111,99,237,.16),transparent_65%)] px-5 py-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
              <div className="relative flex size-12 shrink-0 items-center justify-center rounded-xl border border-violet/30 bg-[#111a2f] text-violet shadow-[0_12px_30px_-16px_rgba(111,99,237,.9)]">
                <Bot className="size-6" strokeWidth={1.6} />
                <span className="absolute -bottom-1 -right-1 flex size-4 items-center justify-center rounded-full border border-line bg-[#0d1524]">
                  <span className="size-1.5 rounded-full bg-amber" />
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-ink">{ROVO_AGENT.name}</h2>
                  <Badge tone="amber">Awaiting deployment</Badge>
                </div>
                <p className="mt-1.5 max-w-xl text-[11.5px] leading-relaxed text-muted">{ROVO_AGENT.description}</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Badge tone="neutral"><span className="mono text-[8.5px]">key: {ROVO_AGENT.key}</span></Badge>
                  <Badge tone="neutral"><span className="mono text-[8.5px]">runtime: nodejs22.x</span></Badge>
                  <Badge tone="neutral"><span className="mono text-[8.5px]">prompt: {ROVO_AGENT.promptResource}</span></Badge>
                </div>
              </div>
            </div>
          </div>
          <div className="grid sm:grid-cols-3">
            {[
              { label: "Agent module", status: "Declared", icon: Code2, detail: "rovo:agent present in manifest" },
              { label: "Forge runtime", status: "Not active", icon: Terminal, detail: "No Forge execution context detected" },
              { label: "Rovo availability", status: "Site dependent", icon: Sparkles, detail: "Requires Rovo enabled on the site" },
            ].map((item) => (
              <div key={item.label} className="flex gap-2.5 border-b border-line px-4 py-3 last:border-b-0 sm:border-b-0 sm:border-r sm:last:border-r-0">
                <item.icon className="mt-0.5 size-3.5 shrink-0 text-faint" />
                <div>
                  <p className="text-[10px] font-medium text-ink-soft">{item.label}</p>
                  <p className="text-[9.5px] text-amber">{item.status}</p>
                  <p className="mt-0.5 text-[8.5px] leading-relaxed text-faint">{item.detail}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-base-raised/30 px-4 py-2.5">
            <span className="flex items-center gap-1.5 text-[9px] text-faint">
              <Info className="size-3" /> The agent does not run in this preview. No conversation or write request is sent to Atlassian.
            </span>
            <button type="button" onClick={() => navigate("settings")} className="flex items-center gap-1 text-[9.5px] font-medium text-violet hover:text-violet-bright">
              Deployment checklist <ArrowRight className="size-3" />
            </button>
          </div>
        </Card>

        <Card className="xl:col-span-4">
          <div className="border-b border-line px-4 py-3">
            <SectionHeading title="Activation checklist" description="What must be true before this agent can run." icon={ClipboardCheck} />
          </div>
          <div className="space-y-2.5 px-4 py-3">
            {[
              { label: "Forge app deployed", status: "manual", detail: "Run forge deploy -e development" },
              { label: "App installed in Jira", status: "manual", detail: "Site admin installs from the developer console" },
              { label: "Manifest scopes approved", status: "manual", detail: "Read/write Jira + graph scopes granted" },
              { label: "Teamwork Graph allow-listed", status: "manual", detail: "Atlassian enables graph API for the app ID" },
              { label: "Agent published in Rovo", status: "manual", detail: "Rovo admin makes the agent available" },
            ].map((item) => (
              <div key={item.label} className="flex items-start gap-2">
                <span className="mt-0.5 flex size-3.5 shrink-0 items-center justify-center rounded-full border border-amber/30 bg-amber/10">
                  <span className="size-1 rounded-full bg-amber" />
                </span>
                <div>
                  <p className="text-[10.5px] font-medium text-ink-soft">{item.label}</p>
                  <p className="text-[9px] text-faint">{item.detail}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="border-t border-line px-4 py-2.5">
            <p className="flex items-start gap-1.5 text-[8.5px] leading-relaxed text-faint">
              <LockKeyhole className="mt-0.5 size-2.5 shrink-0" /> No tokens, secrets or OAuth credentials are stored or exposed to the browser.
            </p>
          </div>
        </Card>
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-12">
        <Card className="xl:col-span-8">
          <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
            <SectionHeading title="Forge actions" description="Reusable, permission-aware tools the agent can invoke." icon={Wand2} />
            <Badge tone="violet">Action module</Badge>
          </div>
          <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(280px,.9fr)]">
            <div className="border-b border-line p-1.5 lg:border-b-0 lg:border-r">
              {ROVO_ACTIONS.map((item) => {
                const active = item.key === action.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setSelectedActionKey(item.key);
                      setFields({});
                      setValidation(null);
                    }}
                    className={cn(
                      "mb-1 w-full rounded-lg border px-2.5 py-2.5 text-left transition-colors last:mb-0",
                      active ? "border-violet/30 bg-violet/[0.06]" : "border-transparent hover:border-line hover:bg-surface-2/50",
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <Badge tone={verbTone[item.verb]}>{item.verb}</Badge>
                      <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-ink-soft">{item.name}</span>
                      {item.requiresConfirmation && <ShieldCheck className="size-3 shrink-0 text-amber" />}
                    </span>
                    <span className="mt-1 block line-clamp-2 text-[9px] leading-relaxed text-faint">{item.description}</span>
                    <span className="mono mt-1 block text-[8px] text-faint">{item.key}</span>
                  </button>
                );
              })}
            </div>
            <div className="p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="mono text-[9px] text-violet">{action.key}</span>
                <Badge tone={verbTone[action.verb]}>{action.verb}</Badge>
              </div>
              <p className="mt-1.5 text-[10px] leading-relaxed text-muted">{action.description}</p>
              <div className="mt-2.5 space-y-2">
                {action.inputs.map((input) => (
                  <label key={input.name} className="block">
                    <span className="mb-1 flex items-center justify-between gap-2 text-[9px] font-medium text-faint">
                      <span className="mono">{input.name}</span>
                      {input.required ? <span className="text-amber">required</span> : <span className="font-normal lowercase text-faint/70">optional</span>}
                    </span>
                    {input.name === "confirmed" ? (
                      <span className="flex items-center gap-2 rounded-md border border-line bg-base-raised/50 px-2 py-1.5">
                        <input
                          id={`field-${input.name}`}
                          type="checkbox"
                          checked={Boolean(fields[input.name])}
                          onChange={(event) => setFields((prev) => ({ ...prev, [input.name]: event.target.checked }))}
                          className="size-3 accent-[#6f63ed]"
                        />
                        <label htmlFor={`field-${input.name}`} className="text-[9px] text-muted">User explicitly confirmed this write</label>
                      </span>
                    ) : (
                      <input
                        value={typeof fields[input.name] === "string" ? (fields[input.name] as string) : ""}
                        onChange={(event) => setFields((prev) => ({ ...prev, [input.name]: event.target.value }))}
                        placeholder={input.description}
                        className="h-8 w-full rounded-md border border-line bg-base px-2 text-[10px] text-ink placeholder:text-faint focus:border-violet/50"
                      />
                    )}
                  </label>
                ))}
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <Button size="xs" variant="secondary" leadingIcon={<Play className="size-3" />} onClick={attempt}>
                  Validate & attempt
                </Button>
                <Button size="xs" variant="ghost" onClick={() => { setFields({}); setValidation(null); }}>Clear</Button>
              </div>
              {validation && (
                <div className={cn("mt-2.5 rounded-md border px-2.5 py-2", validation.ok ? "border-amber/25 bg-amber/[0.05]" : "border-rose/25 bg-rose/[0.05]")}>
                  <p className={cn("flex items-center gap-1.5 text-[9px] font-medium", validation.ok ? "text-amber" : "text-rose")}>
                    {validation.ok ? <CircleAlert className="size-3" /> : <XCircle className="size-3" />}
                    {validation.ok ? "Payload valid · execution unavailable" : "Validation failed"}
                  </p>
                  {validation.ok ? (
                    <div className="mt-1.5 space-y-1">
                      <p className="text-[8.5px] leading-relaxed text-muted">
                        Forge runtime not detected. No request was sent and no operation is claimed to have succeeded.
                      </p>
                      <pre className="overflow-x-auto rounded border border-line bg-base p-1.5 font-mono text-[8px] leading-relaxed text-faint">
{JSON.stringify({ action: action.key, fields, result: { status: "not_executed", reason: "FORGE_RUNTIME_UNAVAILABLE", request_valid: true } }, null, 2)}
                      </pre>
                    </div>
                  ) : (
                    <ul className="mt-1 space-y-0.5">
                      {validation.errors.map((error) => <li key={error} className="text-[8.5px] text-muted">• {error}</li>)}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>
          <div className="border-t border-line bg-base-raised/25 px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[8.5px] uppercase tracking-[0.08em] text-faint">Scopes</span>
              {action.scopes.map((scope) => <span key={scope} className="mono rounded border border-line bg-surface-2 px-1.5 py-0.5 text-[8px] text-muted">{scope}</span>)}
            </div>
            <p className="mt-1.5 flex items-center gap-1.5 text-[8.5px] text-faint">
              <ShieldCheck className="size-2.5 text-amber" />
              {action.requiresConfirmation ? "Consequential action: explicit user confirmation is mandatory. The handler verifies permissions and reports the real API status." : "Read-only action. Results are filtered by the invoking user's Atlassian permissions."}
            </p>
          </div>
        </Card>

        <Card className="xl:col-span-4">
          <div className="border-b border-line px-4 py-3">
            <SectionHeading title="Conversation starters" description="Published with the rovo:agent module." icon={MessageSquareText} />
          </div>
          <div className="space-y-1.5 p-2.5">
            {CONVERSATION_STARTERS.map((starter) => (
              <button
                key={starter}
                type="button"
                onClick={() => {
                  setSelectedStarter(starter);
                  pushToast({ title: "Starter staged", description: "Rovo conversations require a deployed and published agent.", tone: "default" });
                }}
                className={cn(
                  "flex w-full items-start gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors",
                  selectedStarter === starter ? "border-violet/30 bg-violet/[0.06]" : "border-line bg-base-raised/30 hover:border-line-strong",
                )}
              >
                <Sparkles className="mt-0.5 size-3 shrink-0 text-violet" />
                <span className="min-w-0 flex-1 text-[10px] leading-snug text-ink-soft">{starter}</span>
                <ArrowUpRight className="mt-0.5 size-2.5 shrink-0 text-faint" />
              </button>
            ))}
          </div>
          {selectedStarter ? (
            <div className="border-t border-line bg-base-raised/30 px-3.5 py-3">
              <p className="text-[8.5px] uppercase tracking-[0.08em] text-faint">Staged conversation</p>
              <p className="mt-1 text-[10px] leading-relaxed text-ink-soft">{selectedStarter}</p>
              <p className="mt-2 rounded border border-amber/20 bg-amber/[0.05] px-2 py-1.5 text-[8.5px] leading-relaxed text-amber/90">
                Not sent. The Rovo agent is scaffolded but not active in this preview.
              </p>
              <div className="mt-2 flex gap-1.5">
                <Button size="xs" variant="ghost" onClick={() => copy(selectedStarter, "Conversation starter copied")} leadingIcon={<Copy className="size-2.5" />}>Copy</Button>
                <Button size="xs" variant="ghost" onClick={() => navigate("ask")} leadingIcon={<MessageSquareText className="size-2.5" />}>Try in Ask</Button>
              </div>
            </div>
          ) : (
            <div className="border-t border-line px-3.5 py-3 text-[8.5px] leading-relaxed text-faint">
              Select a starter to stage it. Agents identify their sources and ask for confirmation before consequential writes.
            </div>
          )}
        </Card>
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-12">
        <Card className="xl:col-span-7">
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
            <SectionHeading title="System prompt" description="Agent role, evidence rules and write-action guardrails." icon={FileText} />
            <div className="flex items-center gap-1.5">
              <Button size="xs" variant="ghost" leadingIcon={<Copy className="size-3" />} onClick={() => copy(SYSTEM_PROMPT, "System prompt copied")}>Copy</Button>
              <Button size="xs" variant="secondary" onClick={() => setPromptOpen((prev) => !prev)} trailingIcon={<ChevronDown className={cn("size-3 transition-transform", promptOpen && "rotate-180")} />}>
                {promptOpen ? "Collapse" : "View all"}
              </Button>
            </div>
          </div>
          <div className={cn("relative overflow-hidden px-4 py-3", !promptOpen && "max-h-[190px]")}>
            <pre className="whitespace-pre-wrap font-mono text-[9px] leading-relaxed text-muted">{SYSTEM_PROMPT}</pre>
            {!promptOpen && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#0d1524] to-transparent" />}
          </div>
          <div className="flex items-center justify-between border-t border-line px-4 py-2 text-[8.5px] text-faint">
            <span className="mono">{ROVO_AGENT.promptResource}</span>
            <span className="flex items-center gap-1"><Code2 className="size-2.5" /> Prompt resource · keep in sync with manifest</span>
          </div>
        </Card>

        <div className="space-y-3 xl:col-span-5">
          <Card>
            <div className="border-b border-line px-4 py-3">
              <SectionHeading title="Permission & safety model" description="Genuine Forge boundaries, not a simulated chatbot." icon={ShieldCheck} />
            </div>
            <div className="space-y-2 px-4 py-3">
              {[
                { icon: KeyRound, title: "Runs as the invoking user", detail: "Atlassian permissions filter every Jira, Confluence and graph read. No app-level privileged browsing." },
                { icon: LockKeyhole, title: "Secrets never reach the browser", detail: "Provider credentials, tokens and privileged API calls stay in the Forge backend runtime." },
                { icon: ShieldCheck, title: "Confirmation before writes", detail: "Write actions require explicit confirmation with the proposed issue and change summary." },
                { icon: CheckCircle2, title: "Success requires a tool result", detail: "The agent never claims an update succeeded without a successful Atlassian API response." },
              ].map((item) => (
                <div key={item.title} className="flex gap-2.5 rounded-md border border-line bg-base-raised/35 px-2.5 py-2">
                  <item.icon className="mt-0.5 size-3.5 shrink-0 text-violet" />
                  <div>
                    <p className="text-[10px] font-medium text-ink-soft">{item.title}</p>
                    <p className="mt-0.5 text-[9px] leading-relaxed text-muted">{item.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <div className="border-b border-line px-4 py-3">
              <SectionHeading title="Capability status" description="What is scaffolded versus platform-gated." icon={Database} />
            </div>
            <div className="divide-y divide-line/60 px-4">
              {ROVO_CAPABILITIES.map((capability) => (
                <div key={capability.capability} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-[10px] font-medium text-ink-soft">{capability.capability}</p>
                    <p className="mono truncate text-[8px] text-faint">{capability.module}</p>
                  </div>
                  <Badge tone={capability.status === "scaffolded" ? "green" : capability.status === "approval-required" || capability.status === "deployment-required" ? "amber" : "violet"}>
                    {capability.status.replace("-", " ")}
                  </Badge>
                </div>
              ))}
            </div>
            <div className="border-t border-line px-4 py-2">
              <button type="button" onClick={() => navigate("settings")} className="flex w-full items-center justify-between text-[9.5px] font-medium text-violet hover:text-violet-bright">
                Manual configuration & admin approvals <ExternalLink className="size-2.5" />
              </button>
            </div>
          </Card>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-base-raised/30 px-3 py-2 text-[9px] text-faint">
        <span className="flex items-center gap-1.5"><GitBranch className="size-3" /> Workspace: {workspace.name} · agent data access is permission-scoped, never site-wide by default.</span>
        <span className="flex items-center gap-1.5"><Network className="size-3" /> Prepared {lastSync} · deployment required before Rovo invocation</span>
      </div>
    </div>
  );
}
