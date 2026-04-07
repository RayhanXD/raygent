/** Keep prompts small so NIM requests return in reasonable time. */
const DEFAULT_MAX_FILE_TREE_PATHS = 900;

export type TruncatedFileTree = {
  paths: string[];
  omittedCount: number;
};

export function truncateFileTreeForPrompt(
  fileTree: string[],
  maxPaths = Number(process.env.MAX_FILE_TREE_PATHS ?? DEFAULT_MAX_FILE_TREE_PATHS)
): TruncatedFileTree {
  if (fileTree.length <= maxPaths) {
    return { paths: fileTree, omittedCount: 0 };
  }
  const sorted = [...fileTree].sort();
  return {
    paths: sorted.slice(0, maxPaths),
    omittedCount: fileTree.length - maxPaths,
  };
}

export function fileTreePromptSuffix(omittedCount: number): string {
  if (omittedCount <= 0) return "";
  return `\n\nNote: ${omittedCount} additional paths were omitted from this list for size; prefer paths under common source roots (src/, lib/, etc.) when suggesting files.`;
}
