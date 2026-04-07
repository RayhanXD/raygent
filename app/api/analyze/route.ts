import { createAnalysisStream } from "@/lib/analysis-stream";
import { getToken } from "next-auth/jwt";
import type { NextRequest } from "next/server";

export const runtime = "nodejs";

function requireQueryParam(url: URL, name: string): string {
  const val = url.searchParams.get(name);
  if (!val) throw new Error(`Missing required query param: ${name}`);
  return val;
}

export async function GET(req: NextRequest) {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    return new Response("Server misconfigured: missing AUTH_SECRET", {
      status: 500,
    });
  }
  const jwt = await getToken({
    req,
    secret,
  });

  const accessToken = jwt?.githubAccessToken;
  if (!accessToken) {
    return new Response("Unauthorized", { status: 401 });
  }

  const url = new URL(req.url);
  const repoUrl = requireQueryParam(url, "repoUrl");

  const stream = createAnalysisStream(repoUrl, accessToken, { source: "auth" });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
