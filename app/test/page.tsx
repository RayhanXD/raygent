"use client";

import { useCallback, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { AgentGraphFlow } from "@/components/AgentGraphFlow";
import { RaygentHeader } from "@/components/RaygentHeader";
import type { AgentGraph, ChatMessage, SSEEvent } from "@/lib/types";

const DEFAULT_REPO = "https://github.com/langchain-ai/langgraph";

export default function TestLabPage() {
  const { status } = useSession();
  const [repoUrl, setRepoUrl] = useState(DEFAULT_REPO);
  const [events, setEvents] = useState<SSEEvent[]>([]);
  const [graph, setGraph] = useState<AgentGraph | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);

  const [chatInput, setChatInput] = useState(
    "What is the main orchestration pattern in this graph?"
  );
  const [chatOut, setChatOut] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [history, setHistory] = useState<ChatMessage[]>([]);

  const abortRef = useRef<AbortController | null>(null);

  const runAnalyze = useCallback(async () => {
    setBusy(true);
    setError(null);
    setEvents([]);
    setGraph(null);
    abortRef.current?.abort();
    abortRef.current = new AbortController();

    const useGithubAuth = status === "authenticated";
    const q = `repoUrl=${encodeURIComponent(repoUrl.trim())}`;
    const url = useGithubAuth
      ? `/api/analyze?${q}`
      : `/api/analyze/public?${q}`;

    try {
      const res = await fetch(url, {
        signal: abortRef.current.signal,
        headers: { Accept: "text/event-stream" },
        credentials: "same-origin",
      });
      if (res.status === 401) {
        setError(
          "Not signed in or session expired. Use “Sign in with GitHub” in the header."
        );
        return;
      }
      if (res.status === 404) {
        setError(
          useGithubAuth
            ? "Analyze route not found (check server configuration)."
            : "Public analyze is disabled. Sign in with GitHub for authenticated requests, or set ENABLE_PUBLIC_ANALYZE=true in .env.local."
        );
        return;
      }
      if (!res.ok || !res.body) {
        setError(`Analyze failed: HTTP ${res.status}`);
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
            if (evt.step === "done" && evt.graph) setGraph(evt.graph);
            if (evt.step === "error") setError(evt.error ?? "Unknown error");
          } catch {
            // ignore bad lines
          }
        }
      }
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }, [repoUrl, status]);

  const runChat = useCallback(async () => {
    if (!graph) {
      setChatError("Run an analysis first so there is a graph to chat about.");
      return;
    }
    const message = chatInput.trim();
    if (!message) return;

    setChatBusy(true);
    setChatOut("");
    setChatError(null);
    const nextHistory: ChatMessage[] = [
      ...history,
      { role: "user", content: message },
    ];

    const useGithubAuth = status === "authenticated";
    const chatUrl = useGithubAuth ? "/api/chat" : "/api/chat/dev";

    try {
      const res = await fetch(chatUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          message,
          graph,
          history,
          selectedNodeId: undefined,
        }),
      });
      if (res.status === 401) {
        setChatError(
          "Sign in with GitHub to use authenticated chat, or enable ENABLE_PUBLIC_CHAT for /api/chat/dev."
        );
        return;
      }
      if (res.status === 404) {
        setChatError(
          useGithubAuth
            ? "Chat route not found."
            : "Dev chat is disabled. Sign in with GitHub or set ENABLE_PUBLIC_CHAT=true in .env.local."
        );
        return;
      }
      if (!res.ok || !res.body) {
        setChatError(`Chat failed: HTTP ${res.status}`);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let full = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const chunk = trimmed.slice(5).trim();
          if (!chunk) continue;
          full += chunk;
          setChatOut(full);
        }
      }

      setHistory([...nextHistory, { role: "assistant", content: full }]);
      setChatInput("");
    } catch (e) {
      setChatError(e instanceof Error ? e.message : "Chat failed");
    } finally {
      setChatBusy(false);
    }
  }, [chatInput, graph, history, status]);

  return (
    <div className="flex min-h-dvh flex-col bg-[#09090b] text-zinc-100">
      <RaygentHeader variant="tools" signInCallbackUrl="/test" />
      <main
        id="main-content"
        className="mx-auto w-full max-w-6xl flex-1 px-6 py-10 pb-16 pt-[4.5rem]"
      >
        <div className="mb-10">
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">
            Test lab
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-zinc-400">
            Analysis targets the <strong className="font-semibold text-zinc-200">agentic system</strong>{" "}
            (agents, tools, orchestration, workflow)—not a full project map.{" "}
            <strong className="font-semibold text-zinc-200">Sign in with GitHub</strong> for higher
            API limits. Unsigned requests use the public analyze path (strict limits unless{" "}
            <code className="rounded border border-[#27272a] bg-[#18181b] px-1.5 py-0.5 font-mono text-[11px] text-zinc-300">
              GITHUB_TOKEN
            </code>{" "}
            is set on the server). Requires{" "}
            <code className="rounded border border-[#27272a] bg-[#18181b] px-1.5 py-0.5 font-mono text-[11px] text-zinc-300">
              NIM_API_KEY
            </code>
            .
          </p>
          {status === "authenticated" && (
            <p className="mt-3 text-xs font-medium text-emerald-400/90">
              Using authenticated GitHub API for analysis (higher rate limits).
            </p>
          )}
          {status === "unauthenticated" && (
            <p className="mt-3 text-xs text-amber-400/90">
              Not signed in—analysis uses unauthenticated GitHub API (60 req/hour/IP) or{" "}
              <code className="rounded border border-amber-500/20 bg-amber-500/10 px-1 font-mono text-[11px]">
                GITHUB_TOKEN
              </code>{" "}
              if configured.
            </p>
          )}
        </div>

        <div className="grid gap-12 lg:grid-cols-2">
          <section className="space-y-4">
            <h2 className="text-sm font-semibold text-zinc-100">Extract agentic graph</h2>
            <label className="block text-xs font-medium text-zinc-500">
              Public repo URL
              <input
                className="mt-1.5 w-full rounded-lg border border-[#27272a] bg-[#09090b] px-3 py-2.5 text-sm text-zinc-100 outline-none transition-[border-color,box-shadow] duration-200 placeholder:text-zinc-600 focus:border-indigo-500/40 focus:ring-2 focus:ring-indigo-500/10"
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                placeholder="https://github.com/owner/repo"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy || status === "loading"}
                onClick={() => void runAnalyze()}
                className="rounded-lg bg-indigo-500 px-4 py-2 text-sm font-medium text-white shadow-md shadow-indigo-500/15 transition-[background-color,transform] duration-150 hover:bg-indigo-400 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
              >
                {status === "loading"
                  ? "Loading session…"
                  : busy
                    ? "Analyzing…"
                    : "Run analysis"}
              </button>
              <button
                type="button"
                disabled={!busy}
                onClick={() => abortRef.current?.abort()}
                className="rounded-lg border border-[#27272a] bg-[#18181b] px-4 py-2 text-sm font-medium text-zinc-400 transition-[background-color,color,transform] duration-150 hover:bg-[#27272a] hover:text-zinc-200 active:scale-[0.98] disabled:opacity-35"
              >
                Abort
              </button>
            </div>
            {error && (
              <p className="rounded-lg border border-red-800/50 bg-red-950/35 px-3 py-2 text-sm text-red-200">
                {error}
              </p>
            )}
            <div>
              <h3 className="mb-2 text-xs font-semibold tracking-tight text-zinc-500">
                Stream log (SSE)
              </h3>
              <pre className="max-h-56 overflow-auto rounded-lg border border-[#27272a] bg-[#0d0d0f] p-3 font-mono text-[11px] leading-relaxed text-zinc-300">
                {events.length === 0
                  ? "No events yet."
                  : events
                      .map(
                        (e) =>
                          `[${e.step}] ${e.status}${e.durationMs != null ? ` (${e.durationMs}ms)` : ""}${e.error ? ` — ${e.error}` : ""}`
                      )
                      .join("\n")}
              </pre>
            </div>
          </section>

          <section className="space-y-4 lg:col-span-2">
            <h2 className="text-sm font-semibold text-zinc-100">Agentic graph</h2>
            <p className="text-xs text-zinc-500">
              Zoom and pan the canvas; use fit view in the corner controls to frame the graph.
            </p>
            <AgentGraphFlow graph={graph} />
            {graph && (
              <p className="text-xs text-zinc-500">
                {graph.title} — {graph.framework}
              </p>
            )}
          </section>
        </div>

        <section className="mt-14 border-t border-[#27272a] pt-12">
          <h2 className="text-sm font-semibold text-zinc-100">Agentic workflow chat</h2>
          <p className="mt-2 text-sm text-zinc-400">
            When signed in, uses{" "}
            <code className="rounded border border-[#27272a] bg-[#18181b] px-1.5 py-0.5 font-mono text-[11px] text-zinc-300">
              /api/chat
            </code>
            . Otherwise uses{" "}
            <code className="rounded border border-[#27272a] bg-[#18181b] px-1.5 py-0.5 font-mono text-[11px] text-zinc-300">
              /api/chat/dev
            </code>{" "}
            if{" "}
            <code className="rounded border border-[#27272a] bg-[#18181b] px-1.5 py-0.5 font-mono text-[11px] text-zinc-300">
              ENABLE_PUBLIC_CHAT=true
            </code>
            .
          </p>
          <div className="mt-4 space-y-3">
            <textarea
              className="min-h-[88px] w-full rounded-lg border border-[#27272a] bg-[#09090b] px-3 py-2.5 text-sm text-zinc-100 outline-none transition-[border-color,box-shadow] duration-200 focus:border-indigo-500/40 focus:ring-2 focus:ring-indigo-500/10"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
            />
            <button
              type="button"
              disabled={chatBusy || !graph}
              onClick={() => void runChat()}
              className="rounded-lg bg-indigo-500 px-4 py-2 text-sm font-medium text-white shadow-md shadow-indigo-500/15 transition-[background-color,transform] duration-150 hover:bg-indigo-400 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
            >
              {chatBusy ? "Streaming…" : "Send"}
            </button>
            {chatError && (
              <p className="rounded-lg border border-red-800/50 bg-red-950/35 px-3 py-2 text-sm text-red-200">
                {chatError}
              </p>
            )}
            {chatOut && (
              <div className="rounded-lg border border-[#27272a] bg-[#18181b] p-4 text-sm text-zinc-200">
                <p className="whitespace-pre-wrap">{chatOut}</p>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
