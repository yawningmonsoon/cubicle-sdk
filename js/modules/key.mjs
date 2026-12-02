// key: what the key opens, what it used, and a fresh key in its place (the deck's rotate takes the session, signed in with the key).
import { hideKeys } from "./hide.mjs";

export const key = (c) => ({
  /** the tier, the plan and every capability with whether it is open */
  account: () => c.tool("account"),
  /** the key's metered usage */
  usage: () => c.route("meter"),
  /** a fresh key; the previous one stops at that instant. The confirmation word is the one the route's schema names. */
  async rotate() {
    const confirm = c.ops.route("rotateKey").body?.properties?.confirm?.enum?.[0];
    const b = await c.route("rotateKey", { body: { confirm } });
    c.transport.setKey("cubicle", b.api_key);
    return hideKeys(b, ["api_key"]);
  },
});
