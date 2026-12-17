import { memo, useEffect, useMemo, useRef, useState } from "react";
import "@xyflow/react/dist/style.css";
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type Node as FlowNode,
  type NodeProps,
} from "@xyflow/react";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  Copy,
  FileText,
  FolderKanban,
  GitBranch,
  Info,
  Layers,
  Link2,
  Loader2,
  Maximize2,
  MessageSquareText,
  MousePointerClick,
  Network,
  RefreshCw,
  Search,
  Sparkles,
  Target,
  UserRound,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { useApp } from "@/store/AppStore";
import { Badge, Button, Card, EmptyState, Select } from "@/components/ui";
import { DemoDataNote, NewInvestigationModal, PageHeader } from "@/components/shared";
import { LiveGate } from "@/components/LiveStatus";
import {
  buildGraphDataset,
  connectedEntities,
  filterKinds,
  immediateNeighbors,
  kindLabel,
  neighborhood,
  nodeDetail,
  sliceGraph,
} from "@/lib/graph";
import { getProject } from "@/lib/selectors";
import { localStore } from "@/lib/platform";
import type { GraphNodeData, GraphNodeKind, SourceRef } from "@/types";
import type { InvestigationInput } from "@/lib/investigation";
import { cn } from "@/utils/cn";

const CATEGORY: Record<GraphNodeKind, { color: string; bg: string; icon: LucideIcon; label: string }> = {
  project: { color: "#a79fff", bg: "rgba(145,138,255,.12)", icon: FolderKanban, label: "Project" },
  issue: { color: "#7cb9ff", bg: "rgba(88,166,255,.12)", icon: GitBranch, label: "Issue" },
  dependency: { color: "#f2b75c", bg: "rgba(242,183,92,.12)", icon: Link2, label: "Dependency" },
  document: { color: "#5fddcd", bg: "rgba(63,208,190,.12)", icon: FileText, label: "Document" },
  decision: { color: "#c4b5fd", bg: "rgba(167,139,250,.12)", icon: BookOpen, label: "Decision" },
  goal: { color: "#71e0b4", bg: "rgba(85,214,161,.12)", icon: Target, label: "Goal" },
  team: { color: "#f78da4", bg: "rgba(244,112,139,.12)", icon: Users, label: "Team" },
  person: { color: "#aeb9cd", bg: "rgba(148,163,184,.12)", icon: UserRound, label: "Person" },
};

const ALL_KINDS: GraphNodeKind[] = ["project", "issue", "dependency", "document", "decision", "goal", "team", "person"];

const statusTone = (status?: string) => {
  if (!status) return "bg-faint";
  const lower = status.toLowerCase();
  if (/(blocked|critical|off track|off-track|at risk|open)/.test(lower)) return "bg-rose";
  if (/(pending|monitoring|mitigating|in progress|in review|at-risk)/.test(lower)) return "bg-amber";
  if (/(done|accepted|resolved|on track|complete|page)/.test(lower)) return "bg-green";
  return "bg-blue";
};

type ContextFlowNode = FlowNode<GraphNodeData, "context">;

const ContextNode = memo(function ContextNode({ data, selected }: NodeProps<ContextFlowNode>) {
  const category = CATEGORY[data.kind];
  const Icon = category.icon;
  return (
    <div
      className={cn(
        "cp-node relative w-[174px] rounded-lg border bg-[#0e1728]/95 px-2.5 py-2 shadow-[0_8px_24px_-12px_rgba(0,0,0,.8)] backdrop-blur-sm transition-colors",
        selected ? "border-violet/80" : "border-[#25324a] hover:border-[#3a4968]",
      )}
    >
      <Handle type="target" position={Position.Left} />
      <div className="flex items-start gap-2">
        <span
          className="flex size-[22px] shrink-0 items-center justify-center rounded-md border"
          style={{ color: category.color, background: category.bg, borderColor: `${category.color}30` }}
        >
          <Icon className="size-3" strokeWidth={1.9} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center justify-between gap-1">
            <span className="text-[7.5px] font-semibold uppercase tracking-[0.1em]" style={{ color: category.color }}>
              {category.label}
            </span>
            <span className="text-[7.5px] text-faint">{data.degree ?? 0} links</span>
          </span>
          <span className="mt-0.5 block line-clamp-2 text-[10.5px] font-medium leading-[1.3] text-ink">{data.label}</span>
        </span>
      </div>
      <div className="mt-1.5 flex items-center gap-1.5 border-t border-line/70 pt-1.5">
        {data.status && <span className={cn("size-1.5 shrink-0 rounded-full", statusTone(data.status))} />}
        <span className="truncate text-[8px] capitalize text-faint">{data.status ?? data.subtitle}</span>
        {data.status && <span className="ml-auto truncate text-[7.5px] text-faint">{data.subtitle.split(" · ")[0]}</span>}
      </div>
      <Handle type="source" position={Position.Right} />
    </div>
  );
});

const nodeTypes = { context: ContextNode };

function Canvas({
  nodes,
  edges,
  onSelect,
  structureKey,
  fitNonce,
  focusRequest,
}: {
  nodes: ContextFlowNode[];
  edges: Edge[];
  onSelect: (id: string | null) => void;
  structureKey: string;
  fitNonce: number;
  focusRequest: { id: string; nonce: number } | null;
}) {
  const { fitView } = useReactFlow();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fitView({ padding: 0.18, duration: 450 });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [structureKey, fitNonce, fitView]);

  useEffect(() => {
    if (!focusRequest) return;
    const target = nodes.find((node) => node.id === focusRequest.id);
    if (!target) return;
    const timer = window.setTimeout(() => {
      void fitView({ nodes: [target], padding: 2.8, duration: 550, maxZoom: 1 });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [focusRequest, nodes, fitView]);

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      onNodeClick={(_, node) => onSelect(node.id)}
      onPaneClick={() => onSelect(null)}
      fitView
      fitViewOptions={{ padding: 0.18 }}
      minZoom={0.25}
      maxZoom={1.6}
      nodesDraggable
      proOptions={{ hideAttribution: true }}
      defaultEdgeOptions={{ type: "smoothstep" }}
      aria-label="Interactive knowledge graph of projects, issues, dependencies, documents, decisions, goals, teams and people"
    >
      <Background variant={BackgroundVariant.Dots} gap={18} size={1} color="#1b2740" />
      <Controls position="bottom-left" showInteractive={false} />
      <MiniMap
        position="bottom-right"
        pannable
        zoomable
        nodeColor={(node) => CATEGORY[(node.data as GraphNodeData).kind].color}
        nodeStrokeWidth={2}
        maskColor="rgba(7,11,20,.72)"
        style={{ width: 132, height: 88 }}
      />
    </ReactFlow>
  );
}

function GraphLoading() {
  return (
    <Card className="relative flex h-[min(70vh,620px)] items-center justify-center overflow-hidden">
      <div className="absolute inset-0 opacity-40">
        {[
          { left: "10%", top: "32%" },
          { left: "27%", top: "16%" },
          { left: "28%", top: "58%" },
          { left: "46%", top: "38%" },
          { left: "64%", top: "18%" },
          { left: "63%", top: "60%" },
          { left: "81%", top: "40%" },
        ].map((pos, index) => (
          <span
            key={index}
            className="shimmer absolute h-[48px] w-[146px] rounded-lg border border-line"
            style={{ left: pos.left, top: pos.top }}
          />
        ))}
      </div>
      <div className="relative z-10 flex flex-col items-center gap-2 rounded-xl border border-line bg-[#0b1321]/95 px-5 py-4 text-center">
        <Loader2 className="size-5 animate-spin text-violet" />
        <p className="text-[12px] font-medium text-ink">Normalizing connected context</p>
        <p className="max-w-[280px] text-[10px] leading-relaxed text-muted">
          Building the graph from Jira work, Confluence knowledge, decisions, ownership and dependency records.
        </p>
      </div>
    </Card>
  );
}

export default function KnowledgeGraph() {
  const {
    workspace,
    mode,
    setMode,
    navigate,
    requestAsk,
    openSource,
    graphFocus,
    setGraphFocus,
    preferences,
    setPreference,
    live,
  } = useApp();
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [reload, setReload] = useState(0);
  const [kinds, setKinds] = useState<Set<GraphNodeKind>>(new Set(ALL_KINDS));
  // Boot from any focus (project, issue, document, decision...) so deep links open on the right neighborhood.
  const [boot] = useState(() => {
    const initialDataset = buildGraphDataset(workspace);
    const focus = graphFocus && initialDataset.nodes.some((n) => n.id === graphFocus) ? graphFocus : null;
    const focusNode = focus ? initialDataset.nodes.find((n) => n.id === focus) : undefined;
    const projectId =
      focusNode?.projectId && workspace.projects.some((p) => p.id === focusNode.projectId) ? focusNode.projectId : "p-atlas";
    return { projectId, focus, root: focus ?? `project:${projectId}` };
  });
  const [scope, setScope] = useState<string>(boot.projectId);
  const [depth, setDepth] = useState<number>(preferences.graphDepth);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(boot.focus);
  const [visibleIds, setVisibleIds] = useState<Set<string>>(
    () => new Set(neighborhood(buildGraphDataset(workspace), [boot.root], preferences.graphDepth)),
  );
  const [focusRequest, setFocusRequest] = useState<{ id: string; nonce: number } | null>(null);
  const [fitNonce, setFitNonce] = useState(0);
  const [investigationOpen, setInvestigationOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(true);
  const [panelTab, setPanelTab] = useState<"overview" | "connections">("overview");
  const [searchOpen, setSearchOpen] = useState(false);
  const searchArea = useRef<HTMLDivElement>(null);

  const dataset = useMemo(() => buildGraphDataset(workspace), [workspace]);

  useEffect(() => {
    setStatus("loading");
    const timer = window.setTimeout(() => {
      setStatus("ready");
    }, 420);
    return () => window.clearTimeout(timer);
  }, [mode, reload, workspace.id, dataset]);

  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      if (searchArea.current && !searchArea.current.contains(event.target as Node)) setSearchOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  useEffect(() => {
    setPanelTab("overview");
  }, [selectedId]);

  // Whenever the underlying records change (first load, reload), open on the scoped project's neighborhood.
  useEffect(() => {
    // Keep the scope on a project that exists in the current records (sample vs live workspaces differ).
    const effectiveScope = workspace.projects.some((project) => project.id === scope) ? scope : (workspace.projects[0]?.id ?? "all");
    if (effectiveScope !== scope) setScope(effectiveScope);
    const root = `project:${effectiveScope}`;
    if (dataset.nodes.some((node) => node.id === root)) {
      setVisibleIds(new Set(neighborhood(dataset, [root], depth)));
      setSelectedId((current) => current ?? root);
    } else if (dataset.nodes.length) {
      setVisibleIds(new Set(dataset.nodes.map((node) => node.id)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataset]);

  const filteredKinds = useMemo(() => filterKinds(dataset, kinds), [dataset, kinds]);
  const projectNodeId = scope !== "all" ? `project:${scope}` : null;

  const visibleFiltered = useMemo(() => {
    let ids = new Set(visibleIds);
    if (projectNodeId) ids.add(projectNodeId);
    const allowed = new Set(
      filteredKinds.nodes
        .filter((n) => scope === "all" || n.projectId === scope || n.id === projectNodeId)
        .map((n) => n.id),
    );
    ids = new Set([...ids].filter((id) => allowed.has(id)));
    return ids;
  }, [visibleIds, filteredKinds.nodes, scope, projectNodeId]);

  const sliced = useMemo(() => sliceGraph(filteredKinds, visibleFiltered), [filteredKinds, visibleFiltered]);

  const degree = useMemo(() => {
    const map = new Map<string, number>();
    dataset.edges.forEach((edge) => {
      map.set(edge.source, (map.get(edge.source) ?? 0) + 1);
      map.set(edge.target, (map.get(edge.target) ?? 0) + 1);
    });
    return map;
  }, [dataset]);

  const neighborIds = useMemo(
    () => (selectedId ? new Set([selectedId, ...immediateNeighbors(dataset, selectedId)]) : null),
    [dataset, selectedId],
  );

  const nodes = useMemo<ContextFlowNode[]>(
    () =>
      sliced.nodes.map((node) => ({
        id: node.id,
        type: "context",
        position: { x: node.x, y: node.y },
        data: { ...node.data, degree: degree.get(node.id) ?? 0 },
        selected: node.id === selectedId,
        draggable: true,
        className: neighborIds && !neighborIds.has(node.id) ? "cp-dim" : "",
      })),
    [sliced.nodes, selectedId, degree, neighborIds],
  );

  const edges = useMemo<Edge[]>(
    () =>
      sliced.edges.map((edge) => {
        const related = selectedId === edge.source || selectedId === edge.target;
        return {
          id: edge.id,
          source: edge.source,
          target: edge.target,
          type: "smoothstep",
          label: preferences.showEdgeLabels ? edge.label : undefined,
          labelStyle: { fill: "#8b9ab3", fontSize: 8.5, fontFamily: "Inter Variable" },
          labelBgStyle: { fill: "#0c1422", fillOpacity: 0.92 },
          labelBgPadding: [4, 2] as [number, number],
          labelBgBorderRadius: 3,
          className: related ? "cp-edge-live" : neighborIds ? "cp-dim" : "",
          style: {
            stroke: related ? "#918aff" : "#31405f",
            strokeWidth: related ? 1.6 : 1,
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            width: 11,
            height: 11,
            color: related ? "#918aff" : "#31405f",
          },
        };
      }),
    [sliced.edges, selectedId, preferences.showEdgeLabels],
  );

  const selectedNode = dataset.nodes.find((node) => node.id === selectedId) ?? null;
  const detail = selectedNode ? nodeDetail(dataset, workspace, selectedNode) : null;
  const connected = selectedNode ? connectedEntities(dataset, selectedNode.id) : [];
  const missingNeighbors = selectedNode
    ? immediateNeighbors(dataset, selectedNode.id).filter((id) => !visibleFiltered.has(id))
    : [];

  const structureKey = `${scope}:${depth}:${[...visibleFiltered].sort().join(",")}:${[...kinds].sort().join(",")}`;

  const chooseScope = (nextScope: string, nextDepth = depth) => {
    setScope(nextScope);
    if (nextScope === "all") {
      setVisibleIds(new Set(dataset.nodes.map((n) => n.id)));
      setSelectedId(null);
    } else {
      const root = `project:${nextScope}`;
      setVisibleIds(new Set(neighborhood(dataset, [root], nextDepth)));
      setSelectedId(root);
      setGraphFocus(root);
    }
  };

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return dataset.nodes
      .filter((node) => `${node.label} ${node.subtitle} ${node.entityId}`.toLowerCase().includes(q))
      .slice(0, 7);
  }, [dataset.nodes, query]);

  const selectNode = (id: string | null, options: { reveal?: boolean; focus?: boolean } = {}) => {
    setSelectedId(id);
    if (!id) return;
    if (options.reveal || !visibleFiltered.has(id)) {
      setVisibleIds((prev) => new Set([...prev, id, ...immediateNeighbors(dataset, id)]));
    }
    if (options.focus) setFocusRequest({ id, nonce: Date.now() });
  };

  const expandSelected = () => {
    if (!selectedNode) return;
    const neighbors = immediateNeighbors(dataset, selectedNode.id);
    setVisibleIds((prev) => new Set([...prev, selectedNode.id, ...neighbors]));
    setFitNonce((prev) => prev + 1);
  };

  const expandAll = () => {
    setVisibleIds(new Set(dataset.nodes.map((n) => n.id)));
    setFitNonce((prev) => prev + 1);
  };

  const resetView = () => {
    setKinds(new Set(ALL_KINDS));
    chooseScope("p-atlas", preferences.graphDepth);
    setPanelTab("overview");
    setQuery("");
    setFitNonce((prev) => prev + 1);
  };

  const previewSource = () => {
    if (!selectedNode || !detail) return;
    const kindMap: Record<GraphNodeKind, SourceRef["kind"]> = {
      project: "graph",
      issue: "jira",
      person: "team",
      team: "team",
      document: "confluence",
      decision: "decision",
      goal: "goal",
      dependency: "graph",
    };
    openSource({
      id: `graph-node:${selectedNode.id}`,
      kind: kindMap[selectedNode.kind],
      title: detail.source?.title ?? selectedNode.label,
      subtitle: detail.source?.subtitle ?? selectedNode.subtitle,
      entityId: detail.source?.entityId ?? selectedNode.entityId,
      confidence: "verified",
    });
  };

  const startInvestigation = (input: InvestigationInput) => {
    localStore.write("pending-investigation", input);
    navigate("investigations");
  };

  if (mode === "live" && live.status !== "ready") {
    return (
      <LiveGate
        eyebrow={<>Workspace <span className="text-line-strong">/</span> <span className="text-muted">Knowledge graph</span></>}
        title="Knowledge graph"
        description="The connected shape of the work, normalized from retrieved records."
      />
    );
  }

  const activeProject = scope !== "all" ? getProject(workspace, scope) : null;

  return (
    <div className="animate-fade-up">
      <NewInvestigationModal open={investigationOpen} onClose={() => setInvestigationOpen(false)} onStart={startInvestigation} defaultProjectId={scope !== "all" ? scope : undefined} />
      <PageHeader
        eyebrow={<>Workspace <span className="text-line-strong">/</span> <span className="text-muted">Knowledge Graph</span></>}
        title="Knowledge graph"
        description="The connected shape of the work: projects, issues, dependencies, knowledge, decisions, goals, teams and people — normalized from the active context source."
        meta={
          <>
            <DemoDataNote>Normalized demo graph · {dataset.nodes.length} nodes</DemoDataNote>
            <span className="flex items-center gap-1"><Network className="size-3 text-teal" /> {dataset.edges.length} relationships</span>
            <span className="flex items-center gap-1"><Layers className="size-3 text-violet" /> {visibleFiltered.size} in view</span>
          </>
        }
        actions={
          <>
            <Button size="sm" variant="secondary" leadingIcon={<MessageSquareText className="size-3.5" />} onClick={() => requestAsk("Who owns the payment gateway dependency?")}>
              Ask about this graph
            </Button>
            <Button size="sm" variant="primary" leadingIcon={<Sparkles className="size-3.5" />} onClick={() => setInvestigationOpen(true)}>
              Investigate context
            </Button>
          </>
        }
      />

      {status === "loading" && <GraphLoading />}

      {status === "error" && (
        <Card className="p-6">
          <div className="mx-auto flex max-w-xl flex-col items-center text-center">
            <span className="mb-3 flex size-11 items-center justify-center rounded-xl border border-amber/25 bg-amber/10 text-amber">
              <AlertTriangle className="size-5" />
            </span>
            <h2 className="text-[16px] font-semibold text-ink">Graph context could not be retrieved</h2>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted">
              No authorized Jira, Confluence or Teamwork Graph response is available. ContextPilot does not fall back to
              demo nodes for live workspaces, because doing so would misrepresent the evidence.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Button size="sm" variant="primary" onClick={() => setReload((prev) => prev + 1)} leadingIcon={<RefreshCw className="size-3.5" />}>
                Retry retrieval
              </Button>
              <Button size="sm" variant="secondary" onClick={() => navigate("settings")}>Open integration setup</Button>
              <Button size="sm" variant="ghost" onClick={() => setMode("demo")}>Switch to demo workspace</Button>
            </div>
            <div className="mt-5 w-full rounded-lg border border-line bg-base-raised/50 p-3 text-left">
              <p className="mb-1.5 text-[9px] font-semibold uppercase tracking-[0.1em] text-faint">Adapter log</p>
              <p className="mono text-[9.5px] leading-relaxed text-muted">
                graph adapter · scope=read:graph:* · result=NOT_CONFIGURED<br />
                demo fallback · BLOCKED by isolation policy<br />
                retry hint · install Forge app and approve manifest scopes
              </p>
            </div>
          </div>
        </Card>
      )}

      {status === "ready" && (
        <>
          <Card data-tour="graph" className="overflow-hidden">
            <div className="flex flex-col gap-2 border-b border-line px-3 py-2.5 lg:flex-row lg:items-center">
              <div className="relative flex-1 lg:max-w-[280px]" ref={searchArea}>
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint" />
                <input
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setSearchOpen(true);
                  }}
                  onFocus={() => setSearchOpen(true)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && searchResults[0]) {
                      selectNode(searchResults[0].id, { reveal: true, focus: true });
                      setSearchOpen(false);
                      setQuery("");
                    }
                    if (event.key === "Escape") setSearchOpen(false);
                  }}
                  placeholder="Find a node in the graph…"
                  aria-label="Search graph nodes"
                  className="h-8 w-full rounded-lg border border-line bg-base-raised/60 pl-8 pr-7 text-[11.5px] text-ink placeholder:text-faint hover:border-line-strong focus:border-violet/60"
                />
                {query && (
                  <button type="button" aria-label="Clear graph search" onClick={() => setQuery("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-faint hover:text-ink">
                    <X className="size-3.5" />
                  </button>
                )}
                {searchOpen && query.trim() && (
                  <div className="animate-enter absolute left-0 top-[calc(100%+6px)] z-30 w-[310px] overflow-hidden rounded-lg border border-line-strong bg-[#0d1524] shadow-xl">
                    {searchResults.length === 0 ? (
                      <p className="px-3 py-3 text-[10.5px] text-faint">No node matched this search.</p>
                    ) : (
                      <ul className="p-1">
                        {searchResults.map((result) => {
                          const category = CATEGORY[result.kind];
                          const Icon = category.icon;
                          return (
                            <li key={result.id}>
                              <button
                                type="button"
                                onClick={() => {
                                  selectNode(result.id, { reveal: true, focus: true });
                                  setSearchOpen(false);
                                  setQuery("");
                                }}
                                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-surface-2"
                              >
                                <Icon className="size-3.5 shrink-0" style={{ color: category.color }} />
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-[10.5px] font-medium text-ink-soft">{result.label}</span>
                                  <span className="block truncate text-[8.5px] text-faint">{category.label} · {result.subtitle}</span>
                                </span>
                                <ArrowRight className="size-3 text-faint" />
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Select value={scope} onChange={(event) => chooseScope(event.target.value)} aria-label="Graph scope">
                  <option value="all">All connected work</option>
                  {workspace.projects.map((project) => <option key={project.id} value={project.id}>{project.key} — {project.name}</option>)}
                </Select>
                <Select
                  value={String(depth)}
                  onChange={(event) => {
                    const next = Number(event.target.value);
                    setDepth(next);
                    setPreference("graphDepth", next);
                    if (scope !== "all") setVisibleIds(new Set(neighborhood(dataset, [`project:${scope}`], next)));
                  }}
                  aria-label="Relationship depth"
                >
                  <option value="1">1 hop</option>
                  <option value="2">2 hops</option>
                  <option value="3">3 hops</option>
                </Select>
                <Button size="sm" variant="ghost" leadingIcon={<Maximize2 className="size-3" />} onClick={() => setFitNonce((prev) => prev + 1)}>
                  Fit
                </Button>
                <Button size="sm" variant="ghost" leadingIcon={<Layers className="size-3" />} onClick={expandAll}>
                  Expand all
                </Button>
                <button
                  type="button"
                  onClick={() => setPreference("showEdgeLabels", !preferences.showEdgeLabels)}
                  aria-pressed={preferences.showEdgeLabels}
                  className={cn(
                    "flex h-8 items-center gap-1.5 rounded-lg border px-2 text-[10.5px]",
                    preferences.showEdgeLabels ? "border-line-strong bg-surface-2 text-ink-soft" : "border-line text-faint hover:text-ink",
                  )}
                >
                  <Check className={cn("size-3", !preferences.showEdgeLabels && "opacity-0")} /> Labels
                </button>
                <Button size="sm" variant="ghost" onClick={resetView} leadingIcon={<RefreshCw className="size-3" />}>
                  Reset
                </Button>
              </div>
              <div className="ml-auto hidden items-center gap-1.5 text-[9.5px] text-faint xl:flex">
                <span className="size-1.5 rounded-full bg-amber" />
                {workspace.demo ? "Demo adapter · isolated" : "Live records · normalized"}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 border-b border-line bg-base-raised/25 px-3 py-1.5">
              <button
                type="button"
                onClick={() => setLegendOpen((prev) => !prev)}
                className="mr-1 flex items-center gap-1 text-[9.5px] font-semibold uppercase tracking-[0.08em] text-faint hover:text-ink-soft"
              >
                <Layers className="size-3" /> Categories
                <ChevronDown className={cn("size-3 transition-transform", !legendOpen && "-rotate-90")} />
              </button>
              {legendOpen &&
                ALL_KINDS.map((kind) => {
                  const active = kinds.has(kind);
                  const count = dataset.nodes.filter((node) => node.kind === kind).length;
                  const category = CATEGORY[kind];
                  return (
                    <button
                      key={kind}
                      type="button"
                      onClick={() =>
                        setKinds((prev) => {
                          const next = new Set(prev);
                          if (next.has(kind)) next.delete(kind);
                          else next.add(kind);
                          return next;
                        })
                      }
                      aria-pressed={active}
                      className={cn(
                        "flex items-center gap-1.5 rounded-md border px-1.5 py-1 text-[9.5px] transition-colors",
                        active ? "border-line-strong bg-surface-2 text-ink-soft" : "border-line/70 bg-transparent text-faint opacity-60 hover:opacity-100",
                      )}
                    >
                      <span className="size-1.5 rounded-full" style={{ background: active ? category.color : "#4c5b74" }} />
                      {category.label}
                      <span className="mono text-[8px] text-faint">{count}</span>
                    </button>
                  );
                })}
              <span className="ml-auto hidden items-center gap-1 text-[9px] text-faint sm:flex">
                <MousePointerClick className="size-3" /> Select a node to inspect evidence
              </span>
            </div>

            <div className="relative h-[calc(100vh-288px)] min-h-[500px]">
              {nodes.length === 0 ? (
                <div className="flex h-full items-center justify-center">
                  <EmptyState
                    icon={Layers}
                    title="No nodes match this graph view"
                    description="The selected categories or scope returned no connected context. Reset the view to restore the project neighborhood."
                    action={<Button size="sm" variant="secondary" onClick={resetView}>Reset graph view</Button>}
                  />
                </div>
              ) : (
                <ReactFlowProvider>
                  <Canvas
                    nodes={nodes}
                    edges={edges}
                    onSelect={selectNode}
                    structureKey={structureKey}
                    fitNonce={fitNonce}
                    focusRequest={focusRequest}
                  />
                </ReactFlowProvider>
              )}

              {selectedNode && detail && (
                <aside className="animate-enter absolute inset-y-0 right-0 z-20 flex w-[320px] max-w-full flex-col border-l border-line-strong bg-[#0b1321]/97 shadow-[-18px_0_50px_-18px_rgba(0,0,0,.8)] backdrop-blur-md">
                  <div className="flex items-start justify-between gap-2 border-b border-line px-3.5 py-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="flex size-7 shrink-0 items-center justify-center rounded-md border"
                        style={{ color: CATEGORY[selectedNode.kind].color, background: CATEGORY[selectedNode.kind].bg, borderColor: `${CATEGORY[selectedNode.kind].color}35` }}
                      >
                        {(() => {
                          const Icon = CATEGORY[selectedNode.kind].icon;
                          return <Icon className="size-3.5" />;
                        })()}
                      </span>
                      <div className="min-w-0">
                        <p className="text-[8.5px] font-semibold uppercase tracking-[0.1em]" style={{ color: CATEGORY[selectedNode.kind].color }}>
                          {detail.typeLabel}
                        </p>
                        <p className="line-clamp-2 text-[11.5px] font-semibold leading-snug text-ink">{selectedNode.label}</p>
                      </div>
                    </div>
                    <button type="button" onClick={() => setSelectedId(null)} aria-label="Close node details" className="rounded-md p-1 text-faint hover:bg-surface-2 hover:text-ink">
                      <X className="size-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 border-b border-line">
                    {(["overview", "connections"] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setPanelTab(tab)}
                        className={cn(
                          "border-b-2 px-3 py-2 text-[10.5px] font-medium capitalize",
                          panelTab === tab ? "border-violet text-ink" : "border-transparent text-faint hover:text-ink-soft",
                        )}
                      >
                        {tab}
                        {tab === "connections" && <span className="ml-1 font-mono text-[8.5px] text-faint">{connected.length}</span>}
                      </button>
                    ))}
                  </div>
                  <div className="min-h-0 flex-1 overflow-y-auto px-3.5 py-3">
                    {panelTab === "overview" ? (
                      <>
                        <div className="flex flex-wrap gap-1.5">
                          <Badge tone="neutral">{kindLabel(selectedNode.kind)}</Badge>
                          {selectedNode.status && <Badge tone={statusTone(selectedNode.status).includes("rose") ? "rose" : statusTone(selectedNode.status).includes("amber") ? "amber" : "green"}><span className={cn("size-1.5 rounded-full", statusTone(selectedNode.status))} />{selectedNode.status}</Badge>}
                          <Badge tone="neutral">{degree.get(selectedNode.id) ?? 0} relationships</Badge>
                        </div>
                        <p className="mt-3 text-[10.5px] leading-relaxed text-muted">{detail.description}</p>
                        <div className="mt-3 overflow-hidden rounded-lg border border-line">
                          {detail.properties.map((property, index) => (
                            <div key={property.label} className={cn("flex items-start justify-between gap-3 px-2.5 py-1.5", index % 2 === 0 ? "bg-base-raised/40" : "bg-transparent")}>
                              <span className="shrink-0 text-[9px] text-faint">{property.label}</span>
                              <span className="min-w-0 break-words text-right text-[9.5px] font-medium text-ink-soft">{property.value}</span>
                            </div>
                          ))}
                        </div>
                        <div className="mt-3 rounded-lg border border-violet/20 bg-violet/[0.05] px-2.5 py-2">
                          <p className="flex items-center gap-1 text-[8.5px] font-semibold uppercase tracking-[0.08em] text-violet">
                            <Info className="size-2.5" /> Provenance
                          </p>
                          <p className="mt-1 text-[9px] leading-relaxed text-muted">
                            {detail.source?.subtitle ?? "Context returned by the normalized graph adapter."} Source links require permission-aware retrieval in a Forge install.
                          </p>
                        </div>
                        {selectedNode.kind === "project" && selectedNode.entityId && (
                          <div className="mt-2 rounded-lg border border-line px-2.5 py-2 text-[9px] text-faint">
                            {getProject(workspace, selectedNode.entityId)?.description}
                          </div>
                        )}
                      </>
                    ) : (
                      <div>
                        <p className="mb-2 text-[9px] uppercase tracking-[0.08em] text-faint">Connected nodes</p>
                        <div className="space-y-1">
                          {connected.map((connection) => {
                            const category = CATEGORY[connection.node.kind];
                            const Icon = category.icon;
                            return (
                              <button
                                key={`${connection.node.id}-${connection.label}`}
                                type="button"
                                onClick={() => selectNode(connection.node.id, { reveal: true, focus: true })}
                                className="flex w-full items-center gap-2 rounded-md border border-line bg-base-raised/35 px-2 py-1.5 text-left hover:border-line-strong"
                              >
                                <Icon className="size-3 shrink-0" style={{ color: category.color }} />
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-[9.5px] font-medium text-ink-soft">{connection.node.label}</span>
                                  <span className="block truncate text-[8px] text-faint">{connection.direction === "out" ? "→" : "←"} {connection.label}</span>
                                </span>
                                <ArrowRight className="size-2.5 text-faint" />
                              </button>
                            );
                          })}
                          {connected.length === 0 && <p className="py-3 text-[10px] text-faint">No normalized relationships.</p>}
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="space-y-1.5 border-t border-line px-3 py-2.5">
                    <Button size="sm" variant="primary" className="w-full" onClick={previewSource} leadingIcon={<FileText className="size-3" />}>
                      Preview source
                    </Button>
                    {missingNeighbors.length > 0 && (
                      <Button size="sm" variant="secondary" className="w-full" onClick={expandSelected} leadingIcon={<Network className="size-3" />}>
                        Expand {missingNeighbors.length} connected {missingNeighbors.length === 1 ? "node" : "nodes"}
                      </Button>
                    )}
                    <div className="flex items-center justify-between gap-1">
                      {selectedNode.projectId && selectedNode.kind !== "project" && (
                        <button type="button" onClick={() => navigate("project", selectedNode.projectId!)} className="text-[9px] text-violet hover:text-violet-bright">Open project →</button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(selectedNode.id);
                          } catch {
                            // Clipboard may be disabled; the node id remains visible.
                          }
                        }}
                        className="ml-auto flex items-center gap-1 text-[9px] text-faint hover:text-ink"
                      >
                        <Copy className="size-2.5" /> Copy node ID
                      </button>
                    </div>
                  </div>
                </aside>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-base-raised/30 px-3 py-2 text-[9px] text-faint">
              <span className="flex items-center gap-2">
                <span>{nodes.length} visible nodes</span>
                <span className="text-line-strong">·</span>
                <span>{edges.length} relationships</span>
                <span className="text-line-strong">·</span>
                <span>{activeProject ? `${activeProject.key} scope` : "full workspace"}</span>
                {missingNeighbors.length > 0 && <span className="text-amber">· {missingNeighbors.length} hidden neighbors</span>}
              </span>
              <span className="flex items-center gap-2">
                <span className="flex items-center gap-1"><span className="size-1.5 rounded-full bg-amber" /> {workspace.demo ? "Demo graph source" : "Live graph source"}</span>
                <span className="text-line-strong">·</span>
                <span>pan, zoom, drag and select nodes</span>
              </span>
            </div>
          </Card>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[9.5px] text-faint">
            <span className="flex items-center gap-1.5">
              <Network className="size-3" /> Graph is derived from normalized workspace records — not a static screenshot.
              Relationships remain traceable to source records.
            </span>
            <button type="button" onClick={() => navigate("settings")} className="flex items-center gap-1 text-violet hover:text-violet-bright">
              Graph adapter diagnostics <ArrowRight className="size-3" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
