import { Annotation, StateGraph } from "@langchain/langgraph";
import type { AgentGraph, AnalyzeState, AgentNode, AgentEdge } from "@/lib/types";
import { nimChat, parseModelJson } from "@/lib/nim";
import { fetchFileContents } from "@/lib/github";
import { mapPool } from "@/lib/async-pool";
import {
  analyzeClusterInstructions,
  synthesizeInstructions,
} from "@/lib/graph-prompts";
import {
  fileTreePromptSuffix,
  truncateFileTreeForPrompt,
} from "@/lib/llm-prompt";
import { dedupeAgentGraphNodeIds } from "@/lib/graph-utils";

const AnalyzeAnnotation = Annotation.Root({
  repoUrl: Annotation<string>(),
  githubToken: Annotation<string>(),
  owner: Annotation<string>(),
  repo: Annotation<string>(),
  branch: Annotation<string>(),
  fileTree: Annotation<string[]>(),
  framework: Annotation<string | null>(),
  entryPoints: Annotation<string[]>(),
  filesToFetch: Annotation<string[]>(),
  fileContents: Annotation<{ path: string; content: string }[]>(),
  partialGraphs: Annotation<AgentGraph[]>(),
  finalGraph: Annotation<AgentGraph | null>(),
  error: Annotation<string | null>(),
});

function uniq<T>(arr: T[]): T[] {
  return Array.from(new Set(arr));
}

/** Fewer LLM calls than per-directory clustering; avoids dozens of parallel NIM requests. */
function rebalanceForAnalysis(
  fileContents: { path: string; content: string }[],
  maxClusters: number,
  maxPerCluster: number
): { path: string; content: string }[][] {
  if (fileContents.length === 0) return [];
  const minClusters = Math.ceil(fileContents.length / maxPerCluster);
  const targetClusters = Math.min(maxClusters, Math.max(1, minClusters));
  const chunkSize = Math.ceil(fileContents.length / targetClusters);
  const out: { path: string; content: string }[][] = [];
  for (let i = 0; i < fileContents.length; i += chunkSize) {
    out.push(fileContents.slice(i, i + chunkSize));
  }
  return out;
}

function maxAnalysisClusters(): number {
  const raw = process.env.NIM_MAX_ANALYSIS_CLUSTERS;
  if (raw === undefined || raw === "") return 8;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 8;
}

function analyzeConcurrency(): number {
  const raw = process.env.NIM_ANALYZE_CONCURRENCY;
  if (raw === undefined || raw === "") return 3;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 3;
}

function maxPartialsForSynthesize(): number {
  const raw = process.env.NIM_MAX_PARTIAL_SYNTH;
  if (raw === undefined || raw === "") return 12;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 12;
}

function filterExistingRelevant(
  candidates: string[],
  fileTree: string[]
): string[] {
  const set = new Set(fileTree);
  return candidates.filter((p) => set.has(p));
}

function ensureMinGraph(graph: AgentGraph): AgentGraph {
  const nodeIds = new Set(graph.nodes.map((n) => n.id));
  // Drop edges that reference nodes the LLM forgot to include rather than failing hard.
  const edges = graph.edges.filter(
    (e) => nodeIds.has(e.source) && nodeIds.has(e.target)
  );
  const sanitized = { ...graph, edges };
  if (sanitized.nodes.length < 3 || sanitized.edges.length < 2) {
    throw new Error(
      `Synthesized graph too small (nodes=${sanitized.nodes.length}, edges=${sanitized.edges.length}).`
    );
  }
  return sanitized;
}

export async function discoverNode(
  state: AnalyzeState
): Promise<Partial<AnalyzeState>> {
  const discoveryCandidates = [
    "README.md",
    "README.MD",
    "readme.md",
    "package.json",
    "requirements.txt",
    "pyproject.toml",
    "index.ts",
    "index.js",
    "main.ts",
    "main.js",
    "src/index.ts",
    "src/index.js",
    "src/main.ts",
    "src/main.js",
  ];

  const existing = filterExistingRelevant(discoveryCandidates, state.fileTree);
  const fetched = await fetchFileContents(
    state.owner,
    state.repo,
    state.branch,
    existing,
    state.githubToken
  );

  const systemPrompt =
    'You specialize in **multi-agent / agentic** systems only (not general software architecture). From these files, identify: 1) the agent framework (LangGraph, AutoGen, CrewAI, custom, etc.), 2) entry files that **compile, build, or run the agent workflow** (graphs, crews, chains), 3) up to 20 paths from the file tree most likely to define **agents, tools, orchestration, workflow state, or routing between agents**. Ignore paths that only serve generic app/API/DB/UI layers unless they clearly wire agent tools or workflow I/O. Return only JSON: `{ framework: string, entryPoints: string[], suggestedFiles: string[] }`.';

  const { paths: treeForPrompt, omittedCount } = truncateFileTreeForPrompt(
    state.fileTree
  );
  const userPayload = JSON.stringify({
    repoUrl: state.repoUrl,
    fileTree: treeForPrompt,
    fileTreeOmittedPaths: omittedCount,
    files: fetched,
  });

  const text = (await nimChat([
    {
      role: "user",
      content: `${systemPrompt}\n\n${userPayload}${fileTreePromptSuffix(omittedCount)}`,
    },
  ])) as string;

  const parsed = parseModelJson<{
    framework?: string;
    entryPoints?: string[];
    suggestedFiles?: string[];
  }>(text);

  const framework = typeof parsed.framework === "string" ? parsed.framework : null;
  const entryPoints = Array.isArray(parsed.entryPoints)
    ? parsed.entryPoints.filter((x): x is string => typeof x === "string")
    : [];
  const suggestedFiles = Array.isArray(parsed.suggestedFiles)
    ? parsed.suggestedFiles.filter((x): x is string => typeof x === "string")
    : [];

  const filesToFetch = uniq([...entryPoints, ...suggestedFiles]);
  const filtered = filterExistingRelevant(filesToFetch, state.fileTree);

  return {
    framework,
    entryPoints,
    filesToFetch: filtered,
  };
}

export async function selectFilesNode(
  state: AnalyzeState
): Promise<Partial<AnalyzeState>> {
  const systemPrompt =
    'You are selecting files for an **agentic-system** analysis only (how agents, tools, and workflows interact). From the candidates and file tree, pick at most 30 files that best reveal the **agent loop**: agent definitions, graph/workflow construction, tools callable by agents, orchestration, agent state/memory, routing. **Deprioritize** files that are mainly generic infrastructure, CRUD, UI, or unrelated domain logic unless they are directly part of agent execution. Return only JSON: `{ selectedFiles: string[] }`.';

  const { paths: treeForPrompt, omittedCount } = truncateFileTreeForPrompt(
    state.fileTree
  );
  const userPayload = JSON.stringify({
    candidates: state.filesToFetch,
    fileTree: treeForPrompt,
    fileTreeOmittedPaths: omittedCount,
  });

  const text = (await nimChat([
    {
      role: "user",
      content: `${systemPrompt}\n\n${userPayload}${fileTreePromptSuffix(omittedCount)}`,
    },
  ])) as string;

  const parsed = parseModelJson<{ selectedFiles?: string[] }>(text);
  const selected = Array.isArray(parsed.selectedFiles)
    ? parsed.selectedFiles.filter((x): x is string => typeof x === "string")
    : [];

  const capped = selected.slice(0, 30);
  return { filesToFetch: filterExistingRelevant(capped, state.fileTree) };
}

export async function fetchFilesNode(
  state: AnalyzeState
): Promise<Partial<AnalyzeState>> {
  try {
    const fileContents = await fetchFileContents(
      state.owner,
      state.repo,
      state.branch,
      state.filesToFetch,
      state.githubToken
    );
    return { fileContents };
  } catch {
    // Per spec: if a file fails to fetch, skip silently.
    return { fileContents: [] };
  }
}

export async function analyzeNode(
  state: AnalyzeState
): Promise<Partial<AnalyzeState>> {
  const maxClusters = maxAnalysisClusters();
  const concurrency = analyzeConcurrency();
  const clusters = rebalanceForAnalysis(state.fileContents, maxClusters, 8);

  const systemPrompt =
    'You are an expert in **agentic systems** (multi-agent workflows). From these files, extract a **concise** graph of only what belongs to the agentic layer: agents, tools **as used by agents**, orchestrators, workflow graphs, routers, memory/state relevant to agents, human-in-the-loop steps, and LLM steps that are part of the agent loop. **Do not** add nodes for generic services, schemas, or app layers unless they are explicitly modeled as tools or nodes in the agent framework. Extract edges showing how control and data flow **between these agentic components** (call, message, conditional, data, or control). Return only JSON: `{ nodes: AgentNode[], edges: AgentEdge[] }` where AgentNode has fields: id (snake_case), label, type (agent|tool|orchestrator|human|llm|memory|router|input|output), description, file, className, capabilities. AgentEdge has fields: id, source, target, label, type, description, conditional.' +
    analyzeClusterInstructions();

  const partials: AgentGraph[] = [];

  const responses = await mapPool(clusters, concurrency, async (cluster) => {
    const userPayload = JSON.stringify({ files: cluster });
    try {
      const text = (await nimChat([
        { role: "user", content: `${systemPrompt}\n\n${userPayload}` },
      ])) as string;
      const parsed = parseModelJson<{
        nodes?: AgentNode[];
        edges?: AgentEdge[];
      }>(text);
      if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) return null;
      return { nodes: parsed.nodes, edges: parsed.edges };
    } catch {
      return null;
    }
  });

  for (const r of responses) {
    if (!r) continue;
    partials.push({
      title: "Partial graph",
      description: "Cluster-level extraction",
      framework: state.framework ?? "unknown",
      nodes: r.nodes,
      edges: r.edges,
      insights: [],
    });
  }

  return { partialGraphs: partials };
}

export async function synthesizeNode(
  state: AnalyzeState
): Promise<Partial<AnalyzeState>> {
  const systemPrompt =
    'You merge partial graphs into one **agentic-system** graph: how agents, tools, orchestration, and control flow fit together. This is **not** a product or codebase map—only the **multi-agent workflow**. Deduplicate agentic components, fix edge references, ensure valid node ids, and add 3-5 short **insights about the agentic design** (routing, tools, supervision, state). **Title** and **description** must describe the **agent workflow**, not general engineering. Return only JSON: `{ title, description, framework, nodes: AgentNode[], edges: AgentEdge[], entryPoint, insights: string[] }`.' +
    synthesizeInstructions();

  const cappedPartials = state.partialGraphs.slice(0, maxPartialsForSynthesize());
  const userPayload = JSON.stringify({ partialGraphs: cappedPartials });

  const text = (await nimChat([
    { role: "user", content: `${systemPrompt}\n\n${userPayload}` },
  ])) as string;

  const parsed = parseModelJson<AgentGraph>(text);
  const normalized = dedupeAgentGraphNodeIds(parsed);
  const sanitized = ensureMinGraph(normalized);
  return { finalGraph: sanitized };
}

export const analysisPipeline = new StateGraph(AnalyzeAnnotation)
  .addNode("discover", discoverNode)
  .addNode("select", selectFilesNode)
  .addNode("fetch", fetchFilesNode)
  .addNode("analyze", analyzeNode)
  .addNode("synthesize", synthesizeNode)
  .addEdge("__start__", "discover")
  .addEdge("discover", "select")
  .addEdge("select", "fetch")
  .addEdge("fetch", "analyze")
  .addEdge("analyze", "synthesize")
  .addEdge("synthesize", "__end__")
  .compile();

export const pipelineNodes = {
  discoverNode,
  selectFilesNode,
  fetchFilesNode,
  analyzeNode,
  synthesizeNode,
} as const;

