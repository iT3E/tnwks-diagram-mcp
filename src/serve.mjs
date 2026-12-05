// The diagram server of the agents: renders one Excalidraw scene with the
// exporter of the coe-diagram kit of tnwks-coe (kit/render.cjs, Excalidraw's
// own exportToSvg in headless Chromium), over Streamable HTTP on port 8080
// (README.md, "The contract"). It reads no file of a caller and opens no
// connection out: the scene comes in the request, the SVG and the PNG go back
// in the answer.
import { createServer as listen } from "node:http";
import { execFile } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { z } from "zod";

const run = promisify(execFile);
const KIT = "/app/kit";
// render.cjs writes blank.html beside itself, and the root file system is
// read-only: a kit folder in /tmp holds a copy of render.cjs and links to the
// packages and the bundle of the image.
const WORK = "/tmp/kit";
await mkdir(WORK, { recursive: true });
await copyFile(join(KIT, "render.cjs"), join(WORK, "render.cjs"));
for (const name of ["node_modules", "build"]) await symlink(join(KIT, name), join(WORK, name)).catch(() => {});
const STAMP = (await readFile(join(KIT, "stamp"), "utf8")).trim();
const COMMIT = (await readFile(join(KIT, "COMMIT"), "utf8")).trim();

// One render at a time: each start of Chromium takes some hundred MB.
let queue = Promise.resolve();
const serial = (job) => {
  const next = queue.then(job, job);
  queue = next.catch(() => {});
  return next;
};

const fail = (text) => ({ isError: true, content: [{ type: "text", text }] });

async function render({ scene, kit_stamp, scale = 1, crop, want = "both" }) {
  if (kit_stamp !== undefined && kit_stamp !== STAMP)
    return fail(
      `the kit of the caller (${kit_stamp}) is not the kit of this server (${STAMP}, tnwks-coe ${COMMIT}). Update tnwks-diagram-mcp/kit, or the kit of the caller.`,
    );
  let parsed;
  try {
    parsed = JSON.parse(scene);
  } catch {
    return fail("the scene is not JSON");
  }
  if (parsed.type !== "excalidraw" || !Array.isArray(parsed.elements))
    return fail("the scene is not an Excalidraw scene");
  const dir = await mkdtemp("/tmp/render-");
  try {
    const file = join(dir, "view.excalidraw");
    await writeFile(file, scene);
    const args = [join(WORK, "render.cjs"), join(dir, "previews"), `--scale=${scale}`];
    if (crop) args.push(`--crop=${crop.join(",")}`);
    if (want === "png") args.push("--no-svg");
    args.push(file);
    try {
      await run("node", args, { cwd: WORK, timeout: 170_000, maxBuffer: 1 << 20 });
    } catch (e) {
      return fail(
        `the render failed: ${String(e.stderr || e.message)
          .trim()
          .slice(-2000)}`,
      );
    }
    const content = [];
    const meta = { kit_stamp: STAMP, kit_commit: COMMIT };
    if (want !== "png") meta.svg = await readFile(join(dir, "view.svg"), "utf8");
    content.push({ type: "text", text: JSON.stringify(meta) });
    if (want !== "svg") {
      const [sub] = await readdir(join(dir, "previews"));
      const [png] = await readdir(join(dir, "previews", sub));
      content.push({
        type: "image",
        mimeType: "image/png",
        data: (await readFile(join(dir, "previews", sub, png))).toString("base64"),
      });
    }
    return { content };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function server() {
  const s = new McpServer({ name: "tnwks-diagram-mcp", version: process.env.VERSION || "dev" });
  s.registerTool(
    "render",
    {
      description:
        "Render one Excalidraw scene (the text of a .excalidraw file) with the exporter of the coe-diagram kit of tnwks-coe. " +
        "Returns a JSON text with the SVG and the kit stamp, and a PNG image to look at. Pass kit_stamp (draw.py's stamp) to refuse a render with another kit.",
      inputSchema: z.object({
        scene: z.string().max(1_900_000),
        kit_stamp: z
          .string()
          .regex(/^[0-9a-f]{64}$/)
          .optional(),
        scale: z.number().min(0.25).max(4).optional(),
        crop: z.array(z.number()).length(4).optional(),
        want: z.enum(["both", "svg", "png"]).optional(),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (args) => serial(() => render(args)),
  );
  s.registerTool(
    "kit",
    {
      description: "The stamp and the tnwks-coe commit of the kit of this server.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => ({ content: [{ type: "text", text: JSON.stringify({ kit_stamp: STAMP, kit_commit: COMMIT }) }] }),
  );
  return s;
}

// The largest request body: the request buffer of the central gateway, 2 MiB.
const limit = { maxRequestBodySize: 2 * 1024 * 1024 };
const mcp = toNodeHandler(
  createMcpHandler(() => server(), limit),
  limit,
);
const http = listen((req, res) => {
  const path = req.url.split("?")[0];
  // A browser sends Origin with each POST; the gateway and the probes send none.
  if (req.headers.origin !== undefined) return res.writeHead(403).end();
  if (path === "/healthz" && req.method === "GET") return res.writeHead(200).end("ok\n");
  if (path === "/mcp") return mcp(req, res).catch(() => res.destroy());
  res.writeHead(404).end();
}).listen(8080);
// Node as process 1 has no default action for SIGTERM: stop taking requests, end the open ones, exit.
process.once("SIGTERM", () => http.close(() => process.exit(0)));
