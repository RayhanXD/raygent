"use client";

import { useCallback, useEffect, useState } from "react";
type Snapshot = {
  generatedAt: string;
  totals: {
    recorded: number;
    success: number;
    failed: number;
    running: number;
  };
  stepAveragesMs: Record<string, number | null>;
  recentRuns: Array<{
    id: string;
    repoUrl: string;
    source: string;
    status: string;
    startedAt: number;
    endedAt: number | null;
    steps: Array<{ name: string; ms: number }>;
    error?: string;
    outcome?: {
      framework: string | null;
      nodeCount: number;
      edgeCount: number;
      filesFetched: number;
    };
  }>;
};

export default function ObservabilityPage() {
  const [data, setData] = useState<Snapshot | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/observability");
      if (!res.ok) {
        setErr(
          res.status === 404
            ? "Observability API is disabled. Set ENABLE_OBSERVABILITY_API=true or run in development."
            : `HTTP ${res.status}`
        );
        setData(null);
        return;
      }
      setErr(null);
      setData((await res.json()) as Snapshot);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const id = setInterval(() => void load(), 4000);
    return () => clearInterval(id);
  }, [load]);

  async function clearHistory() {
    await fetch("/api/observability?reset=1", { method: "POST" });
    void load();
  }

  return (
    <div className="flex min-h-full flex-1 flex-col bg-zinc-50 dark:bg-zinc-950">
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
              Observability
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-zinc-600 dark:text-zinc-400">
              In-memory timings for the agentic-graph extraction pipeline (runs
              from the test lab). Data resets when the server restarts.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void load()}
              className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-800 shadow-sm hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
            >
              Refresh
            </button>
            <button
              type="button"
              onClick={() => void clearHistory()}
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-medium text-red-900 hover:bg-red-100 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200 dark:hover:bg-red-950/60"
            >
              Clear history
            </button>
          </div>
        </div>

        {loading && !data && !err && (
          <p className="text-sm text-zinc-500">Loading snapshot…</p>
        )}
        {err && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100">
            {err}
          </div>
        )}
        {data && (
          <div className="space-y-8">
            <p className="text-xs text-zinc-500">
              Snapshot: {data.generatedAt}
            </p>

            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {(
                [
                  ["Recorded", data.totals.recorded],
                  ["Succeeded", data.totals.success],
                  ["Failed", data.totals.failed],
                  ["Running", data.totals.running],
                ] as const
              ).map(([label, val]) => (
                <div
                  key={label}
                  className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
                >
                  <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
                    {label}
                  </p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-50">
                    {val}
                  </p>
                </div>
              ))}
            </section>

            <section>
              <h2 className="mb-3 text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                Average step duration (successful runs)
              </h2>
              <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
                <table className="w-full min-w-[480px] text-left text-sm">
                  <thead className="border-b border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950/50">
                    <tr>
                      <th className="px-4 py-2 font-medium text-zinc-600 dark:text-zinc-400">
                        Step
                      </th>
                      <th className="px-4 py-2 font-medium text-zinc-600 dark:text-zinc-400">
                        Avg ms
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(data.stepAveragesMs).map(([k, v]) => (
                      <tr
                        key={k}
                        className="border-b border-zinc-100 last:border-0 dark:border-zinc-800"
                      >
                        <td className="px-4 py-2 font-mono text-xs text-zinc-800 dark:text-zinc-200">
                          {k}
                        </td>
                        <td className="px-4 py-2 tabular-nums text-zinc-700 dark:text-zinc-300">
                          {v === null ? "—" : v}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section>
              <h2 className="mb-3 text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                Recent runs
              </h2>
              <div className="space-y-3">
                {data.recentRuns.length === 0 && (
                  <p className="text-sm text-zinc-500">
                    No runs recorded yet. Use the test lab to analyze a public
                    repo.
                  </p>
                )}
                {data.recentRuns.map((r) => (
                  <article
                    key={r.id}
                    className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-mono text-xs text-zinc-500">
                        {r.id.slice(0, 8)}…
                      </span>
                      <span
                        className={
                          r.status === "ok"
                            ? "text-xs font-medium text-emerald-700 dark:text-emerald-400"
                            : r.status === "error"
                              ? "text-xs font-medium text-red-700 dark:text-red-400"
                              : "text-xs font-medium text-amber-700 dark:text-amber-400"
                        }
                      >
                        {r.status}
                      </span>
                    </div>
                    <p className="mt-2 break-all text-sm text-zinc-800 dark:text-zinc-200">
                      {r.repoUrl}
                    </p>
                    <p className="mt-1 text-xs text-zinc-500">
                      source: {r.source}
                    </p>
                    {r.outcome && (
                      <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">
                        Framework: {r.outcome.framework ?? "—"} · nodes:{" "}
                        {r.outcome.nodeCount} · edges: {r.outcome.edgeCount} ·
                        files: {r.outcome.filesFetched}
                      </p>
                    )}
                    {r.error && (
                      <p className="mt-2 rounded-md bg-red-50 px-2 py-1 text-xs text-red-900 dark:bg-red-950/40 dark:text-red-200">
                        {r.error}
                      </p>
                    )}
                    {r.steps.length > 0 && (
                      <ul className="mt-3 flex flex-wrap gap-2">
                        {r.steps.map((s) => (
                          <li
                            key={`${r.id}-${s.name}`}
                            className="rounded-md bg-zinc-100 px-2 py-1 font-mono text-[11px] text-zinc-700 dark:bg-zinc-950 dark:text-zinc-300"
                          >
                            {s.name}: {s.ms}ms
                          </li>
                        ))}
                      </ul>
                    )}
                  </article>
                ))}
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
