"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  Background,
  Controls,
  MiniMap,
  Panel,
  Position,
  ReactFlow,
  addEdge,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type Node,
  MarkerType,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { AgentFlowNode, type AgentFlowNodeData } from "@/components/AgentFlowNode";
import { AgentNodeContextPanel } from "@/components/AgentNodeContextPanel";
import { dedupeAgentGraphNodeIds } from "@/lib/graph-utils";
import type { AgentEdge, AgentGraph, AgentNode, NodeType } from "@/lib/types";

const nodeTypes = { agentFlow: AgentFlowNode };

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const NODE_W = 260;
const NODE_BODY_H = 88;
const GAP_X = 52;
const TOP_FANIN_Y = 0;
const AGENT_ROW_Y = 168;
const MEMORY_GAP_ABOVE = 72;

/** Vertical gap between depth levels in the system-flow DAG layout. */
const SYSTEM_DEPTH_GAP = 104;

/** Sort within a row / neighbor stack. */
const TYPE_RANK: Record<NodeType, number> = {
  input: 0,
  orchestrator: 1,
  agent: 2,
  router: 3,
  tool: 4,
  llm: 5,
  memory: 6,
  human: 7,
  output: 8,
};

/** `agentic` = one subgraph, read top-to-bottom; `full` = whole-system DAG. */
export type GraphViewMode = "full" | "agentic";

const TOP_FANIN_TYPES = new Set<NodeType>([
  "orchestrator",
  "router",
  "input",
  "human",
]);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function truncateText(s: string, max: number): string {
  const t = s.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1)}…`;
}

/** Return the set of entry-point node IDs for the displayed graph. */
function computeEntryIds(graph: AgentGraph): Set<string> {
  const ids = new Set(graph.nodes.map((n) => n.id));
  if (graph.entryPoint && ids.has(graph.entryPoint)) {
    return new Set([graph.entryPoint]);
  }
  const hasIncoming = new Set(
    graph.edges
      .filter((e) => ids.has(e.source) && ids.has(e.target))
      .map((e) => e.target)
  );
  const roots = graph.nodes
    .filter((n) => !hasIncoming.has(n.id))
    .map((n) => n.id);
  if (roots.length > 0) return new Set(roots);
  return new Set(
    graph.nodes.filter((n) => n.type === "input").map((n) => n.id)
  );
}

/** Return the set of terminal/sink node IDs for the displayed graph. */
function computeTerminalIds(graph: AgentGraph): Set<string> {
  const ids = new Set(graph.nodes.map((n) => n.id));
  const hasOutgoing = new Set(
    graph.edges
      .filter((e) => ids.has(e.source) && ids.has(e.target))
      .map((e) => e.source)
  );
  const sinks = graph.nodes
    .filter((n) => !hasOutgoing.has(n.id))
    .map((n) => n.id);
  if (sinks.length > 0) return new Set(sinks);
  return new Set(
    graph.nodes.filter((n) => n.type === "output").map((n) => n.id)
  );
}

/** Fallback when graph has no `agent` nodes. */
function filterAgenticCoreView(graph: AgentGraph): {
  graph: AgentGraph;
  usedFallback: boolean;
} {
  const keepTypes = new Set<NodeType>([
    "agent",
    "orchestrator",
    "router",
    "human",
    "input",
    "output",
  ]);
  const keep = new Set(
    graph.nodes.filter((n) => keepTypes.has(n.type)).map((n) => n.id)
  );
  if (keep.size < 2) {
    return { graph, usedFallback: false };
  }
  const nodes = graph.nodes.filter((n) => keep.has(n.id));
  const edges = graph.edges.filter(
    (e) => keep.has(e.source) && keep.has(e.target)
  );
  if (edges.length === 0 && graph.edges.length > 0) {
    return { graph, usedFallback: true };
  }
  return { graph: { ...graph, nodes, edges }, usedFallback: false };
}

function buildPerAgentStructureGraph(graph: AgentGraph): {
  graph: AgentGraph;
  usedFallback: boolean;
} {
  const agents = graph.nodes.filter((n) => n.type === "agent");
  if (agents.length === 0) {
    return filterAgenticCoreView(graph);
  }
  const agentIds = new Set(agents.map((a) => a.id));
  const keep = new Set<string>();
  for (const id of agentIds) keep.add(id);
  for (const e of graph.edges) {
    if (agentIds.has(e.source) || agentIds.has(e.target)) {
      keep.add(e.source);
      keep.add(e.target);
    }
  }
  const nodes = graph.nodes.filter((n) => keep.has(n.id));
  const edges = graph.edges.filter(
    (e) => keep.has(e.source) && keep.has(e.target)
  );
  const g = { ...graph, nodes, edges };
  if (edges.length === 0 && graph.edges.length > 0) {
    return { graph, usedFallback: true };
  }
  return { graph: g, usedFallback: false };
}

/** Kahn topological sort; `null` if cycle. */
function topologicalOrder(
  nodes: AgentNode[],
  edges: AgentEdge[]
): string[] | null {
  const ids = new Set(nodes.map((n) => n.id));
  const incoming = new Map<string, number>();
  const outs = new Map<string, string[]>();
  nodes.forEach((n) => {
    incoming.set(n.id, 0);
    outs.set(n.id, []);
  });
  edges.forEach((e) => {
    if (!ids.has(e.source) || !ids.has(e.target)) return;
    incoming.set(e.target, (incoming.get(e.target) ?? 0) + 1);
    outs.get(e.source)!.push(e.target);
  });
  const q: string[] = [];
  incoming.forEach((c, id) => {
    if (c === 0) q.push(id);
  });
  const order: string[] = [];
  while (q.length) {
    const id = q.shift()!;
    order.push(id);
    for (const v of outs.get(id)!) {
      const nv = (incoming.get(v) ?? 0) - 1;
      incoming.set(v, nv);
      if (nv === 0) q.push(v);
    }
  }
  if (order.length !== nodes.length) return null;
  return order;
}

/** Longest path in a DAG (any start → any end). */
function longestPathGlobal(
  nodes: AgentNode[],
  edges: AgentEdge[]
): string[] {
  const ids = new Set(nodes.map((n) => n.id));
  const incoming = new Map<string, string[]>();
  nodes.forEach((n) => incoming.set(n.id, []));
  edges.forEach((e) => {
    if (!ids.has(e.source) || !ids.has(e.target)) return;
    incoming.get(e.target)!.push(e.source);
  });
  const topo = topologicalOrder(nodes, edges);
  if (!topo) return nodes.map((n) => n.id);

  const len = new Map<string, number>();
  const back = new Map<string, string | null>();
  for (const id of topo) {
    const preds = incoming.get(id) ?? [];
    if (preds.length === 0) {
      len.set(id, 1);
      back.set(id, null);
    } else {
      let best = 0;
      let bestP: string | null = null;
      for (const p of preds) {
        const l = (len.get(p) ?? 0) + 1;
        if (l > best) {
          best = l;
          bestP = p;
        }
      }
      len.set(id, best);
      back.set(id, bestP);
    }
  }
  const end = [...ids].reduce((a, b) =>
    (len.get(b) ?? 0) > (len.get(a) ?? 0) ? b : a
  );
  const path: string[] = [];
  let cur: string | null = end;
  while (cur) {
    path.push(cur);
    cur = back.get(cur) ?? null;
  }
  path.reverse();
  return path;
}

type LayoutMeta = {
  spineOrder: string[];
  spineSet: Set<string>;
  sideSet: Set<string>;
};

const SIDECAR_X = 56;
const SIDECAR_DY = 44;
const VERT_STEP = 120;
const LAYER_ROW_GAP = 132;

// ---------------------------------------------------------------------------
// System-flow layout — topology-driven DAG
// ---------------------------------------------------------------------------
/**
 * Assigns a depth (layer) for system-flow layout: each node's depth is at least
 * max(predecessor depth + 1). For a DAG this matches the longest-path layering.
 *
 * **Important:** The previous BFS + "revisit on depth change" implementation
 * never terminated on cyclic graphs (depths increased forever around the cycle).
 * We use bounded relaxation instead (≤ n rounds), which always terminates.
 */
function assignDepthsBFS(
  nodeIds: string[],
  edges: Edge[]
): Map<string, number> {
  const ids = new Set(nodeIds);
  const depth = new Map<string, number>(nodeIds.map((id) => [id, 0]));
  if (nodeIds.length === 0) return depth;

  const n = nodeIds.length;
  for (let iter = 0; iter < n; iter++) {
    let changed = false;
    for (const e of edges) {
      if (!ids.has(e.source) || !ids.has(e.target)) continue;
      const ds = depth.get(e.source) ?? 0;
      const next = Math.max(depth.get(e.target) ?? 0, ds + 1);
      if (next !== depth.get(e.target)) {
        depth.set(e.target, next);
        changed = true;
      }
    }
    if (!changed) break;
  }
  return depth;
}

/**
 * Topology-driven layered layout for the system-flow (full) view.
 * Nodes are placed in horizontal rows according to their BFS depth in the
 * actual workflow graph — not grouped by type — so the layout faithfully
 * reflects how the system executes from START to END.
 */
function layoutSystemFlowDAG(
  rfNodes: Node[],
  graph: AgentGraph,
  entryIds: Set<string>
): { laid: Node[]; meta: LayoutMeta; nodeDepths: Map<string, number> } {
  const agentById = new Map(graph.nodes.map((n) => [n.id, n]));
  const rfEdgeList: Edge[] = graph.edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
  }));

  const nodeIds = rfNodes.map((n) => n.id);
  const depths = assignDepthsBFS(nodeIds, rfEdgeList);

  // Group nodes by depth.
  const byDepth = new Map<number, Node[]>();
  for (const n of rfNodes) {
    const d = depths.get(n.id) ?? 0;
    if (!byDepth.has(d)) byDepth.set(d, []);
    byDepth.get(d)!.push(n);
  }

  const depthLevels = [...byDepth.keys()].sort((a, b) => a - b);
  const pos = new Map<string, { x: number; y: number }>();

  depthLevels.forEach((depth, rowIdx) => {
    const row = byDepth.get(depth)!;
    // Sort: entry nodes first, then by type rank, then alphabetically.
    const sorted = [...row].sort((a, b) => {
      if (entryIds.has(a.id) && !entryIds.has(b.id)) return -1;
      if (!entryIds.has(a.id) && entryIds.has(b.id)) return 1;
      const ta = agentById.get(a.id)?.type ?? "agent";
      const tb = agentById.get(b.id)?.type ?? "agent";
      const ra = TYPE_RANK[ta] ?? 99;
      const rb = TYPE_RANK[tb] ?? 99;
      if (ra !== rb) return ra - rb;
      return (agentById.get(a.id)?.label ?? "").localeCompare(
        agentById.get(b.id)?.label ?? ""
      );
    });

    const rowW = sorted.length * (NODE_W + GAP_X) - GAP_X;
    const startX = -rowW / 2;
    sorted.forEach((n, i) => {
      pos.set(n.id, {
        x: startX + i * (NODE_W + GAP_X),
        y: rowIdx * (NODE_BODY_H + SYSTEM_DEPTH_GAP),
      });
    });
  });

  // Use topological order for spine (drives edge handle hints).
  const topo = topologicalOrder(graph.nodes, graph.edges);
  const spineOrder = topo ?? nodeIds;

  const meta: LayoutMeta = {
    spineOrder,
    spineSet: new Set(nodeIds),
    sideSet: new Set(),
  };

  const laid = normalizePositions(rfNodes, pos);
  return { laid, meta, nodeDepths: depths };
}

// ---------------------------------------------------------------------------
// Per-agent layout — unchanged
// ---------------------------------------------------------------------------
function layoutPerAgentVerticalPipeline(
  rfNodes: Node[],
  graph: AgentGraph
): { laid: Node[]; meta: LayoutMeta; chainNodes: string[] } {
  const agents = graph.nodes.filter((n) => n.type === "agent");
  const agentById = new Map(graph.nodes.map((n) => [n.id, n]));
  if (agents.length === 0) {
    const laid = layoutLayeredFromEdges(
      rfNodes,
      graph.nodes,
      graph.edges,
      agentById
    );
    const order = graph.nodes.map((n) => n.id);
    return {
      laid,
      meta: { spineOrder: order, spineSet: new Set(order), sideSet: new Set() },
      chainNodes: [],
    };
  }

  const agentIds = new Set(agents.map((a) => a.id));
  const pos = new Map<string, { x: number; y: number }>();
  const placed = new Set<string>();

  const topRowNodes = graph.nodes
    .filter(
      (n) =>
        TOP_FANIN_TYPES.has(n.type) &&
        graph.edges.some(
          (e) =>
            (e.source === n.id && agentIds.has(e.target)) ||
            (e.target === n.id && agentIds.has(e.source))
        )
    )
    .sort((a, b) => a.label.localeCompare(b.label));

  const topGap = 48;
  const topW =
    topRowNodes.length > 0
      ? topRowNodes.length * (NODE_W + topGap) - topGap
      : 0;
  const topStartX = -topW / 2;
  topRowNodes.forEach((n, i) => {
    pos.set(n.id, { x: topStartX + i * (NODE_W + topGap), y: TOP_FANIN_Y });
    placed.add(n.id);
  });

  const fanInIds = new Set(topRowNodes.map((n) => n.id));
  const coreNodes = graph.nodes.filter((n) => !fanInIds.has(n.id));
  const coreIds = new Set(coreNodes.map((n) => n.id));
  const coreEdges = graph.edges.filter(
    (e) => coreIds.has(e.source) && coreIds.has(e.target)
  );

  let chain: string[];
  if (coreNodes.length === 0) {
    chain = [];
  } else if (topologicalOrder(coreNodes, coreEdges) === null) {
    chain = coreNodes
      .sort((a, b) => a.label.localeCompare(b.label))
      .map((n) => n.id);
  } else {
    chain = longestPathGlobal(coreNodes, coreEdges);
  }

  const chainStartY =
    topRowNodes.length > 0 ? TOP_FANIN_Y + NODE_BODY_H + 64 : AGENT_ROW_Y;
  const colLeft = -NODE_W / 2;

  const chainSet = new Set(chain);
  chain.forEach((id, i) => {
    pos.set(id, { x: colLeft, y: chainStartY + i * VERT_STEP });
    placed.add(id);
  });

  const spineOrder: string[] = [];
  const sidecarIds = new Set<string>();
  const sideStack = new Map<string, number>();

  for (const n of graph.nodes) {
    if (placed.has(n.id)) continue;
    if (n.type === "memory" || n.type === "output") continue;
    const preds = graph.edges
      .filter((e) => e.target === n.id)
      .map((e) => e.source);
    const anchor =
      preds.find((p) => chainSet.has(p)) ?? chain[chain.length - 1];
    if (anchor === undefined) continue;
    const base = pos.get(anchor);
    if (!base) continue;
    const k = sideStack.get(anchor) ?? 0;
    sideStack.set(anchor, k + 1);
    pos.set(n.id, {
      x: colLeft + NODE_W + SIDECAR_X,
      y: base.y + k * SIDECAR_DY,
    });
    placed.add(n.id);
    sidecarIds.add(n.id);
  }

  let maxY = chainStartY;
  if (chain.length > 0) {
    maxY = chainStartY + (chain.length - 1) * VERT_STEP + NODE_BODY_H;
  }
  for (const n of graph.nodes) {
    if (!placed.has(n.id)) continue;
    const p = pos.get(n.id);
    if (p) maxY = Math.max(maxY, p.y + NODE_BODY_H);
  }
  const toolFloor = maxY + MEMORY_GAP_ABOVE + 36;

  const bottomNodes = graph.nodes.filter(
    (n) => (n.type === "memory" || n.type === "output") && !placed.has(n.id)
  );
  bottomNodes.sort((a, b) => a.label.localeCompare(b.label));
  const bottomGap = 40;
  const bw =
    bottomNodes.length > 0
      ? bottomNodes.length * (NODE_W + bottomGap) - bottomGap
      : 0;
  const bx0 = -bw / 2;
  bottomNodes.forEach((n, i) => {
    pos.set(n.id, { x: bx0 + i * (NODE_W + bottomGap), y: toolFloor });
    placed.add(n.id);
  });

  for (const id of fanInIds) spineOrder.unshift(id);
  for (const id of chain) spineOrder.push(id);

  const spineSet = new Set(
    graph.nodes.map((n) => n.id).filter((id) => !sidecarIds.has(id))
  );
  const meta: LayoutMeta = { spineOrder, spineSet, sideSet: sidecarIds };

  const orphans = graph.nodes.filter((n) => !placed.has(n.id));
  const orphanGap = 44;
  const orphanW =
    orphans.length > 0 ? orphans.length * (NODE_W + orphanGap) - orphanGap : 0;
  const ox0 = -orphanW / 2;
  orphans.forEach((n, i) => {
    pos.set(n.id, {
      x: ox0 + i * (NODE_W + orphanGap),
      y: toolFloor + NODE_BODY_H + 56,
    });
  });

  const laid = normalizePositions(rfNodes, pos);
  return { laid, meta, chainNodes: chain };
}

function normalizePositions(
  rfNodes: Node[],
  pos: Map<string, { x: number; y: number }>
): Node[] {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pos.values()) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x + NODE_W);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y + NODE_BODY_H);
  }
  if (!Number.isFinite(minX)) {
    return rfNodes.map((n) => ({ ...n, position: { x: 0, y: 0 } }));
  }
  const ox = -(minX + maxX) / 2;
  const oy = -minY;
  return rfNodes.map((rn) => {
    const p = pos.get(rn.id) ?? { x: 0, y: 0 };
    return { ...rn, position: { x: p.x + ox, y: p.y + oy } };
  });
}

/**
 * Infer which handles to use for an edge.
 *
 * System-flow (full): use node depths — source handle = bottom when the source
 * is shallower than the target, so arrows flow strictly top → bottom along the
 * DAG depth axis.
 *
 * Per-agent: unchanged — uses spine order and sidecar set.
 */
function inferEdgeHandles(
  e: AgentEdge,
  meta: LayoutMeta,
  agentById: Map<string, AgentNode>,
  mode: GraphViewMode,
  nodeDepths?: Map<string, number>
): { sourceHandle: string; targetHandle: string } {
  const { spineOrder, spineSet, sideSet } = meta;
  const s = e.source;
  const t = e.target;

  if (mode === "full" && nodeDepths) {
    const ds = nodeDepths.get(s) ?? 0;
    const dt = nodeDepths.get(t) ?? 0;
    if (ds < dt) return { sourceHandle: "bottom", targetHandle: "top" };
    if (ds === dt) {
      // Same depth row — connect left → right based on spine order.
      const si = spineOrder.indexOf(s);
      const ti = spineOrder.indexOf(t);
      if (si >= 0 && ti >= 0 && si < ti) {
        return { sourceHandle: "right", targetHandle: "left" };
      }
      return { sourceHandle: "left", targetHandle: "right" };
    }
    // Back edge (cycle) — use right → left to avoid crossing the main flow.
    return { sourceHandle: "right", targetHandle: "left" };
  }

  // Per-agent view (unchanged).
  const si = spineOrder.indexOf(s);
  const ti = spineOrder.indexOf(t);
  if (si >= 0 && ti >= 0 && ti === si + 1) {
    return { sourceHandle: "bottom", targetHandle: "top" };
  }
  if (spineSet.has(s) && sideSet.has(t)) {
    return { sourceHandle: "right", targetHandle: "left" };
  }
  return { sourceHandle: "bottom", targetHandle: "top" };
}

function assignDepths(nodeIds: string[], edges: Edge[]): Map<string, number> {
  const ids = new Set(nodeIds);
  const depth = new Map<string, number>();
  nodeIds.forEach((id) => depth.set(id, 0));
  const hasIncoming = new Set<string>();
  edges.forEach((e) => {
    if (ids.has(e.source) && ids.has(e.target)) hasIncoming.add(e.target);
  });
  const roots = nodeIds.filter((id) => !hasIncoming.has(id));
  const queue = (roots.length ? roots : [nodeIds[0]!]).filter(Boolean);
  const seenPass = new Set<string>();
  while (queue.length) {
    const id = queue.shift()!;
    if (seenPass.has(id)) continue;
    seenPass.add(id);
    const d = depth.get(id) ?? 0;
    for (const e of edges) {
      if (e.source !== id || !ids.has(e.target)) continue;
      const next = Math.max(depth.get(e.target) ?? 0, d + 1);
      depth.set(e.target, next);
      queue.push(e.target);
    }
  }
  return depth;
}

function layoutLayeredFromEdges(
  nodes: Node[],
  agentNodes: AgentNode[],
  edges: AgentEdge[],
  agentById: Map<string, AgentNode>
): Node[] {
  if (nodes.length === 0) return [];
  const rfEdges: Edge[] = edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
  }));
  const depths = assignDepths(
    nodes.map((n) => n.id),
    rfEdges
  );
  const byLayer = new Map<number, Node[]>();
  for (const n of nodes) {
    const d = depths.get(n.id) ?? 0;
    if (!byLayer.has(d)) byLayer.set(d, []);
    byLayer.get(d)!.push(n);
  }
  const layers = [...byLayer.keys()].sort((a, b) => a - b);
  const out: Node[] = [];
  for (const layer of layers) {
    const row = byLayer.get(layer)!;
    const sorted = [...row].sort((a, b) => {
      const ta = agentById.get(a.id)?.type ?? "agent";
      const tb = agentById.get(b.id)?.type ?? "agent";
      const ra = TYPE_RANK[ta] ?? 99;
      const rb = TYPE_RANK[tb] ?? 99;
      if (ra !== rb) return ra - rb;
      return String(a.data?.title ?? a.id).localeCompare(
        String(b.data?.title ?? b.id)
      );
    });
    const rowWidth = sorted.length * (NODE_W + GAP_X) - GAP_X;
    const startX = -rowWidth / 2;
    sorted.forEach((n, i) => {
      out.push({
        ...n,
        position: {
          x: startX + i * (NODE_W + GAP_X),
          y: layer * (NODE_BODY_H + LAYER_ROW_GAP),
        },
      });
    });
  }
  return out;
}

function buildRfNodeData(
  n: AgentNode,
  isEntry: boolean,
  isTerminal: boolean
): AgentFlowNodeData {
  return {
    title: n.label,
    subtitle: truncateText(n.description, 96),
    nodeType: n.type,
    isEntry,
    isTerminal,
  };
}

function isDashedEdge(e: AgentEdge, targetNode: AgentNode | undefined): boolean {
  if (e.type === "data") return true;
  if (targetNode?.type === "memory") return true;
  return false;
}

function buildFlow(
  graph: AgentGraph,
  mode: GraphViewMode
): { nodes: Node[]; edges: Edge[] } {
  const isFull = mode === "full";
  const agentById = new Map(graph.nodes.map((n) => [n.id, n]));

  const entryIds = computeEntryIds(graph);
  const terminalIds = computeTerminalIds(graph);

  const nodes: Node[] = graph.nodes.map((n) => ({
    id: n.id,
    type: "agentFlow" as const,
    position: { x: 0, y: 0 },
    data: buildRfNodeData(n, entryIds.has(n.id), terminalIds.has(n.id)),
    sourcePosition: Position.Bottom,
    targetPosition: Position.Top,
  }));

  let laid: Node[];
  let meta: LayoutMeta;
  let nodeDepths: Map<string, number> | undefined;

  if (isFull) {
    const r = layoutSystemFlowDAG(nodes, graph, entryIds);
    laid = r.laid;
    meta = r.meta;
    nodeDepths = r.nodeDepths;
  } else {
    const r = layoutPerAgentVerticalPipeline(nodes, graph);
    laid = r.laid;
    meta = r.meta;
    // Stamp step indices onto spine nodes.
    r.chainNodes.forEach((id, i) => {
      const node = laid.find((n) => n.id === id);
      if (node && node.data) {
        (node.data as AgentFlowNodeData).stepIndex = i + 1;
      }
    });
  }

  const nodeIdSet = new Set(graph.nodes.map((n) => n.id));
  const validAgentEdges = graph.edges.filter(
    (e) => nodeIdSet.has(e.source) && nodeIdSet.has(e.target)
  );

  const edges: Edge[] = validAgentEdges.map((e) => {
    const targetNode = agentById.get(e.target);
    const dashed = isDashedEdge(e, targetNode);
    const handles = inferEdgeHandles(e, meta, agentById, mode, nodeDepths);
    const edgeLabel = truncateText(e.label ?? e.description ?? e.type, 52);
    return {
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: handles.sourceHandle,
      targetHandle: handles.targetHandle,
      type: "smoothstep",
      label: edgeLabel,
      markerEnd: { type: MarkerType.ArrowClosed, width: isFull ? 14 : 16 },
      animated:
        !isFull &&
        !dashed &&
        (e.type === "message" || e.type === "control"),
      style: {
        stroke: dashed ? "#71717a" : "#a1a1aa",
        strokeWidth: isFull ? 1.3 : 1.35,
        strokeDasharray: dashed ? "6 4" : undefined,
        opacity: dashed ? 0.88 : 0.95,
      },
      labelStyle: {
        fontSize: 10,
        fontWeight: 500,
        fill: "#d4d4d8",
      },
      labelBgPadding: [5, 2],
      labelBgBorderRadius: 6,
      labelBgStyle: { fill: "#18181b", fillOpacity: 0.92 },
    };
  });

  return { nodes: laid, edges };
}

type ContextMenuState = {
  nodeId: string;
  clientX: number;
  clientY: number;
};

type AgentGraphFlowProps = {
  graph: AgentGraph | null;
  /** When set, highlights the node and reports clicks to the parent (e.g. chat context). */
  selectedAgentNodeId?: string | null;
  onAgentNodeFocus?: (agentNodeId: string | null) => void;
  /**
   * Use flex height from the parent panel instead of viewport-based `82vh`.
   * Required for /analyze so the canvas does not extend below the column (black band).
   */
  fillParent?: boolean;
};

export function AgentGraphFlow({
  graph,
  selectedAgentNodeId = null,
  onAgentNodeFocus,
  fillParent = false,
}: AgentGraphFlowProps) {
  const viewLabelId = useId();
  const [viewMode, setViewMode] = useState<GraphViewMode>("agentic");
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  const { displayGraph, archFallback } = useMemo(() => {
    if (!graph) return { displayGraph: null, archFallback: false };
    const base = dedupeAgentGraphNodeIds(graph);
    if (viewMode === "full") {
      return { displayGraph: base, archFallback: false };
    }
    const { graph: g, usedFallback } = buildPerAgentStructureGraph(base);
    return { displayGraph: g, archFallback: usedFallback };
  }, [graph, viewMode]);

  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

  useEffect(() => {
    if (!displayGraph) {
      setNodes([]);
      setEdges([]);
      return;
    }
    const built = buildFlow(displayGraph, viewMode);
    setNodes(
      built.nodes.map((n) => ({
        ...n,
        selected: selectedAgentNodeId != null && n.id === selectedAgentNodeId,
      }))
    );
    setEdges(built.edges);
  }, [displayGraph, viewMode, selectedAgentNodeId, setNodes, setEdges]);

  const onConnect = useCallback(
    (params: Connection) =>
      setEdges((eds) => addEdge({ ...params, type: "smoothstep" }, eds)),
    [setEdges]
  );

  const onNodeContextMenu = useCallback(
    (event: ReactMouseEvent, rfNode: Node) => {
      event.preventDefault();
      if (!displayGraph) return;
      const agentNode = displayGraph.nodes.find((n) => n.id === rfNode.id);
      if (!agentNode) return;
      setContextMenu({
        nodeId: rfNode.id,
        clientX: event.clientX,
        clientY: event.clientY,
      });
    },
    [displayGraph]
  );

  const onNodeClick = useCallback(
    (_event: ReactMouseEvent<Element>, rfNode: Node) => {
      setContextMenu(null);
      onAgentNodeFocus?.(rfNode.id);
    },
    [onAgentNodeFocus]
  );

  const contextAgentNode = useMemo(() => {
    if (!contextMenu || !displayGraph) return null;
    return displayGraph.nodes.find((n) => n.id === contextMenu.nodeId) ?? null;
  }, [contextMenu, displayGraph]);

  if (!graph) {
    return (
      <div className="flex h-[min(82vh,980px)] min-h-[560px] items-center justify-center rounded-xl border border-dashed border-zinc-300 bg-zinc-50 text-sm text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900/40 dark:text-zinc-400">
        Run an analysis to render the agent graph.
      </div>
    );
  }

  const canvasFrameClass = fillParent
    ? "relative min-h-0 flex-1 overflow-hidden rounded-xl border border-zinc-700 bg-[#1a1a1a] shadow-inner"
    : "relative h-[min(82vh,980px)] min-h-[560px] w-full overflow-hidden rounded-xl border border-zinc-700 bg-[#1a1a1a] shadow-inner";

  return (
    <div
      className={
        fillParent
          ? "flex h-full min-h-0 flex-col gap-3 font-sans"
          : "flex flex-col gap-3 font-sans"
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400" id={viewLabelId}>
          View
        </span>
        <div
          className="inline-flex rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 dark:border-zinc-700 dark:bg-zinc-900"
          role="group"
          aria-labelledby={viewLabelId}
        >
          <button
            type="button"
            aria-pressed={viewMode === "agentic"}
            onClick={() => {
              setContextMenu(null);
              setViewMode("agentic");
            }}
            className={`rounded-md px-3 py-1.5 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-amber-500/55 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-100 dark:focus-visible:ring-offset-zinc-900 ${
              viewMode === "agentic"
                ? "bg-white text-zinc-900 shadow dark:bg-zinc-800 dark:text-zinc-50"
                : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
            }`}
          >
            Per-agent
          </button>
          <button
            type="button"
            aria-pressed={viewMode === "full"}
            onClick={() => {
              setContextMenu(null);
              setViewMode("full");
            }}
            className={`rounded-md px-3 py-1.5 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-amber-500/55 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-100 dark:focus-visible:ring-offset-zinc-900 ${
              viewMode === "full"
                ? "bg-white text-zinc-900 shadow dark:bg-zinc-800 dark:text-zinc-50"
                : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
            }`}
          >
            System flow
          </button>
        </div>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          {viewMode === "agentic"
            ? "Agent setup: numbered steps show the sequential flow down the spine. START = entry, END = final step. Tools and LLMs are anchored to the right of their calling agent."
            : "Full agentic workflow: nodes positioned by execution depth — START at the top, END at the bottom. Each row shows what runs at that stage of the workflow."}
        </p>
      </div>
      {viewMode === "agentic" && archFallback && (
        <p className="text-xs text-amber-800 dark:text-amber-300">
          Could not derive a per-agent subgraph; showing the high-level core
          instead.
        </p>
      )}
      <div className={canvasFrameClass}>
        <div className="dark h-full min-h-0 rounded-xl">
          <ReactFlow
            key={viewMode}
            nodeTypes={nodeTypes}
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeContextMenu={onNodeContextMenu}
            onNodeClick={onNodeClick}
            onPaneClick={() => {
              setContextMenu(null);
              onAgentNodeFocus?.(null);
            }}
            fitView
            fitViewOptions={
              viewMode === "full"
                ? { padding: 0.22, minZoom: 0.05, maxZoom: 1.25 }
                : { padding: 0.22, minZoom: 0.1, maxZoom: 1.3 }
            }
            minZoom={viewMode === "full" ? 0.05 : 0.08}
            maxZoom={1.6}
            defaultEdgeOptions={{ type: "smoothstep", interactionWidth: 18 }}
            proOptions={{ hideAttribution: true }}
            className="h-full min-h-0 w-full rounded-xl"
            style={
              {
                "--xy-background-color": "#1a1a1a",
              } as CSSProperties
            }
          >
            <Background gap={22} size={1} color="#3f3f46" className="opacity-50" />
            <Panel position="bottom-left" className="m-2 max-w-[210px]">
              <div className="rounded-lg border border-zinc-600 bg-zinc-900/95 px-2.5 py-2 text-[10px] shadow-lg backdrop-blur-sm">
                <p className="mb-1.5 font-semibold text-zinc-200">Legend</p>
                <ul className="space-y-1 text-zinc-300">
                  <li className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500" />
                    START — entry point
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-rose-500" />
                    END — sink / terminal
                  </li>
                  <li className="mt-1.5 flex items-center gap-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-sm bg-violet-500" />
                    Orchestrator / router
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-sm bg-emerald-600" />
                    Agent
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-sm bg-amber-600" />
                    Tool / LLM
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-sm bg-orange-600" />
                    Memory / state
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-none border border-zinc-400 bg-zinc-200 dark:border-zinc-500 dark:bg-zinc-600" />
                    Input / output
                  </li>
                </ul>
              </div>
            </Panel>
            <Controls showInteractive={false} position="bottom-right" />
            <MiniMap
              zoomable
              pannable
              className="!bg-zinc-800"
              maskColor="rgba(24,24,27,0.85)"
              nodeColor={() => "#52525b"}
            />
          </ReactFlow>
        </div>
        {typeof document !== "undefined" &&
          contextMenu &&
          displayGraph &&
          contextAgentNode &&
          createPortal(
            <AgentNodeContextPanel
              graph={displayGraph}
              node={contextAgentNode}
              clientX={contextMenu.clientX}
              clientY={contextMenu.clientY}
              onClose={() => setContextMenu(null)}
            />,
            document.body
          )}
      </div>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        {viewMode === "agentic"
          ? "Numbers on the left of spine nodes show sequential step order. Right-click any node for full details."
          : "Nodes at the same depth share a row — read top to bottom for execution order. Right-click any node for full details."}
      </p>
    </div>
  );
}
