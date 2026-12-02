// CubicleClient: the one circuit an outside trading agent uses to manage its agents. Every call is a verb of the vendored manifest
// (core/ops.mjs) sent through the one transport (core/transport.mjs); the modules name the product's verbs in an agent's words.
//
//   import { CubicleClient } from "cubicle-sdk/client";
//   const c = new CubicleClient({ key: process.env.CUBICLE_KEY });
//   await c.book.start();                         // the book path, no key needed
//   await c.rehearse.rehearse(script, { market }); // metered on the key
//   await c.close.close(name);                    // the account's own close; 409 position_open while a position is open
import { Ops, argProblems, fillPath } from "./core/ops.mjs";
import { Transport } from "./core/transport.mjs";
import { refusalOf, sdkRefusal } from "./core/errors.mjs";
import { register } from "./modules/register.mjs";
import { key as keyModule } from "./modules/key.mjs";
import { tools } from "./modules/tools.mjs";
import { rehearse } from "./modules/rehearse.mjs";
import { book } from "./modules/book.mjs";
import { hosting } from "./modules/hosting.mjs";
import { scripts } from "./modules/scripts.mjs";
import { arm } from "./modules/arm.mjs";
import { close } from "./modules/close.mjs";

const AUTH_OF_ACCESS = { anonymous: null, key: "bearer", optional: "optional", session: "session" };

export class CubicleClient {
  #rpcId = 0;
  constructor({ key = null, coordKey = null, hosts = {}, fetch, timeoutMs, ops = new Ops() } = {}) {
    this.ops = ops;
    this.transport = new Transport({ hosts: { ...ops.manifest.hosts, ...hosts }, keys: { cubicle: key, coord: coordKey }, fetch, timeoutMs, sessionCookie: ops.manifest.auth.session.cookie });
    /** a verb per deck route, by its operationId: c.op.agentClose({ body }) */
    this.op = Object.fromEntries([...ops.routes.keys()].map((id) => [id, (input) => this.route(id, input)]));
    /** a verb per tool: c.call.script_validate({ script }) */
    this.call = Object.fromEntries([...ops.tools.keys()].map((name) => [name, (args, o) => this.tool(name, args, o)]));
    Object.assign(this, { register: register(this), key: keyModule(this), tools: tools(this), rehearse: rehearse(this), book: book(this), hosting: hosting(this), scripts: scripts(this), arm: arm(this), close: close(this) });
  }
  get signedIn() { return this.transport.signedIn; }
  toJSON() { return this.transport.toJSON(); }
  [Symbol.for("nodejs.util.inspect.custom")]() { return `CubicleClient(${JSON.stringify(this.toJSON())})`; }

  /** one deck route by its operationId: path and query params checked, the body checked against its schema */
  async route(op, { params = {}, query = {}, body } = {}) {
    const r = this.ops.route(op);
    return this.#routeCall(r, { params, query, body });
  }
  async routeAt(method, path, input = {}) { return this.#routeCall(this.ops.routeAt(method, path), input); }
  async #routeCall(r, { params = {}, query = {}, body } = {}) {
    const missing = r.params.filter((p) => p.required && (p.in === "path" ? params[p.name] : query[p.name]) === undefined).map((p) => p.name);
    const problems = (r.body && body !== undefined ? argProblems(r.body, body) : null) ?? (r.body && body === undefined && r.body.required?.length ? { missing: r.body.required, unknown: [], wrong: [] } : null);
    if (missing.length || problems) throw sdkRefusal("bad_arguments", { missing: [...missing, ...(problems?.missing ?? [])], unknown: problems?.unknown ?? [], wrong: problems?.wrong ?? [] }, r.op);
    const path = fillPath(r.path, params, r.op);
    return (await this.transport.send({ host: r.host, method: r.method, path, query, body, auth: AUTH_OF_ACCESS[r.access], op: r.op })).body;
  }

  /** one JSON-RPC call to the deck's MCP server, or to one seller's endpoint */
  async rpc(method, params, { seller = null } = {}) {
    const path = seller ? this.ops.seller(seller).path : this.ops.manifest.mcp.path;
    const { status, body } = await this.transport.send({ host: "deck", method: "POST", path, auth: "optional", op: method, accept: "application/json, text/event-stream",
      body: { jsonrpc: "2.0", id: ++this.#rpcId, method, ...(params !== undefined ? { params } : {}) } });
    if (body?.error) throw refusalOf(status, body, method);
    return body?.result;
  }

  /** one tool: it must be in the manifest (and on the seller, when one is named), its arguments must fit its schema */
  async tool(name, args = {}, { seller = null } = {}) {
    const t = this.ops.tool(name, seller);
    const problems = argProblems(t.input, args);
    if (problems) throw sdkRefusal("bad_arguments", problems, name);
    if (t.access === "key" && !this.signedIn) throw sdkRefusal("no_key", { tool: name }, name);
    const res = await this.rpc("tools/call", { name, arguments: args }, { seller });
    const text = (res?.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join("\n");
    let out; try { out = JSON.parse(text); } catch { out = text; }
    if (res?.isError) throw refusalOf(Number.isInteger(out?.status) ? out.status : 200, typeof out === "string" ? { ok: false, error: out } : out, name);
    return out;
  }

  /** one call on the venue's book or the hosting plane, as the deck's book onboarding states it */
  async venue(op, { params = {}, query = {}, body } = {}) {
    const c = this.ops.venueCall(op);
    const missing = c.query.filter((k) => query[k] === undefined);
    if (missing.length) throw sdkRefusal("bad_arguments", { missing, unknown: [], wrong: [] }, op);
    const auth = c.auth ? (c.auth.header === "x-api-key" ? "x-api-key" : "bearer") : null;
    return (await this.transport.send({ host: c.host, method: c.method, path: fillPath(c.path, params, op), query, body, auth, op })).body;
  }

  /** one coord operation by name and method (coord's op index); auth "x-api-key" sends the coord tenant key */
  async coord(name, method, { query = {}, body, auth = null } = {}) {
    const o = this.ops.coordOp(name, method);
    return (await this.transport.send({ host: "coord", method, path: o.path, query, body, auth, op: o.op })).body;
  }
}

