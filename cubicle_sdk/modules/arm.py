"""arm: a tenant vault's arm state (coord GET /v1/vault/arm, no key) and the unsigned VaultArm its owner signs in their own
wallet. The SDK never signs and never sends an arm: arming is the owner's act. The typed data's domain, types and field names
are the ones the state answer serves."""
from __future__ import annotations

import time

from cubicle_sdk.core.errors import sdk_refusal

DAY = 86_400


class Arm:
    def __init__(self, c):
        self._c = c

    def state(self, vault: str, balances: bool = False) -> dict:
        return self._c.coord("vault/arm", "GET", query={"vault": vault, **({"balances": 1} if balances else {})})

    def message(self, vault: str, expires: int, armed: bool = True, state: dict | None = None, now: int | None = None) -> dict:
        """The EIP-712 typed data (eth_signTypedData_v4 shape) for arming or disarming; `now` in unix seconds."""
        now = int(time.time()) if now is None else now
        s = state if state is not None else self.state(vault)
        e = s.get("eip712") or {}
        if not e.get("domain") or not e.get("primaryType") or not (e.get("types") or {}).get(e["primaryType"]):
            raise sdk_refusal("not_served", {"field": "eip712"}, "vault/arm")
        if not isinstance(expires, int) or isinstance(expires, bool):
            raise sdk_refusal("bad_arguments", {"missing": [], "unknown": [], "wrong": ["expires"]}, "vault/arm")
        max_days = s.get("max_days") if isinstance(s.get("max_days"), int) else None
        if armed and (expires <= now or (max_days is not None and expires > now + max_days * DAY)):
            raise sdk_refusal("bad_arguments", {"missing": [], "unknown": [], "wrong": ["expires"], "max_days": max_days}, "vault/arm")
        values = {"vault": s.get("vault") or vault, "armed": armed, "policy": s.get("policy_hash"), "expires": expires, "nonce": s.get("next_nonce")}
        fields = [f["name"] for f in e["types"][e["primaryType"]]]
        absent = [f for f in fields if values.get(f) is None]
        if absent:
            raise sdk_refusal("not_served", {"fields": absent}, "vault/arm")
        return {"domain": e["domain"], "types": e["types"], "primaryType": e["primaryType"], "message": {f: values[f] for f in fields}}
