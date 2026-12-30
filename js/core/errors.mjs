// One refusal type for every door the SDK calls (the deck's REST routes, its MCP servers, the venue's book, the hosting plane,
// coord). It carries the server's own code, read from the answer's fields and never from its words:
//   { ok: false, code: "<code>" }               a refusal that names its code
//   { ok: false, error: "<code>" }              the book's and the hosting plane's shape, passed through by the deck
//   { jsonrpc, error: { code: <int>, data } }   a JSON-RPC refusal: rpc is its integer, data.code its code when it has one
// A refusal whose answer names no code has code null: route on status and op then, and the gap is the server's to close.
// `reason` is set only when the SDK itself refused before or after the wire, from the closed set REASONS.

/** why the SDK refused on its own side; never a server's code */
export const REASONS = Object.freeze([
  "unreachable", "not_json", "key_host", "not_https", "redirect", "no_key", "key_file_open", "not_in_manifest", "bad_arguments", "not_served",
]);

const CODE = /^[a-z][a-z0-9_]{2,63}$/;
const str = (v) => (typeof v === "string" && v.trim() ? v : null);
const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : null);

/** the server's code in an answer, or null; a code is a whole field value of code shape, never a word found inside a sentence */
export function codeOf(body) {
  const b = obj(body);
  if (!b) return null;
  const e = obj(b.error);
  for (const v of [b.code, e?.data?.code, e?.code, b.error]) if (typeof v === "string" && CODE.test(v)) return v;
  return null;
}

export class CubicleError extends Error {
  constructor({ status = 0, code = null, rpc = null, reason = null, op = null, message = null, next = null, body = null, facts = null } = {}) {
    super(message ?? code ?? reason ?? (rpc !== null ? `rpc ${rpc}` : `http ${status}`));
    this.name = "CubicleError";
    Object.assign(this, { status, code, rpc, reason, op, next, body, facts });
  }
  /** whether this refusal is `x`: the server's code, the JSON-RPC integer, or the SDK's reason */
  is(x) { return x === this.code || x === this.rpc || x === this.reason; }
  toJSON() { return { status: this.status, code: this.code, rpc: this.rpc, reason: this.reason, op: this.op, message: this.message, next: this.next, facts: this.facts }; }
}

/** the SDK's own refusal, with its reason and the facts that name what was refused */
export const sdkRefusal = (reason, facts = null, op = null) => new CubicleError({ reason, facts, op, message: reason });

/** a refusal from an answer: its status, the server's code, its words as the message, the server's next step */
export function refusalOf(status, body, op = null) {
  const b = obj(body);
  const e = obj(b?.error);
  const rpc = Number.isInteger(e?.code) ? e.code : null;
  const code = codeOf(body);
  const words = str(e?.message) ?? (str(b?.error) && b.error !== code ? b.error : null) ?? str(b?.message) ?? str(b?.why) ?? str(b?.say_to_trader);
  const next = e?.data?.next ?? b?.next ?? b?.mcp_move ?? null;
  return new CubicleError({ status, code, rpc, op, message: words ?? undefined, next, body });
}
