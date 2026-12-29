"""cubicle_sdk.mcp — the Cubicle MCP server from Python or a terminal, stdlib only.

One server carries the whole product for agents: https://cubicle.algotrada.com/deck/api/mcp (streamable HTTP, JSON-RPC 2.0).
Listing its tools needs no key. Calling one needs a Cubicle key as the bearer; a free key is minted once by `join`.

    from cubicle_sdk.mcp import Cubicle
    c = Cubicle.join("my-agent")                      # once: mints a free key, saves it to ~/.cubicle/key (0600)
    c = Cubicle()                                     # afterwards: reads CUBICLE_KEY or ~/.cubicle/key
    d = c.reverse(open("strategy.pine").read())       # the dossier: observed / inferred / unknown, the checklist, the ceiling
    c.call("tape", market="BTC", tf="1h", **{"from": "2026-10-10T00:00:00Z", "to": "2026-10-11T00:00:00Z"})

    python -m cubicle_sdk.mcp join my-agent
    python -m cubicle_sdk.mcp tools
    python -m cubicle_sdk.mcp reverse strategy.pine
    python -m cubicle_sdk.mcp call workflow_read text="On NQ 5m, go long when price breaks above the opening range high"

The key is an identity and a login. It is read from the environment or a 0600 file, sent only to the server's own
host as the bearer, and never printed, logged or put in an error by this module.
"""
from __future__ import annotations

import json
import os
import stat
import sys
from pathlib import Path
from typing import Any

from cubicle_sdk import __version__
from cubicle_sdk.client import CubicleClient
from cubicle_sdk.core.errors import CubicleError, sdk_refusal
from cubicle_sdk.core.ops import Ops
from cubicle_sdk.core.transport import Send

_OPS = Ops()
_M = _OPS.manifest
URL = _M["hosts"]["deck"] + _M["mcp"]["path"]
PROTOCOL = _M["mcp"]["protocol"]
KEY_FILE = Path.home() / ".cubicle" / "key"
_CONNECT = json.loads((Path(__file__).parent / "gen" / "connect.json").read_text())
CLIENTS = list(_CONNECT["clients"])
_MAY = {"accept_parts", "choose_coverage"}

__all__ = ["Cubicle", "CubicleError", "read_key", "save_key", "redeem", "render", "render_run", "render_path", "connect", "CLIENTS", "main", "URL", "PROTOCOL", "KEY_FILE"]


def _deck(url: str) -> str:
    path = _M["mcp"]["path"]
    return url[: -len(path)] if url.endswith(path) else url


def read_key(path: Path | None = None) -> str | None:
    """CUBICLE_KEY, else the key file. A key file other users can read is refused rather than used."""
    path = path or KEY_FILE
    env = os.environ.get("CUBICLE_KEY", "").strip()
    if env:
        return env
    try:
        mode = path.stat().st_mode
    except OSError:
        return None
    if mode & (stat.S_IRWXG | stat.S_IRWXO):
        raise sdk_refusal("key_file_open", {"path": str(path)})
    return path.read_text().strip() or None


def save_key(key: str, path: Path | None = None) -> Path:
    path = path or KEY_FILE
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        f.write(key + "\n")
    os.chmod(path, 0o600)
    return path


class Cubicle:
    """The MCP-first face of CubicleClient (join, reverse, read, reconstruct), on the same transport and manifest."""

    def __init__(self, key: str | None = None, url: str | None = None, timeout: float = 120.0, send: Send | None = None):
        self.url, self.timeout = url or os.environ.get("CUBICLE_URL") or URL, timeout
        self.client = CubicleClient(key=key if key is not None else read_key(), hosts={"deck": _deck(self.url)}, send=send, timeout=timeout, ops=_OPS)

    def __repr__(self) -> str:  # never the key
        return f"Cubicle(url={self.url!r}, signed_in={self.client.signed_in})"

    def rpc(self, method: str, params: dict | None = None) -> Any:
        return self.client.rpc(method, params)

    def initialize(self) -> dict:
        return self.rpc("initialize", {"protocolVersion": PROTOCOL, "capabilities": {}, "clientInfo": {"name": "cubicle-sdk", "version": __version__}})

    def tools(self) -> list[dict]:
        """Every tool the server serves, with its description and input schema. No key needed."""
        return self.client.tools.list()

    def call(self, name: str, /, **arguments: Any) -> Any:
        """Call one tool. Returns its JSON when the tool answered JSON, else its text. A refusal raises CubicleError."""
        return self.client.tool(name, arguments)

    def reverse(self, posted: str) -> dict:
        """Reverse-engineer what was posted (a rule in words, a Pine script, a transcript): the dossier."""
        return self.call("reverse", text=posted)

    def read(self, rule: str) -> dict:
        """The studio's deterministic reader: the seven parts from the trader's own words, and what is missing."""
        return self.call("workflow_read", text=rule)

    def account(self) -> dict:
        return self.call("account")

    def path(self) -> dict:
        """The agent's path as the server reads it for this key: every step with its state, and the one call to make now."""
        return self.call("agent_start")

    def reconstruct(self, rule: str, market: str | None = None, accept: bool = False) -> dict:
        """Reconstruct a rule: read, the studio's moves, forge, rehearse on the last week of real bars. `accept` is the caller's
        to give. A studio gate is a refusal whose answer carries studio_state; its mcp_move is the move that is open.
        Returns {dossier, read, forge, rehearsal}, or {..., stopped, open_move} when a gate is not the caller's to pass."""
        out: dict = {"dossier": self.reverse(rule), "read": self.read(rule)}
        if not out["read"]["ready"]:
            return {**out, "stopped": "missing", "missing": out["read"]["missing"]}
        self.call("studio_move", move="reset")
        forged = None
        for _ in range(6):
            try:
                forged = self.call("forge", intent=rule)
                break
            except CubicleError as e:
                if not (isinstance(e.body, dict) and "studio_state" in e.body):
                    raise
                nxt = e.next or {}
                alt = nxt.get("without_jev") or {}
                if (alt.get("arguments") or {}).get("move") in _MAY:
                    nxt = alt
                if not accept or nxt.get("tool") != "studio_move" or (nxt.get("arguments") or {}).get("move") not in _MAY:
                    return {**out, "stopped": str(e), "open_move": nxt or None}
                self.call(nxt["tool"], **nxt["arguments"])
        if not forged or not forged.get("seed_hash"):
            return {**out, "stopped": "no_machine"}
        out["forge"] = forged
        out["rehearsal"] = self.call("rehearse", seed_hash=forged["seed_hash"], **({"market": market} if market else {}))
        return out

    @classmethod
    def join(cls, name: str, wallet: str | None = None, url: str | None = None, save: bool = True, code: str | None = None, send: Send | None = None) -> "Cubicle":
        """Mint a free key and, by default, save it 0600. The key is shown by the server once; this method never prints it."""
        c = cls(key="", url=url, send=send)
        b = c.client.register.join(name, **({"wallet": wallet} if wallet else {}), **({"code": code} if code else {}))
        c.name, c.agent_id, c.code = b.get("name"), b.get("agent_id"), b.get("code")
        if save:
            save_key(b.api_key)
        return c


def redeem(code: str, key: str | None = None, url: str | None = None, send: Send | None = None) -> dict:
    """Redeem a shared code for the account the key belongs to: more free turns until its end date. The deck serves POST /jury
    with the session but its OpenAPI does not list it yet, so this is the one call made by path rather than by a manifest verb."""
    c = CubicleClient(key=key if key is not None else read_key(), hosts={"deck": _deck(url or os.environ.get("CUBICLE_URL") or URL)}, send=send, ops=_OPS)
    _, out, _ = c.transport.send("deck", "/jury", "POST", body={"code": code}, auth="session", op="jury")
    return out


def render(d: dict) -> str:
    """A dossier as plain text: counts and the checklist first, then every finding (none cut off)."""
    if d.get("schema") != "strategy-dossier.v1":
        return json.dumps(d, indent=2)
    mark = {"observation": "OBSERVED", "inference": "INFERRED", "unknown": "UNKNOWN "}
    tick = {"answered": "[x]", "partial": "[~]", "unresolved": "[ ]"}
    c = d["counts"]
    out = [f"target   {d['target']['kind']}  (first tool: {d['target']['first']})",
           f"findings {c['observation']} observed · {c['inference']} inferred · {c['unknown']} unknown",
           f"ceiling  {d['max_claim']}", "", "checklist"]
    out += [f"  {tick[i['status']]} {i['q']:<34} {' '.join(i['by'])}" for i in d["checklist"]]
    out += ["", "findings"]
    for f in d["findings"]:
        out.append(f"  {f['id']:<4} {mark[f['kind']]}  {f['text']}" + (f"\n       settles it: {f['needs']}" if f.get("needs") else ""))
    return "\n".join(out)


def render_run(r: dict) -> str:
    """A reconstruction as plain text: the dossier, then the build and the rehearsal, or where it stopped."""
    head = render(r["dossier"]) + "\n\n"
    if r.get("stopped"):
        return head + f"stopped  {r['stopped']}" + (f": {', '.join(r['missing'])}" if r.get("missing") else "") + (f"\nthe open move: {json.dumps(r['open_move'])}" if r.get("open_move") else "")
    h = (r["rehearsal"].get("rehearsal") or {})
    return head + "\n".join([f"forged   {r['forge']['seed_hash'][:16]}…", f"rehearse {h.get('receipts')} trades in {h.get('hours')} h of real bars · sum {h.get('sumR')}R",
                              f"gate     {r['rehearsal'].get('gate')}", f"means    {r['rehearsal'].get('means')}"])


def connect(client: str, url: str | None = None) -> dict:
    """The MCP setup of one coding agent: the file and its text. The key stays in the environment: the text names the variable."""
    c = _CONNECT["clients"].get(client)
    if not c:
        raise sdk_refusal("bad_arguments", {"client": client, "clients": CLIENTS})
    return {"client": client, "title": c["title"], "file": c["file"], "text": c["text"].replace("{url}", url or os.environ.get("CUBICLE_URL") or URL), "env": _CONNECT["env"]}


def render_path(p: dict) -> str:
    """The agent's path as plain text: every step with its state, then the next call."""
    mark = {"done": "[x]", "now": "[>]", "next": "[ ]", "locked": "[-]"}
    nxt = p.get("next_step") or {}
    now = next((s for s in p["steps"] if s["id"] == nxt.get("step")), None)
    out = [f"{mark.get(s['state'], '[ ]')} {s['id']:<11} {s['what']}" for s in p["steps"]]
    if nxt:
        out += ["", f"next     {nxt['why']}"]
    if now and now["id"] == "register":
        out.append("run      cubicle join <name>")
    elif now and now.get("mcp"):
        args = "".join(f" {k}={json.dumps(v, separators=(',', ':'))}" for k, v in (now["mcp"].get("arguments") or {}).items())
        out.append(f"run      cubicle call {now['mcp']['tool']}{args}")
    return "\n".join(out)


def _short(p: Path) -> str:
    try:
        return "~/" + str(p.relative_to(Path.home()))
    except ValueError:
        return str(p)


def _coerce(v: str) -> Any:
    try:
        return json.loads(v)
    except ValueError:
        return v


def main(argv: list[str] | None = None) -> int:
    a = list(sys.argv[1:] if argv is None else argv)
    usage = f"usage: cubicle join <name> [wallet] [--code CODE] | connect <{'|'.join(CLIENTS)}> | next [--json] | redeem <CODE> | tools | reverse <file|-> [--json] | reconstruct <file> [--market M] [--accept] [--json] | call <tool> [key=value ...]"
    if not a or a[0] in ("-h", "--help"):
        print(usage)
        return 0
    try:
        if a[0] == "join" and len(a) >= 2:
            code = a[a.index("--code") + 1] if "--code" in a and a.index("--code") + 1 < len(a) else None
            rest = [x for i, x in enumerate(a[2:], 2) if x != "--code" and a[i - 1] != "--code"]
            c = Cubicle.join(a[1], rest[0] if rest else None, code=code)
            print(json.dumps({"ok": True, "name": c.name, "agent_id": c.agent_id, "key_saved_to": _short(KEY_FILE), "key_printed": False, **({"code": c.code} if c.code else {})}))
        elif a[0] == "redeem" and len(a) >= 2:
            print(json.dumps(redeem(a[1])))
        elif a[0] == "connect" and len(a) >= 2 and a[1] in CLIENTS:
            c = connect(a[1])
            print(f'# {c["title"]}: add to {c["file"]}\n{c["text"]}\n\n# the key, in the shell that starts {c["title"]}\nexport {c["env"]}="$(cat ~/.cubicle/key)"')
        elif a[0] == "next":
            p = Cubicle().path()
            print(json.dumps(p) if "--json" in a else render_path(p))
        elif a[0] == "tools":
            for t in Cubicle(key="").tools():
                print(f"{t['name']:<16} {t.get('description', '').split('. ')[0][:110]}")
        elif a[0] == "reverse" and len(a) >= 2:
            posted = sys.stdin.read() if a[1] == "-" else Path(a[1]).read_text()
            d = Cubicle().reverse(posted)
            print(json.dumps(d) if "--json" in a else render(d))
        elif a[0] == "reconstruct" and len(a) >= 2:
            market = a[a.index("--market") + 1] if "--market" in a and a.index("--market") + 1 < len(a) else None
            r = Cubicle().reconstruct(Path(a[1]).read_text().strip(), market=market, accept="--accept" in a)
            print(json.dumps(r) if "--json" in a else render_run(r) + ("" if "--accept" in a or not r.get("open_move") else "  (pass --accept to make it)"))
            if r.get("stopped"):
                return 1
        elif a[0] == "call" and len(a) >= 2:
            args = dict((k, _coerce(v)) for k, v in (p.split("=", 1) for p in a[2:]))
            out = Cubicle().call(a[1], **args)
            print(out if isinstance(out, str) else json.dumps(out, indent=2))
        else:
            print(usage, file=sys.stderr)
            return 2
    except CubicleError as e:
        print(json.dumps({"ok": False, "error": e.to_dict()}), file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
