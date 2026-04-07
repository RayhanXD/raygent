import type { AgentEdge, AgentGraph, AgentNode } from "@/lib/types";

/**
 * LLM-synthesized graphs sometimes reuse the same `id` for multiple nodes (e.g. several
 * `type: "llm"` nodes all with `id: "llm"`). React Flow keys nodes by `id`, so we assign
 * unique ids in stable order and remap edges to the first occurrence of each original id
 * (edges cannot distinguish duplicates in the source JSON).
 */
export function dedupeAgentGraphNodeIds(graph: AgentGraph): AgentGraph {
  const originals = graph.nodes.map((n) => n.id);
  const freq = new Map<string, number>();
  for (const id of originals) {
    freq.set(id, (freq.get(id) ?? 0) + 1);
  }

  const used = new Set<string>();
  const newIds: string[] = [];
  const firstNewIdByOldId = new Map<string, string>();

  const allocateId = (preferred: string): string => {
    if (!used.has(preferred)) return preferred;
    let s = 2;
    while (used.has(`${preferred}_${s}`)) s += 1;
    return `${preferred}_${s}`;
  };

  for (let i = 0; i < graph.nodes.length; i++) {
    const oldId = originals[i];
    const isDup = (freq.get(oldId) ?? 0) > 1;
    let newId: string;
    if (isDup) {
      newId = used.has(oldId) ? allocateId(oldId) : oldId;
    } else {
      newId = allocateId(oldId);
    }
    used.add(newId);
    newIds.push(newId);
    if (!firstNewIdByOldId.has(oldId)) {
      firstNewIdByOldId.set(oldId, newId);
    }
  }

  const nodes: AgentNode[] = graph.nodes.map((n, i) => ({ ...n, id: newIds[i] }));

  const remapEndpoint = (id: string): string => {
    return firstNewIdByOldId.get(id) ?? id;
  };

  const newNodeIdSet = new Set(newIds);
  const edges: AgentEdge[] = graph.edges
    .map((e) => ({
      ...e,
      source: remapEndpoint(e.source),
      target: remapEndpoint(e.target),
    }))
    .filter((e) => newNodeIdSet.has(e.source) && newNodeIdSet.has(e.target));

  let entryPoint = graph.entryPoint;
  if (entryPoint !== undefined) {
    entryPoint = remapEndpoint(entryPoint);
  }

  return { ...graph, nodes, edges, entryPoint };
}
