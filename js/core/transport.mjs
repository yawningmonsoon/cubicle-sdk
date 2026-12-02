// The one door every SDK call goes through. A call that carries a key or the deck session goes only to the base its host is bound
// to, over https (or to localhost while you develop), and never follows a redirect: fetch keeps a custom header such as x-api-key
// across a redirect to another host, so a redirect of a keyed call is refused. The Cubicle key opens the Cubicle doors (the deck,
// the venue's book, the hosting plane); the coord tenant key opens coord only. Paths are relative to a host's base: a URL read from
// an answer is never called with a key. Keys live in private fields: no toJSON, inspect or error carries them.
import { CubicleError, refusalOf, sdkRefusal } from "./errors.mjs";

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\]|[\w-]+\.localhost)$/i;
/** the key each host takes: the Cubicle key at every Cubicle door, coord's tenant key at coord */
export const KEY_OF_HOST = Object.freeze({ deck: "cubicle", venue: "cubicle", hosting: "cubicle", coord: "coord" });
const AGENT = "cubicle-sdk-js/0.3 (+https://github.com/yawningmonsoon/cubicle-sdk)";

/** where a keyed call may go, as a reason (null: it may go) */
export function keyedRefusal(base, url) {
  let b, u;
  try { b = new URL(base); u = new URL(url); } catch { return "key_host"; }
  if (u.origin !== b.origin) return "key_host";
  if (u.protocol !== "https:" && !LOCAL.test(u.hostname)) return "not_https";
  return null;
}

/** a path relative to a host's base: one leading slash, no scheme, no authority, no dot segment */
const relative = (p) => typeof p === "string" && p.startsWith("/") && !p.startsWith("//") && !/^\/?[a-z][a-z0-9+.-]*:/i.test(p) && !p.split(/[/?]/).includes("..");

const queryString = (q) => {
  const pairs = Object.entries(q ?? {}).filter(([, v]) => v !== undefined && v !== null);
  return pairs.length ? `?${new URLSearchParams(pairs.map(([k, v]) => [k, String(v)])).toString()}` : "";
};

export class Transport {
  #keys; #session = null; #fetch;
  constructor({ hosts, keys = {}, fetch = globalThis.fetch, timeoutMs = 120_000, sessionCookie = "deck_session", userAgent = AGENT } = {}) {
    this.hosts = Object.freeze({ ...hosts });
    this.#keys = { cubicle: keys.cubicle ?? null, coord: keys.coord ?? null };
    this.#fetch = fetch;
    this.timeoutMs = timeoutMs;
    this.sessionCookie = sessionCookie;
    this.userAgent = userAgent;
  }
  hasKey(kind = "cubicle") { return Boolean(this.#keys[kind]); }
  setKey(kind, value) { this.#keys[kind] = value || null; if (kind === "cubicle") this.#session = null; }
  get signedIn() { return this.hasKey("cubicle"); }
  toJSON() { return { hosts: this.hosts, signedIn: this.signedIn, coordKey: this.hasKey("coord") }; }
  [Symbol.for("nodejs.util.inspect.custom")]() { return `Transport(${JSON.stringify(this.toJSON())})`; }

  url(host, path, query) {
    const base = this.hosts[host];
    if (!base) throw sdkRefusal("key_host", { host });
    if (!relative(path)) throw sdkRefusal("key_host", { host, path: String(path) });
    return `${base.replace(/\/+$/, "")}${path}${queryString(query)}`;
  }

  /**
   * One call. auth: null (no credential), "bearer" or "x-api-key" (the host's key), "session" (the deck session, signing in with the
   * key first), "optional" (the bearer when a key is held). carriesKey: the body holds a key (login), held to the same rules.
   * Answers { status, body, headers }; a refusal throws CubicleError.
   */
  async send({ host, method = "GET", path, query, body, auth = null, op = null, accept = "application/json", carriesKey = false }) {
    const url = this.url(host, path, query);
    const headers = { accept, "user-agent": this.userAgent };
    if (body !== undefined) headers["content-type"] = "application/json";
    const kind = KEY_OF_HOST[host];
    const key = kind ? this.#keys[kind] : null;
    if (auth === "optional") auth = key ? "bearer" : null;
    if (auth === "bearer" || auth === "x-api-key") {
      if (!key) throw sdkRefusal("no_key", { host, key: kind ?? null }, op);
      if (auth === "bearer") headers.authorization = `Bearer ${key}`; else headers["x-api-key"] = key;
    } else if (auth === "session") {
      if (host !== "deck") throw sdkRefusal("key_host", { host }, op);
      headers.cookie = `${this.sessionCookie}=${await this.session()}`;
    }
    const keyed = auth !== null || carriesKey;
    if (keyed) { const why = keyedRefusal(this.hosts[host], url); if (why) throw sdkRefusal(why, { host }, op); }
    let r;
    try {
      r = await this.#fetch(url, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}), redirect: keyed ? "error" : "follow", signal: AbortSignal.timeout(this.timeoutMs) });
    } catch (e) {
      throw sdkRefusal(keyed && /redirect/i.test(String(e?.cause?.message ?? e?.message)) ? "redirect" : "unreachable", { host, cause: e?.cause?.code ?? e?.name ?? null }, op);
    }
    let raw = await r.text();
    if ((r.headers.get("content-type") ?? "").includes("text/event-stream")) raw = raw.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).at(-1) ?? "";
    let parsed;
    if ((r.headers.get("content-type") ?? "").includes("json") || /^\s*[[{]/.test(raw)) {
      try { parsed = JSON.parse(raw); } catch { throw new CubicleError({ status: r.status, reason: "not_json", op, message: "not_json" }); }
    } else parsed = raw;
    if (r.status >= 400 || parsed?.ok === false) throw refusalOf(r.status, parsed, op);
    return { status: r.status, body: parsed, headers: r.headers };
  }

  /** the deck session for the held key: POST /login once, the cookie kept in memory for the deck host only */
  async session() {
    if (this.#session) return this.#session;
    if (!this.#keys.cubicle) throw sdkRefusal("no_key", { host: "deck", key: "cubicle" }, "login");
    const r = await this.send({ host: "deck", method: "POST", path: "/login", body: { key: this.#keys.cubicle }, op: "login", carriesKey: true });
    const cookies = typeof r.headers.getSetCookie === "function" ? r.headers.getSetCookie() : [r.headers.get("set-cookie") ?? ""];
    const hit = cookies.map((c) => c.split(";")[0]).find((c) => c.startsWith(`${this.sessionCookie}=`));
    if (!hit) throw new CubicleError({ status: r.status, reason: "not_served", op: "login", facts: { cookie: this.sessionCookie } });
    this.#session = hit.slice(this.sessionCookie.length + 1);
    return this.#session;
  }
}
