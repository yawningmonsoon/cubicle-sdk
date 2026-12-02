// The vendored manifests equal their pins, the generated types are what the manifest makes, and server.json says the version the
// deck's MCP server serves (recorded in fixtures/mcp-initialize.json) at the URL the manifest names.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Ops } from "../core/ops.mjs";
import { fixture } from "./replay.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const json = (p) => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url), "utf8"));

test("every vendored copy equals its pin, and the generated types are current", () => {
  execFileSync(process.execPath, ["scripts/sync-manifest.mjs", "--check"], { cwd: root, stdio: "pipe" });
  execFileSync(process.execPath, ["scripts/gen-ops.mjs", "--check"], { cwd: root, stdio: "pipe" });
});

test("server.json names the deck's MCP URL and the version it serves", () => {
  const s = json("server.json");
  const m = new Ops().manifest;
  const served = fixture("mcp-initialize").response.body.result.serverInfo;
  assert.equal(s.version, served.version);
  assert.equal(s.remotes[0].url, `${m.hosts.deck}${m.mcp.path}`);
});

test("the two packages carry one version", () => {
  const js = json("js/package.json").version;
  const py = readFileSync(new URL("../../pyproject.toml", import.meta.url), "utf8").match(/^version = "([^"]+)"/m)[1];
  const init = readFileSync(new URL("../../cubicle_sdk/__init__.py", import.meta.url), "utf8").match(/__version__ = "([^"]+)"/)[1];
  assert.deepEqual([py, init], [js, js]);
});
