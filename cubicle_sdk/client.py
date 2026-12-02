"""CubicleClient: the one circuit an outside trading agent uses to manage its agents. Every call is a verb of the vendored
manifest (core/ops.py) sent through the one transport (core/transport.py); the modules name the product's verbs.

    from cubicle_sdk.client import CubicleClient
    c = CubicleClient(key=os.environ["CUBICLE_KEY"])
    c.book.start()                              # the book path, no key needed
    c.rehearse.rehearse(script, market=m)       # metered on the key
    c.close.close(name)                         # 409 position_open while a position is open
"""
from __future__ import annotations

import json
from typing import Any

from cubicle_sdk.core.errors import refusal_of, sdk_refusal
from cubicle_sdk.core.ops import Ops, arg_problems, fill_path
from cubicle_sdk.core.transport import Send, Transport
from cubicle_sdk.modules import arm, book, close, hosting, register, rehearse, scripts, tools
from cubicle_sdk.modules import key as key_module

AUTH_OF_ACCESS = {"anonymous": None, "key": "bearer", "optional": "optional", "session": "session"}


class _Verbs:
    """A namespace of generated verbs: c.op.agentClose(body={...}), c.call.script_validate(script=...)."""

    def __init__(self, names, make):
        for n in names:
            setattr(self, n, make(n))


class CubicleClient:
    def __init__(self, key: str | None = None, coord_key: str | None = None, hosts: dict | None = None, send: Send | None = None,
                 timeout: float = 120.0, ops: Ops | None = None):
        self.ops = ops or Ops()
        m = self.ops.manifest
        self.transport = Transport({**m["hosts"], **(hosts or {})}, {"cubicle": key, "coord": coord_key}, send=send, timeout=timeout,
                                   session_cookie=m["auth"]["session"]["cookie"])
        self._rpc_id = 0
        self.op = _Verbs(self.ops.routes, lambda op: lambda **kw: self.route(op, **kw))
        self.call = _Verbs(self.ops.tools, lambda name: lambda seller=None, **args: self.tool(name, args, seller=seller))
        self.register, self.key, self.tools = register.Register(self), key_module.Key(self), tools.Tools(self)
        self.rehearse, self.book, self.hosting = rehearse.Rehearse(self), book.Book(self), hosting.Hosting(self)
        self.scripts, self.arm, self.close = scripts.Scripts(self), arm.Arm(self), close.Close(self)

    @property
    def signed_in(self) -> bool:
        return self.transport.signed_in

    def __repr__(self) -> str:
        return f"CubicleClient({self.transport!r})"

    def route(self, op: str, params: dict | None = None, query: dict | None = None, body: Any = None) -> Any:
        """One deck route by its operationId: path and query params checked, the body checked against its schema."""
        return self._route_call(self.ops.route(op), params, query, body)

    def route_at(self, method: str, path: str, params: dict | None = None, query: dict | None = None, body: Any = None) -> Any:
        return self._route_call(self.ops.route_at(method, path), params, query, body)

    def _route_call(self, r: dict, params: dict | None, query: dict | None, body: Any) -> Any:
        params, query = params or {}, query or {}
        missing = [p["name"] for p in r["params"] if p["required"] and (params if p["in"] == "path" else query).get(p["name"]) is None]
        problems = arg_problems(r["body"], body) if r["body"] and body is not None else (
            {"missing": r["body"]["required"], "unknown": [], "wrong": []} if r["body"] and body is None and r["body"].get("required") else None)
        if missing or problems:
            p = problems or {"missing": [], "unknown": [], "wrong": []}
            raise sdk_refusal("bad_arguments", {"missing": missing + p["missing"], "unknown": p["unknown"], "wrong": p["wrong"]}, r["op"])
        _, out, _ = self.transport.send(r["host"], fill_path(r["path"], params, r["op"]), r["method"], query=query, body=body,
                                        auth=AUTH_OF_ACCESS[r["access"]], op=r["op"])
        return out

    def rpc(self, method: str, params: Any = None, seller: str | None = None) -> Any:
        """One JSON-RPC call to the deck's MCP server, or to one seller's endpoint."""
        self._rpc_id += 1
        path = self.ops.seller(seller)["path"] if seller else self.ops.manifest["mcp"]["path"]
        status, out, _ = self.transport.send("deck", path, "POST", auth="optional", op=method, accept="application/json, text/event-stream",
                                             body={"jsonrpc": "2.0", "id": self._rpc_id, "method": method, **({"params": params} if params is not None else {})})
        if isinstance(out, dict) and out.get("error"):
            raise refusal_of(status, out, method)
        return out.get("result") if isinstance(out, dict) else out

    def tool(self, name: str, args: dict | None = None, seller: str | None = None) -> Any:
        """One tool: it must be in the manifest (and on the seller, when one is named), its arguments must fit its schema."""
        args = args or {}
        t = self.ops.tool(name, seller)
        problems = arg_problems(t["input"], args)
        if problems:
            raise sdk_refusal("bad_arguments", problems, name)
        if t["access"] == "key" and not self.signed_in:
            raise sdk_refusal("no_key", {"tool": name}, name)
        res = self.rpc("tools/call", {"name": name, "arguments": args}, seller=seller) or {}
        text = "\n".join(c.get("text", "") for c in res.get("content", []) if c.get("type") == "text")
        try:
            out: Any = json.loads(text)
        except ValueError:
            out = text
        if res.get("isError"):
            status = out.get("status") if isinstance(out, dict) and isinstance(out.get("status"), int) else 200
            raise refusal_of(status, out if isinstance(out, dict) else {"ok": False, "error": out}, name)
        return out

    def venue(self, op: str, params: dict | None = None, query: dict | None = None, body: Any = None) -> Any:
        """One call on the venue's book or the hosting plane, as the deck's book onboarding states it."""
        c, query = self.ops.venue_call(op), query or {}
        missing = [k for k in c["query"] if query.get(k) is None]
        if missing:
            raise sdk_refusal("bad_arguments", {"missing": missing, "unknown": [], "wrong": []}, op)
        auth = ("x-api-key" if c["auth"]["header"] == "x-api-key" else "bearer") if c["auth"] else None
        _, out, _ = self.transport.send(c["host"], fill_path(c["path"], params, op), c["method"], query=query, body=body, auth=auth, op=op)
        return out

    def coord(self, name: str, method: str, query: dict | None = None, body: Any = None, auth: str | None = None) -> Any:
        """One coord operation by name and method (coord's op index); auth "x-api-key" sends the coord tenant key."""
        o = self.ops.coord_op(name, method)
        _, out, _ = self.transport.send("coord", o["path"], method, query=query, body=body, auth=auth, op=o["op"])
        return out
