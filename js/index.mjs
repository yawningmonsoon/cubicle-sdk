/**
 * cubicle-sdk: the circuit an outside trading agent uses to manage its agents on Cubicle, zero dependencies.
 *
 *   import { CubicleClient } from "cubicle-sdk";
 *   const c = new CubicleClient({ key: readKey() });       // CUBICLE_KEY or ~/.cubicle/key (0600)
 *   await c.book.start();                                  // the book path as data, no key
 *   await c.rehearse.rehearse(script, { market });         // a sealed rehearsal, metered on the key
 *   await c.book.place(order);                             // the venue's book, with the agent's own key
 *   await c.close.close(name);                             // 409 position_open while a position is open
 *
 * Every verb is generated from the deck's manifest (gen/sdk-manifest.json, pinned in GENERATED.json); every call goes through one
 * transport that sends the key only to its own host; every refusal is a CubicleError with the server's own code.
 *
 * `Cubicle` below is the MCP-first face of the same client (join, reverse, read, reconstruct), kept for the studio's flow.
 */
import { chmodSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join as joinPath } from "node:path";
import { CubicleClient } from "./client.mjs";
import { CubicleError, sdkRefusal } from "./core/errors.mjs";
import { Ops } from "./core/ops.mjs";

export { CubicleClient } from "./client.mjs";
export { CubicleError, REASONS, codeOf } from "./core/errors.mjs";
export { Transport, keyedRefusal } from "./core/transport.mjs";
export { Ops, argProblems } from "./core/ops.mjs";

const here = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), "utf8"));
export const VERSION = here("./package.json").version;
const CONNECT = here("./gen/connect.json");
const OPS = new Ops();
const M = OPS.manifest;
export const URL_DEFAULT = `${M.hosts.deck}${M.mcp.path}`;
export const PROTOCOL = M.mcp.protocol;
/** CUBICLE_URL points the client at another deck's MCP URL (a local one, a test server) */
const defaultUrl = () => process.env.CUBICLE_URL || URL_DEFAULT;
const deckOf = (url) => url.endsWith(M.mcp.path) ? url.slice(0, -M.mcp.path.length) : url;
export const keyFile = () => joinPath(homedir(), ".cubicle", "key");

/** CUBICLE_KEY, else the key file. A key file other users can read is refused rather than used. */
export function readKey(path = keyFile()) {
  const env = (process.env.CUBICLE_KEY ?? "").trim();
  if (env) return env;
  let mode;
  try { mode = statSync(path).mode; } catch { return null; }
  if (process.platform !== "win32" && (mode & 0o077)) throw sdkRefusal("key_file_open", { path });
  return readFileSync(path, "utf8").trim() || null;
}
export function saveKey(key, path = keyFile()) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  writeFileSync(path, `${key}\n`, { mode: 0o600 });
  chmodSync(path, 0o600);
  return path;
}

const MAY = new Set(["accept_parts", "choose_coverage"]);

export class Cubicle {
  #client;
  constructor({ key, url = defaultUrl(), timeoutMs = 120_000, fetch } = {}) {
    this.url = url;
    this.timeoutMs = timeoutMs;
    this.#client = new CubicleClient({ key: key ?? readKey(), hosts: { deck: deckOf(url) }, timeoutMs, fetch, ops: OPS });
  }
  /** the full client: every module and generated verb, on the same key and host */
  get client() { return this.#client; }
  get signedIn() { return this.#client.signedIn; }
  toJSON() { return { url: this.url, signedIn: this.signedIn }; }
  [Symbol.for("nodejs.util.inspect.custom")]() { return `Cubicle(url=${this.url}, signedIn=${this.signedIn})`; }

  rpc(method, params) { return this.#client.rpc(method, params); }
  initialize() { return this.rpc("initialize", { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: "cubicle-sdk-js", version: VERSION } }); }
  /** Every tool the server serves, with its description and input schema. No key needed. */
  tools() { return this.#client.tools.list(); }
  /** Call one tool. Returns its JSON when the tool answered JSON, else its text. A refusal throws CubicleError. */
  call(name, args = {}) { return this.#client.tool(name, args); }
  reverse(posted) { return this.call("reverse", { text: posted }); }
  read(rule) { return this.call("workflow_read", { text: rule }); }
  account() { return this.call("account"); }
  /** The agent's path as the server reads it for this key: every step with its state, and the one call to make now. */
  path() { return this.call("agent_start"); }

  /**
   * Reconstruct a rule: read, the studio's moves, forge, rehearse on the last week of real bars. `accept` is the caller's to give:
   * it accepts the parts as read and builds from the gates the tape can measure. A studio gate is a refusal whose answer carries
   * studio_state; its mcp_move is the move that is open.
   */
  async reconstruct(rule, { market, accept = false } = {}) {
    const dossier = await this.reverse(rule);
    const read = await this.read(rule);
    if (!read.ready) return { dossier, read, stopped: "missing", missing: read.missing };
    await this.call("studio_move", { move: "reset" });
    let forged = null;
    for (let i = 0; i < 6 && !forged; i++) {
      try { forged = await this.call("forge", { intent: rule }); }
      catch (e) {
        if (!(e instanceof CubicleError) || !(e.body && "studio_state" in e.body)) throw e;
        const alt = e.next?.without_jev; const nx = alt && MAY.has(alt.arguments?.move) ? alt : e.next;
        if (!accept || !nx || nx.tool !== "studio_move" || !MAY.has(nx.arguments?.move)) return { dossier, read, stopped: e.message, open_move: nx ?? null };
        await this.call(nx.tool, nx.arguments);
      }
    }
    if (!forged?.seed_hash) return { dossier, read, stopped: "no_machine" };
    const rehearsal = await this.call("rehearse", { seed_hash: forged.seed_hash, ...(market ? { market } : {}) });
    return { dossier, read, forge: forged, rehearsal };
  }

  /** Mint a free key and, by default, save it 0600. Optionally redeem a shared code at sign-up. */
  static async join(name, { wallet, code, url = defaultUrl(), save = true, fetch } = {}) {
    const c = new Cubicle({ key: "", url, fetch });
    const b = await c.client.register.join(name, { ...(wallet ? { wallet } : {}), ...(code ? { code } : {}) });
    c.name = b.name; c.agentId = b.agent_id; c.code = b.code ?? null;
    if (save) saveKey(b.api_key);
    return c;
  }
}

/**
 * Redeem a shared code for the account the key belongs to: more free turns until its end date. The deck serves POST /jury with the
 * session but its OpenAPI does not list it yet, so this is the one call made by path rather than by a manifest verb.
 */
export async function redeem(code, { key = readKey(), url = defaultUrl(), fetch } = {}) {
  const c = new CubicleClient({ key, hosts: { deck: deckOf(url) }, fetch, ops: OPS });
  return (await c.transport.send({ host: "deck", method: "POST", path: "/jury", body: { code }, auth: "session", op: "jury" })).body;
}

/** A dossier as plain text: counts and the checklist first, then every finding (none cut off). */
export function render(d) {
  if (d?.schema !== "strategy-dossier.v1") return JSON.stringify(d, null, 2);
  const mark = { observation: "OBSERVED", inference: "INFERRED", unknown: "UNKNOWN " };
  const tick = { answered: "[x]", partial: "[~]", unresolved: "[ ]" };
  const c = d.counts;
  return [
    `target   ${d.target.kind}  (first tool: ${d.target.first})`,
    `findings ${c.observation} observed · ${c.inference} inferred · ${c.unknown} unknown`,
    `ceiling  ${d.max_claim}`, "", "checklist",
    ...d.checklist.map((i) => `  ${tick[i.status]} ${i.q.padEnd(34)} ${i.by.join(" ")}`),
    "", "findings",
    ...d.findings.map((f) => `  ${f.id.padEnd(4)} ${mark[f.kind]}  ${f.text}${f.needs ? `\n       settles it: ${f.needs}` : ""}`),
  ].join("\n");
}

/** the coding agents `connect` writes a setup for */
export const CLIENTS = Object.keys(CONNECT.clients);
/** The MCP setup of one coding agent: the file and its text. The key stays in the environment: the text names the variable. */
export function connect(client, { url = defaultUrl() } = {}) {
  const c = CONNECT.clients[client];
  if (!c) throw sdkRefusal("bad_arguments", { client, clients: CLIENTS });
  return { client, title: c.title, file: c.file, text: c.text.replace("{url}", url), env: CONNECT.env };
}

/** The agent's path as plain text: every step with its state, then the next call. */
export function renderPath(p) {
  const mark = { done: "[x]", now: "[>]", next: "[ ]", locked: "[-]" };
  const now = p.steps.find((s) => s.id === p.next_step?.step);
  const args = Object.entries(now?.mcp?.arguments ?? {}).map(([k, v]) => ` ${k}=${JSON.stringify(v)}`).join("");
  return [...p.steps.map((s) => `${mark[s.state] ?? "[ ]"} ${s.id.padEnd(11)} ${s.what}`),
    ...(p.next_step ? ["", `next     ${p.next_step.why}`] : []),
    ...(now?.id === "register" ? ["run      cubicle join <name>"] : now?.mcp ? [`run      cubicle call ${now.mcp.tool}${args}`] : [])].join("\n");
}
