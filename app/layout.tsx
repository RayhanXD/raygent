import type { Metadata } from "next";
import { Geist, Geist_Mono, Newsreader } from "next/font/google";
import { Providers } from "@/components/Providers";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  weight: ["400", "600"],
});

export const metadata: Metadata = {
  title: {
    default: "Raygent",
    template: "%s · Raygent",
  },
  description:
    "Paste a public GitHub URL and map multi-agent orchestration, tools, and control flow in seconds.",
  openGraph: {
    title: "Raygent",
    description:
      "Understand agent architectures from a repo URL—graph view, focused chat, no boilerplate.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Raygent",
    description:
      "Map LangGraph-style and other agentic systems directly from GitHub.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${newsreader.variable} h-full scroll-smooth antialiased`}
    >
      <head>
        {/* Material Symbols icon font — self-hosted via Google Fonts CDN */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&display=block"
        />
      </head>
      <body
        className={`${geistSans.className} flex min-h-dvh flex-col bg-[#09090b] text-zinc-100`}
      >
        <a
          href="#main-content"
          className="fixed left-4 top-4 z-[100] -translate-y-[120%] rounded-md border border-zinc-600/80 bg-zinc-100 px-4 py-2 text-sm font-medium text-zinc-900 opacity-0 shadow-sm transition-[transform,opacity] duration-200 ease-out focus-visible:translate-y-0 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090b]"
        >
          Skip to content
        </a>
        <div className="flex min-h-0 min-h-dvh flex-1 flex-col">
          <Providers>{children}</Providers>
        </div>
      </body>
    </html>
  );
}
