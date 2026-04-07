import { createAnalysisStream } from "@/lib/analysis-stream";
import type { NextRequest } from "next/server";

export const runtime = "nodejs";

function requireQueryParam(url: URL, name: string): string {
  const val = url.searchParams.get(name);
  if (!val) throw new Error(`Missing required query param: ${name}`);
  return val;
}

/**
 * Public-repo test endpoint: no GitHub OAuth session.
 * Uses `GITHUB_TOKEN` when set (higher rate limits); otherwise anonymous GitHub API (public repos only).
 * Enable with ENABLE_PUBLIC_ANALYZE=true.
 */
export async function GET(req: NextRequest) {
  if (process.env.ENABLE_PUBLIC_ANALYZE !== "true") {
    return new Response("Not found", { status: 404 });
  }

  const url = new URL(req.url);
  const repoUrl = requireQueryParam(url, "repoUrl");
  const token = process.env.GITHUB_TOKEN ?? "";

  const stream = createAnalysisStream(repoUrl, token, { source: "public" });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
