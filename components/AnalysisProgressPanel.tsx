"use client";

import { useEffect, useRef, useState } from "react";
import {
  ANALYSIS_STEP_LABELS,
  ANALYSIS_TIMELINE_STEPS,
  analysisProgressPercent,
  timelineStepState,
  type AnalysisTimelineStep,
} from "@/lib/analysis-steps";
import type { SSEEvent } from "@/lib/types";

// ── Step descriptions ─────────────────────────────────────────────────────
const STEP_DESCRIPTIONS: Partial<Record<SSEEvent["step"], string>> = {
  tree: "Traversing the repository file structure",
  discover: "Identifying the agent framework in use",
  select: "Choosing the most relevant source files",
  fetch: "Downloading the selected source files",
  analyze: "Parsing agent definitions and relationships",
  synthesize: "Building the final architecture graph",
};

// ── Helpers ───────────────────────────────────────────────────────────────
function formatElapsed(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

// ── Component ─────────────────────────────────────────────────────────────
type Props = {
  repoLabel: string;
  events: SSEEvent[];
  currentStep: string | null;
};

export function AnalysisProgressPanel({ repoLabel, events, currentStep }: Props) {
  const [elapsed, setElapsed] = useState(0);
  const startRef = useRef(Date.now());
  const pct = analysisProgressPercent(events);

  useEffect(() => {
    startRef.current = Date.now();
    setElapsed(0);
    const id = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startRef.current) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const isDone = currentStep === "done";
  const isError = currentStep === "error";

  const stepIdx =
    currentStep && !isDone && !isError
      ? ANALYSIS_TIMELINE_STEPS.indexOf(currentStep as AnalysisTimelineStep)
      : -1;

  const activeLabel = isDone
    ? "Analysis complete"
    : isError
      ? "Analysis failed"
      : currentStep && currentStep in ANALYSIS_STEP_LABELS
        ? ANALYSIS_STEP_LABELS[currentStep as SSEEvent["step"]].replace(/…$/, "")
        : "Initializing";

  const activeDesc =
    !isDone && !isError && currentStep
      ? (STEP_DESCRIPTIONS[currentStep as SSEEvent["step"]] ?? null)
      : null;

  // Last 6 events for the activity feed
  const recentEvents = events.slice(-6);

  function getStepDuration(stepKey: string): number | null {
    for (const e of events) {
      if (e.step === stepKey && typeof e.durationMs === "number") {
        return e.durationMs;
      }
    }
    return null;
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col lg:flex-row">
      {/* ── Left: current stage display ──────────────────────────────── */}
      <aside className="flex flex-col gap-5 border-b border-[#1c1c1f] bg-[#0c0c0e] p-6 lg:w-[256px] lg:shrink-0 lg:border-b-0 lg:border-r">

        {/* Stage */}
        <div className="animate-fade-up" style={{ animationDelay: "0ms" }}>
          <div className="mb-2.5 flex items-center gap-2">
            {!isDone && !isError && (
              <div className="h-1.5 w-1.5 animate-pulse rounded-full bg-indigo-500" />
            )}
            {isDone && (
              <span
                className="material-symbols-outlined text-[14px] text-emerald-500"
                style={{ fontVariationSettings: "'FILL' 1" }}
              >
                check_circle
              </span>
            )}
            {isError && (
              <span className="material-symbols-outlined text-[14px] text-red-400">
                error
              </span>
            )}
            <span className="font-mono text-[10px] font-medium tracking-widest text-zinc-600 uppercase">
              {stepIdx >= 0
                ? `Step ${stepIdx + 1} of ${ANALYSIS_TIMELINE_STEPS.length}`
                : isDone
                  ? "Completed"
                  : isError
                    ? "Failed"
                    : "Starting up"}
            </span>
          </div>
          <h2
            key={activeLabel}
            className={`animate-fade-up text-xl font-semibold tracking-tight leading-tight transition-colors duration-300 ${
              isDone ? "text-emerald-400" : isError ? "text-red-400" : "text-zinc-100"
            }`}
          >
            {activeLabel}
          </h2>
          {activeDesc && (
            <p key={activeDesc} className="animate-fade-up mt-1 text-sm leading-relaxed text-zinc-500" style={{ animationDelay: "40ms" }}>
              {activeDesc}
            </p>
          )}
        </div>

        {/* Repo */}
        <div
          className="animate-fade-up rounded-lg border border-[#27272a] bg-[#18181b] px-3 py-2.5"
          style={{ animationDelay: "80ms" }}
        >
          <p className="mb-0.5 font-mono text-[10px] tracking-widest text-zinc-600 uppercase">
            Repository
          </p>
          <p className="truncate text-sm font-medium text-zinc-300">{repoLabel}</p>
        </div>

        {/* Stats */}
        <div
          className="animate-fade-up grid grid-cols-2 gap-2.5"
          style={{ animationDelay: "140ms" }}
        >
          <div className="rounded-lg border border-[#27272a] bg-[#18181b] px-3 py-2.5">
            <p className="mb-0.5 font-mono text-[10px] tracking-widest text-zinc-600 uppercase">
              Progress
            </p>
            <p className="font-mono text-base font-semibold tabular-nums text-zinc-100">
              {pct !== null ? `${pct}%` : "—"}
            </p>
          </div>
          <div className="rounded-lg border border-[#27272a] bg-[#18181b] px-3 py-2.5">
            <p className="mb-0.5 font-mono text-[10px] tracking-widest text-zinc-600 uppercase">
              Elapsed
            </p>
            <p className="font-mono text-base font-semibold tabular-nums text-zinc-100">
              {formatElapsed(elapsed)}
            </p>
          </div>
        </div>

        {/* Activity feed */}
        <div className="animate-fade-up flex-1 min-h-0 overflow-hidden" style={{ animationDelay: "200ms" }}>
          <p className="mb-2 font-mono text-[10px] tracking-widest text-zinc-600 uppercase">
            Activity
          </p>
          <div className="space-y-1.5">
            {recentEvents.length === 0 ? (
              <p className="text-xs italic text-zinc-700">Waiting for events…</p>
            ) : (
              recentEvents.map((evt, i) => {
                const isLatest = i === recentEvents.length - 1;
                const age = recentEvents.length - 1 - i;
                const opacity =
                  age === 0 ? "opacity-100" :
                  age === 1 ? "opacity-40" :
                  age === 2 ? "opacity-25" : "opacity-15";
                // Stable key per absolute event position so only new entries animate in
                const absoluteIdx = events.length - recentEvents.length + i;
                return (
                  <div
                    key={absoluteIdx}
                    className={`animate-slide-up flex items-start gap-1.5 text-xs transition-opacity duration-500 ${opacity}`}
                  >
                    <span className="mt-px shrink-0 select-none text-zinc-700">›</span>
                    <span className={isLatest ? "text-zinc-300" : "text-zinc-500"}>
                      {evt.status}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </aside>

      {/* ── Right: timeline ──────────────────────────────────────────── */}
      <section className="relative flex flex-1 items-center justify-center overflow-hidden bg-[#09090b] p-8">
        {/* Ambient glow */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
          <div className="absolute left-1/2 top-1/3 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-indigo-500/4 blur-[90px]" />
        </div>

        <div className="relative z-10 w-full max-w-[280px]">
          {/* Steps */}
          {ANALYSIS_TIMELINE_STEPS.map((stepKey, idx) => {
            const state = timelineStepState(stepKey, currentStep);
            const isLast = idx === ANALYSIS_TIMELINE_STEPS.length - 1;
            const label = ANALYSIS_STEP_LABELS[stepKey].replace(/…$/, "");
            const dur = state === "done" ? getStepDuration(stepKey) : null;

            return (
              <div
                key={stepKey}
                className="animate-fade-up flex items-start gap-4"
                style={{ animationDelay: `${idx * 55}ms` }}
              >
                {/* Indicator + connector column */}
                <div className="flex flex-col items-center pt-0.5">
                  <div className="flex h-5 w-5 shrink-0 items-center justify-center">
                    {state === "done" && (
                      <span
                        key={`${stepKey}-done`}
                        className="animate-scale-pop material-symbols-outlined text-[18px] text-emerald-500"
                        style={{ fontVariationSettings: "'FILL' 1" }}
                      >
                        check_circle
                      </span>
                    )}
                    {state === "active" && (
                      <div
                        key={`${stepKey}-active`}
                        className="pulse-ring relative flex h-4 w-4 items-center justify-center rounded-full bg-indigo-500"
                      >
                        <div className="h-1.5 w-1.5 rounded-full bg-white" />
                      </div>
                    )}
                    {state === "pending" && (
                      <div
                        key={`${stepKey}-pending`}
                        className="flex h-4 w-4 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900/80"
                      >
                        <div className="h-1 w-1 rounded-full bg-zinc-700" />
                      </div>
                    )}
                  </div>
                  {!isLast && (
                    <div
                      className={`mt-1 w-px transition-colors duration-500 ${
                        state === "done" ? "bg-emerald-600/30" : "bg-zinc-800"
                      }`}
                      style={{ height: "24px" }}
                    />
                  )}
                </div>

                {/* Label + metadata */}
                <div className={`flex-1 pt-0.5 ${isLast ? "pb-0" : "pb-6"}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-sm transition-colors duration-300 ${
                        state === "active"
                          ? "font-semibold text-zinc-100"
                          : state === "done"
                            ? "font-medium text-zinc-500"
                            : "font-medium text-zinc-700"
                      }`}
                    >
                      {label}
                    </span>
                    {state === "active" && (
                      <span className="shrink-0 animate-pulse font-mono text-[9px] font-medium uppercase tracking-widest text-indigo-400">
                        running
                      </span>
                    )}
                    {state === "done" && dur !== null && (
                      <span
                        key={`${stepKey}-dur`}
                        className="animate-fade-slide-in shrink-0 font-mono text-[9px] text-zinc-700"
                      >
                        {formatDuration(dur)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {/* Progress bar */}
          {pct !== null && (
            <div className="animate-fade-up mt-6" style={{ animationDelay: `${ANALYSIS_TIMELINE_STEPS.length * 55}ms` }}>
              <div className="mb-1.5 flex items-center justify-between font-mono text-[9px] tracking-widest text-zinc-700 uppercase">
                <span>Progress</span>
                <span className="text-indigo-400/80 transition-[content] duration-300">{pct}%</span>
              </div>
              <div className="h-[3px] w-full overflow-hidden rounded-full bg-zinc-900">
                <div
                  className="progress-shimmer h-full rounded-full bg-indigo-500 transition-[width] duration-700"
                  style={{
                    width: `${pct}%`,
                    transitionTimingFunction: "cubic-bezier(0.16, 1, 0.3, 1)",
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
