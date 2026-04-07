import type { ChatRequest, ChatMessage } from "@/lib/types";
import { nimChatStream } from "@/lib/nim";
import { getToken } from "next-auth/jwt";
import type { NextRequest } from "next/server";

export const runtime = "nodejs";

function sseEncodeChunk(chunk: string) {
  // JSON-encode so newline tokens (\n) survive SSE line-splitting on the client.
  return `data: ${JSON.stringify(chunk)}\n\n`;
}

export async function POST(req: NextRequest) {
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
  if (!jwt) return new Response("Unauthorized", { status: 401 });

  const body = (await req.json()) as ChatRequest;

  const systemPromptBase =
    "You are an expert on **agentic systems** (multi-agent workflows). The graph below is **only** the agentic layer—agents, tools, orchestration, and control flow—not the whole product or codebase. Graph: " +
    `${JSON.stringify(body.graph)}.` +
    " Answer about **agent roles, tool use, orchestration, routing, and how components in this graph interact**. Use node names from the graph. If the user focuses on a node, center the answer on that agentic component." +
    "\n\nFormatting rules — follow exactly:\n- Use bullet lists (`-`) for any list of items, agents, tools, or properties. Never describe a list as inline prose.\n- Use `backticks` for node names, file paths, function names, and technical identifiers.\n- Use **bold** only for key terms or genuinely critical points — not for section headers.\n- Use `##` headings only when a response has 3+ distinct sections.\n- Use `>` blockquotes for important architectural callouts.\n- Lead with the answer in the first sentence. No preamble. No filler. No closing summary.\n- Example of correct list format:\n  - **Orchestrator** — manages routing and state\n  - **Agent A** — executes task X using `tool_name`\n- Never write `**Label**: description` inline — use a bullet list instead.";

  let systemPrompt = systemPromptBase;
  if (body.selectedNodeId) {
    const node = body.graph.nodes.find((n) => n.id === body.selectedNodeId);
    if (node) {
      systemPrompt +=
        ` The user is currently focused on the node: ${node.label} — ${node.description}.`;
    }
  }

  const messages: ChatMessage[] = [
    { role: "assistant", content: systemPrompt },
    ...body.history,
    { role: "user", content: body.message },
  ];

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const encoder = new TextEncoder();
      try {
        for await (const chunk of nimChatStream(messages)) {
          controller.enqueue(encoder.encode(sseEncodeChunk(chunk)));
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unknown error";
        controller.enqueue(encoder.encode(`data: ${msg}\n\n`));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}

