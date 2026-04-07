import {
  clearPipelineRuns,
  getObservabilitySnapshot,
} from "@/lib/observability";
import type { NextRequest } from "next/server";

export const runtime = "nodejs";

function isDevObservabilityEnabled() {
  return (
    process.env.NODE_ENV === "development" ||
    process.env.ENABLE_OBSERVABILITY_API === "true"
  );
}

export async function GET() {
  if (!isDevObservabilityEnabled()) {
    return new Response("Not found", { status: 404 });
  }
  return Response.json(getObservabilitySnapshot());
}

export async function POST(req: NextRequest) {
  if (!isDevObservabilityEnabled()) {
    return new Response("Not found", { status: 404 });
  }
  const url = new URL(req.url);
  if (url.searchParams.get("reset") === "1") {
    clearPipelineRuns();
    return Response.json({ ok: true, cleared: true });
  }
  return Response.json({ ok: false, hint: "Use ?reset=1 to clear history" });
}
