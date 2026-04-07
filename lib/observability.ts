export type RunSource = "auth" | "public";

export type PipelineStepName =
  | "github_tree"
  | "discover"
  | "select"
  | "fetch"
  | "analyze"
  | "synthesize";

export type PipelineRunSummary = {
  id: string;
  repoUrl: string;
  source: RunSource;
  startedAt: number;
  endedAt: number | null;
  status: "running" | "ok" | "error";
  steps: Array<{ name: PipelineStepName | string; ms: number }>;
  error?: string;
  outcome?: {
    framework: string | null;
    nodeCount: number;
    edgeCount: number;
    filesFetched: number;
  };
};

const MAX_RUNS = 80;
const runs: PipelineRunSummary[] = [];

function trimHistory() {
  while (runs.length > MAX_RUNS) runs.pop();
}

export function startPipelineRun(input: {
  id: string;
  repoUrl: string;
  source: RunSource;
}): void {
  runs.unshift({
    id: input.id,
    repoUrl: input.repoUrl,
    source: input.source,
    startedAt: Date.now(),
    endedAt: null,
    status: "running",
    steps: [],
  });
  trimHistory();
}

export function recordPipelineStep(
  runId: string,
  name: PipelineStepName | string,
  ms: number
) {
  const run = runs.find((r) => r.id === runId);
  if (!run) return;
  run.steps.push({ name, ms });
}

export function completePipelineRun(
  runId: string,
  outcome: {
    ok: true;
    framework: string | null;
    nodeCount: number;
    edgeCount: number;
    filesFetched: number;
  }
) {
  const run = runs.find((r) => r.id === runId);
  if (!run) return;
  run.status = "ok";
  run.endedAt = Date.now();
  run.outcome = {
    framework: outcome.framework,
    nodeCount: outcome.nodeCount,
    edgeCount: outcome.edgeCount,
    filesFetched: outcome.filesFetched,
  };
}

export function failPipelineRun(runId: string, error: string) {
  const run = runs.find((r) => r.id === runId);
  if (!run) return;
  run.status = "error";
  run.endedAt = Date.now();
  run.error = error;
}

export function getPipelineRuns(): PipelineRunSummary[] {
  return runs.map((r) => ({ ...r, steps: [...r.steps] }));
}

export function getObservabilitySnapshot() {
  const list = getPipelineRuns();
  const finished = list.filter((r) => r.status !== "running");
  const ok = finished.filter((r) => r.status === "ok");
  const err = finished.filter((r) => r.status === "error");
  const avgStepMs = (step: string) => {
    const samples: number[] = [];
    for (const r of ok) {
      const s = r.steps.find((x) => x.name === step);
      if (s) samples.push(s.ms);
    }
    if (!samples.length) return null;
    return Math.round(
      samples.reduce((a, b) => a + b, 0) / samples.length
    );
  };

  return {
    generatedAt: new Date().toISOString(),
    totals: {
      recorded: list.length,
      success: ok.length,
      failed: err.length,
      running: list.filter((r) => r.status === "running").length,
    },
    stepAveragesMs: {
      github_tree: avgStepMs("github_tree"),
      discover: avgStepMs("discover"),
      select: avgStepMs("select"),
      fetch: avgStepMs("fetch"),
      analyze: avgStepMs("analyze"),
      synthesize: avgStepMs("synthesize"),
    },
    recentRuns: list.slice(0, 40),
  };
}

export function clearPipelineRuns() {
  runs.length = 0;
}
