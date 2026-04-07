export type NodeType =
  | "agent"
  | "tool"
  | "orchestrator"
  | "human"
  | "llm"
  | "memory"
  | "router"
  | "input"
  | "output";

export interface AgentNode {
  id: string; // unique snake_case id
  label: string; // human-readable name
  type: NodeType;
  description: string; // what this node does
  file?: string; // source file path
  className?: string; // class or function name
  capabilities?: string[];
}

export interface AgentEdge {
  id: string;
  source: string; // AgentNode id
  target: string; // AgentNode id
  label?: string;
  type: "call" | "message" | "conditional" | "data" | "control";
  description?: string;
  conditional?: boolean;
}

export interface AgentGraph {
  title: string;
  description: string;
  framework: string; // e.g. "LangGraph", "AutoGen", "CrewAI", "custom"
  nodes: AgentNode[];
  edges: AgentEdge[];
  entryPoint?: string; // id of entry node
  insights: string[]; // 3-5 architectural observations
}

export interface AnalyzeState {
  repoUrl: string;
  githubToken: string;
  owner: string;
  repo: string;
  branch: string;
  fileTree: string[]; // all file paths in the repo
  framework: string | null;
  entryPoints: string[];
  filesToFetch: string[];
  fileContents: { path: string; content: string }[];
  partialGraphs: AgentGraph[];
  finalGraph: AgentGraph | null;
  error: string | null;
}

export interface SSEEvent {
  step:
    | "tree"
    | "discover"
    | "select"
    | "fetch"
    | "analyze"
    | "synthesize"
    | "done"
    | "error";
  status: string;
  progress?: number; // 0-100
  durationMs?: number;
  graph?: AgentGraph; // only on 'done'
  error?: string; // only on 'error'
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ChatRequest {
  message: string;
  graph: AgentGraph;
  history: ChatMessage[];
  selectedNodeId?: string;
}

