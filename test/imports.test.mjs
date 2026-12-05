// The server imports the HTTP handler and its Node adapter of the SDK, and zod
// for the tool schemas. A release that moves them must fail here, before an
// image is built.
import assert from "node:assert/strict";
import { test } from "node:test";

test("the SDK still has the server, the HTTP handler and its Node adapter", async () => {
  const { createMcpHandler, McpServer } = await import("@modelcontextprotocol/server");
  const { toNodeHandler } = await import("@modelcontextprotocol/node");
  assert.equal(typeof createMcpHandler, "function");
  assert.equal(typeof McpServer, "function");
  assert.equal(typeof toNodeHandler, "function");
});

test("a tool takes a zod object as its input schema", async () => {
  const { McpServer } = await import("@modelcontextprotocol/server");
  const { z } = await import("zod");
  const server = new McpServer({ name: "test", version: "0" });
  const tool = server.registerTool(
    "probe",
    { inputSchema: z.object({ scene: z.string() }), annotations: { readOnlyHint: true } },
    async () => ({ content: [] }),
  );
  assert.ok(tool);
});
