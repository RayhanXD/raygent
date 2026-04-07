import { pipelineNodes } from "@/lib/pipeline";
import type { AnalyzeState, SSEEvent } from "@/lib/types";
import { parseGitHubUrl, fetchFileTree } from "@/lib/github";
import {
  startPipelineRun,
  recordPipelineStep,
  completePipelineRun,
  failPipelineRun,
  type RunSource,
} from "@/lib/observability";

export function sseEncode(event: SSEEvent) {
  return `data: ${JSON.stringify(event)}\n\n`;
}

function timed<T>(fn: () => Promise<T>): Promise<{ result: T; ms: number }> {
  const t0 = Date.now();
  return fn().then((result) => ({ result, ms: Date.now() - t0 }));
}

export function createAnalysisStream(
  repoUrl: string,
  githubToken: string,
  meta: { source: RunSource }
): ReadableStream<Uint8Array> {
  const runId = crypto.randomUUID();

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const encoder = new TextEncoder();
      const send = (evt: SSEEvent) =>
        controller.enqueue(encoder.encode(sseEncode(evt)));

      startPipelineRun({ id: runId, repoUrl, source: meta.source });

      try {
        const parsed = parseGitHubUrl(repoUrl);

        send({
          step: "tree",
          status: "Fetching repository tree from GitHub…",
          progress: 3,
        });

        const treeTimed = await timed(() =>
          fetchFileTree(
            parsed.owner,
            parsed.repo,
            parsed.branch,
            githubToken
          )
        );
        recordPipelineStep(runId, "github_tree", treeTimed.ms);

        let state: AnalyzeState = {
          repoUrl,
          githubToken,
          owner: parsed.owner,
          repo: parsed.repo,
          branch: treeTimed.result.branch,
          fileTree: treeTimed.result.paths,
          framework: null,
          entryPoints: [],
          filesToFetch: [],
          fileContents: [],
          partialGraphs: [],
          finalGraph: null,
          error: null,
        };

        send({
          step: "discover",
          status: "Calling model to detect framework and entry points…",
          progress: 8,
        });

        const d = await timed(() => pipelineNodes.discoverNode(state));
        state = { ...state, ...d.result };
        recordPipelineStep(runId, "discover", d.ms);
        send({
          step: "discover",
          status: "Detecting framework and entry points...",
          progress: 10,
          durationMs: d.ms,
        });

        send({
          step: "select",
          status: "Selecting files to fetch (LLM)…",
          progress: 22,
        });

        const s = await timed(() => pipelineNodes.selectFilesNode(state));
        state = { ...state, ...s.result };
        recordPipelineStep(runId, "select", s.ms);
        send({
          step: "select",
          status: "Selecting relevant files...",
          progress: 30,
          durationMs: s.ms,
        });

        send({
          step: "fetch",
          status: "Downloading file contents from GitHub…",
          progress: 42,
        });

        const f = await timed(() => pipelineNodes.fetchFilesNode(state));
        state = { ...state, ...f.result };
        recordPipelineStep(runId, "fetch", f.ms);
        send({
          step: "fetch",
          status: "Fetching file contents from GitHub...",
          progress: 50,
          durationMs: f.ms,
        });

        send({
          step: "analyze",
          status: "Extracting agent graph from code (batched LLM calls)…",
          progress: 58,
        });

        const a = await timed(() => pipelineNodes.analyzeNode(state));
        state = { ...state, ...a.result };
        recordPipelineStep(runId, "analyze", a.ms);
        send({
          step: "analyze",
          status: "Analyzing agent clusters...",
          progress: 70,
          durationMs: a.ms,
        });

        send({
          step: "synthesize",
          status: "Merging partial graphs (LLM)…",
          progress: 82,
        });

        const y = await timed(() => pipelineNodes.synthesizeNode(state));
        state = { ...state, ...y.result };
        recordPipelineStep(runId, "synthesize", y.ms);
        send({
          step: "synthesize",
          status: "Synthesizing final graph...",
          progress: 90,
          durationMs: y.ms,
        });

        if (!state.finalGraph) {
          throw new Error("Pipeline finished without producing a finalGraph.");
        }

        completePipelineRun(runId, {
          ok: true,
          framework: state.framework,
          nodeCount: state.finalGraph.nodes.length,
          edgeCount: state.finalGraph.edges.length,
          filesFetched: state.fileContents.length,
        });

        send({
          step: "done",
          status: "Analysis complete",
          progress: 100,
          graph: state.finalGraph,
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Unknown error occurred";
        failPipelineRun(runId, message);
        send({ step: "error", status: "Analysis failed", error: message });
      } finally {
        controller.close();
      }
    },
  });
}
