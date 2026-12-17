import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  Copy,
  FileText,
  GitBranch,
  History,
  Info,
  type LucideIcon,
  Lightbulb,
  MessageSquareText,
  Network,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserRound,
} from "lucide-react";
import { useApp } from "@/store/AppStore";
import { Avatar, Badge, Button, Card, Progress, Select } from "@/components/ui";
import { DemoDataNote, PageHeader } from "@/components/shared";
import { LiveGate } from "@/components/LiveStatus";
import { SourcePills } from "@/components/SourcePreview";
import { formatDateTime } from "@/lib/format";
import { getProject } from "@/lib/selectors";
import type { AskAnswer, Conversation } from "@/types";
import { cn } from "@/utils/cn";

const suggestedQuestions = [
  { question: "Why is Atlas delayed?", icon: Sparkles, hint: "Blockers and evidence" },
  { question: "What decisions affect ATLAS-412?", icon: GitBranch, hint: "Decision trace" },
  { question: "Who owns the payment gateway dependency?", icon: UserRound, hint: "Ownership and gaps" },
  { question: "Which documents explain the checkout implementation?", icon: FileText, hint: "Confluence context" },
  { question: "What risks threaten the next release?", icon: ShieldCheck, hint: "Exposure and mitigation" },
  { question: "Why is Nimbus off track?", icon: Network, hint: "Cross-team dependency" },
];

const factIcon = {
  jira: GitBranch,
  confluence: FileText,
  graph: Network,
  risk: ShieldCheck,
};

function statusMeta(status: AskAnswer["status"]) {
  if (status === "grounded") return { label: "Grounded in sources", tone: "green" as const, icon: CheckCircle2 };
  if (status === "partial") return { label: "Partial evidence coverage", tone: "amber" as const, icon: CircleAlert };
  return { label: "Context unavailable", tone: "neutral" as const, icon: Info };
}

function AnswerCard({
  answer,
  isLast,
  onFollowUp,
  onOpenSource,
}: {
  answer: AskAnswer;
  isLast: boolean;
  onFollowUp: (question: string) => void;
  onOpenSource: (source: AskAnswer["sources"][number]) => void;
}) {
  const { pushToast } = useApp();
  const meta = statusMeta(answer.status);
  const StatusIcon = meta.icon;
  const copy = async () => {
    try {
      const text = [
        answer.headline,
        "",
        "Verified facts:",
        ...answer.facts.map((f) => `- ${f.text}`),
        "",
        "Inferred recommendations:",
        ...answer.inferences.map((i) => `- ${i.text} (${i.rationale})`),
        "",
        "Next actions:",
        ...answer.actions.map((a) => `- ${a.title}: ${a.detail}`),
        "",
        `Sources: ${answer.sources.map((s) => s.title).join("; ")}`,
      ].join("\n");
      await navigator.clipboard.writeText(text);
      pushToast({ title: "Answer copied", description: "Facts and sources copied to the clipboard.", tone: "success" });
    } catch {
      pushToast({ title: "Clipboard unavailable", tone: "warning" });
    }
  };

  return (
    <div className="animate-fade-up">
      <div className="mb-1.5 flex items-center gap-2">
        <span className="flex size-5 items-center justify-center rounded-md border border-violet/25 bg-violet/10 text-violet">
          <Sparkles className="size-3" />
        </span>
        <span className="text-[10.5px] font-semibold text-ink">ContextPilot</span>
        <Badge tone={meta.tone}><StatusIcon className="size-2.5" /> {meta.label}</Badge>
        {answer.scope !== "Workspace context" && <span className="truncate text-[9px] text-faint">{answer.scope}</span>}
        <span className="ml-auto hidden text-[8.5px] text-faint sm:block">{formatDateTime(answer.createdAt)}</span>
      </div>
      <div className="rounded-xl border border-line bg-[#0d1626]">
        <div className="flex flex-col justify-between gap-3 border-b border-line px-4 py-3 sm:flex-row sm:items-start">
          <div className="min-w-0">
            <h3 className="text-[13px] font-semibold leading-snug tracking-[-0.01em] text-ink">{answer.headline}</h3>
            <div className="mt-1 flex items-center gap-2 text-[9px] text-faint">
              <span>{answer.facts.length} verified facts</span>
              <span>·</span>
              <span>{answer.inferences.length} inferences</span>
              <span>·</span>
              <span>{answer.sources.length} sources</span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <div className="text-right">
              <p className="mono text-[10px] text-ink-soft">{answer.confidence ? `${answer.confidence}%` : "—"}</p>
              <p className="text-[8px] uppercase tracking-[0.08em] text-faint">evidence coverage</p>
            </div>
            <div className="w-16"><Progress value={answer.confidence} height={4} tone={answer.status === "unavailable" ? "rose" : answer.confidence >= 65 ? "green" : "amber"} /></div>
            <button type="button" onClick={copy} aria-label="Copy answer" className="rounded p-1 text-faint hover:bg-surface-2 hover:text-ink">
              <Copy className="size-3" />
            </button>
          </div>
        </div>

        {answer.status === "unavailable" ? (
          <div className="px-4 py-3.5">
            <div className="flex items-start gap-2 rounded-lg border border-amber/20 bg-amber/[0.05] px-3 py-2.5">
              <CircleAlert className="mt-0.5 size-3.5 shrink-0 text-amber" />
              <div>
                <p className="text-[10.5px] font-medium text-amber">No evidence was retrieved for this question</p>
                <p className="mt-1 text-[10px] leading-relaxed text-muted">{answer.caveat}</p>
              </div>
            </div>
            <div className="mt-3 space-y-2">
              {answer.actions.map((action) => (
                <div key={action.title} className="flex gap-2 text-[10px]">
                  <ArrowRight className="mt-0.5 size-3 shrink-0 text-violet" />
                  <p><span className="font-medium text-ink-soft">{action.title}.</span> <span className="text-muted">{action.detail}</span></p>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="px-4 py-3.5">
              <p className="mb-2 flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.1em] text-green">
                <CheckCircle2 className="size-3" /> Verified facts <span className="font-normal normal-case tracking-normal text-faint">— retrieved from connected records</span>
              </p>
              <ol className="space-y-2.5">
                {answer.facts.map((fact, index) => {
                  const Icon = factIcon[fact.category] ?? Check;
                  return (
                    <li key={`${fact.text}-${index}`} className="flex gap-2.5">
                      <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border border-line bg-surface-2 text-faint">
                        <Icon className="size-2.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] leading-relaxed text-ink-soft">{fact.text}</p>
                        {fact.sources.length > 0 && (
                          <div className="mt-1"><SourcePills sources={fact.sources} onOpen={onOpenSource} max={2} /></div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>

            {answer.inferences.length > 0 && (
              <div className="border-t border-amber/15 bg-amber/[0.035] px-4 py-3">
                <p className="mb-2 flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.1em] text-amber">
                  <Lightbulb className="size-2.5" /> Inferred — validate before acting
                </p>
                <div className="space-y-2">
                  {answer.inferences.map((inference, index) => (
                    <div key={`${inference.text}-${index}`}>
                      <p className="text-[10.5px] leading-relaxed text-ink-soft">{inference.text}</p>
                      <p className="mt-0.5 text-[9px] leading-relaxed text-faint">Why: {inference.rationale}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="border-t border-line px-4 py-3">
              <p className="mb-2 text-[9px] font-semibold uppercase tracking-[0.1em] text-faint">Recommended next steps</p>
              <div className="space-y-1.5">
                {answer.actions.map((action) => (
                  <div key={action.title} className="flex items-start gap-2 rounded-md border border-line bg-base-raised/40 px-2.5 py-2">
                    <ArrowRight className="mt-0.5 size-3 shrink-0 text-violet" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[10.5px] font-medium text-ink-soft">{action.title}</p>
                      <p className="mt-0.5 text-[9px] leading-relaxed text-muted">{action.detail}</p>
                    </div>
                    {action.owner && <span className="shrink-0 text-[8.5px] text-faint">{action.owner}</span>}
                  </div>
                ))}
              </div>
            </div>

            {answer.sources.length > 0 && (
              <details className="group border-t border-line">
                <summary className="flex cursor-pointer list-none items-center gap-1.5 px-4 py-2 text-[9.5px] text-muted hover:text-ink-soft">
                  <BookOpen className="size-3" /> Sources used ({answer.sources.length})
                  <ChevronRight className="ml-auto size-3 transition-transform group-open:rotate-90" />
                </summary>
                <div className="grid gap-1 px-4 pb-3 sm:grid-cols-2">
                  {answer.sources.map((source, index) => (
                    <button
                      key={`${source.id}-${index}`}
                      type="button"
                      onClick={() => onOpenSource(source)}
                      className="flex items-center gap-1.5 rounded border border-line bg-base-raised/40 px-2 py-1.5 text-left text-[9px] text-muted hover:border-violet/40 hover:text-ink"
                    >
                      {source.kind === "jira" ? <GitBranch className="size-2.5 shrink-0 text-blue" /> : source.kind === "confluence" ? <FileText className="size-2.5 shrink-0 text-teal" /> : <Network className="size-2.5 shrink-0 text-violet" />}
                      <span className="truncate">{source.title}</span>
                      <ArrowUpRight className="ml-auto size-2.5 shrink-0" />
                    </button>
                  ))}
                </div>
              </details>
            )}
          </>
        )}

        <div className="flex items-start gap-1.5 border-t border-line px-4 py-2 text-[8.5px] leading-relaxed text-faint">
          <Info className="mt-px size-2.5 shrink-0" />
          {answer.caveat}
        </div>

        {isLast && answer.followUps.length > 0 && (
          <div className="flex flex-wrap gap-1.5 border-t border-line bg-base-raised/20 px-4 py-2.5">
            <span className="mr-1 flex items-center gap-1 text-[8.5px] uppercase tracking-[0.08em] text-faint"><MessageSquareText className="size-2.5" /> Follow up</span>
            {answer.followUps.map((question) => (
              <button
                key={question}
                type="button"
                onClick={() => onFollowUp(question)}
                className="rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[9px] text-muted hover:border-violet/40 hover:text-ink"
              >
                {question}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function EmptyConversation({
  onAsk,
  busy,
  scopeLabel,
  scopeProjectId,
  onScopeChange,
  projects,
  suggestions,
}: {
  onAsk: (question: string) => void;
  suggestions: { question: string; icon: LucideIcon; hint: string }[];
  busy: boolean;
  scopeLabel: string;
  scopeProjectId: string;
  onScopeChange: (id: string) => void;
  projects: { id: string; key: string; name: string }[];
}) {
  const { workspace } = useApp();
  return (
    <div className="flex h-full flex-col items-center justify-center px-4 py-8 text-center">
      <div className="relative mb-3">
        <div className="flex size-11 items-center justify-center rounded-xl border border-violet/30 bg-violet/[0.08] text-violet">
          <Sparkles className="size-5" strokeWidth={1.7} />
        </div>
        <span className="absolute -bottom-1 -right-1 flex size-4 items-center justify-center rounded-full border border-line bg-[#0e1728] text-green">
          <Check className="size-2.5" />
        </span>
      </div>
      <h2 className="text-[16px] font-semibold tracking-[-0.02em] text-ink">Ask the context, not the internet.</h2>
      <p className="mt-1.5 max-w-md text-[11px] leading-relaxed text-muted">
        ContextPilot connects Jira issues, Confluence knowledge, decisions, dependencies and people. Ask why work is
        blocked, who owns a gate or which decisions shape the next release.
      </p>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
        <span className="text-[9.5px] text-faint">Scope</span>
        <Select value={scopeProjectId} onChange={(event) => onScopeChange(event.target.value)} aria-label="Question scope">
          <option value="all">All connected context</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.key} — {p.name}</option>)}
        </Select>
        <Badge tone="neutral">{scopeLabel}</Badge>
      </div>
      <div className="mt-5 grid w-full max-w-2xl gap-1.5 text-left sm:grid-cols-2">
        {suggestions.map((item) => (
          <button
            key={item.question}
            type="button"
            disabled={busy}
            onClick={() => onAsk(item.question)}
            className="group flex items-start gap-2.5 rounded-lg border border-line bg-base-raised/40 px-3 py-2.5 text-left transition-colors hover:border-violet/35 hover:bg-surface-2/60 disabled:opacity-50"
          >
            <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded border border-line bg-surface-2 text-muted group-hover:text-violet">
              <item.icon className="size-3" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[10.5px] font-medium leading-snug text-ink-soft">{item.question}</span>
              <span className="mt-0.5 block text-[8.5px] text-faint">{item.hint}</span>
            </span>
            <ArrowUpRight className="mt-0.5 size-3 shrink-0 text-faint opacity-0 group-hover:opacity-100" />
          </button>
        ))}
      </div>
      <p className="mt-4 flex items-center gap-1.5 text-[8.5px] text-faint">
        <span className="size-1.5 rounded-full bg-amber" /> {workspace.demo ? "Suggested questions run against the labeled sample workspace. No live model or Atlassian request is used." : "Suggested questions run against live records retrieved from this site. No external model is called."}
      </p>
    </div>
  );
}

export default function AskContextPilot() {
  const {
    workspace,
    conversations,
    activeConversation,
    activeConversationId,
    setActiveConversation,
    newConversation,
    deleteConversation,
    sendQuestion,
    askBusy,
    pendingQuestion,
    consumePendingQuestion,
    openSource,
    navigate,
    mode,
    setGraphFocus,
    live,
  } = useApp();
  const suggestions = useMemo(() => {
    if (workspace.demo) return suggestedQuestions;
    const firstProject = workspace.projects[0];
    const blocked = workspace.issues.find((issue) => issue.status === "Blocked");
    const page = workspace.docs[0];
    return [
      firstProject ? { question: `Why is ${firstProject.key} delayed?`, icon: Sparkles, hint: "Blockers and evidence" } : { question: "What is blocking the work?", icon: Sparkles, hint: "Blockers and evidence" },
      blocked ? { question: `Why is ${blocked.key} blocked?`, icon: GitBranch, hint: "Issue context" } : { question: "Which work is blocked?", icon: GitBranch, hint: "Issue context" },
      { question: "Who owns this dependency?", icon: UserRound, hint: "Ownership and gaps" },
      page ? { question: `What does “${page.title.slice(0, 40)}” explain?`, icon: FileText, hint: "Connected knowledge" } : { question: "Which documents explain this work?", icon: FileText, hint: "Connected knowledge" },
      { question: "What risks threaten the next release?", icon: ShieldCheck, hint: "Exposure and mitigation" },
    ];
  }, [workspace]);
  const [input, setInput] = useState("");
  const [scopeProjectId, setScopeProjectId] = useState("all");
  const messagesEnd = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const messages = activeConversation?.messages ?? [];
  const lastAnswerMessage = [...messages].reverse().find((message) => message.answer);
  const lastAnswer = lastAnswerMessage?.answer;
  const scopeLabel = scopeProjectId === "all" ? "Workspace depth" : getProject(workspace, scopeProjectId)?.key ?? "Workspace";

  useEffect(() => {
    if (!pendingQuestion || askBusy) return;
    const question = consumePendingQuestion();
    if (question) {
      void sendQuestion(question, { projectId: scopeProjectId === "all" ? undefined : scopeProjectId });
    }
  }, [pendingQuestion, askBusy, consumePendingQuestion, sendQuestion, scopeProjectId]);

  useEffect(() => {
    messagesEnd.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, askBusy]);

  const ask = (question: string) => {
    const trimmed = question.trim();
    if (!trimmed || askBusy) return;
    setInput("");
    void sendQuestion(trimmed, { projectId: scopeProjectId === "all" ? undefined : scopeProjectId });
    inputRef.current?.focus();
  };

  const askScope = lastAnswer?.scope ?? scopeLabel;
  const sourceCounts = {
    jira: lastAnswer?.sources.filter((s) => s.kind === "jira").length ?? 0,
    confluence: lastAnswer?.sources.filter((s) => s.kind === "confluence").length ?? 0,
    graph: lastAnswer?.sources.filter((s) => s.kind === "graph").length ?? 0,
  };

  if (mode === "live" && live.status !== "ready") {
    return (
      <LiveGate
        eyebrow={<>Workspace <span className="text-line-strong">/</span> <span className="text-muted">Ask ContextPilot</span></>}
        title="Ask ContextPilot"
        description="A conversational investigation workspace grounded in authorized workspace context."
      />
    );
  }

  return (
    <div className="animate-fade-up flex h-[calc(100vh-55px)] min-h-[680px] flex-col">
      <div className="shrink-0">
        <PageHeader
          eyebrow={<>Intelligence <span className="text-line-strong">/</span> <span className="text-muted">Ask ContextPilot</span> <span className="rounded border border-amber/20 bg-amber/[0.06] px-1.5 py-0.5 text-[8px] tracking-[0.08em] text-amber">{workspace.demo ? "Demo reasoning" : "Live context"}</span></>}
          title="Ask ContextPilot"
          description="Question the connected context. Every factual claim cites a source; every recommendation is labelled as inference."
          meta={
            <>
              <DemoDataNote>Answers grounded in seeded workspace records</DemoDataNote>
              <span className="flex items-center gap-1"><CheckCircle2 className="size-3 text-green" /> Sources attached</span>
              <span className="flex items-center gap-1"><ShieldCheck className="size-3 text-violet" /> No consequential writes</span>
            </>
          }
          actions={
            <Button size="sm" variant="primary" leadingIcon={<Plus className="size-3.5" />} onClick={() => newConversation()}>
              New conversation
            </Button>
          }
        />
      </div>

      <div className="grid min-h-0 flex-1 gap-3 xl:grid-cols-[218px_minmax(0,1fr)_272px]">
        <Card className="hidden min-h-0 flex-col xl:flex">
          <div className="flex items-center justify-between border-b border-line px-3 py-2.5">
            <span className="flex items-center gap-1.5 text-[10.5px] font-semibold text-ink"><History className="size-3.5 text-faint" /> History</span>
            <button type="button" aria-label="Start new conversation" onClick={() => newConversation()} className="rounded-md border border-line bg-surface-2 p-1 text-muted hover:text-ink"><Plus className="size-3" /></button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
            {conversations.length === 0 ? (
              <p className="px-2 py-6 text-center text-[10px] leading-relaxed text-faint">No conversations yet. Ask a question to create one.</p>
            ) : (
              conversations.map((conversation: Conversation) => {
                const active = conversation.id === activeConversationId;
                const answerMessage = [...conversation.messages].reverse().find((message) => message.answer);
                return (
                  <div
                    key={conversation.id}
                    className={cn(
                      "group relative mb-1 rounded-lg border transition-colors",
                      active ? "border-violet/30 bg-violet/[0.06]" : "border-transparent hover:border-line hover:bg-surface-2/50",
                    )}
                  >
                    <button type="button" onClick={() => setActiveConversation(conversation.id)} className="block w-full px-2.5 py-2 text-left">
                      <span className="flex items-center gap-1.5">
                        <MessageSquareText className={cn("size-3 shrink-0", active ? "text-violet" : "text-faint")} />
                        <span className="min-w-0 flex-1 truncate text-[10.5px] font-medium leading-snug text-ink-soft">{conversation.title}</span>
                      </span>
                      <span className="mt-1 flex items-center gap-1.5 pl-[18px] text-[8px] text-faint">
                        <span>{conversation.messages.length} messages</span>
                        <span>·</span>
                        <span>{answerMessage ? "answered" : "new"}</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete conversation ${conversation.title}`}
                      onClick={() => deleteConversation(conversation.id)}
                      className="absolute right-1.5 top-1.5 rounded p-0.5 text-faint opacity-0 hover:bg-surface-3 hover:text-rose group-hover:opacity-100"
                    >
                      <Trash2 className="size-2.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
          <div className="border-t border-line px-3 py-2 text-[8.5px] leading-relaxed text-faint">
            Conversations are retained locally in this preview. Forge storage is used after deployment.
          </div>
        </Card>

        <Card className="flex min-h-0 flex-col overflow-hidden">
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2">
            <span className="flex items-center gap-1.5 text-[10px] font-medium text-ink-soft">
              <span className="size-1.5 rounded-full bg-green" /> Context retrieval active
            </span>
            <span className="hidden h-3 w-px bg-line sm:block" />
            <span className="hidden text-[9px] text-faint sm:inline">Scope: {scopeLabel}</span>
            <div className="ml-auto flex items-center gap-2">
              <Select value={scopeProjectId} onChange={(event) => setScopeProjectId(event.target.value)} aria-label="Answer scope">
                <option value="all">All context</option>
                {workspace.projects.map((project) => <option key={project.id} value={project.id}>{project.key}</option>)}
              </Select>
              <span className="hidden items-center gap-1 text-[8.5px] text-faint md:flex"><ShieldCheck className="size-2.5" /> Permission-aware adapter</span>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-4">
            {messages.length === 0 && !askBusy ? (
              <EmptyConversation
                onAsk={ask}
                suggestions={suggestions}
                busy={askBusy}
                scopeLabel={scopeLabel}
                scopeProjectId={scopeProjectId}
                onScopeChange={setScopeProjectId}
                projects={workspace.projects}
              />
            ) : (
              <div className="mx-auto max-w-[680px] space-y-5">
                {messages.map((message, index) => {
                  if (message.role === "user") {
                    return (
                      <div key={message.id} className="flex justify-end">
                        <div className="max-w-[86%]">
                          <div className="rounded-xl rounded-br-sm border border-violet/25 bg-violet/[0.1] px-3 py-2">
                            <p className="text-[11.5px] leading-relaxed text-ink">{message.text}</p>
                          </div>
                          <p className="mt-1 flex items-center justify-end gap-1.5 text-[8px] text-faint">
                            <UserRound className="size-2.5" /> You · {message.at ? formatDateTime(message.at) : "now"}
                          </p>
                        </div>
                      </div>
                    );
                  }
                  if (!message.answer) return null;
                  const isLast = index === messages.length - 1;
                  return (
                    <AnswerCard
                      key={message.id}
                      answer={message.answer}
                      isLast={isLast}
                      onFollowUp={ask}
                      onOpenSource={openSource}
                    />
                  );
                })}
                {askBusy && (
                  <div className="flex items-start gap-2.5">
                    <span className="flex size-5 items-center justify-center rounded-md border border-violet/25 bg-violet/10 text-violet"><Sparkles className="size-3" /></span>
                    <div className="rounded-xl rounded-tl-sm border border-line bg-[#0d1626] px-3 py-2.5">
                      <div className="flex items-center gap-1">
                        {[0, 1, 2].map((dot) => <span key={dot} className="typing-dot size-1.5 rounded-full bg-violet" style={{ animationDelay: `${dot * 140}ms` }} />)}
                        <span className="ml-1 text-[10px] text-muted">Retrieving connected evidence…</span>
                      </div>
                      <p className="mt-1 text-[8.5px] text-faint">Reading Jira work, Confluence pages, decisions and graph relationships</p>
                    </div>
                  </div>
                )}
                <div ref={messagesEnd} />
              </div>
            )}
          </div>

          <div className="shrink-0 border-t border-line bg-base-raised/35 px-3 py-2.5">
            {messages.length > 0 && (
              <div className="mb-2 flex gap-1.5 overflow-x-auto pb-0.5">
                {["Who owns this dependency?", "What decisions affect this issue?", "What risks threaten the next release?"].map((question) => (
                  <button key={question} type="button" onClick={() => ask(question)} disabled={askBusy} className="shrink-0 rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[8.5px] text-muted hover:border-violet/40 hover:text-ink disabled:opacity-50">
                    {question}
                  </button>
                ))}
              </div>
            )}
            <div data-tour="ask" className={cn("flex items-end gap-2 rounded-xl border bg-base px-2.5 py-2 transition-colors", askBusy ? "border-line" : "border-line-strong focus-within:border-violet/50")}>
              <textarea
                ref={inputRef}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    ask(input);
                  }
                }}
                rows={1}
                placeholder={askBusy ? "ContextPilot is retrieving evidence…" : "Ask about blockers, ownership, decisions or risk…"}
                aria-label="Ask ContextPilot a question"
                disabled={askBusy}
                className="max-h-[110px] min-h-[30px] flex-1 resize-none bg-transparent px-1 py-1 text-[11.5px] leading-relaxed text-ink placeholder:text-faint focus:outline-none disabled:opacity-60"
              />
              <span className="hidden items-center gap-1 pb-1.5 text-[8px] text-faint sm:flex">
                <kbd className="rounded border border-line bg-surface-2 px-1 py-0.5 font-mono text-[8px]">↵</kbd> send
              </span>
              <button
                type="button"
                onClick={() => ask(input)}
                disabled={!input.trim() || askBusy}
                aria-label="Send question"
                className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-violet/40 bg-violet/80 text-white transition-colors hover:bg-violet disabled:cursor-not-allowed disabled:border-line disabled:bg-surface-2 disabled:text-faint"
              >
                <Send className="size-3.5" />
              </button>
            </div>
            <p className="mt-1.5 flex items-center justify-between gap-2 text-[8px] text-faint">
              <span className="flex items-center gap-1"><Info className="size-2.5" /> {workspace.demo ? "Deterministic demo engine. No external LLM, no fabricated source links." : "Deterministic engine over retrieved records. No external LLM, no fabricated source links."}</span>
              <button type="button" onClick={() => navigate("settings")} className="hidden items-center gap-1 text-violet hover:text-violet-bright sm:flex">How answers work <ArrowRight className="size-2.5" /></button>
            </p>
          </div>
        </Card>

        <div className="hidden min-h-0 flex-col gap-3 xl:flex">
          <Card className="flex min-h-0 flex-col">
            <div className="flex items-center justify-between border-b border-line px-3 py-2.5">
              <span className="flex items-center gap-1.5 text-[10.5px] font-semibold text-ink"><BookOpen className="size-3.5 text-faint" /> Evidence trail</span>
              <Badge tone="neutral">{lastAnswer?.sources.length ?? 0}</Badge>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-2.5 py-2.5">
              {lastAnswer ? (
                <>
                  <div className="rounded-md border border-line bg-base-raised/45 px-2.5 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[8.5px] uppercase tracking-[0.08em] text-faint">Evidence coverage</span>
                      <span className="mono text-[10px] text-ink-soft">{lastAnswer.confidence}%</span>
                    </div>
                    <Progress value={lastAnswer.confidence} height={3} tone={lastAnswer.confidence >= 65 ? "green" : "amber"} className="mt-1.5" />
                    <div className="mt-2 space-y-1 text-[9px]">
                      <div className="flex justify-between"><span className="text-faint">Jira sources</span><span className="text-ink-soft">{sourceCounts.jira}</span></div>
                      <div className="flex justify-between"><span className="text-faint">Confluence sources</span><span className="text-ink-soft">{sourceCounts.confluence}</span></div>
                      <div className="flex justify-between"><span className="text-faint">Graph relationships</span><span className="text-ink-soft">{sourceCounts.graph}</span></div>
                      <div className="flex justify-between"><span className="text-faint">Scope</span><span className="max-w-[130px] truncate text-ink-soft">{askScope}</span></div>
                    </div>
                  </div>
                  <div className="mt-2.5 space-y-1">
                    {lastAnswer.sources.slice(0, 7).map((source, index) => (
                      <button key={`${source.id}-${index}`} type="button" onClick={() => openSource(source)} className="flex w-full items-center gap-1.5 rounded-md border border-line bg-base-raised/30 px-2 py-1.5 text-left hover:border-violet/35">
                        {source.kind === "jira" ? <GitBranch className="size-2.5 shrink-0 text-blue" /> : source.kind === "confluence" ? <FileText className="size-2.5 shrink-0 text-teal" /> : <Network className="size-2.5 shrink-0 text-violet" />}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[9px] font-medium text-ink-soft">{source.title}</span>
                          <span className="block truncate text-[7.5px] text-faint">{source.subtitle}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <div className="flex h-full flex-col items-center justify-center px-2 py-8 text-center">
                  <BookOpen className="mb-2 size-4 text-faint" />
                  <p className="text-[10px] font-medium text-ink-soft">Sources appear here</p>
                  <p className="mt-1 text-[9px] leading-relaxed text-faint">Ask a question to see every normalized record used in the answer.</p>
                </div>
              )}
            </div>
            <div className="border-t border-line px-3 py-2">
              <button
                type="button"
                onClick={() => {
                  setGraphFocus("project:p-atlas");
                  navigate("graph");
                }}
                className="flex w-full items-center justify-between text-[9.5px] font-medium text-violet hover:text-violet-bright"
              >
                Open full context graph <ArrowUpRight className="size-3" />
              </button>
            </div>
          </Card>
          <Card>
            <div className="border-b border-line px-3 py-2.5"><span className="flex items-center gap-1.5 text-[10.5px] font-semibold text-ink"><Info className="size-3.5 text-faint" /> Reading this answer</span></div>
            <div className="space-y-2 px-3 py-2.5">
              <div className="flex items-start gap-1.5">
                <CheckCircle2 className="mt-0.5 size-3 shrink-0 text-green" />
                <p className="text-[9px] leading-relaxed text-muted"><span className="font-medium text-ink-soft">Verified</span> — directly retrieved from a named Jira, Confluence or graph record.</p>
              </div>
              <div className="flex items-start gap-1.5">
                <Lightbulb className="mt-0.5 size-3 shrink-0 text-amber" />
                <p className="text-[9px] leading-relaxed text-muted"><span className="font-medium text-ink-soft">Inferred</span> — a recommendation derived from evidence. Validate before acting.</p>
              </div>
              <div className="flex items-start gap-1.5">
                <CircleAlert className="mt-0.5 size-3 shrink-0 text-faint" />
                <p className="text-[9px] leading-relaxed text-muted">If context is unavailable, ContextPilot says so rather than filling the gap.</p>
              </div>
            </div>
            <div className="border-t border-line px-3 py-2 text-[8px] leading-relaxed text-faint">
              <Avatar person={workspace.people.find((p) => p.id === workspace.currentUserId)} size={14} /> Viewing as {workspace.people.find((p) => p.id === workspace.currentUserId)?.name} · {workspace.demo ? "demo permissions" : "your permissions"}
            </div>
          </Card>
        </div>
      </div>
      <div className="mt-2 flex shrink-0 items-center justify-between rounded-lg border border-line bg-base-raised/25 px-3 py-1.5 text-[8.5px] text-faint">
        <span>{workspace.demo ? "Demo mode · answers may be partial by design when evidence is missing." : "Live mode · answers are partial when the retrieved context is incomplete."}</span>
        <span className="hidden items-center gap-1 sm:flex"><CheckCircle2 className="size-2.5 text-green" /> No live write actions available in this workspace</span>
      </div>
    </div>
  );
}
