// Replays recorded and composed fixtures (../../fixtures) as fetch: no network. Every request is kept in `seen` with its headers,
// so a test can say which credential went to which host; a request no fixture answers fails as an unreachable host would.
import { existsSync, readFileSync } from "node:fs";

const at = (p) => new URL(`../../fixtures/${p}`, import.meta.url);
export const fixture = (id) => JSON.parse(readFileSync(existsSync(at(`${id}.json`)) ? at(`${id}.json`) : at(`composed/${id}.json`), "utf8"));

export function replay(hosts, ids, seen = []) {
  const fx = ids.map(fixture);
  return async (url, init = {}) => {
    const u = new URL(url);
    const method = init.method ?? "GET";
    seen.push({ url, host: u.host, method, headers: { ...(init.headers ?? {}) }, body: init.body ? JSON.parse(init.body) : undefined, redirect: init.redirect });
    const f = fx.find((x) => {
      const base = new URL(hosts[x.request.host]);
      return u.origin === base.origin && u.pathname === `${base.pathname.replace(/\/+$/, "")}${x.request.path}` && method === x.request.method;
    });
    if (!f) throw new TypeError("fetch failed", { cause: { code: "NO_FIXTURE" } });
    const headers = new Headers({ "content-type": f.response.content_type ?? "application/json" });
    for (const c of f.response.set_cookie ?? []) headers.append("set-cookie", c);
    return new Response(typeof f.response.body === "string" ? f.response.body : JSON.stringify(f.response.body), { status: f.response.status, headers });
  };
}
