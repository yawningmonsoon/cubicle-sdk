// register: a Cubicle key from the deck's join (the one key of every Cubicle door), or a coord tenant key from coord's register
// (coord's own /v1 only). The client holds the key it got; persisting it is the caller's (saveKey in index.mjs).
import { hideKeys } from "./hide.mjs";

export const register = (c) => ({
  /** the join limits and the name rule, no key */
  describe: () => c.route("describeJoin"),
  /** mint a Cubicle principal and its key, once; extra fields go as the deck's join takes them */
  async join(name, extra = {}) {
    const b = await c.route("join", { body: { name, ...extra } });
    c.transport.setKey("cubicle", b.api_key);
    return hideKeys(b, ["api_key"]);
  },
  /** a coord tenant with its keys (coord POST /v1/register); the live key opens coord /v1, never a Cubicle door */
  async coord(body = {}) {
    const b = await c.coord("register", "POST", { body });
    c.transport.setKey("coord", b.api_key ?? null);
    return hideKeys(b, ["api_key", "keys"]);
  },
});
