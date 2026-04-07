import type { SSEEvent } from "@/lib/types";

/** User-facing labels for each pipeline step (SSE `step` field). */
export const ANALYSIS_STEP_LABELS: Record<SSEEvent["step"], string> = {
  tree: "Fetching file tree…",
  discover: "Detecting framework…",
  select: "Selecting relevant files…",
  fetch: "Downloading source files…",
  analyze: "Analyzing agent clusters…",
  synthesize: "Synthesizing graph…",
  done: "Complete",
  error: "Error",
};

/** Ordered steps shown in the loading timeline (excludes terminal-only steps). */
export const ANALYSIS_TIMELINE_STEPS = [
  "tree",
  "discover",
  "select",
  "fetch",
  "analyze",
  "synthesize",
] as const satisfies readonly SSEEvent["step"][];

export type AnalysisTimelineStep = (typeof ANALYSIS_TIMELINE_STEPS)[number];

function timelineIndex(step: string | null): number {
  if (!step) return -1;
  const i = ANALYSIS_TIMELINE_STEPS.indexOf(step as AnalysisTimelineStep);
  return i;
}

/** Whether a timeline step is done, in progress, or pending given the latest SSE step. */
export function timelineStepState(
  stepKey: AnalysisTimelineStep,
  currentStep: string | null
): "done" | "active" | "pending" {
  if (currentStep === "done") {
    return "done";
  }
  const cur = timelineIndex(currentStep);
  const mine = ANALYSIS_TIMELINE_STEPS.indexOf(stepKey);
  if (cur < 0) {
    return mine === 0 ? "active" : "pending";
  }
  if (mine < cur) return "done";
  if (mine === cur) return "active";
  return "pending";
}

export function analysisProgressPercent(events: SSEEvent[]): number | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const p = events[i].progress;
    if (typeof p === "number") return Math.min(100, Math.max(0, p));
  }
  return null;
}
