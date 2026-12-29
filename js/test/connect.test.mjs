// connect and next: both packages give the same setup, no setup holds a key, and the path shows the server's own next call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CLIENTS, VERSION, connect, renderPath } from "../index.mjs";

const repo = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("the two packages carry one setup file and one version", () => {
  assert.equal(repo("js/gen/connect.json"), repo("cubicle_sdk/gen/connect.json"));
  assert.equal(repo("pyproject.toml").match(/^version = "(.+)"$/m)[1], VERSION);
  assert.equal(repo("cubicle_sdk/__init__.py").match(/^__version__ = "(.+)"$/m)[1], VERSION);
});

test("a setup names the variable, never the key, and parses", () => {
  process.env.CUBICLE_KEY = "ck_test_0123456789abcdef";
  try {
    for (const id of CLIENTS) {
      const c = connect(id, { url: "https://x.test/mcp" });
      assert.ok(c.text.includes("https://x.test/mcp") && c.text.includes("CUBICLE_KEY") && !c.text.includes(process.env.CUBICLE_KEY));
      if (c.file.endsWith(".json")) assert.equal(JSON.parse(c.text).mcpServers.cubicle.url, "https://x.test/mcp");
    }
  } finally { delete process.env.CUBICLE_KEY; }
  assert.throws(() => connect("nope"), (e) => e.reason === "bad_arguments");
});

test("the path marks each step and gives the call of the step that is open", () => {
  const steps = [{ id: "register", state: "done", what: "a" }, { id: "decide", state: "now", what: "b", mcp: { tool: "decide", arguments: { market: "BTC", p: 0.5 } } }, { id: "listed", state: "locked", what: "c" }];
  const lines = renderPath({ steps, next_step: { step: "decide", why: "w" } }).split("\n");
  assert.deepEqual(lines.slice(0, 3).map((l) => l.slice(0, 3)), ["[x]", "[>]", "[-]"]);
  assert.deepEqual(lines.at(-1).split(/\s+/).slice(-3), ["decide", 'market="BTC"', "p=0.5"]);
});
