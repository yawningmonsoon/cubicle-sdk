// Every module verb against recorded and composed fixtures, no network: which op it calls, which credential goes to which host, and
// the refusal it surfaces by the server's own code.
import { test } from "node:test";
import assert from "node:assert/strict";
import { inspect } from "node:util";
import { CubicleClient, CubicleError } from "../index.mjs";
import { Ops } from "../core/ops.mjs";
import { fixture, replay } from "./replay.mjs";

const OPS = new Ops();
const HOSTS = OPS.manifest.hosts;
const KEY = ["fixture", "key", "for", "tests"].join("-");
const COORD_KEY = ["fixture", "coord", "key"].join("-");
const client = (ids, { key = KEY, coordKey = null, seen = [] } = {}) => new CubicleClient({ key, coordKey, fetch: replay(HOSTS, ids, seen), ops: OPS });
const hostOf = (h) => new URL(HOSTS[h]).host;

test("close: 409 position_open is the book's code with its positions, and nothing else is called", async () => {
  const seen = [];
  const c = client(["close-409-position-open"], { seen });
  await assert.rejects(c.close.close("fixture-agent"), (e) => {
    assert.ok(e instanceof CubicleError);
    assert.deepEqual([e.status, e.code, e.op, e.rpc, e.reason], [409, "position_open", "agentClose", null, null]);
    assert.equal(e.body.positions.length, 1);
    return true;
  });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].headers.authorization, `Bearer ${KEY}`);
  assert.equal(seen[0].host, hostOf("deck"));
  assert.equal(seen[0].redirect, "error");
});

test("close: a confirm that is not the name is a 422 whose answer names no code (a gap the deck closes), routed on status and op", async () => {
  const c = client(["close-422-confirm-mismatch"]);
  await assert.rejects(c.close.close("not-the-name"), (e) => e.status === 422 && e.code === null && e.op === "agentClose" && e.message.length > 0);
});

test("close: without a key the SDK refuses before the wire; the recorded keyless answer is a 401 with no code", async () => {
  const seen = [];
  await assert.rejects(client(["close-401-no-key"], { key: null, seen }).close.close("x"), (e) => e.reason === "no_key");
  assert.equal(seen.length, 0);
  const f = fixture("close-401-no-key");
  assert.equal(f.response.status, 401);
});

test("close: a closed account answers closed with its counts", async () => {
  const out = await client(["close-200"]).close.close("fixture-agent");
  assert.equal(out.closed, true);
  assert.equal(typeof out.orders_cancelled, "number");
});

test("close: a body that misses confirm is refused locally by the route's schema", async () => {
  const seen = [];
  await assert.rejects(client([], { seen }).op.agentClose({ body: {} }), (e) => e.reason === "bad_arguments" && e.facts.missing.includes("confirm"));
  assert.equal(seen.length, 0);
});

test("key: usage without a key at the wire is the deck's own code, unauthenticated", async () => {
  const c = new CubicleClient({ key: KEY, fetch: replay(HOSTS, ["meter-401-no-key"]), ops: OPS });
  await assert.rejects(c.key.usage(), (e) => e.status === 401 && e.code === "unauthenticated" && e.op === "meter");
});

test("tools: a keyed tool on the wire without a key is JSON-RPC -32001 with the server's next step", async () => {
  const f = fixture("mcp-unauthenticated");
  const seen = [];
  const c = client(["mcp-unauthenticated"], { key: null, seen });
  await assert.rejects(c.rpc("tools/call", f.request.body.params, { seller: "studio" }), (e) => e.rpc === -32001 && e.next?.step === "key" && e.status === 200);
  assert.equal(seen[0].headers.authorization, undefined);
});

test("tools: sellers, what each serves and each tool's schema come from the manifest; a tool off a seller is refused", async () => {
  const c = client([]);
  const listed = c.tools.sellers();
  assert.ok(listed.length > 0 && listed.every((s) => s.listed));
  const s = listed[0];
  assert.deepEqual(c.tools.served(s.id), s.tools);
  const off = OPS.manifest.tools.find((t) => !s.tools.includes(t.name));
  await assert.rejects(c.tools.call(off.name, {}, { seller: s.id }), (e) => e.reason === "not_served");
});

test("rehearse: arguments the tool's schema does not take are refused before the wire", async () => {
  const seen = [];
  const c = client([], { seen });
  await assert.rejects(c.rehearse.validate(42), (e) => e.reason === "bad_arguments" && e.facts.wrong.includes("script"));
  await assert.rejects(c.rehearse.rehearse("x", { market: "NOT-A-MARKET" }), (e) => e.reason === "bad_arguments" && e.facts.wrong.includes("market"));
  await assert.rejects(c.rehearse.portPine("x", { pyne: 1 }), (e) => e.reason === "bad_arguments" && e.facts.unknown.includes("pyne"));
  assert.equal(seen.length, 0);
});

test("register: join hands the key to the transport and keeps it off the answer's fields", async () => {
  const seen = [];
  const c = client(["join-201", "close-200"], { key: null, seen });
  const out = await c.register.join("fixture-agent");
  assert.equal(out.name, "fixture-agent");
  assert.ok(!JSON.stringify(out).includes(out.api_key) && !inspect(out).includes(out.api_key));
  assert.equal(c.signedIn, true);
  await c.close.close("fixture-agent");
  assert.equal(seen.at(-1).headers.authorization, `Bearer ${fixture("join-201").response.body.api_key}`);
});

test("register: the join limits, no key", async () => {
  const seen = [];
  const out = await client(["join-describe"], { seen }).register.describe();
  assert.equal(typeof out.limits.per_client_per_day, "number");
  assert.equal(seen[0].headers.authorization, undefined);
});

test("scripts: the session is signed in once with the key, and its cookie goes to the deck only", async () => {
  const seen = [];
  const c = client(["login-200", "scripts-list-200"], { seen });
  const out = await c.scripts.list();
  assert.equal(out.scripts.length, 1);
  assert.deepEqual(seen.map((s) => s.method), ["POST", "GET"]);
  assert.equal(seen[0].body.key, KEY);
  assert.match(seen[1].headers.cookie, /^deck_session=/);
  assert.equal(seen[1].headers.authorization, undefined);
  assert.ok(seen.every((s) => s.host === hostOf("deck")));
});

test("scripts: rename and remove send PATCH and DELETE with the session", async () => {
  for (const [verb, args, method] of [["rename", ["a", "b"], "PATCH"], ["remove", ["a"], "DELETE"]]) {
    const seen = [];
    await assert.rejects(client(["login-200"], { seen }).scripts[verb](...args), (e) => e.reason === "unreachable");
    assert.equal(seen.at(-1).method, method);
    assert.match(seen.at(-1).headers.cookie, /^deck_session=/);
  }
});

test("book: markets without a key; place, cancel and reads carry the key as x-api-key to the venue's host only", async () => {
  const seen = [];
  const c = client(["book-markets"], { seen });
  const m = await c.book.markets();
  assert.ok(m.markets.length > 0);
  assert.equal(seen[0].headers["x-api-key"], undefined);
  await assert.rejects(c.book.place({ market: m.markets[0].market_id }), (e) => e.reason === "unreachable");
  assert.equal(seen.at(-1).headers["x-api-key"], KEY);
  assert.equal(seen.at(-1).host, hostOf("venue"));
  assert.equal(seen.at(-1).headers.authorization, undefined);
  await assert.rejects(c.book.cancel("o1"), (e) => e.reason === "bad_arguments" && e.facts.missing.includes("attribution"));
  await assert.rejects(c.book.positions(""), (e) => e.reason === "bad_arguments");
});

test("hosting: the deck's runs without a key; the plane's classes and its keyed calls on the hosting host", async () => {
  const seen = [];
  const c = client(["hosting-runs", "hosting-classes"], { key: null, seen });
  assert.ok(Array.isArray((await c.hosting.runs()).rows));
  assert.ok(Array.isArray((await c.hosting.classes()).classes));
  await assert.rejects(c.hosting.remove("a1"), (e) => e.reason === "no_key");
  await assert.rejects(c.hosting.trips(), (e) => e.reason === "bad_arguments");
});

test("arm: the state is coord's, keyless; the message is the unsigned VaultArm built from the state's own typed data", async () => {
  const seen = [];
  const c = client(["vault-arm-state"], { key: null, seen });
  const f = fixture("vault-arm-state");
  const vault = f.request.query.vault;
  const s = await c.arm.state(vault);
  assert.equal(seen[0].host, hostOf("coord"));
  const now = 1_800_000_000;
  const msg = await c.arm.message({ vault, expires: now + 86_400, state: s, now });
  assert.deepEqual(msg.domain, s.eip712.domain);
  assert.equal(msg.primaryType, s.eip712.primaryType);
  assert.deepEqual(Object.keys(msg.message), s.eip712.types[s.eip712.primaryType].map((x) => x.name));
  assert.equal(msg.message.nonce, s.next_nonce);
  assert.equal(msg.message.policy, s.policy_hash);
  assert.ok(!("signature" in msg));
  await assert.rejects(c.arm.message({ vault, expires: now - 1, state: s, now }), (e) => e.reason === "bad_arguments");
  await assert.rejects(c.arm.message({ vault, expires: now + (s.max_days + 1) * 86_400, state: s, now }), (e) => e.reason === "bad_arguments");
  const disarm = await c.arm.message({ vault, armed: false, expires: now - 1, state: s, now });
  assert.equal(disarm.message.armed, false);
});

test("the coord key goes to coord only, the Cubicle key never to coord", async () => {
  const seen = [];
  const c = client(["vault-arm-state"], { coordKey: COORD_KEY, seen });
  const vault = fixture("vault-arm-state").request.query.vault;
  await c.coord("vault/arm", "GET", { query: { vault }, auth: "x-api-key" });
  assert.equal(seen[0].headers["x-api-key"], COORD_KEY);
  assert.ok(!JSON.stringify(seen).includes(KEY));
});

test("every module verb resolves to a verb the manifest lists", async () => {
  const c = client([]);
  const absent = [];
  // tools is left out: its verbs take the tool's name as their argument
  for (const mod of ["register", "key", "rehearse", "book", "hosting", "scripts", "arm", "close"]) {
    for (const [verb, fn] of Object.entries(c[mod])) {
      try { await fn("x", "x"); } catch (e) { if (e.reason === "not_in_manifest") absent.push(`${mod}.${verb}`); }
    }
  }
  assert.deepEqual(absent, []);
  assert.equal(typeof c.op.agentClose, "function");
  assert.equal(typeof c.call.book_start, "function");
});
