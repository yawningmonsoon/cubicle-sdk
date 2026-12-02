// The verbs, generated from the vendored manifests (gen/, pinned in GENERATED.json): the deck's routes, tools, seller endpoints and
// the venue's and hosting plane's calls from cubicle-deck data/sdk-manifest.json, coord's operations from coord lang/gen
// api-op-index.json. Nothing here names a route, a tool or an op: a verb exists when the manifest lists it.
import { readFileSync } from "node:fs";
import { sdkRefusal } from "./errors.mjs";

const json = (name) => JSON.parse(readFileSync(new URL(`../gen/${name}`, import.meta.url), "utf8"));
export const loadManifest = () => json("sdk-manifest.json");
export const loadCoordOps = () => json("coord-op-index.json");

const TYPE = { string: (v) => typeof v === "string", number: (v) => typeof v === "number", integer: Number.isInteger, boolean: (v) => typeof v === "boolean", array: Array.isArray, object: (v) => v !== null && typeof v === "object" && !Array.isArray(v) };

/** what is wrong with `args` against a schema's top level: missing required, unknown (when closed), wrong type, outside enum */
export function argProblems(schema, args) {
  const props = schema?.properties ?? {};
  const a = args ?? {};
  const missing = (schema?.required ?? []).filter((k) => a[k] === undefined);
  const unknown = schema?.additionalProperties === false ? Object.keys(a).filter((k) => !(k in props)) : [];
  const wrong = Object.entries(a).filter(([k, v]) => {
    const p = props[k];
    if (!p || v === undefined) return false;
    const types = [p.type].flat().filter(Boolean);
    if (types.length && !types.some((t) => TYPE[t]?.(v) ?? true)) return true;
    return Array.isArray(p.enum) && !p.enum.includes(v);
  }).map(([k]) => k);
  return missing.length || unknown.length || wrong.length ? { missing, unknown, wrong } : null;
}

/** a path template with its {params} filled (each encoded); a missing one is a refusal */
export function fillPath(path, params = {}, op = null) {
  const missing = [];
  const out = path.replace(/\{([a-z0-9_]+)\}/gi, (_, k) => {
    if (params[k] === undefined || params[k] === null || params[k] === "") { missing.push(k); return ""; }
    return encodeURIComponent(String(params[k]));
  });
  if (missing.length) throw sdkRefusal("bad_arguments", { missing, unknown: [], wrong: [] }, op);
  return out;
}

export class Ops {
  constructor(manifest = loadManifest(), coordOps = loadCoordOps()) {
    this.manifest = manifest;
    this.routes = new Map(manifest.routes.map((r) => [r.op, r]));
    this.tools = new Map(manifest.tools.map((t) => [t.name, t]));
    this.sellers = new Map(manifest.sellers.map((s) => [s.id, s]));
    this.venue = new Map(manifest.venue_calls.map((c) => [c.op, c]));
    this.coord = coordOps.rows;
  }
  route(op) { const r = this.routes.get(op); if (!r) throw sdkRefusal("not_in_manifest", { route: op }); return r; }
  /** a route by its method and path, for a verb the deck serves but has not named yet */
  routeAt(method, path) {
    const r = [...this.routes.values()].find((x) => x.method === method && x.path === path);
    if (!r) throw sdkRefusal("not_in_manifest", { method, path });
    return r;
  }
  tool(name, seller = null) {
    const t = this.tools.get(name);
    if (!t) throw sdkRefusal("not_in_manifest", { tool: name });
    if (seller && !this.seller(seller).tools.includes(name)) throw sdkRefusal("not_served", { tool: name, seller });
    return t;
  }
  seller(id) { const s = this.sellers.get(id); if (!s) throw sdkRefusal("not_in_manifest", { seller: id }); return s; }
  venueCall(op) { const c = this.venue.get(op); if (!c) throw sdkRefusal("not_in_manifest", { venue: op }); return c; }
  /** a coord operation by its name and method, as coord's op index lists it */
  coordOp(name, method) {
    const r = this.coord.find((x) => x.name === name && x.method === method);
    if (!r) throw sdkRefusal("not_in_manifest", { coord: name, method });
    return { ...r, path: r.op.slice(r.op.indexOf(" ") + 1) };
  }
}
