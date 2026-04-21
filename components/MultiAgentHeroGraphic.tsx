"use client";

/**
 * Abstract multi-agent topology for the landing hero — orchestrator, agents,
 * tools, and memory with subtle motion (respects prefers-reduced-motion via CSS).
 */
export function MultiAgentHeroGraphic() {
  return (
    <figure
      className="animate-fade-up relative w-full max-w-[min(100%,560px)] select-none [--delay:180ms] xl:max-w-[min(100%,640px)]"
      style={{ animationDelay: "var(--delay)" }}
    >
      <div className="pointer-events-none absolute -inset-10 rounded-full bg-zinc-500/[0.04] blur-[48px] xl:-inset-14 xl:blur-[56px]" aria-hidden />
      <svg
        viewBox="0 0 400 340"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="relative z-10 h-auto w-full drop-shadow-[0_0_1px_rgba(0,0,0,0.6)]"
        aria-hidden
      >
        <defs>
          <linearGradient id="agent-edge" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#52525b" stopOpacity="0.55" />
            <stop offset="50%" stopColor="#d97706" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#52525b" stopOpacity="0.55" />
          </linearGradient>
          <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="1.2" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Edges — drawn under nodes */}
        <g stroke="url(#agent-edge)" strokeWidth="1.6" fill="none" strokeLinecap="round">
          <path d="M200 58 C200 88 200 88 100 118" className="motion-reduce:opacity-80" />
          <path d="M200 58 C200 88 200 88 200 118" className="motion-reduce:opacity-80" />
          <path d="M200 58 C200 88 200 88 300 118" className="motion-reduce:opacity-80" />
          <path d="M100 154 C100 188 110 210 128 228" strokeDasharray="4 3" />
          <path d="M200 154 C200 210 200 210 200 228" strokeDasharray="4 3" />
          <path d="M300 154 C300 188 290 210 272 228" strokeDasharray="4 3" />
        </g>

        {/* Animated edge (flow hint — center spine) */}
        <path
          d="M200 58 C200 88 200 88 200 118"
          stroke="#d97706"
          strokeWidth="1.85"
          strokeOpacity="0.5"
          fill="none"
          strokeLinecap="round"
          className="motion-reduce:hidden"
        >
          <animate
            attributeName="stroke-opacity"
            values="0.15;0.55;0.15"
            dur="3.2s"
            repeatCount="indefinite"
          />
        </path>

        {/* Orchestrator */}
        <rect
          x="140"
          y="24"
          width="120"
          height="36"
          rx="8"
          fill="#18181b"
          stroke="#d97706"
          strokeOpacity="0.6"
          strokeWidth="1.65"
          filter="url(#glow)"
        />
        <text
          x="200"
          y="46"
          textAnchor="middle"
          fill="#d4d4d8"
          fontSize="11"
          fontFamily="ui-sans-serif, system-ui, sans-serif"
          letterSpacing="0.08em"
        >
          ORCHESTRATOR
        </text>

        {/* Agents */}
        <g>
          <rect x="56" y="118" width="88" height="36" rx="7" fill="#18181b" stroke="#52525b" strokeWidth="1.35" />
          <text
            x="100"
            y="139"
            textAnchor="middle"
            fill="#d4d4d8"
            fontSize="10"
            fontFamily="ui-sans-serif, system-ui, sans-serif"
          >
            Agent
          </text>
          <rect x="156" y="118" width="88" height="36" rx="7" fill="#18181b" stroke="#d97706" strokeOpacity="0.45" strokeWidth="1.35" />
          <text
            x="200"
            y="139"
            textAnchor="middle"
            fill="#fde68a"
            fontSize="10"
            fontFamily="ui-sans-serif, system-ui, sans-serif"
          >
            Agent
          </text>
          <rect x="256" y="118" width="88" height="36" rx="7" fill="#18181b" stroke="#52525b" strokeWidth="1.35" />
          <text
            x="300"
            y="139"
            textAnchor="middle"
            fill="#d4d4d8"
            fontSize="10"
            fontFamily="ui-sans-serif, system-ui, sans-serif"
          >
            Agent
          </text>
        </g>

        {/* Tools + memory */}
        <rect
          x="72"
          y="228"
          width="112"
          height="34"
          rx="7"
          fill="#141416"
          stroke="#52525b"
          strokeWidth="1.25"
          strokeDasharray="3 2"
        />
        <text
          x="128"
          y="248"
          textAnchor="middle"
          fill="#a1a1aa"
          fontSize="10"
          fontFamily="ui-mono, ui-monospace, monospace"
          letterSpacing="0.08em"
        >
          TOOLS
        </text>
        <rect
          x="216"
          y="228"
          width="112"
          height="34"
          rx="7"
          fill="#141416"
          stroke="#d97706"
          strokeOpacity="0.25"
          strokeWidth="1.25"
        />
        <text
          x="272"
          y="248"
          textAnchor="middle"
          fill="#a1a1aa"
          fontSize="10"
          fontFamily="ui-mono, ui-monospace, monospace"
          letterSpacing="0.08em"
        >
          MEMORY
        </text>

        {/* Entry / exit dots */}
        <circle cx="200" cy="14" r="3" fill="#d97706" fillOpacity="0.5" />
        <circle cx="200" cy="14" r="1.5" fill="#fff" fillOpacity="0.5" />
        <circle cx="128" cy="286" r="2.5" fill="#52525b" />
        <circle cx="272" cy="286" r="2.5" fill="#52525b" />
      </svg>
      <figcaption className="sr-only">
        Diagram of a directed graph: one orchestrator node connects to three agent nodes, which connect to tools and
        memory below.
      </figcaption>
    </figure>
  );
}
