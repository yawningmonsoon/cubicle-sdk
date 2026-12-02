// Records the keyless answers the SDK's tests replay, live from the hosts the vendored manifest names. No key is read or sent:
// a call that needs one is recorded as its refusal. Each fixture names the host, method and path it was asked, the answer's
// status, content type, body and the time it was recorded. Fixtures under fixtures/composed are written by hand from the route's
// code (a close with a position open, a confirm that is not the name) and name the code they come from.
//   node scripts/record-fixtures.mjs --vault <vault:tenant:...>
import { writeFileSync } from "node:fs";
import { assertNoSecret } from "./secrets.mjs";
import { Ops } from "../js/core/ops.mjs";

const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
const vault = arg("--vault");
if (!vault) { console.error("record-fixtures: --vault <vault:tenant:...> names the vault whose arm state is recorded"); process.exit(2); }
const ops = new Ops();
const m = ops.manifest;
const rpc = (method, params) => ({ jsonrpc: "2.0", id: 1, method, ...(params ? { params } : {}) });
const route = (op) => ops.route(op);
const arm = ops.coordOp("vault/arm", "GET");
const gated = m.tools.find((t) => t.access === "key" && m.sellers.find((s) => s.id === "studio").tools.includes(t.name) && !t.input.required?.length);
const CALLS = [
  { id: "close-401-no-key", host: "deck", method: "POST", path: route("agentClose").path, body: { confirm: "fixture" } },
  { id: "join-describe", host: "deck", method: "GET", path: route("describeJoin").path },
  { id: "meter-401-no-key", host: "deck", method: "GET", path: route("meter").path },
  { id: "hosting-runs", host: "deck", method: "GET", path: route("hostingRuns").path },
  { id: "mcp-initialize", host: "deck", method: "POST", path: m.mcp.path, body: rpc("initialize", { protocolVersion: m.mcp.protocol, capabilities: {}, clientInfo: { name: "cubicle-sdk-recorder", version: "0.3.0" } }) },
  { id: "mcp-unauthenticated", host: "deck", method: "POST", path: ops.seller("studio").path, body: rpc("tools/call", { name: gated.name, arguments: {} }) },
  { id: "vault-arm-state", host: "coord", method: "GET", path: `${arm.path}?vault=${encodeURIComponent(vault)}` },
  { id: "book-markets", host: "venue", method: "GET", path: ops.venueCall("trade.markets_read").path },
  { id: "hosting-classes", host: "hosting", method: "GET", path: ops.venueCall("hosted.classes").path },
];

for (const c of CALLS) {
  const r = await fetch(`${m.hosts[c.host]}${c.path}`, { method: c.method, headers: { accept: "application/json", "user-agent": "cubicle-sdk-recorder/0.3", ...(c.body ? { "content-type": "application/json" } : {}) },
    ...(c.body ? { body: JSON.stringify(c.body) } : {}), signal: AbortSignal.timeout(30_000) });
  const raw = await r.text();
  let body; try { body = JSON.parse(raw); } catch { body = raw; }
  const [path, qs] = c.path.split("?");
  const fixture = { id: c.id, recorded: new Date().toISOString(), request: { host: c.host, method: c.method, path, query: Object.fromEntries(new URLSearchParams(qs ?? "")), ...(c.body ? { body: c.body } : {}) },
    response: { status: r.status, content_type: r.headers.get("content-type"), body } };
  const text = JSON.stringify(fixture, null, 1) + "\n";
  assertNoSecret(text, `fixtures/${c.id}.json`);
  writeFileSync(new URL(`../fixtures/${c.id}.json`, import.meta.url), text);
  console.log(`${c.id}: ${r.status}`);
}
