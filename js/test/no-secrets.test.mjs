// No key-shaped string in any file of the repo or of the npm package, the fixtures and the vendored manifests included.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { SECRET_PATTERNS, secretsIn } from "../../scripts/secrets.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const textOf = (p) => { try { if (statSync(p).size > 4_000_000) return ""; const b = readFileSync(p); return b.includes(0) ? "" : b.toString("utf8"); } catch { return ""; } };
const fake = (prefix) => [prefix, "abcdefghijklmnop0123"].join("");

test("the patterns catch each kind of key and name it without the value", () => {
  assert.deepEqual(secretsIn(`{"k":"${fake("tfn_live_")}"}`), ["cubicle key (tfn_live_)"]);
  assert.deepEqual(secretsIn(fake("tfr_free_")), ["coord key (tfr_)"]);
  assert.deepEqual(secretsIn(["-----BEGIN EC ", "PRIVATE KEY-----"].join("")), ["private key block"]);
  assert.ok(SECRET_PATTERNS.length >= 5);
});

test("no file of the repo holds a key", () => {
  const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
  const hits = files.flatMap((p) => { const h = secretsIn(textOf(`${root}${p}`)); return h.length ? [`${p}: ${h.join(", ")}`] : []; });
  assert.deepEqual(hits, []);
});

test("the npm package holds no test, no recorder and no key", () => {
  const out = execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { cwd: `${root}js`, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const files = JSON.parse(out)[0].files.map((f) => f.path);
  assert.ok(!files.some((f) => /^(test|scripts)\//.test(f)));
  assert.ok(files.includes("gen/sdk-manifest.json") && files.includes("client.mjs"));
  const hits = files.flatMap((p) => { const h = secretsIn(textOf(`${root}js/${p}`)); return h.length ? [`${p}: ${h.join(", ")}`] : []; });
  assert.deepEqual(hits, []);
});
