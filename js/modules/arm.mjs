// arm: a tenant vault's arm state (coord GET /v1/vault/arm, no key) and the unsigned VaultArm its owner signs in their own wallet.
// The SDK never signs and never sends an arm: arming is the owner's act. The typed data's domain, types and field names are the
// ones the state answer serves.
import { sdkRefusal } from "../core/errors.mjs";

const DAY = 86_400;

export const arm = (c) => ({
  state: (vault, { balances = false } = {}) => c.coord("vault/arm", "GET", { query: { vault, ...(balances ? { balances: 1 } : {}) } }),
  /** the EIP-712 typed data (eth_signTypedData_v4 shape) for arming (armed true) or disarming; `now` in unix seconds */
  async message({ vault, armed = true, expires, state = null, now = Math.floor(Date.now() / 1000) }) {
    const s = state ?? await c.arm.state(vault);
    const e = s?.eip712;
    if (!e?.domain || !e?.primaryType || !e?.types?.[e.primaryType]) throw sdkRefusal("not_served", { field: "eip712" }, "vault/arm");
    if (!Number.isInteger(expires)) throw sdkRefusal("bad_arguments", { missing: [], unknown: [], wrong: ["expires"] }, "vault/arm");
    const maxDays = Number.isInteger(s.max_days) ? s.max_days : null;
    if (armed && (expires <= now || (maxDays !== null && expires > now + maxDays * DAY))) throw sdkRefusal("bad_arguments", { missing: [], unknown: [], wrong: ["expires"], max_days: maxDays }, "vault/arm");
    const values = { vault: s.vault ?? vault, armed, policy: s.policy_hash, expires, nonce: s.next_nonce };
    const fields = e.types[e.primaryType].map((f) => f.name);
    const absent = fields.filter((f) => values[f] === undefined || values[f] === null);
    if (absent.length) throw sdkRefusal("not_served", { fields: absent }, "vault/arm");
    return { domain: e.domain, types: e.types, primaryType: e.primaryType, message: Object.fromEntries(fields.map((f) => [f, values[f]])) };
  },
});
