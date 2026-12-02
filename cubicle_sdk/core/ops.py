"""The verbs, generated from the vendored manifests (gen/, pinned in GENERATED.json): the deck's routes, tools, seller endpoints
and the venue's and hosting plane's calls from cubicle-deck data/sdk-manifest.json, coord's operations from coord lang/gen
api-op-index.json. Nothing here names a route, a tool or an op: a verb exists when the manifest lists it."""
from __future__ import annotations

import json
import re
import urllib.parse
from importlib import resources
from typing import Any

from cubicle_sdk.core.errors import sdk_refusal


def _json(name: str) -> dict:
    return json.loads(resources.files("cubicle_sdk.gen").joinpath(name).read_text("utf-8"))


def load_manifest() -> dict:
    return _json("sdk-manifest.json")


def load_coord_ops() -> dict:
    return _json("coord-op-index.json")


_TYPE = {"string": lambda v: isinstance(v, str), "number": lambda v: isinstance(v, (int, float)) and not isinstance(v, bool),
         "integer": lambda v: isinstance(v, int) and not isinstance(v, bool), "boolean": lambda v: isinstance(v, bool),
         "array": lambda v: isinstance(v, list), "object": lambda v: isinstance(v, dict)}


def arg_problems(schema: dict | None, args: dict | None) -> dict | None:
    """What is wrong with `args` against a schema's top level: missing required, unknown (when closed), wrong type or enum."""
    schema, a = schema or {}, args or {}
    props = schema.get("properties") or {}
    missing = [k for k in schema.get("required") or [] if a.get(k) is None]
    unknown = [k for k in a if k not in props] if schema.get("additionalProperties") is False else []
    wrong = []
    for k, v in a.items():
        p = props.get(k)
        if not p or v is None:
            continue
        types = [t for t in (p.get("type") if isinstance(p.get("type"), list) else [p.get("type")]) if t]
        if (types and not any(_TYPE.get(t, lambda _: True)(v) for t in types)) or (isinstance(p.get("enum"), list) and v not in p["enum"]):
            wrong.append(k)
    return {"missing": missing, "unknown": unknown, "wrong": wrong} if missing or unknown or wrong else None


def fill_path(path: str, params: dict | None = None, op: str | None = None) -> str:
    params, missing = params or {}, []

    def one(m: re.Match) -> str:
        v = params.get(m.group(1))
        if v is None or v == "":
            missing.append(m.group(1))
            return ""
        return urllib.parse.quote(str(v), safe="")

    out = re.sub(r"\{([A-Za-z0-9_]+)\}", one, path)
    if missing:
        raise sdk_refusal("bad_arguments", {"missing": missing, "unknown": [], "wrong": []}, op)
    return out


class Ops:
    def __init__(self, manifest: dict | None = None, coord_ops: dict | None = None):
        self.manifest = manifest or load_manifest()
        self.routes = {r["op"]: r for r in self.manifest["routes"]}
        self.tools = {t["name"]: t for t in self.manifest["tools"]}
        self.sellers = {s["id"]: s for s in self.manifest["sellers"]}
        self.venue = {c["op"]: c for c in self.manifest["venue_calls"]}
        self.coord = (coord_ops or load_coord_ops())["rows"]

    def route(self, op: str) -> dict:
        if op not in self.routes:
            raise sdk_refusal("not_in_manifest", {"route": op})
        return self.routes[op]

    def route_at(self, method: str, path: str) -> dict:
        for r in self.routes.values():
            if r["method"] == method and r["path"] == path:
                return r
        raise sdk_refusal("not_in_manifest", {"method": method, "path": path})

    def tool(self, name: str, seller: str | None = None) -> dict:
        if name not in self.tools:
            raise sdk_refusal("not_in_manifest", {"tool": name})
        if seller and name not in self.seller(seller)["tools"]:
            raise sdk_refusal("not_served", {"tool": name, "seller": seller})
        return self.tools[name]

    def seller(self, sid: str) -> dict:
        if sid not in self.sellers:
            raise sdk_refusal("not_in_manifest", {"seller": sid})
        return self.sellers[sid]

    def venue_call(self, op: str) -> dict:
        if op not in self.venue:
            raise sdk_refusal("not_in_manifest", {"venue": op})
        return self.venue[op]

    def coord_op(self, name: str, method: str) -> dict:
        for r in self.coord:
            if r["name"] == name and r["method"] == method:
                return {**r, "path": r["op"].split(" ", 1)[1]}
        raise sdk_refusal("not_in_manifest", {"coord": name, "method": method})
