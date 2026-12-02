"""Replays recorded and composed fixtures (../fixtures) as the transport's send: no network. Every request is kept in `seen`
with its headers, so a test can say which credential went to which host; a request no fixture answers is unreachable."""
from __future__ import annotations

import json
import urllib.parse
from pathlib import Path

from cubicle_sdk.core.errors import sdk_refusal

FIXTURES = Path(__file__).resolve().parent.parent / "fixtures"


def fixture(fid: str) -> dict:
    p = FIXTURES / f"{fid}.json"
    return json.loads((p if p.exists() else FIXTURES / "composed" / f"{fid}.json").read_text("utf-8"))


def replay(hosts: dict, ids: list[str], seen: list | None = None):
    fx = [fixture(i) for i in ids]
    seen = seen if seen is not None else []

    def send(method, url, headers, body, timeout, follow):
        u = urllib.parse.urlsplit(url)
        seen.append({"url": url, "host": u.netloc, "method": method, "headers": dict(headers), "body": json.loads(body) if body else None, "follow": follow})
        for f in fx:
            b = urllib.parse.urlsplit(hosts[f["request"]["host"]])
            if (u.scheme, u.netloc) == (b.scheme, b.netloc) and u.path == b.path.rstrip("/") + f["request"]["path"] and method == f["request"]["method"]:
                r = f["response"]
                hs = [("content-type", r.get("content_type") or "application/json")] + [("set-cookie", c) for c in r.get("set_cookie", [])]
                raw = r["body"] if isinstance(r["body"], str) else json.dumps(r["body"])
                return r["status"], hs, raw.encode()
        raise sdk_refusal("unreachable", {"cause": "no_fixture"})

    return send
