"use client";

import { Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { AgentGraphFlow } from "@/components/AgentGraphFlow";
import { AnalysisProgressPanel } from "@/components/AnalysisProgressPanel";
import { ArrowForwardIcon } from "@/components/icons/ArrowForwardIcon";
import { RaygentHeader } from "@/components/RaygentHeader";
import { useAnalysisStream } from "@/hooks/useAnalysisStream";
import { ANALYSIS_STEP_LABELS } from "@/lib/analysis-steps";
import { RAYGENT_LAST_REPO_KEY } from "@/lib/raygent-storage";
import type { AgentGraph, ChatMessage, SSEEvent } from "@/lib/types";

// ---------------------------------------------------------------------------
// GFM renderer — block-level pass then inline-level pass
// Handles: headings, fenced code blocks, blockquotes, bullet lists,
//          numbered lists, paragraphs, **bold**, *italic*, `code`
// ---------------------------------------------------------------------------

/** Inline tokenizer: bold, italic, inline code, plain text. */
function renderInline(text: string, baseKey = 0): ReactNode[] {
  const out: ReactNode[] = [];
  let remaining = text;
  let key = baseKey;

  while (remaining.length > 0) {
    const bold = remaining.match(/^\*\*(.+?)\*\*/s);
    if (bold) {
      out.push(<strong key={key++} className="font-semibold text-zinc-100">{bold[1]}</strong>);
      remaining = remaining.slice(bold[0].length);
      continue;
    }
    const italic = remaining.match(/^\*(.+?)\*/s);
    if (italic) {
      out.push(<em key={key++}>{italic[1]}</em>);
      remaining = remaining.slice(italic[0].length);
      continue;
    }
    const code = remaining.match(/^`([^`\n]+?)`/);
    if (code) {
      out.push(
        <code key={key++} className="rounded bg-zinc-800 px-[5px] py-[1px] font-mono text-[11px] text-zinc-300">
          {code[1]}
        </code>
      );
      remaining = remaining.slice(code[0].length);
      continue;
    }
    const next = remaining.search(/\*\*|\*|`/);
    if (next === -1) { out.push(remaining); remaining = ""; }
    else if (next === 0) { out.push(remaining[0]); remaining = remaining.slice(1); }
    else { out.push(remaining.slice(0, next)); remaining = remaining.slice(next); }
  }
  return out;
}

/** Block-level renderer — returns a single ReactNode. */
function renderMarkdown(text: string): ReactNode {
  const lines = text.split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let bk = 0; // block key counter

  while (i < lines.length) {
    const line = lines[i];

    // ── Fenced code block ────────────────────────────────────────────────
    if (line.startsWith("```")) {
      const lang = line.slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing ```
      blocks.push(
        <pre
          key={bk++}
          className="my-2 overflow-x-auto rounded-lg border border-zinc-800 bg-[#0d0d0f] px-4 py-3 font-mono text-[11px] leading-relaxed text-zinc-300"
        >
          {lang && (
            <div className="mb-2 font-mono text-[10px] tracking-widest text-zinc-600 uppercase">
              {lang}
            </div>
          )}
          <code>{codeLines.join("\n")}</code>
        </pre>
      );
      continue;
    }

    // ── Heading (#, ##, ###) ─────────────────────────────────────────────
    const heading = line.match(/^(#{1,3})\s+(.+)/);
    if (heading) {
      const level = heading[1].length;
      const className =
        level === 1
          ? "mt-4 mb-2 text-[15px] font-semibold leading-snug text-zinc-100"
          : level === 2
            ? "mt-3 mb-1.5 text-[13px] font-semibold leading-snug text-zinc-100"
            : "mt-2.5 mb-1 text-[12px] font-medium leading-snug text-zinc-200";
      blocks.push(
        <p key={bk++} className={className}>
          {renderInline(heading[2])}
        </p>
      );
      i++;
      continue;
    }

    // ── Blockquote ───────────────────────────────────────────────────────
    if (line.startsWith("> ")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].startsWith("> ")) {
        quoteLines.push(lines[i].slice(2));
        i++;
      }
      blocks.push(
        <blockquote
          key={bk++}
          className="my-2 border-l-2 border-amber-500/40 pl-3 text-[12px] leading-relaxed text-zinc-400"
        >
          {quoteLines.map((l, j) => (
            <p key={j}>{renderInline(l)}</p>
          ))}
        </blockquote>
      );
      continue;
    }

    // ── Bullet list ──────────────────────────────────────────────────────
    if (/^[-*]\s/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s/.test(lines[i])) {
        items.push(lines[i].replace(/^[-*]\s+/, ""));
        i++;
      }
      blocks.push(
        <ul key={bk++} className="my-2 space-y-1.5 pl-1">
          {items.map((item, j) => (
            <li key={j} className="flex items-start gap-2 text-[13px] leading-relaxed text-zinc-300">
              <span className="mt-[7px] h-[3px] w-[3px] shrink-0 rounded-full bg-zinc-600" />
              <span>{renderInline(item)}</span>
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // ── Numbered list ────────────────────────────────────────────────────
    if (/^\d+\.\s/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s/.test(lines[i])) {
        items.push(lines[i].replace(/^\d+\.\s+/, ""));
        i++;
      }
      blocks.push(
        <ol key={bk++} className="my-2 space-y-1.5 pl-1">
          {items.map((item, j) => (
            <li key={j} className="flex items-start gap-2.5 text-[13px] leading-relaxed text-zinc-300">
              <span className="mt-px shrink-0 font-mono text-[11px] tabular-nums text-zinc-600">
                {j + 1}.
              </span>
              <span>{renderInline(item)}</span>
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // ── Empty line — skip (blank lines naturally separate block groups) ───
    if (line.trim() === "") { i++; continue; }

    // ── Paragraph line — each line is its own element ────────────────────
    // LLM output is intentional: every \n is a deliberate break, not a
    // word-wrap artifact. Collecting lines into one <p> causes the wall-of-
    // text problem visible when the model uses **Heading**: prose patterns.
    blocks.push(
      <p key={bk++} className="text-[13px] leading-relaxed text-zinc-300">
        {renderInline(line)}
      </p>
    );
    i++;
  }

  return <div className="space-y-1.5">{blocks}</div>;
}

export default function AnalyzePage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[#09090b]" />}>
      <AnalyzeContent />
    </Suspense>
  );
}

function AnalyzeContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { status } = useSession();

  const repoUrl = searchParams.get("repoUrl") ?? "";

  const [chatInput, setChatInput] = useState("");
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const repoLabel = repoUrl
    ? repoUrl.replace(/^https?:\/\/github\.com\//, "").replace(/\.git$/, "")
    : "—";

  const onAnalysisComplete = useCallback(
    (g: AgentGraph) => {
      try {
        if (repoUrl) sessionStorage.setItem(RAYGENT_LAST_REPO_KEY, repoUrl);
      } catch {
        /* ignore */
      }
      setSelectedNodeId(null);
      setChatMessages([
        {
          role: "assistant",
          content: `I've mapped ${g.nodes.length} components in **${g.title ?? repoLabel}** — it looks like a ${g.framework ?? "multi-agent"} system. Click a node to focus it for chat, or ask anything about the architecture.`,
        },
      ]);
    },
    [repoUrl, repoLabel]
  );

  const { runAnalyze, abort, graph, events, busy, error, currentStep } =
    useAnalysisStream({
      repoUrl,
      sessionStatus: status,
      onComplete: onAnalysisComplete,
    });

  useEffect(() => {
    return () => abort();
  }, [abort]);

  useEffect(() => {
    if (!graph) setSelectedNodeId(null);
  }, [graph]);

  useEffect(() => {
    if (repoUrl && status !== "loading") {
      void runAnalyze();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repoUrl, status]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages]);

  useEffect(() => {
    const html = document.documentElement;
    const prevHtml = html.style.overflow;
    const prevBody = document.body.style.overflow;
    html.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    return () => {
      html.style.overflow = prevHtml;
      document.body.style.overflow = prevBody;
    };
  }, []);

  const sendChat = useCallback(async () => {
    const message = chatInput.trim();
    if (!message || !graph || chatBusy) return;

    const newUserMsg: ChatMessage = { role: "user", content: message };
    setChatMessages((prev) => [...prev, newUserMsg]);
    setChatInput("");
    setChatBusy(true);
    setChatError(null);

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
          history: chatMessages,
          selectedNodeId: selectedNodeId ?? undefined,
        }),
      });

      if (res.status === 401) {
        setChatError("Sign in with GitHub to use chat.");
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

      setChatMessages((prev) => [...prev, { role: "assistant", content: "" }]);

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim().startsWith("data:")) continue;
          const afterPrefix = line.slice(line.indexOf("data:") + 5);
          const raw = afterPrefix.startsWith(" ") ? afterPrefix.slice(1) : afterPrefix;
          if (!raw) continue;
          // Server JSON-encodes chunks so \n tokens survive SSE line-splitting.
          let chunk: string;
          try {
            chunk = JSON.parse(raw) as string;
          } catch {
            chunk = raw; // Fallback: legacy plain-text format
          }
          if (!chunk) continue;
          full += chunk;
          setChatMessages((prev) => [
            ...prev.slice(0, -1),
            { role: "assistant", content: full },
          ]);
        }
      }
    } catch (e) {
      setChatError(e instanceof Error ? e.message : "Chat failed");
    } finally {
      setChatBusy(false);
    }
  }, [chatInput, graph, chatBusy, chatMessages, status, selectedNodeId]);

  const stepLabelText =
    busy && currentStep && currentStep in ANALYSIS_STEP_LABELS
      ? ANALYSIS_STEP_LABELS[currentStep as SSEEvent["step"]]
      : null;

  const selectedLabel =
    selectedNodeId && graph
      ? graph.nodes.find((n) => n.id === selectedNodeId)?.label ?? null
      : null;

  return (
    <div className="fixed inset-0 z-0 flex h-dvh max-h-dvh flex-col overflow-hidden overscroll-none bg-[#09090b] text-zinc-100 selection:bg-amber-500/22">
      <RaygentHeader
        variant="analyze"
        repoUrl={repoUrl}
        repoLabel={repoLabel}
        busy={busy}
        currentStepLabel={stepLabelText}
        onReAnalyze={() => void runAnalyze()}
        reAnalyzeDisabled={!repoUrl}
        onNewRepo={() => {
          abort();
          router.push("/");
        }}
        signInCallbackUrl={
          repoUrl.trim()
            ? `/analyze?repoUrl=${encodeURIComponent(repoUrl.trim())}`
            : undefined
        }
      />

      <main id="main-content" className="flex min-h-0 flex-1 pt-[52px]">
        <aside className="relative z-10 flex min-h-0 w-[30%] min-w-[320px] flex-col border-r border-[#27272a] bg-[#18181b]">
          <div className="border-b border-[#27272a] px-5 py-4">
            <div className="flex items-start justify-between gap-2">
              <h2 className="min-w-0 truncate text-sm font-semibold tracking-tight text-zinc-100">
                {graph?.title ?? repoLabel}
              </h2>
              {graph?.framework && (
                <span className="shrink-0 rounded-md border border-[#27272a] px-2 py-0.5 font-mono text-[9px] font-medium tracking-widest text-zinc-500 uppercase">
                  {graph.framework}
                </span>
              )}
            </div>
            {graph && (
              <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-zinc-600">
                <span>{graph.nodes.length} nodes</span>
                <span className="text-zinc-800">·</span>
                <span>{graph.edges.length} edges</span>
              </div>
            )}
            {selectedLabel && (
              <div className="animate-panel-in mt-2.5 flex items-center justify-between rounded-lg border border-zinc-600/50 bg-zinc-900/70 px-3 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <div className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                  <span className="truncate text-xs text-zinc-300">
                    Focus: <span className="font-medium">{selectedLabel}</span>
                  </span>
                </div>
                <button
                  type="button"
                  className="ml-2 shrink-0 rounded-md text-[11px] text-zinc-500 outline-none transition-colors duration-150 hover:text-zinc-300 focus-visible:ring-2 focus-visible:ring-amber-500/50 focus-visible:ring-offset-2 focus-visible:ring-offset-[#18181b]"
                  onClick={() => setSelectedNodeId(null)}
                >
                  Clear
                </button>
              </div>
            )}
            {busy && !graph && (
              <p className="mt-1.5 text-[11px] text-zinc-600">
                {stepLabelText ?? "Starting…"}
              </p>
            )}
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {error && (
              <div
                role="alert"
                className="animate-slide-up rounded-xl border border-red-800/50 bg-red-950/30 px-4 py-3 text-sm text-red-300"
              >
                {error}
              </div>
            )}

            {!graph && !busy && !error && (
              <div className="animate-fade-up flex flex-col gap-2 py-4">
                <p className="text-xs font-medium text-zinc-600">No analysis yet</p>
                <p className="text-[11px] leading-relaxed text-zinc-700">
                  Enter a GitHub repo URL on the home page to map its agent architecture.
                </p>
              </div>
            )}

            {busy && !graph && (
              <div className="animate-slide-up flex gap-3">
                <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-zinc-600/60 bg-zinc-900">
                  <span className="material-symbols-outlined text-[16px] text-zinc-400">
                    smart_toy
                  </span>
                </div>
                <div className="max-w-[85%] space-y-2.5 rounded-2xl rounded-tl-none border border-[#27272a] bg-[#18181b] px-4 py-3">
                  <p className="text-sm leading-relaxed text-zinc-400">
                    {stepLabelText ?? "Starting analysis…"}
                  </p>
                  <div className="flex gap-1">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-zinc-600" style={{ animationDuration: "1.2s", animationDelay: "0ms" }} />
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-zinc-600" style={{ animationDuration: "1.2s", animationDelay: "220ms" }} />
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-zinc-600" style={{ animationDuration: "1.2s", animationDelay: "440ms" }} />
                  </div>
                </div>
              </div>
            )}

            {chatMessages.map((msg, i) =>
              msg.role === "assistant" ? (
                <div key={i} className="animate-slide-up flex gap-3">
                  <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-zinc-600/60 bg-zinc-900">
                    <span className="material-symbols-outlined text-[16px] text-zinc-400">
                      smart_toy
                    </span>
                  </div>
                  <div className="max-w-[85%] rounded-2xl rounded-tl-none border border-[#27272a] bg-[#18181b] px-4 py-3">
                    <div className="min-w-0">{renderMarkdown(msg.content)}</div>
                  </div>
                </div>
              ) : (
                <div key={i} className="animate-slide-up flex justify-end gap-3">
                  <div className="max-w-[80%] rounded-2xl rounded-tr-none border border-zinc-600/40 bg-zinc-200 px-4 py-3">
                    <p className="text-sm leading-relaxed text-zinc-900">{msg.content}</p>
                  </div>
                </div>
              )
            )}

            {chatError && (
              <div
                role="alert"
                className="animate-slide-up rounded-xl border border-red-800/50 bg-red-950/30 px-4 py-3 text-sm text-red-300"
              >
                {chatError}
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          <div className="border-t border-[#27272a] bg-[#18181b] p-4">
            <div className="relative flex items-center">
              <input
                className="w-full rounded-xl border border-[#27272a] bg-[#09090b] px-4 py-2.5 pr-12 text-sm text-zinc-200 outline-none transition-[border-color,box-shadow] duration-200 placeholder:text-zinc-600 focus:border-amber-500/45 focus:ring-2 focus:ring-amber-500/12 disabled:cursor-not-allowed disabled:opacity-50"
                placeholder={graph ? "Ask about the architecture…" : "Run analysis first…"}
                type="text"
                value={chatInput}
                disabled={!graph || chatBusy}
                aria-label={graph ? "Message about the architecture" : "Chat disabled until analysis completes"}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void sendChat()}
              />
              <button
                type="button"
                onClick={() => void sendChat()}
                disabled={!graph || chatBusy || !chatInput.trim()}
                aria-label="Send message"
                className="absolute right-2 rounded-lg bg-zinc-100 p-1.5 text-zinc-900 outline-none transition-[background-color,transform] duration-200 hover:bg-white focus-visible:ring-2 focus-visible:ring-amber-500/55 focus-visible:ring-offset-2 focus-visible:ring-offset-[#18181b] active:scale-[0.94] disabled:pointer-events-none disabled:opacity-40"
              >
                <ArrowForwardIcon className="h-5 w-5 shrink-0" />
              </button>
            </div>
          </div>
        </aside>

        <div
          className="z-20 w-px shrink-0 bg-[#27272a]"
          aria-hidden="true"
        />

        <section className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden overscroll-none whiteboard-bg">
          {!graph && !busy && !error && (
            <div className="animate-fade-up absolute inset-0 flex flex-col items-center justify-center gap-3">
              <span className="material-symbols-outlined text-[32px] text-zinc-800">account_tree</span>
              <p className="text-[13px] text-zinc-600">No graph yet</p>
            </div>
          )}

          {busy && !graph && (
            <div className="absolute inset-0 overflow-auto">
              <AnalysisProgressPanel
                repoLabel={repoLabel}
                events={events}
                currentStep={currentStep}
              />
            </div>
          )}

          {graph && (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden p-4">
              <AgentGraphFlow
                fillParent
                graph={graph}
                selectedAgentNodeId={selectedNodeId}
                onAgentNodeFocus={setSelectedNodeId}
              />
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
