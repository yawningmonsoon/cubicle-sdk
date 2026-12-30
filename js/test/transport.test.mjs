// The one door: a key or the session goes only to the base its host is bound to, over https or to localhost, never through a
// redirect, and no answer, error or serialisation carries it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { inspect } from "node:util";
import { Transport, keyedRefusal } from "../core/transport.mjs";
import { refusalOf, sdkRefusal } from "../core/errors.mjs";

const KEY = ["fixture", "transport", "key"].join("-");
const ok = (seen) => async (url, init) => { seen.push({ url, init }); return new Response("{\"ok\":true}", { status: 200, headers: { "content-type": "application/json" } }); };

test("a keyed call may go only to its own base's origin, over https or to localhost", () => {
  assert.equal(keyedRefusal("https://a.example/deck/api", "https://a.example/deck/api/x"), null);
  assert.equal(keyedRefusal("https://a.example/deck/api", "https://b.example/deck/api/x"), "key_host");
  assert.equal(keyedRefusal("http://a.example", "http://a.example/x"), "not_https");
  assert.equal(keyedRefusal("http://127.0.0.1:9", "http://127.0.0.1:9/x"), null);
});

test("a path is relative to its host's base: no scheme, no authority, no dot segment", () => {
  const t = new Transport({ hosts: { deck: "https://a.example/deck/api" } });
  for (const p of ["https://b.example/x", "//b.example/x", "/../x", "x", "/a/../../x"]) assert.throws(() => t.url("deck", p), (e) => e.reason === "key_host");
  assert.throws(() => t.url("elsewhere", "/x"), (e) => e.reason === "key_host");
  assert.equal(t.url("deck", "/x", { a: 1, b: undefined }), "https://a.example/deck/api/x?a=1");
});

test("the Cubicle key goes to the Cubicle doors, the coord key to coord, each refused elsewhere and over plain http", async () => {
  const seen = [];
  const t = new Transport({ hosts: { deck: "https://a.example/api", venue: "http://b.example", coord: "https://c.example" }, keys: { cubicle: KEY }, fetch: ok(seen) });
  await t.send({ host: "deck", path: "/x", auth: "bearer" });
  assert.equal(seen[0].init.headers.authorization, `Bearer ${KEY}`);
  assert.equal(seen[0].init.redirect, "error");
  await assert.rejects(t.send({ host: "venue", path: "/x", auth: "x-api-key" }), (e) => e.reason === "not_https");
  await assert.rejects(t.send({ host: "coord", path: "/x", auth: "x-api-key" }), (e) => e.reason === "no_key");
  await t.send({ host: "coord", path: "/x" });
  assert.equal(seen.at(-1).init.headers["x-api-key"], undefined);
  assert.equal(seen.at(-1).init.redirect, "follow");
  assert.equal(seen.length, 2);
});

test("the session cookie is the deck's only", async () => {
  const t = new Transport({ hosts: { deck: "https://a.example/api", venue: "https://b.example" }, keys: { cubicle: KEY }, fetch: ok([]) });
  await assert.rejects(t.send({ host: "venue", path: "/x", auth: "session" }), (e) => e.reason === "key_host");
});

test("a redirect of a keyed call is refused as a redirect", async () => {
  const t = new Transport({ hosts: { deck: "https://a.example/api" }, keys: { cubicle: KEY }, fetch: async () => { throw new TypeError("fetch failed", { cause: new Error("unexpected redirect") }); } });
  await assert.rejects(t.send({ host: "deck", path: "/x", auth: "bearer" }), (e) => e.reason === "redirect");
});

test("no serialisation, inspection or refusal carries the key", async () => {
  const t = new Transport({ hosts: { deck: "https://a.example/api" }, keys: { cubicle: KEY, coord: KEY }, fetch: async () => new Response(JSON.stringify({ ok: false, error: "unauthorized" }), { status: 401 }) });
  assert.ok(!JSON.stringify(t).includes(KEY) && !inspect(t).includes(KEY));
  const e = await t.send({ host: "deck", path: "/x", auth: "bearer" }).catch((x) => x);
  assert.equal(e.code, "unauthorized");
  assert.ok(![JSON.stringify(e), e.message, e.stack, inspect(e)].some((s) => s.includes(KEY)));
});

test("a refusal says why in the server's words, and names the argument the SDK refused", () => {
  const e = refusalOf(400, { error: "off_market", why: "priced within 5% of the mid" }, "trade.place");
  assert.equal(e.code, "off_market");
  assert.equal(e.message, "priced within 5% of the mid");
  assert.deepEqual(sdkRefusal("bad_arguments", { missing: ["market"] }, "decide").toJSON().facts, { missing: ["market"] });
});
