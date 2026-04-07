"use client";

import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import type { NodeType } from "@/lib/types";

const typeClasses: Record<NodeType, string> = {
  input:    "border-zinc-600/60 bg-zinc-900/60 text-zinc-200",
  orchestrator: "border-violet-500/60 bg-violet-950/70 text-violet-100",
  router:   "border-violet-500/50 bg-violet-950/60 text-violet-200",
  agent:    "border-emerald-500/60 bg-emerald-950/70 text-emerald-100",
  tool:     "border-amber-500/60 bg-amber-950/70 text-amber-100",
  llm:      "border-amber-400/50 bg-amber-950/60 text-amber-200",
  memory:   "border-orange-500/60 bg-orange-950/70 text-orange-100",
  human:    "border-sky-500/60 bg-sky-950/70 text-sky-100",
  output:   "border-slate-500/60 bg-slate-900/60 text-slate-200",
};

const handleClass =
  "!h-2 !w-2 !border !border-zinc-600/70 !bg-zinc-900 !opacity-0 group-hover:!opacity-100 !transition-opacity !duration-150";

export type AgentFlowNodeData = {
  title: string;
  subtitle: string;
  nodeType: NodeType;
  /** True if this node is the graph entry point (or an inferred root). */
  isEntry?: boolean;
  /** True if this node is a sink (no outgoing edges in the displayed graph). */
  isTerminal?: boolean;
  /** 1-based position along the per-agent vertical spine. */
  stepIndex?: number;
} & Record<string, unknown>;

export type AgentFlowRfNode = Node<AgentFlowNodeData, "agentFlow">;

export function AgentFlowNode({ data, selected }: NodeProps<AgentFlowRfNode>) {
  const tc = typeClasses[data.nodeType] ?? typeClasses.agent;

  const ringClass = selected
    ? "ring-2 ring-violet-400/90 ring-offset-2 ring-offset-[#09090b]"
    : data.isEntry
      ? "ring-2 ring-emerald-400 ring-offset-1 ring-offset-[#09090b]"
      : data.isTerminal
        ? "ring-2 ring-rose-400 ring-offset-1 ring-offset-[#09090b]"
        : "";

  return (
    <div
      className={`group relative min-w-[220px] max-w-[280px] cursor-pointer rounded-xl border px-3 py-2.5 shadow-md transition-[box-shadow,transform] duration-150 hover:-translate-y-px hover:shadow-xl ${tc} ${ringClass}`}
    >
      {/* START badge */}
      {data.isEntry && (
        <div className="pointer-events-none absolute -top-6 left-0 right-0 flex justify-center">
          <span className="rounded-full bg-emerald-500 px-2.5 py-0.5 font-mono text-[9px] font-semibold tracking-widest text-white shadow-sm uppercase">
            Start
          </span>
        </div>
      )}

      {/* END badge */}
      {data.isTerminal && !data.isEntry && (
        <div className="pointer-events-none absolute -top-6 left-0 right-0 flex justify-center">
          <span className="rounded-full bg-rose-500/90 px-2.5 py-0.5 font-mono text-[9px] font-semibold tracking-widest text-white shadow-sm uppercase">
            End
          </span>
        </div>
      )}

      {/* Step-number badge */}
      {data.stepIndex !== undefined && (
        <div className="pointer-events-none absolute -left-4 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full border border-zinc-700 bg-zinc-800 font-mono text-[9px] font-bold text-zinc-300 shadow">
          {data.stepIndex}
        </div>
      )}

      <Handle id="top" type="target" position={Position.Top} className={handleClass} />
      <Handle id="left" type="target" position={Position.Left} className={handleClass} />
      <Handle id="bottom" type="source" position={Position.Bottom} className={handleClass} />
      <Handle id="right" type="source" position={Position.Right} className={handleClass} />

      <div className="text-[12px] font-semibold leading-snug tracking-tight">{data.title}</div>
      {data.subtitle ? (
        <div className="mt-1 line-clamp-2 text-[11px] leading-snug opacity-70">
          {data.subtitle}
        </div>
      ) : null}
    </div>
  );
}
