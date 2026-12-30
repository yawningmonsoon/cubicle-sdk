"""One refusal type for every door the SDK calls, carrying the server's own code, read from the answer's fields and never from
its words:

    { ok: false, code: "<code>" }               a refusal that names its code
    { ok: false, error: "<code>" }              the book's and the hosting plane's shape, passed through by the deck
    { jsonrpc, error: { code: <int>, data } }   a JSON-RPC refusal: rpc is its integer, data.code its code when it has one

A refusal whose answer names no code has code None: route on status and op then. `reason` is set only when the SDK itself
refused, from the closed set REASONS.
"""
from __future__ import annotations

import re
from typing import Any

REASONS = frozenset({"unreachable", "not_json", "key_host", "not_https", "redirect", "no_key", "key_file_open", "not_in_manifest", "bad_arguments", "not_served"})
_CODE = re.compile(r"^[a-z][a-z0-9_]{2,63}$")


def _str(v: Any) -> str | None:
    return v if isinstance(v, str) and v.strip() else None


def _obj(v: Any) -> dict | None:
    return v if isinstance(v, dict) else None


def code_of(body: Any) -> str | None:
    """The server's code in an answer, or None: a whole field value of code shape, never a word inside a sentence."""
    b = _obj(body)
    if not b:
        return None
    e = _obj(b.get("error")) or {}
    for v in (b.get("code"), (_obj(e.get("data")) or {}).get("code"), e.get("code"), b.get("error")):
        if isinstance(v, str) and _CODE.match(v):
            return v
    return None


class CubicleError(Exception):
    def __init__(self, status: int = 0, code: str | None = None, rpc: int | None = None, reason: str | None = None, op: str | None = None,
                 message: str | None = None, next_step: Any = None, body: Any = None, facts: dict | None = None):
        super().__init__(message or code or reason or (f"rpc {rpc}" if rpc is not None else f"http {status}"))
        self.status, self.code, self.rpc, self.reason, self.op, self.next, self.body, self.facts = status, code, rpc, reason, op, next_step, body, facts

    def is_(self, x: Any) -> bool:
        """Whether this refusal is `x`: the server's code, the JSON-RPC integer, or the SDK's reason."""
        return x in (self.code, self.rpc, self.reason)

    def to_dict(self) -> dict:
        return {"status": self.status, "code": self.code, "rpc": self.rpc, "reason": self.reason, "op": self.op, "message": str(self), "next": self.next, "facts": self.facts}


def sdk_refusal(reason: str, facts: dict | None = None, op: str | None = None) -> CubicleError:
    return CubicleError(reason=reason, facts=facts, op=op, message=reason)


def refusal_of(status: int, body: Any, op: str | None = None) -> CubicleError:
    b = _obj(body) or {}
    e = _obj(b.get("error")) or {}
    rpc = e.get("code") if isinstance(e.get("code"), int) else None
    code = code_of(body)
    err = _str(b.get("error"))
    words = _str(e.get("message")) or (err if err and err != code else None) or _str(b.get("message")) or _str(b.get("why")) or _str(b.get("say_to_trader"))
    nxt = (_obj(e.get("data")) or {}).get("next") or b.get("next") or b.get("mcp_move")
    return CubicleError(status=status, code=code, rpc=rpc, op=op, message=words, next_step=nxt, body=body)
