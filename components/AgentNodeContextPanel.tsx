"use client";

import { useEffect, useMemo, useRef } from "react";
import type { AgentEdge, AgentGraph, AgentNode } from "@/lib/types";

const PANEL_W = 352;
const PANEL_H_EST = 480;

function clampPanelPosition(clientX: number, clientY: number) {
  const pad = 12;
  let left = clientX + 4;
  let top = clientY + 4;
  if (typeof window === "undefined") return { left, top };
  if (left + PANEL_W > window.innerWidth - pad) {
    left = window.innerWidth - PANEL_W - pad;
  }
  if (top + PANEL_H_EST > window.innerHeight - pad) {
    top = window.innerHeight - PANEL_H_EST - pad;
  }
  if (left < pad) left = pad;
  if (top < pad) top = pad;
  return { left, top };
}

function labelForId(graph: AgentGraph, id: string): string {
  return graph.nodes.find((n) => n.id === id)?.label ?? id;
}

function neighborSections(graph: AgentGraph, nodeId: string) {
  const incoming: { edge: AgentEdge; fromId: string; fromLabel: string }[] =
    [];
  const outgoing: { edge: AgentEdge; toId: string; toLabel: string }[] = [];

  for (const edge of graph.edges) {
    if (edge.target === nodeId) {
      incoming.push({
        edge,
        fromId: edge.source,
        fromLabel: labelForId(graph, edge.source),
      });
    }
    if (edge.source === nodeId) {
      outgoing.push({
        edge,
        toId: edge.target,
        toLabel: labelForId(graph, edge.target),
      });
    }
  }
  return { incoming, outgoing };
}

type Props = {
  graph: AgentGraph;
  node: AgentNode;
  clientX: number;
  clientY: number;
  onClose: () => void;
};

export function AgentNodeContextPanel({
  graph,
  node,
  clientX,
  clientY,
  onClose,
}: Props) {
  const panelRef = useRef<HTMLDivElement>(null);
  const pos = useMemo(
    () => clampPanelPosition(clientX, clientY),
    [clientX, clientY]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onMouse = (e: MouseEvent) => {
      if (panelRef.current?.contains(e.target as globalThis.Node)) return;
      onClose();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onMouse);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onMouse);
    };
  }, [onClose]);

  const { incoming, outgoing } = neighborSections(graph, node.id);
  const isEntry = graph.entryPoint === node.id;

  return (
    <div
      ref={panelRef}
      className="animate-panel-in fixed z-[100] w-[min(22rem,calc(100vw-1.5rem))] max-h-[min(70vh,32rem)] overflow-y-auto rounded-xl border border-[#27272a] bg-[#18181b] p-4 text-sm shadow-2xl shadow-black/60"
      style={{ left: pos.left, top: pos.top }}
      role="dialog"
      aria-label={`Details for ${node.label}`}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-start justify-between gap-2 border-b border-[#27272a] pb-3">
        <div>
          <h3 className="font-semibold leading-snug text-zinc-100">{node.label}</h3>
          <p className="mt-0.5 font-mono text-[10px] font-medium tracking-widest text-zinc-500 uppercase">
            {node.type}
            {isEntry && (
              <span className="ml-2 rounded bg-emerald-950/60 px-1.5 py-0.5 text-emerald-300">
                Entry
              </span>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close panel"
          className="shrink-0 rounded-md px-2 py-1 text-xs text-zinc-500 transition-[background-color,color] duration-150 hover:bg-[#27272a] hover:text-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/50"
        >
          esc
        </button>
      </div>

      <p className="mt-3 leading-relaxed text-zinc-400">{node.description}</p>

      {(node.file || node.className) && (
        <dl className="mt-3 space-y-1.5 text-xs text-zinc-500">
          {node.file && (
            <div>
              <dt className="mb-0.5 font-medium text-zinc-600">Source file</dt>
              <dd className="break-all font-mono text-zinc-400">{node.file}</dd>
            </div>
          )}
          {node.className && (
            <div>
              <dt className="mb-0.5 font-medium text-zinc-600">Symbol</dt>
              <dd className="font-mono text-zinc-400">{node.className}</dd>
            </div>
          )}
        </dl>
      )}

      {node.capabilities && node.capabilities.length > 0 && (
        <div className="mt-3">
          <p className="mb-1.5 font-mono text-[10px] font-medium tracking-widest text-zinc-600 uppercase">
            Capabilities
          </p>
          <ul className="space-y-1 text-xs text-zinc-400">
            {node.capabilities.map((c, i) => (
              <li key={`${i}-${c}`} className="flex items-start gap-1.5">
                <span className="mt-px text-zinc-700">›</span>
                {c}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-4 border-t border-[#27272a] pt-3">
        <p className="mb-2 font-mono text-[10px] font-medium tracking-widest text-zinc-600 uppercase">
          Connections
        </p>
        {incoming.length > 0 && (
          <div className="mb-3">
            <p className="mb-1 text-xs font-medium text-zinc-600">Receives from</p>
            <ul className="space-y-1 text-xs">
              {incoming.map(({ edge, fromLabel, fromId }) => (
                <li key={edge.id} className="rounded-md bg-[#09090b] px-2.5 py-2">
                  <span className="font-medium text-zinc-200">{fromLabel}</span>
                  <span className="text-zinc-600"> · {fromId}</span>
                  {edge.label && (
                    <span className="ml-1 text-zinc-500"> — {edge.label}</span>
                  )}
                  <span className="ml-1 font-mono text-[10px] text-zinc-700">{edge.type}</span>
                  {edge.description && (
                    <p className="mt-0.5 text-zinc-600">{edge.description}</p>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {outgoing.length > 0 && (
          <div>
            <p className="mb-1 text-xs font-medium text-zinc-600">Sends to</p>
            <ul className="space-y-1 text-xs">
              {outgoing.map(({ edge, toLabel, toId }) => (
                <li key={edge.id} className="rounded-md bg-[#09090b] px-2.5 py-2">
                  <span className="font-medium text-zinc-200">{toLabel}</span>
                  <span className="text-zinc-600"> · {toId}</span>
                  {edge.label && (
                    <span className="ml-1 text-zinc-500"> — {edge.label}</span>
                  )}
                  <span className="ml-1 font-mono text-[10px] text-zinc-700">{edge.type}</span>
                  {edge.description && (
                    <p className="mt-0.5 text-zinc-600">{edge.description}</p>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {incoming.length === 0 && outgoing.length === 0 && (
          <p className="text-xs text-zinc-600">
            No edges attached to this node in the current view.
          </p>
        )}
      </div>

      <p className="mt-3 border-t border-[#27272a] pt-2 font-mono text-[10px] text-zinc-700">
        {graph.title} · {graph.framework}
      </p>
    </div>
  );
}
