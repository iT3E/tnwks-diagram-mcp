// The check of bin/image-test. It runs in a container of the image itself, in
// the network namespace of the server, and speaks the 2025-era protocol as the
// central gateway does: each call opens with initialize, with no session. It
// waits for /healthz, then checks:
// - tools/list has exactly render and kit, both readOnlyHint;
// - render of argv[2] answers a text with JSON {svg, kit_stamp, kit_commit},
//   svg starts with "<svg", kit_stamp is 64 hex and equals the stamp of kit/;
// - the image part is image/png, and its data starts with the PNG magic bytes;
// - render with kit_stamp "0" x 64 is an error that names both stamps;
// - render of "not json" is an error, and the server still answers after it.
//
//   node render-check.mjs <file.excalidraw> [url]
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [file, url = "http://127.0.0.1:8080/mcp"] = process.argv.slice(2);
const base = url.replace(/\/mcp$/, "");
const PROTOCOL = "2025-06-18";
const STAMP = (await readFile("/app/kit/stamp", "utf8")).trim();
const COMMIT = (await readFile("/app/kit/COMMIT", "utf8")).trim();

let id = 0;
async function post(message) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": PROTOCOL,
    },
    body: JSON.stringify(message),
    signal: AbortSignal.timeout(200_000),
  });
  const text = await response.text();
  assert.ok(response.ok, `HTTP ${response.status}: ${text.slice(0, 300)}`);
  if (!text.trim()) return null;
  if ((response.headers.get("content-type") ?? "").includes("text/event-stream")) {
    for (const line of text.split("\n")) {
      if (!line.startsWith("data:")) continue;
      const data = JSON.parse(line.slice(5));
      if (data.id === message.id) return data;
    }
    return null;
  }
  return JSON.parse(text);
}

async function request(method, params = {}) {
  await post({
    jsonrpc: "2.0",
    id: ++id,
    method: "initialize",
    params: { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: "image-test", version: "0" } },
  });
  await post({ jsonrpc: "2.0", method: "notifications/initialized" });
  const answer = await post({ jsonrpc: "2.0", id: ++id, method, params });
  assert.ok(answer && !answer.error, `${method}: ${JSON.stringify(answer?.error ?? answer)}`);
  return answer.result;
}

const call = (name, args) => request("tools/call", { name, arguments: args });
const texts = (result) => result.content.filter((c) => c.type === "text").map((c) => c.text);

for (let i = 0; ; i += 1) {
  try {
    if ((await fetch(`${base}/healthz`, { signal: AbortSignal.timeout(2000) })).ok) break;
  } catch {}
  assert.ok(i < 60, "/healthz did not answer in 30 s");
  await new Promise((resolve) => setTimeout(resolve, 500));
}

const { tools } = await request("tools/list");
assert.deepEqual(tools.map((t) => t.name).sort(), ["kit", "render"]);
for (const tool of tools) assert.equal(tool.annotations?.readOnlyHint, true, `${tool.name} is not readOnlyHint`);

const kit = JSON.parse(texts(await call("kit", {}))[0]);
assert.deepEqual(kit, { kit_stamp: STAMP, kit_commit: COMMIT });

const scene = await readFile(file, "utf8");
const start = performance.now();
const rendered = await call("render", { scene, kit_stamp: STAMP });
const ms = Math.round(performance.now() - start);
assert.ok(!rendered.isError, `render: ${texts(rendered).join(" ")}`);
const meta = JSON.parse(texts(rendered)[0]);
assert.ok(meta.svg.startsWith("<svg"), `the SVG starts with ${meta.svg.slice(0, 20)}`);
assert.match(meta.kit_stamp, /^[0-9a-f]{64}$/);
assert.equal(meta.kit_stamp, STAMP);
assert.equal(meta.kit_commit, COMMIT);
const image = rendered.content.find((c) => c.type === "image");
assert.equal(image?.mimeType, "image/png");
const png = Buffer.from(image.data, "base64");
assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const other = "0".repeat(64);
const refused = await call("render", { scene, kit_stamp: other });
assert.equal(refused.isError, true, "a render with another kit was not refused");
const refusal = texts(refused).join(" ");
assert.ok(refusal.includes(other) && refusal.includes(STAMP), `the refusal does not name both stamps: ${refusal}`);

const bad = await call("render", { scene: "not json" });
assert.equal(bad.isError, true, "a scene that is not JSON was not refused");
assert.ok(!(await call("kit", {})).isError, "the server does not answer after a refused scene");

console.log(
  JSON.stringify({ ok: true, tools: tools.length, svgBytes: meta.svg.length, pngBytes: png.length, renderMs: ms }),
);
