import assert from "node:assert/strict";
import { mapPool } from "../lib/async-pool";
import { truncateFileTreeForPrompt } from "../lib/llm-prompt";
import { extractJsonObject, parseModelJson } from "../lib/nim";

function testTruncate() {
  const paths = Array.from({ length: 1000 }, (_, i) => `src/f${i}.ts`);
  const t = truncateFileTreeForPrompt(paths, 900);
  assert.equal(t.paths.length, 900);
  assert.equal(t.omittedCount, 100);
  const t2 = truncateFileTreeForPrompt(["a.ts", "b.ts"]);
  assert.equal(t2.omittedCount, 0);
}

async function testMapPool() {
  const doubled = await mapPool([1, 2, 3, 4, 5], 2, async (x) => {
    await new Promise((r) => setTimeout(r, 5));
    return x * 2;
  });
  assert.deepEqual(doubled, [2, 4, 6, 8, 10]);
}

function testJsonExtract() {
  const inner = `prefix text {"label": "brace } here", "nested": {"x": 1}} trailing } noise`;
  const json = extractJsonObject(inner);
  assert.deepEqual(JSON.parse(json), {
    label: "brace } here",
    nested: { x: 1 },
  });

  const repaired = parseModelJson<{ a: number[] }>(
    `ok {"a": [1, 2, 3,],}`
  );
  assert.deepEqual(repaired.a, [1, 2, 3]);

  const fenced = parseModelJson<{ x: number }>(
    "```json\n{\"x\": 2}\n```"
  );
  assert.equal(fenced.x, 2);

  const asArray = parseModelJson<{ k: string }>(
    '[{"k": "wrapped"}]'
  );
  assert.equal(asArray.k, "wrapped");
}

async function main() {
  testTruncate();
  testJsonExtract();
  await testMapPool();
  console.log("test-unit: ok");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
