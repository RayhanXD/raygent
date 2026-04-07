import { jsonrepair } from "jsonrepair";
import type { ChatMessage } from "@/lib/types";

const NIM_BASE_URL = "https://integrate.api.nvidia.com/v1";

export const NIM_MODELS = [
  { id: "meta/llama-3.3-70b-instruct", label: "Llama 3.3 70B Instruct" },
  {
    id: "nvidia/llama-3.1-nemotron-70b-instruct",
    label: "Llama 3.1 Nemotron 70B Instruct",
  },
  { id: "meta/llama-3.1-8b-instruct", label: "Llama 3.1 8B Instruct" },
] as const;

export type NimChatOptions = {
  model?: string;
  temperature?: number;
  maxTokens?: number;
  stream?: boolean;
};

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function requestTimeoutMs(): number {
  const raw = process.env.NIM_REQUEST_TIMEOUT_MS;
  if (raw === undefined || raw === "") return 180_000;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 180_000;
}

function defaultModel(): string {
  return process.env.NIM_MODEL ?? "meta/llama-3.1-8b-instruct";
}

function defaultMaxTokens(): number {
  const raw = process.env.NIM_MAX_TOKENS;
  if (raw === undefined || raw === "") return 8192;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 8192;
}

function safeSnippet(text: string, max = 600) {
  const t = text ?? "";
  return t.length > max ? `${t.slice(0, max)}…` : t;
}

export async function nimChat(
  messages: ChatMessage[],
  options: NimChatOptions = {}
): Promise<string | Response> {
  const apiKey = requireEnv("NIM_API_KEY");
  const model = options.model ?? defaultModel();
  const temperature = options.temperature ?? 0.2;
  const max_tokens = options.maxTokens ?? defaultMaxTokens();
  const stream = options.stream ?? false;
  const signal = AbortSignal.timeout(requestTimeoutMs());

  const res = await fetch(`${NIM_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      messages,
      temperature,
      max_tokens,
      stream,
    }),
    signal,
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `NIM chat completion failed (${res.status} ${res.statusText}): ${safeSnippet(
        body
      )}`
    );
  }

  if (stream) return res;

  const json = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const content = json.choices?.[0]?.message?.content;
  if (typeof content !== "string") {
    throw new Error("NIM returned an unexpected response shape (missing content).");
  }
  return content;
}

export async function* nimChatStream(
  messages: ChatMessage[],
  options: Omit<NimChatOptions, "stream"> = {}
): AsyncGenerator<string> {
  const res = (await nimChat(messages, { ...options, stream: true })) as Response;
  if (!res.body) throw new Error("NIM streaming response had no body.");

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    // Parse SSE "data:" lines; keep incomplete tail in buffer.
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const payload = trimmed.slice("data:".length).trim();
      if (!payload || payload === "[DONE]") continue;

      // NIM uses OpenAI-style deltas in JSON lines.
      try {
        const evt = JSON.parse(payload) as {
          choices?: { delta?: { content?: string } }[];
        };
        const chunk = evt.choices?.[0]?.delta?.content;
        if (typeof chunk === "string" && chunk.length) yield chunk;
      } catch {
        // Ignore malformed JSON lines; continue streaming.
      }
    }
  }
}

/** Prefer fenced ```json blocks; fast models often wrap output this way. */
function stripMarkdownFence(text: string): string {
  let t = text.trim();
  if (!t.startsWith("```")) return t;
  t = t.replace(/^```(?:json)?\s*\r?\n?/i, "");
  t = t.replace(/\r?\n?```\s*$/, "");
  return t.trim();
}

function extractBalancedObjectFrom(text: string, startIdx: number): string {
  if (text[startIdx] !== "{") {
    throw new Error("Expected '{' at extraction start.");
  }
  let depth = 0;
  let inString = false;
  for (let i = startIdx; i < text.length; i++) {
    const c = text[i]!;
    if (inString) {
      if (c === "\\") {
        i++;
        continue;
      }
      if (c === '"') inString = false;
      continue;
    }
    if (c === '"') {
      inString = true;
      continue;
    }
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return text.slice(startIdx, i + 1);
    }
  }
  throw new Error("No balanced JSON object found in model output.");
}

function extractBalancedArrayFrom(text: string, startIdx: number): string {
  if (text[startIdx] !== "[") {
    throw new Error("Expected '[' at extraction start.");
  }
  let depth = 0;
  let inString = false;
  for (let i = startIdx; i < text.length; i++) {
    const c = text[i]!;
    if (inString) {
      if (c === "\\") {
        i++;
        continue;
      }
      if (c === '"') inString = false;
      continue;
    }
    if (c === '"') {
      inString = true;
      continue;
    }
    if (c === "[") depth++;
    else if (c === "]") {
      depth--;
      if (depth === 0) return text.slice(startIdx, i + 1);
    }
  }
  throw new Error("No balanced JSON array found in model output.");
}

/**
 * Extract the first top-level `{ ... }` using brace depth (not a greedy regex).
 * @deprecated Prefer `parseModelJson` which handles fences and repair.
 */
export function extractJsonObject(text: string): string {
  const cleaned = stripMarkdownFence(text);
  const idx = cleaned.indexOf("{");
  if (idx === -1) {
    throw new Error("Model output did not contain a JSON object.");
  }
  return extractBalancedObjectFrom(cleaned, idx);
}

function unwrapSingleObjectArray(value: unknown): unknown {
  if (
    Array.isArray(value) &&
    value.length === 1 &&
    value[0] !== null &&
    typeof value[0] === "object" &&
    !Array.isArray(value[0])
  ) {
    return value[0];
  }
  return value;
}

function parseJsonWithRepair(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return JSON.parse(jsonrepair(raw));
  }
}

/**
 * Parse JSON from LLM text: strip fences, balanced object or array, then `jsonrepair` on failures / truncation.
 */
export function parseModelJson<T>(text: string): T {
  const cleaned = stripMarkdownFence(text);
  const iObj = cleaned.indexOf("{");
  const iArr = cleaned.indexOf("[");

  const tryBalanced = (): string | null => {
    try {
      if (iArr !== -1 && (iObj === -1 || iArr < iObj)) {
        return extractBalancedArrayFrom(cleaned, iArr);
      }
      if (iObj !== -1) {
        return extractBalancedObjectFrom(cleaned, iObj);
      }
    } catch {
      return null;
    }
    return null;
  };

  let raw = tryBalanced();

  if (!raw) {
    if (iObj !== -1) {
      raw = jsonrepair(cleaned.slice(iObj));
    } else if (iArr !== -1) {
      raw = jsonrepair(cleaned.slice(iArr));
    } else {
      raw = jsonrepair(cleaned);
    }
  }

  let parsed: unknown;
  try {
    parsed = parseJsonWithRepair(raw);
  } catch (e2) {
    const msg = e2 instanceof Error ? e2.message : String(e2);
    throw new Error(
      `Model JSON could not be parsed (${msg}). Snippet: ${safeSnippet(cleaned, 500)}`
    );
  }

  parsed = unwrapSingleObjectArray(parsed);
  return parsed as T;
}

