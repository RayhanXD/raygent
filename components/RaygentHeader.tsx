"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { signIn, signOut, useSession } from "next-auth/react";
import { RAYGENT_LAST_REPO_KEY } from "@/lib/raygent-storage";

export type RaygentHeaderVariant = "home" | "analyze" | "tools";

const TOOLS_NAV = [
  { href: "/test", label: "Test lab" },
  { href: "/observability", label: "Observability" },
] as const;

type Props = {
  variant: RaygentHeaderVariant;
  repoUrl?: string;
  repoLabel?: string;
  busy?: boolean;
  currentStepLabel?: string | null;
  onReAnalyze?: () => void;
  reAnalyzeDisabled?: boolean;
  onNewRepo?: () => void;
  /** OAuth return path; defaults from repoUrl on analyze, or `/` on home. */
  signInCallbackUrl?: string;
};

export function RaygentHeader({
  variant,
  repoUrl = "",
  repoLabel = "—",
  busy = false,
  currentStepLabel = null,
  onReAnalyze,
  reAnalyzeDisabled = false,
  onNewRepo,
  signInCallbackUrl,
}: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const { data: session, status } = useSession();
  const [lastRepo, setLastRepo] = useState<string | null>(null);

  useEffect(() => {
    queueMicrotask(() => {
      try {
        setLastRepo(sessionStorage.getItem(RAYGENT_LAST_REPO_KEY));
      } catch {
        /* ignore */
      }
    });
  }, []);

  const handleHomeReAnalyze = () => {
    if (!lastRepo?.trim()) return;
    router.push(`/analyze?repoUrl=${encodeURIComponent(lastRepo.trim())}`);
  };

  const handleSignIn = () => {
    const fallback =
      variant === "analyze" && repoUrl.trim()
        ? `/analyze?repoUrl=${encodeURIComponent(repoUrl.trim())}`
        : pathname && pathname !== "/"
          ? pathname
          : "/";
    void signIn("github", { callbackUrl: signInCallbackUrl ?? fallback });
  };

  const reAnalyzeHandler =
    variant === "home" || variant === "tools" ? handleHomeReAnalyze : onReAnalyze;
  const reAnalyzeDisabledFinal =
    variant === "home" || variant === "tools"
      ? !lastRepo?.trim()
      : (reAnalyzeDisabled ?? false);

  const easeFluid = "cubic-bezier(0.32, 0.72, 0, 1)";

  /* Floating glass island — home only; avoids edge-to-edge chrome (high-end shell) */
  if (variant === "home") {
    return (
      <header className="pointer-events-none fixed top-6 right-0 left-0 z-50 flex justify-center px-4">
        <div
          className="pointer-events-auto flex w-full max-w-[min(100%,720px)] items-center justify-between gap-3 rounded-full border border-white/[0.07] py-2 pr-2 pl-5 shadow-[0_8px_40px_-18px_rgba(0,0,0,0.75),inset_0_-1px_0_0_rgba(217,119,6,0.06)] backdrop-blur-xl"
          style={{
            background: "linear-gradient(180deg, rgba(14,14,16,0.88) 0%, rgba(8,8,10,0.92) 100%)",
          }}
        >
          <Link
            href="/"
            className="shrink-0 text-[1.05rem] font-semibold tracking-tight text-zinc-50 transition-opacity duration-500 hover:opacity-90"
            style={{ transitionTimingFunction: easeFluid }}
          >
            Raygent
            <span className="ml-0.5 inline-block h-1 w-1 translate-y-[-2px] rounded-full bg-amber-500 align-middle" />
          </Link>
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            {status === "loading" && (
              <span className="hidden text-[11px] text-zinc-500 sm:inline">Session…</span>
            )}
            {status === "authenticated" && (
              <>
                <span
                  className="hidden max-w-[100px] truncate text-[11px] text-zinc-500 lg:inline"
                  title={session?.user?.email ?? session?.user?.name ?? ""}
                >
                  {session?.user?.name ?? session?.user?.email ?? ""}
                </span>
                <button
                  type="button"
                  onClick={() => void signOut({ callbackUrl: "/" })}
                  className="rounded-full px-3 py-2 text-[11px] font-medium text-zinc-400 ring-1 ring-white/[0.08] transition-[color,background-color,transform] duration-500 hover:bg-white/[0.06] hover:text-zinc-200 active:scale-[0.97]"
                  style={{ transitionTimingFunction: easeFluid }}
                >
                  Sign out
                </button>
              </>
            )}
            {status === "unauthenticated" && (
              <button
                type="button"
                onClick={handleSignIn}
                className="rounded-full bg-amber-600 px-4 py-2 text-[11px] font-semibold text-white ring-1 ring-amber-500/20 transition-[background-color,transform] duration-300 hover:bg-amber-500 active:scale-[0.97]"
                style={{ transitionTimingFunction: easeFluid }}
              >
                Sign in with GitHub
              </button>
            )}
            <button
              type="button"
              onClick={() => reAnalyzeHandler?.()}
              disabled={reAnalyzeDisabledFinal || busy}
              className="hidden items-center rounded-full bg-zinc-100 px-4 py-2 text-[12px] font-medium text-[#050505] transition-[background-color,transform] duration-500 hover:bg-white active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 sm:flex"
              style={{ transitionTimingFunction: easeFluid }}
            >
              Re-analyze
            </button>
          </div>
        </div>
      </header>
    );
  }

  return (
    <header className="fixed top-0 right-0 left-0 z-50 flex h-[52px] items-center justify-between border-b border-[#27272a] bg-[#09090b]/80 px-6 backdrop-blur-xl">
      <div className="flex min-w-0 flex-1 items-center gap-6">
        <Link
          href="/"
          className="flex shrink-0 items-center text-xl font-semibold tracking-tighter text-zinc-50 after:ml-0.5 after:h-1 after:w-1 after:rounded-full after:bg-amber-500 after:content-['']"
        >
          Raygent
        </Link>
        {variant === "analyze" && (
          <div className="hidden min-w-0 items-center gap-1.5 rounded-full border border-[#27272a] bg-[#18181b] px-3 py-1 md:flex">
            <span className="truncate text-sm font-medium text-zinc-400">{repoLabel}</span>
            {repoUrl ? (
              <a href={repoUrl} target="_blank" rel="noopener noreferrer" className="shrink-0">
                <span className="material-symbols-outlined text-[16px] text-zinc-500">
                  open_in_new
                </span>
              </a>
            ) : null}
          </div>
        )}
        {variant === "tools" && (
          <nav
            className="flex min-w-0 max-w-[min(220px,42vw)] items-center gap-0.5 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] sm:max-w-none [&::-webkit-scrollbar]:hidden"
            aria-label="Developer tools"
          >
            {TOOLS_NAV.map((item) => {
              const active =
                pathname === item.href || pathname?.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-[color,background-color] duration-150 ${
                    active
                      ? "bg-[#27272a] text-zinc-100"
                      : "text-zinc-500 hover:bg-[#18181b] hover:text-zinc-300"
                  }`}
                  aria-current={active ? "page" : undefined}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-3 md:gap-4">
        {variant === "analyze" && busy && currentStepLabel ? (
          <span className="hidden text-xs text-zinc-400 sm:inline">{currentStepLabel}</span>
        ) : null}

        {variant === "tools" && (
          <Link
            href="/"
            className="hidden text-xs font-medium text-zinc-500 transition-colors duration-150 hover:text-zinc-300 md:inline"
          >
            Map a repo
          </Link>
        )}

        {status === "loading" && (
          <span className="text-xs text-zinc-500">Session…</span>
        )}
        {status === "authenticated" && (
          <>
            <span
              className="hidden max-w-[120px] truncate text-xs text-zinc-400 lg:inline"
              title={session?.user?.email ?? session?.user?.name ?? ""}
            >
              {session?.user?.name ?? session?.user?.email ?? ""}
            </span>
            <button
              type="button"
              onClick={() => void signOut({ callbackUrl: "/" })}
              className="rounded-full border border-[#27272a] bg-[#18181b] px-3 py-1.5 text-xs font-medium text-zinc-400 transition-[background-color,color,transform] duration-150 hover:bg-[#27272a] hover:text-zinc-200 active:scale-[0.97]"
            >
              Sign out
            </button>
          </>
        )}
        {status === "unauthenticated" && (
          <button
            type="button"
            onClick={handleSignIn}
            className="rounded-full border border-amber-500/30 bg-amber-950/30 px-3 py-1.5 text-xs font-medium text-amber-300 transition-[background-color,border-color,transform] duration-150 hover:border-amber-500/50 hover:bg-amber-900/40 active:scale-[0.97]"
          >
            Sign in with GitHub
          </button>
        )}

        <button
          type="button"
          onClick={() => reAnalyzeHandler?.()}
          disabled={reAnalyzeDisabledFinal || busy}
          className="hidden items-center rounded-full bg-[#fafafa] px-4 py-1.5 text-sm font-medium text-[#09090b] transition-[background-color,transform] duration-150 hover:bg-zinc-200 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 md:flex"
        >
          {busy && variant === "analyze" ? "Analyzing…" : "Re-analyze"}
        </button>

        {variant === "analyze" && onNewRepo ? (
          <button
            type="button"
            onClick={onNewRepo}
            className="flex items-center gap-2 rounded-full border border-[#27272a] bg-[#18181b] px-4 py-1.5 text-sm font-medium text-zinc-400 transition-[background-color,color,transform] duration-150 hover:bg-[#27272a] hover:text-zinc-200 active:scale-[0.97]"
          >
            New repo
          </button>
        ) : null}

      </div>
    </header>
  );
}
