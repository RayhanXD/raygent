/** Target size for the final merged graph (readable agentic overview). */
export function maxFinalGraphNodes(): number {
  const raw = process.env.GRAPH_MAX_FINAL_NODES;
  if (raw === undefined || raw === "") return 24;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 8 ? Math.floor(n) : 24;
}

/** Soft cap per cluster during extraction. */
export function maxNodesPerCluster(): number {
  const raw = process.env.GRAPH_MAX_NODES_PER_CLUSTER;
  if (raw === undefined || raw === "") return 12;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 4 ? Math.floor(n) : 12;
}

/** Shared scope: this product is agentic-system visualization only, not app/repo structure. */
export const AGENTIC_SCOPE_BLOCK = `

Agentic scope (critical):
- This is **only** about the **agentic system**: agents, planners, orchestrators, workflow graphs, tools invoked by agents, routing between agents, memory/state that agents share, human-in-the-loop steps, and LLM calls that are part of the agent loop.
- **Do not** treat this as a general software or product diagram. **Exclude** unless they are explicitly part of agent execution: generic REST/API handlers, database layers, DTOs/schemas, deployment, unrelated business logic, UI components, and routine infrastructure. If something is only a dependency of an agent tool, collapse it under that tool or agent node instead of drawing it separately.`;

export function analyzeClusterInstructions(): string {
  const cap = maxNodesPerCluster();
  return (
    AGENTIC_SCOPE_BLOCK +
    `

Extraction constraints:
- Prefer **at most ${cap} nodes** in this cluster unless there are clearly more distinct **agentic** roles (not more classes).
- **One node per major agentic role** (e.g. one orchestrator for the workflow, not one node per helper).
- Edges = **primary** control/data flow between agentic components; omit noisy links.`
  );
}

export function synthesizeInstructions(): string {
  const maxNodes = maxFinalGraphNodes();
  return (
    AGENTIC_SCOPE_BLOCK +
    `

Merge constraints:
- Output is an **agentic workflow overview** for operators and builders of multi-agent systems — **not** a map of the whole codebase or product.
- Final graph: **at most ${maxNodes} nodes**. Merge aggressively; one node per real agentic component.
- **Title** and **description** must summarize the **agent loop and how agents/tools/orchestration connect**, not generic project structure.
- **Insights** must be about the **agentic design** (e.g. supervision, routing, tool use, state), not about unrelated engineering concerns.
- Prefer fewer edges that show how **control and messages** move through the agentic system.`
  );
}
