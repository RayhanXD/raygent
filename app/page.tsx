"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowForwardIcon } from "@/components/icons/ArrowForwardIcon";
import { RaygentHeader } from "@/components/RaygentHeader";

export default function Home() {
  const router = useRouter();
  const [repoUrl, setRepoUrl] = useState("");

  function handleAnalyze() {
    const url = repoUrl.trim();
    if (!url) return;
    router.push(`/analyze?repoUrl=${encodeURIComponent(url)}`);
  }

  return (
    <div className="relative min-h-dvh bg-[#09090b] text-[#fafafa] selection:bg-indigo-500/30 whiteboard-dots">
      <div className="grain-overlay" aria-hidden />
      <RaygentHeader
        variant="home"
        signInCallbackUrl={
          repoUrl.trim()
            ? `/analyze?repoUrl=${encodeURIComponent(repoUrl.trim())}`
            : "/"
        }
      />

      <main
        id="main-content"
        className="flex min-h-dvh flex-col justify-center px-6 pt-[52px] pb-12 md:px-12 lg:px-16"
      >
        <div className="mx-auto w-full max-w-[520px] md:ml-[min(10vw,5rem)] md:mr-auto lg:ml-[min(12vw,8rem)]">

          {/* Hero — left-weighted for scan line; avoids centered “template” layout */}
          <div
            className="animate-fade-up mb-10 flex flex-col items-start"
            style={{ animationDelay: "0ms" }}
          >
            {/* Brand mark */}
            <div className="mb-6 flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
              <span className="font-mono text-[11px] font-medium tracking-[0.08em] text-zinc-500">
                Raygent
              </span>
            </div>

            {/* Value proposition — the real hero */}
            <h1
              className="text-pretty text-left text-[2.25rem] font-semibold leading-[1.12] tracking-[-0.035em] text-zinc-50 md:text-[2.5rem]"
            >
              See the agent system
              <br />
              <span className="text-zinc-400">inside any GitHub repo.</span>
            </h1>
            <p className="mt-4 max-w-[42ch] text-left text-[13px] leading-relaxed text-zinc-500">
              Paste a URL. Raygent maps the multi-agent architecture in seconds.
            </p>
          </div>

          {/* Input + CTA */}
          <div
            className="animate-fade-up w-full"
            style={{ animationDelay: "70ms" }}
          >
            <div className="relative">
              <input
                className="w-full rounded-xl border border-[#27272a] bg-[#18181b] px-4 py-3.5 pr-12 text-sm text-[#fafafa] outline-none transition-[border-color,box-shadow] duration-200 placeholder:text-[#3f3f46] focus:border-indigo-500/40 focus:ring-2 focus:ring-indigo-500/10"
                placeholder="https://github.com/owner/repo"
                type="url"
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleAnalyze()}
                autoComplete="url"
                spellCheck={false}
                autoFocus
              />
              <button
                type="button"
                onClick={handleAnalyze}
                disabled={!repoUrl.trim()}
                aria-label="Analyze repository"
                className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center justify-center rounded-lg bg-zinc-100 p-1.5 text-zinc-900 transition-[background-color,transform] duration-150 hover:bg-white active:scale-[0.94] disabled:pointer-events-none disabled:opacity-40"
                style={{ transitionTimingFunction: "cubic-bezier(0.23, 1, 0.32, 1)" }}
              >
                <ArrowForwardIcon className="h-4 w-4 shrink-0" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleAnalyze}
              disabled={!repoUrl.trim()}
              className="group mt-3 w-full rounded-xl bg-indigo-500 py-2.5 text-sm font-medium text-white shadow-lg shadow-indigo-500/15 transition-[background-color,box-shadow,transform] duration-200 hover:bg-indigo-400 hover:shadow-indigo-500/25 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
              style={{ transitionTimingFunction: "cubic-bezier(0.23, 1, 0.32, 1)" }}
            >
              Analyze repo
            </button>
          </div>

          {/* Hint */}
          <p
            className="animate-fade-up mt-4 text-[11px] text-zinc-600"
            style={{ animationDelay: "130ms" }}
          >
            Public repos · no sign-in required.{" "}
            <span className="text-zinc-500">Private repos need GitHub auth.</span>
          </p>

          <footer
            className="animate-fade-up mt-14 flex flex-wrap gap-x-4 gap-y-1 border-t border-[#27272a]/80 pt-8 text-[11px] text-zinc-600"
            style={{ animationDelay: "180ms" }}
          >
            <Link href="/privacy" className="transition-colors duration-150 hover:text-zinc-400">
              Privacy
            </Link>
            <Link href="/terms" className="transition-colors duration-150 hover:text-zinc-400">
              Terms
            </Link>
          </footer>
        </div>
      </main>

      {/* Single accent wash — indigo only (no secondary violet) */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden>
        <div className="absolute left-[5%] top-[15%] h-[min(420px,55vh)] w-[min(420px,70vw)] rounded-full bg-indigo-500/[0.06] blur-[100px]" />
        <div className="absolute bottom-[10%] right-[5%] h-[min(320px,45vh)] w-[min(320px,55vw)] rounded-full bg-indigo-600/[0.04] blur-[90px]" />
      </div>
    </div>
  );
}
