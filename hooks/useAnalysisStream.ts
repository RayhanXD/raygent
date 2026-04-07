"use client";

import { useCallback, useRef, useState } from "react";
import type { AgentGraph, SSEEvent } from "@/lib/types";

export type AnalysisSessionStatus =
  | "loading"
  | "authenticated"
  | "unauthenticated";

export type UseAnalysisStreamOptions = {
  repoUrl: string;
  sessionStatus: AnalysisSessionStatus;
  onComplete?: (graph: AgentGraph) => void;
};

export function useAnalysisStream({
  repoUrl,
  sessionStatus,
  onComplete,
}: UseAnalysisStreamOptions) {
  const [graph, setGraph] = useState<AgentGraph | null>(null);
  const [events, setEvents] = useState<SSEEvent[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentStep, setCurrentStep] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const abort = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const runAnalyze = useCallback(async () => {
    if (!repoUrl) return;

    setBusy(true);
    setError(null);
    setEvents([]);
    setGraph(null);
    setCurrentStep(null);

    abortRef.current?.abort();
    abortRef.current = new AbortController();

    const useGithubAuth = sessionStatus === "authenticated";
    const q = `repoUrl=${encodeURIComponent(repoUrl)}`;
    const url = useGithubAuth ? `/api/analyze?${q}` : `/api/analyze/public?${q}`;

    try {
      const res = await fetch(url, {
        signal: abortRef.current.signal,
        headers: { Accept: "text/event-stream" },
        credentials: "same-origin",
      });

      if (res.status === 401) {
        setError(
          "Not signed in or session expired. Sign in with GitHub for authenticated requests."
        );
        return;
      }
      if (res.status === 404) {
        setError(
          useGithubAuth
            ? "Analyze route not found (check server configuration)."
            : "Public analyze is disabled. Sign in with GitHub, or set ENABLE_PUBLIC_ANALYZE=true in .env.local."
        );
        return;
      }
      if (!res.ok || !res.body) {
        setError(`Analysis failed: HTTP ${res.status}`);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const payload = trimmed.slice(5).trim();
          if (!payload) continue;
          try {
            const evt = JSON.parse(payload) as SSEEvent;
            setEvents((prev) => [...prev, evt]);
            setCurrentStep(evt.step);
            if (evt.step === "done" && evt.graph) {
              setGraph(evt.graph);
              onCompleteRef.current?.(evt.graph);
            }
            if (evt.step === "error") setError(evt.error ?? "Unknown error");
          } catch {
            // ignore malformed lines
          }
        }
      }
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
      setCurrentStep(null);
    }
  }, [repoUrl, sessionStatus]);

  return {
    runAnalyze,
    abort,
    graph,
    setGraph,
    events,
    busy,
    error,
    currentStep,
  };
}
