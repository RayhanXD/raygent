const GITHUB_API_BASE = "https://api.github.com";

export const SKIP_DIRS = [
  "node_modules",
  ".git",
  "__pycache__",
  ".venv",
  "venv",
  "env",
  "dist",
  "build",
  ".next",
  "coverage",
  "migrations",
] as const;

export const RELEVANT_EXTENSIONS = [
  ".py",
  ".ts",
  ".js",
  ".tsx",
  ".jsx",
  ".mjs",
] as const;

function hasRelevantExtension(path: string) {
  return RELEVANT_EXTENSIONS.some((ext) => path.endsWith(ext));
}

function shouldSkipPath(path: string) {
  const parts = path.split("/").filter(Boolean);
  return parts.some((p) => (SKIP_DIRS as readonly string[]).includes(p));
}

async function githubFetch(
  url: string,
  token: string | undefined,
  init?: RequestInit
): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return fetch(url, { ...init, headers });
}

export function parseGitHubUrl(url: string): {
  owner: string;
  repo: string;
  branch?: string;
} {
  const trimmed = url.trim();
  if (!trimmed) throw new Error("repoUrl is required.");

  // SSH form: git@github.com:owner/repo(.git)
  const sshMatch = trimmed.match(
    /^git@github\.com:([^/]+)\/([^/]+?)(?:\.git)?$/
  );
  if (sshMatch && sshMatch[1] && sshMatch[2]) {
    return { owner: sshMatch[1], repo: sshMatch[2] };
  }

  let u: URL;
  try {
    u = new URL(trimmed);
  } catch {
    throw new Error(
      `Invalid GitHub repository URL: "${url}". Expected e.g. https://github.com/owner/repo`
    );
  }

  if (u.hostname !== "github.com") {
    throw new Error(
      `Invalid GitHub repository URL: "${url}". Host must be github.com`
    );
  }

  const parts = u.pathname.split("/").filter(Boolean);
  if (parts.length < 2) {
    throw new Error(
      `Invalid GitHub repository URL: "${url}". Expected path /owner/repo`
    );
  }
  const owner = parts[0]!;
  const repo = parts[1]!.replace(/\.git$/, "");

  // Branch in URL: /owner/repo/tree/branch/...
  const treeIdx = parts.findIndex((p) => p === "tree");
  const branch =
    treeIdx !== -1 && parts.length > treeIdx + 1 ? parts[treeIdx + 1] : undefined;

  return { owner, repo, branch };
}

/** Pass an empty string for unauthenticated GitHub API (public repos; lower rate limits). */
export async function fetchFileTree(
  owner: string,
  repo: string,
  branch: string | undefined,
  token: string
): Promise<{ branch: string; paths: string[] }> {
  if (!branch) {
    const repoRes = await githubFetch(
      `${GITHUB_API_BASE}/repos/${owner}/${repo}`,
      token
    );
    if (!repoRes.ok) {
      const text = await repoRes.text().catch(() => "");
      throw new Error(
        `GitHub API error fetching repo metadata (${repoRes.status}): ${text}`
      );
    }
    const repoJson = (await repoRes.json()) as { default_branch?: string };
    if (!repoJson.default_branch) {
      throw new Error("Could not determine default branch from GitHub response.");
    }
    branch = repoJson.default_branch;
  }

  const treeRes = await githubFetch(
    `${GITHUB_API_BASE}/repos/${owner}/${repo}/git/trees/${encodeURIComponent(
      branch
    )}?recursive=1`,
    token
  );
  if (!treeRes.ok) {
    const text = await treeRes.text().catch(() => "");
    throw new Error(
      `GitHub API error fetching file tree (${treeRes.status}): ${text}`
    );
  }
  const treeJson = (await treeRes.json()) as {
    tree?: { path: string; type: "blob" | "tree" }[];
  };
  const blobPaths =
    treeJson.tree
      ?.filter((item) => item.type === "blob")
      .map((item) => item.path)
      .filter((p) => !shouldSkipPath(p)) ?? [];

  return { branch, paths: blobPaths };
}

/** Pass an empty string for unauthenticated GitHub API (public repos; lower rate limits). */
export async function fetchFileContents(
  owner: string,
  repo: string,
  branch: string,
  paths: string[],
  token: string
): Promise<{ path: string; content: string }[]> {
  const filtered = paths
    .filter((p) => !shouldSkipPath(p))
    .filter((p) => hasRelevantExtension(p));

  const results: { path: string; content: string }[] = [];
  const batchSize = 10;

  for (let i = 0; i < filtered.length; i += batchSize) {
    const batch = filtered.slice(i, i + batchSize);
    const batchResults = await Promise.all(
      batch.map(async (path) => {
        const res = await githubFetch(
          `${GITHUB_API_BASE}/repos/${owner}/${repo}/contents/${encodeURIComponent(
            path
          )}?ref=${encodeURIComponent(branch)}`,
          token
        );
        if (!res.ok) {
          // Caller decides whether to ignore; this util returns only successes.
          return null;
        }
        const json = (await res.json()) as {
          type?: string;
          encoding?: string;
          content?: string;
          size?: number;
        };
        if (json.type !== "file") return null;
        if (typeof json.size === "number" && json.size > 150_000) return null;
        if (json.encoding !== "base64" || typeof json.content !== "string")
          return null;

        // GitHub base64 includes newlines.
        const b64 = json.content.replace(/\n/g, "");
        const decoded = Buffer.from(b64, "base64").toString("utf8");
        if (decoded.length > 150_000) return null;
        return { path, content: decoded };
      })
    );
    for (const item of batchResults) {
      if (item) results.push(item);
    }
  }

  return results;
}

