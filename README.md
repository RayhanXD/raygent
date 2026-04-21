# Raygent · Agent Visualization

**Turn a GitHub repository URL into an interactive map of its *agentic* layer**—orchestrators, agents, tools, routing, memory, and control flow—then explore it on a canvas and ask an LLM questions with graph-aware context.

Raygent is a production-style [Next.js](https://nextjs.org) application that combines **GitHub’s REST API**, **Server-Sent Events (SSE)** for live progress, **[LangGraph](https://github.com/langchain-ai/langgraph)-style state machines** for the analysis pipeline, **[NVIDIA NIM](https://www.nvidia.com/en-us/ai/)**-compatible OpenAI-style chat APIs, and **[React Flow](https://reactflow.dev/)** (`@xyflow/react`) for the visualization surface.

| | |
|---|---|
| **Stack** | Next.js 16 · React 19 · TypeScript (strict) · Tailwind CSS 4 |
| **AI** | LangChain core + LangGraph · JSON repair for robust LLM output |
| **Auth** | NextAuth v4 + GitHub OAuth (`repo` scope for private code) |
| **Deployment target** | Node.js runtime (SSE + streaming) |

---

## Table of contents

- [What problem this solves](#what-problem-this-solves)
- [Feature tour](#feature-tour)
- [System architecture](#system-architecture)
- [Analysis pipeline (deep dive)](#analysis-pipeline-deep-dive)
- [Data model](#data-model)
- [HTTP API surface](#http-api-surface)
- [Environment variables](#environment-variables)
- [Security & privacy](#security--privacy)
- [Local development](#local-development)
- [Testing & quality](#testing--quality)
- [Tuning for cost & speed](#tuning-for-cost--speed)
- [Limitations & honest trade-offs](#limitations--honest-trade-offs)
- [Project layout](#project-layout)
- [Why this impresses senior engineers (and hiring managers)](#why-this-impresses-senior-engineers-and-hiring-managers)

---

## What problem this solves

Multi-agent and agentic codebases (LangGraph, AutoGen, CrewAI, custom DAGs) are **hard to onboard to**: execution jumps between files, “tools” are ordinary functions, and orchestration is often split across config, builders, and runtime. Raygent **does not** try to be a generic UML or repo map. It **specializes in the agentic slice**:

- **What** is an agent, tool, router, or orchestrator in *this* repo?
- **How** do control and data move between them?
- **What** are the 3–5 high-level *insights* an architect would call out?

That focus is encoded in LLM prompts (`lib/graph-prompts.ts`, `lib/pipeline.ts`) and in the chat system prompts (`app/api/chat/route.ts`).

---

## Feature tour

### 1. URL → live analysis with SSE

The UI streams structured events: tree fetch, discovery, file selection, download, batched graph extraction, merge/synthesis, completion or error. Progress is shown in the analyze experience (`app/analyze/page.tsx`, `components/AnalysisProgressPanel.tsx`, `hooks/useAnalysisStream.ts`).

### 2. Interactive graph (React Flow)

- Custom node type with typing by **node kind** (agent, tool, orchestrator, human, LLM, memory, router, input, output).
- **DAG-style layout** with heuristics for entry/sink nodes, fan-in, and an optional “agentic core” view (`components/AgentGraphFlow.tsx`).
- **Context panel** for focused inspection (`components/AgentNodeContextPanel.tsx`).

### 3. Graph-aware chat (streaming)

After a graph exists, the client can POST to:

- `/api/chat` (authenticated) — **streams** assistant tokens over SSE, with **JSON-encoded chunks** so newlines are not lost when split on lines.
- `/api/chat/dev` — optional unauthenticated dev path when `ENABLE_PUBLIC_CHAT=true`.

The prompt grounds answers in **only** the agentic graph JSON, with optional **node focus** from the selected React Flow node.

### 4. Public vs authenticated analysis

- **Signed in with GitHub** → `/api/analyze?repoUrl=…` uses the OAuth **access token** from the JWT (not exposed to the browser session object).
- **Not signed in** → `/api/analyze/public?repoUrl=…` is available only if `ENABLE_PUBLIC_ANALYZE=true`, using `GITHUB_TOKEN` if set, or anonymous API for public repos (lower rate limits).

### 5. In-process observability (dev / opt-in)

The pipeline records per-run step timings in memory (`lib/observability.ts`), exposed at `/api/observability` in development or when `ENABLE_OBSERVABILITY_API=true`. A dashboard lives at `app/observability/page.tsx`.

### 6. Test lab

`app/test/page.tsx` provides a developer-oriented harness (default repo, manual SSE, chat experiments) for iterating on the pipeline and UI.

---

## System architecture

```mermaid
flowchart TB
  subgraph Client["Browser (React 19)"]
    Home["/  Landing"]
    Analyze["/analyze  Graph + chat"]
    useStream["useAnalysisStream — EventSource-style SSE parse"]
  end

  subgraph NextAPI["Next.js Route Handlers — Node runtime"]
    Pub["GET /api/analyze/public  — optional"]
    Authed["GET /api/analyze  — JWT + GitHub token"]
    Chat["POST /api/chat  — streaming"]
    ChatDev["POST /api/chat/dev  — dev only"]
    Obs["GET /api/observability"]
    NAuth["/api/auth/*  NextAuth"]
  end

  subgraph Pipeline["lib/analysis-stream.ts + lib/pipeline.ts"]
    Tree["fetchFileTree — GitHub git/trees API"]
    D["discoverNode — LLM"]
    S["selectFilesNode — LLM ≤30 files"]
    F["fetchFilesNode — batched contents API"]
    A["analyzeNode — clustered LLM + async pool"]
    Y["synthesizeNode — LLM merge + insights"]
  end

  GH["GitHub REST API"]
  NIM["NIM OpenAI-compatible /chat/completions"]

  Home --> Analyze
  Analyze --> useStream
  useStream --> Pub
  useStream --> Authed
  Authed --> NAuth
  Pub --> Tree
  Authed --> Tree
  Tree --> D --> S --> F --> A --> Y
  Tree --> GH
  F --> GH
  D & S & A & Y --> NIM
  Analyze --> Chat
  Analyze --> ChatDev
  Chat & ChatDev --> NIM
  Obs --> Pipeline
```

**Design choice:** analysis runs as a **single Node `ReadableStream`** in `createAnalysisStream`, emitting SSE `data: {json}\n\n` lines. The LangGraph `StateGraph` in `lib/pipeline.ts` is the **orchestration definition**; the stream wrapper sequences the compiled nodes and adds telemetry.

---

## Analysis pipeline (deep dive)

`analysisPipeline` (`lib/pipeline.ts`) is a `StateGraph` with `AnalyzeState` annotation:

1. **discover** — Reads a small set of “bootstrap” files when present (e.g. `package.json`, `README`, entry patterns). Combined with a **truncated, sorted** file tree (`lib/llm-prompt.ts`, `MAX_FILE_TREE_PATHS`), the LLM returns `framework`, `entryPoints`, and `suggestedFiles`.
2. **select** — Second LLM call narrows candidates to at most **30** paths that best expose the **agent loop** (explicitly deprioritizes generic CRUD/UI unless it wires agents).
3. **fetch** — `fetchFileContents` pulls source in batches of 10, skips large blobs, filters extensions (`.ts`, `.tsx`, `.js`, `.py`, etc.) and `SKIP_DIRS` (`lib/github.ts`). Failed file fetches are skipped (partial progress).
4. **analyze** — Files are **rebalanced into clusters** (not one LLM call per directory—controlled by `NIM_MAX_ANALYSIS_CLUSTERS` and files per cluster) and processed with **`mapPool` concurrency** (`lib/async-pool.ts`, `NIM_ANALYZE_CONCURRENCY`). Each cluster returns a **partial** `AgentGraph`.
5. **synthesize** — A final LLM merges partials (capped by `NIM_MAX_PARTIAL_SYNTH`), **deduplicates node IDs** (`lib/graph-utils.ts`), drops edges with missing endpoints, and rejects **too-small** graphs to avoid junk output.

**JSON from models:** `parseModelJson` in `lib/nim.ts` strips markdown fences, extracts balanced `{` or `[` with string-aware parsing, and falls back to `jsonrepair` for truncated or slightly invalid JSON—critical for production LLM reliability.

---

## Data model

Core types live in `lib/types.ts`:

| Concept | Fields / notes |
|--------|-----------------|
| **`AgentNode`** | `id` (snake_case), `label`, `type` (`NodeType`), `description`, optional `file`, `className`, `capabilities` |
| **`AgentEdge`** | `source` / `target` node ids, `type`: `call` \| `message` \| `conditional` \| `data` \| `control` |
| **`AgentGraph`** | `title`, `description`, `framework`, `nodes[]`, `edges[]`, optional `entryPoint`, `insights[]` |
| **`SSEEvent`** | `step` (`tree` … `error`), `status`, optional `progress`, `durationMs`, `graph` on `done` |

`dedupeAgentGraphNodeIds` exists because models sometimes assign duplicate `id` values; React Flow requires unique node keys.

---

## HTTP API surface

| Method & path | Purpose |
|---------------|--------|
| `GET /api/analyze?repoUrl=…` | Authenticated analysis stream. Requires valid JWT with `githubAccessToken`. |
| `GET /api/analyze/public?repoUrl=…` | Public mode when `ENABLE_PUBLIC_ANALYZE=true`. |
| `POST /api/chat` | Authenticated, streaming graph Q&A. |
| `POST /api/chat/dev` | Dev chat when `ENABLE_PUBLIC_CHAT=true`. |
| `GET/POST /api/auth/*` | NextAuth (GitHub provider). |
| `GET /api/observability` | In-memory run stats (dev or `ENABLE_OBSERVABILITY_API=true`). |
| `POST /api/observability?reset=1` | Clears in-memory run history. |

All streaming routes use `export const runtime = "nodejs"` so Node streams and `Buffer` (GitHub base64 decode) work as implemented.

---

## Environment variables

### Required for full LLM functionality

| Variable | Role |
|----------|------|
| `NIM_API_KEY` | Bearer token for `https://integrate.api.nvidia.com/v1/chat/completions` |

### Required for NextAuth (production-style auth)

| Variable | Role |
|----------|------|
| `AUTH_SECRET` | Secret for JWT encryption / verification |
| `AUTH_GITHUB_ID` | GitHub OAuth App client ID |
| `AUTH_GITHUB_SECRET` | GitHub OAuth App client secret |

> Create a [GitHub OAuth App](https://github.com/settings/developers) with callback URL `http://localhost:3000/api/auth/callback/github` (adjust for your domain). The app requests scope **`repo`** so private repositories can be analyzed when the user is signed in.

### Optional — feature flags

| Variable | Default / behavior |
|----------|--------------------|
| `ENABLE_PUBLIC_ANALYZE` | Set to `true` to allow `/api/analyze/public` for users **without** a session. |
| `ENABLE_PUBLIC_CHAT` | Set to `true` to enable `/api/chat/dev` without sign-in. |
| `ENABLE_OBSERVABILITY_API` | Set to `true` to expose `/api/observability` outside development. |
| `GITHUB_TOKEN` | Optional **classic** or fine-grained token for **higher** GitHub rate limits in public mode (`public` source). |

### Optional — NIM / model tuning

| Variable | Typical role |
|----------|----------------|
| `NIM_MODEL` | Default `meta/llama-3.1-8b-instruct` if unset |
| `NIM_MAX_TOKENS` | Default `8192` |
| `NIM_REQUEST_TIMEOUT_MS` | Default `180000` (3 min) |
| `NIM_MAX_ANALYSIS_CLUSTERS` | Default `8` — upper bound on parallel-ish analysis clusters |
| `NIM_ANALYZE_CONCURRENCY` | Default `3` — parallel LLM calls within analyze |
| `NIM_MAX_PARTIAL_SYNTH` | Default `12` — cap on partial graphs fed into synthesis |

### Optional — graph / prompt size

| Variable | Default | Role |
|----------|---------|------|
| `MAX_FILE_TREE_PATHS` | `900` | Truncation for file tree in LLM prompts |
| `GRAPH_MAX_FINAL_NODES` | `24` | Target max nodes in merged graph |
| `GRAPH_MAX_NODES_PER_CLUSTER` | `12` | Soft cap per analysis cluster |

---

## Security & privacy

- **GitHub token placement:** The OAuth access token is stored **only in the JWT** on the server (`auth.ts` callbacks). It is **intentionally not** attached to the client-visible `session` object—reducing accidental XSS exfiltration of repo access.
- **Private repos:** Treated as sensitive; users should understand they are sending repository contents to **NIM** and to **GitHub** per their own org policies. Document this in your deployment’s privacy policy.
- **Dev endpoints:** `ENABLE_PUBLIC_ANALYZE` and `ENABLE_PUBLIC_CHAT` are **not** for multi-tenant production without additional abuse controls (rate limits, API keys, billing).

---

## Local development

**Requirements:** Node.js 20+ (recommended for Next 16), npm or compatible client.

```bash
git clone <your-fork-or-repo-url>
cd agentVisualization
npm install
```

Create **`.env.local`** (never commit secrets):

```bash
# LLM
NIM_API_KEY=nvapi-...

# Auth (for signed-in / private repo flow)
AUTH_SECRET=            # e.g. openssl rand -base64 32
AUTH_GITHUB_ID=
AUTH_GITHUB_SECRET=

# Optional local development conveniences
ENABLE_PUBLIC_ANALYZE=true
ENABLE_PUBLIC_CHAT=true
GITHUB_TOKEN=ghp_...   # optional: higher public API limits
```

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Paste a **public** GitHub URL on the home page, or use `/test` for the test lab. With `ENABLE_PUBLIC_ANALYZE=true`, you can run analysis **without** signing in.

**Production build:**

```bash
npm run build
npm start
```

---

## Testing & quality

| Script | What it does |
|--------|----------------|
| `npm run lint` | ESLint (Next + core web vitals config) |
| `npm run test:unit` | `tsx scripts/test-unit.ts` — `async-pool`, file-tree truncation, `parseModelJson` / `extractJsonObject` |

```bash
npm run lint
npm run test:unit
```

The unit script is intentionally small: it validates **high-risk** pure helpers, not the whole LLM surface (which is inherently non-deterministic).

---

## Tuning for cost & speed

- **Cheaper / faster runs:** lower `NIM_MAX_TOKENS`, use a smaller `NIM_MODEL`, reduce `NIM_MAX_ANALYSIS_CLUSTERS` or `NIM_ANALYZE_CONCURRENCY` (trades wall-clock for less parallelism), or lower `MAX_FILE_TREE_PATHS` if prompts are large.
- **Richer graphs:** increase `GRAPH_MAX_FINAL_NODES` cautiously; too large and the graph becomes unreadable and synthesis slower.
- **Stability under load:** GitHub’s rate limits apply; use `GITHUB_TOKEN` for public mode and/or rely on user OAuth for `/api/analyze`.

---

## Limitations & honest trade-offs

- **Inference, not proof:** The graph is an LLM interpretation of **partial** file samples, not a formal static analysis. It can miss agents defined dynamically or behind heavy metaprogramming.
- **Scope:** The product **filters** to agentic systems; it will not faithfully represent the entire application architecture.
- **Observability store:** In-memory only; data is lost on server restart. For real production APM, wire `lib/observability.ts` to your vendor or database.
- **NIM coupling:** The client is built around OpenAI-style chat completions; switching providers means adapting `lib/nim.ts` (and env names).

---

## Project layout

```
app/
  page.tsx                 # Marketing / URL capture (Raygent)
  analyze/page.tsx         # Main SSE + graph + chat
  test/page.tsx            # Test lab
  observability/page.tsx   # Pipeline timing dashboard
  api/
    analyze/route.ts        # Authed analysis SSE
    analyze/public/route.ts # Optional public analysis SSE
    chat/route.ts           # Authed streaming chat
    chat/dev/route.ts       # Optional dev chat
    observability/route.ts
    auth/[...nextauth]/route.ts
components/
  AgentGraphFlow.tsx       # React Flow + layout + views
  AgentFlowNode.tsx        # Custom node
  RaygentHeader.tsx        # Shared chrome
  …
lib/
  pipeline.ts              # LangGraph StateGraph
  analysis-stream.ts       # SSE + pipeline runner
  github.ts                # URL parse, tree, file fetch
  nim.ts                   # NIM client + parseModelJson
  graph-utils.ts
  graph-prompts.ts
  observability.ts
hooks/
  useAnalysisStream.ts
auth.ts                    # getAuthOptions for NextAuth
```

Path alias: `@/*` → project root (see `tsconfig.json`).

---

## Why this impresses senior engineers (and hiring managers)

This repository demonstrates several **ship-ready** skills:

- **End-to-end product sense:** A clear user journey (URL → progress → graph → grounded chat) with error paths and dev toggles.
- **Streaming at the protocol level:** SSE with structured JSON, JSON-encoded sub-chunks for chat, `ReadableStream` in Route Handlers—understanding the **“why”** of framing, not only `fetch`.
- **LLM production hygiene:** `jsonrepair`, fence stripping, timeout configuration, and explicit scope in prompts to reduce hallucinated architecture.
- **Security hygiene:** Token in JWT vs session, scoped OAuth, feature flags for risky modes.
- **Cost/latency controls:** Batching, clustering, concurrency pool, file caps, tree truncation.
- **Visualization engineering:** Custom nodes, layout heuristics, and duplicate-id hardening for React Flow.
- **TypeScript strictness** and a **domain model** (`lib/types.ts`) that matches the UI and API.

For **companies**, this is a credible prototype or internal tool for **agent platform**, **devrel**, or **solutions engineering** teams documenting how customers wire LangGraph / agent stacks. For **recruiters**, the stack and patterns map cleanly to **senior full-stack** or **AI application engineer** roles.

---

## Acknowledgments

- [Next.js](https://nextjs.org), [React](https://react.dev), [Tailwind CSS](https://tailwindcss.com)
- [React Flow / xyflow](https://xyflow.com)
- [LangGraph](https://github.com/langchain-ai/langgraph) and [LangChain](https://github.com/langchain-ai/langchain)
- [jsonrepair](https://github.com/josdejong/jsonrepair) for resilient JSON parsing
- [NextAuth.js](https://next-auth.js.org) for GitHub OAuth

---

*Raygent / agent-visualization — map the agentic layer inside a repo, then keep the conversation in context.*
