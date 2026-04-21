"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { HexagonBackground } from "@/components/HexagonBackground";
import { MultiAgentHeroGraphic } from "@/components/MultiAgentHeroGraphic";
import { ThinArrowIcon } from "@/components/icons/ThinArrowIcon";
import { RaygentHeader } from "@/components/RaygentHeader";

const easeFluid = "cubic-bezier(0.32, 0.72, 0, 1)";

export default function Home() {
  const router = useRouter();
  const [repoUrl, setRepoUrl] = useState("");

  function handleAnalyze() {
    const url = repoUrl.trim();
    if (!url) return;
    router.push(`/analyze?repoUrl=${encodeURIComponent(url)}`);
  }

  return (
    <div className="relative min-h-[100dvh] bg-[#09090b] text-zinc-100 selection:bg-amber-500/22">
      <HexagonBackground
        aria-hidden
        className="fixed inset-0 z-0 min-h-[100dvh] w-full !bg-[#09090b]"
        hexagonSize={75}
        hexagonMargin={3}
      />
      {/* Single low-contrast wash — no stacked colored glows */}
      <div className="pointer-events-none fixed inset-0 z-[1] overflow-hidden" aria-hidden>
        <div className="absolute left-1/2 top-[28%] h-[min(420px,52vh)] w-[min(560px,88vw)] -translate-x-1/2 rounded-full bg-amber-500/[0.05] blur-[100px]" />
      </div>
      <div className="grain-overlay z-[2]" aria-hidden />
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
        className="pointer-events-none relative z-10 flex min-h-[100dvh] flex-col justify-center px-4 py-16 sm:px-8 sm:py-20 lg:px-10 lg:py-24 xl:px-14 xl:py-28 2xl:px-16 2xl:py-32"
      >
        <div className="pointer-events-auto mx-auto grid w-full max-w-[min(100%,1440px)] grid-cols-1 items-center gap-14 lg:grid-cols-2 lg:items-center lg:gap-x-10 lg:gap-y-12 xl:gap-x-14 2xl:gap-x-20">
          <div className="min-w-0 max-w-[min(100%,40rem)] lg:max-w-none">

          {/* Editorial split — left column */}
          <div
            className="animate-fade-up mb-12 flex flex-col items-start lg:mb-16"
            style={{ animationDelay: "0ms" }}
          >
            <span
              className="mb-8 inline-flex rounded-md border border-amber-500/[0.12] bg-amber-500/[0.04] px-3 py-1.5 text-[11px] font-medium tracking-wide text-zinc-400 transition-[color,border-color] duration-500 sm:mb-10"
              style={{ transitionTimingFunction: easeFluid }}
            >
              Multi-agent maps
            </span>

            <h1
              className="font-display text-balance text-left text-[2.8rem] font-normal leading-[1.05] tracking-[-0.035em] text-zinc-50 sm:text-[3rem] lg:text-[3.5rem] xl:text-[3.8rem]"
            >
              See the agent system
              <br />
              <span className="text-zinc-500">inside any GitHub repo.</span>
            </h1>
            <p className="mt-6 max-w-[min(100%,38ch)] text-left text-[15px] font-medium leading-relaxed text-zinc-500 lg:mt-8 lg:text-[16px]">
              Paste a public GitHub URL. Raygent maps orchestration, tools, and control flow in one pass.
            </p>
          </div>

          {/* Double-bezel capture + island CTA */}
          <div
            className="animate-fade-up w-full"
            style={{ animationDelay: "90ms" }}
          >
            <div className="group/capture rounded-2xl border border-white/[0.08] bg-zinc-950/80 p-px shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)] transition-[border-color,box-shadow] duration-500 hover:border-amber-500/[0.18] hover:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04),0_0_24px_-8px_rgba(217,119,6,0.12)]" style={{ transitionTimingFunction: easeFluid }}>
              <div className="relative rounded-[calc(1rem-1px)] bg-[#0c0c0e]">
                <input
                  className="w-full min-h-[3.25rem] rounded-[calc(1rem-1px)] border-0 bg-transparent px-5 py-3.5 pr-[3.75rem] text-base text-zinc-100 outline-none transition-[color] duration-300 placeholder:text-zinc-600 focus-visible:ring-2 focus-visible:ring-amber-500/35 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0c0c0e]"
                  style={{ transitionTimingFunction: easeFluid }}
                  placeholder="https://github.com/owner/repo"
                  type="url"
                  value={repoUrl}
                  onChange={(e) => setRepoUrl(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleAnalyze()}
                  autoComplete="url"
                  spellCheck={false}
                  autoFocus
                  aria-label="GitHub repository URL"
                />
                <button
                  type="button"
                  onClick={handleAnalyze}
                  disabled={!repoUrl.trim()}
                  aria-label="Analyze repository"
                  className="group/btn absolute top-1/2 right-2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg bg-white/[0.1] text-white ring-1 ring-white/[0.1] outline-none transition-[background-color,transform] duration-300 hover:bg-white/[0.16] focus-visible:ring-2 focus-visible:ring-amber-400/55 active:scale-[0.94] disabled:pointer-events-none disabled:opacity-35"
                  style={{ transitionTimingFunction: easeFluid }}
                >
                  <ThinArrowIcon className="h-[18px] w-[18px] transition-transform duration-300 group-hover/btn:translate-x-0.5" style={{ transitionTimingFunction: easeFluid }} />
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={handleAnalyze}
              disabled={!repoUrl.trim()}
              className="group mt-6 flex w-full items-center justify-between gap-4 rounded-lg bg-amber-600 py-3 pr-2.5 pl-7 text-[15px] font-semibold text-white ring-1 ring-amber-500/25 outline-none transition-[background-color,transform] duration-300 hover:bg-amber-500 focus-visible:ring-2 focus-visible:ring-amber-400/65 focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090b] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
              style={{ transitionTimingFunction: easeFluid }}
            >
              <span>Analyze repo</span>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-white/[0.16] ring-1 ring-white/15 transition-[transform,background-color] duration-300 group-hover:translate-x-0.5 group-hover:bg-white/22">
                <ThinArrowIcon className="h-[18px] w-[18px]" />
              </span>
            </button>
          </div>

          {/* Hint */}
          <p
            className="animate-fade-up mt-6 text-xs text-zinc-600 sm:mt-7 sm:text-[13px]"
            style={{ animationDelay: "140ms" }}
          >
            Public repos · no sign-in required.{" "}
            <span className="text-zinc-500">Private repos need GitHub auth.</span>
          </p>

          <footer
            className="animate-fade-up mt-20 flex items-center justify-between border-t border-amber-500/[0.06] pt-8 text-xs text-zinc-600 sm:mt-24 sm:text-[13px]"
            style={{ animationDelay: "200ms" }}
          >
            <div className="flex gap-x-5 gap-y-1">
              <Link
                href="/privacy"
                className="rounded-sm outline-none transition-colors duration-300 hover:text-zinc-400 focus-visible:ring-2 focus-visible:ring-amber-500/45 focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090b]"
                style={{ transitionTimingFunction: easeFluid }}
              >
                Privacy
              </Link>
              <Link
                href="/terms"
                className="rounded-sm outline-none transition-colors duration-300 hover:text-zinc-400 focus-visible:ring-2 focus-visible:ring-amber-500/45 focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090b]"
                style={{ transitionTimingFunction: easeFluid }}
              >
                Terms
              </Link>
            </div>
            <span className="hidden text-zinc-700 sm:inline">&copy; {new Date().getFullYear()} Raygent</span>
          </footer>
          </div>

          <div className="hidden min-h-[min(360px,50vh)] min-w-0 lg:flex lg:items-center lg:justify-end xl:min-h-[min(400px,55vh)]">
            <div className="relative rounded-2xl border border-amber-500/[0.08] bg-zinc-950/60 p-1 shadow-[0_0_60px_-20px_rgba(217,119,6,0.08)] sm:p-1.5">
              <div className="rounded-[calc(1rem-2px)] bg-[#0a0a0c]/95 p-5 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)] sm:p-6 xl:p-8">
                <MultiAgentHeroGraphic />
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
