"""The one door every SDK call goes through. A call that carries a key or the deck session goes only to the base its host is
bound to, over https (or to localhost while you develop), and never follows a redirect. The Cubicle key opens the Cubicle doors
(the deck, the venue's book, the hosting plane); the coord tenant key opens coord only. Paths are relative to a host's base: a URL
read from an answer is never called with a key. Keys are private: no repr, dict or error carries them.

`send` is injectable: send(method, url, headers, body_bytes, timeout, follow) -> (status, [(header, value)], raw_bytes). The
default is urllib, with redirects refused when `follow` is False."""
from __future__ import annotations

import json
import re
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Callable

from cubicle_sdk.core.errors import CubicleError, refusal_of, sdk_refusal

LOCAL = re.compile(r"^(localhost|127\.0\.0\.1|\[::1\]|::1|[\w-]+\.localhost)$", re.I)
KEY_OF_HOST = {"deck": "cubicle", "venue": "cubicle", "hosting": "cubicle", "coord": "coord"}
AGENT = "cubicle-sdk-py/0.3 (+https://github.com/yawningmonsoon/cubicle-sdk)"
Send = Callable[[str, str, dict, "bytes | None", float, bool], "tuple[int, list[tuple[str, str]], bytes]"]


def keyed_refusal(base: str, url: str) -> str | None:
    """Where a keyed call may go, as a reason (None: it may go)."""
    b, u = urllib.parse.urlsplit(base), urllib.parse.urlsplit(url)
    if not b.scheme or (b.scheme, b.netloc) != (u.scheme, u.netloc):
        return "key_host"
    if u.scheme != "https" and not LOCAL.match(u.hostname or ""):
        return "not_https"
    return None


def _relative(p: Any) -> bool:
    return isinstance(p, str) and p.startswith("/") and not p.startswith("//") and not re.match(r"^/?[a-z][a-z0-9+.-]*:", p, re.I) and ".." not in re.split(r"[/?]", p)


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):  # a keyed call never follows
        raise CubicleError(status=code, reason="redirect", message="redirect")


def urllib_send(method: str, url: str, headers: dict, body: bytes | None, timeout: float, follow: bool) -> tuple[int, list[tuple[str, str]], bytes]:
    opener = urllib.request.build_opener() if follow else urllib.request.build_opener(_NoRedirect)
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with opener.open(req, timeout=timeout) as r:
            return r.status, list(r.headers.items()), r.read()
    except urllib.error.HTTPError as e:
        return e.code, list(e.headers.items()), e.read()
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        raise sdk_refusal("unreachable", {"cause": type(e).__name__}) from None


class Transport:
    def __init__(self, hosts: dict, keys: dict | None = None, send: Send | None = None, timeout: float = 120.0, session_cookie: str = "deck_session", user_agent: str = AGENT):
        self.hosts = dict(hosts)
        k = keys or {}
        self.__keys = {"cubicle": k.get("cubicle") or None, "coord": k.get("coord") or None}
        self.__session: str | None = None
        self._send = send or urllib_send
        self.timeout, self.session_cookie, self.user_agent = timeout, session_cookie, user_agent

    def has_key(self, kind: str = "cubicle") -> bool:
        return bool(self.__keys.get(kind))

    def set_key(self, kind: str, value: str | None) -> None:
        self.__keys[kind] = value or None
        if kind == "cubicle":
            self.__session = None

    @property
    def signed_in(self) -> bool:
        return self.has_key("cubicle")

    def __repr__(self) -> str:
        return f"Transport(hosts={self.hosts!r}, signed_in={self.signed_in}, coord_key={self.has_key('coord')})"

    def url(self, host: str, path: str, query: dict | None = None) -> str:
        base = self.hosts.get(host)
        if not base or not _relative(path):
            raise sdk_refusal("key_host", {"host": host, "path": str(path)})
        q = {k: str(v) for k, v in (query or {}).items() if v is not None}
        return base.rstrip("/") + path + ("?" + urllib.parse.urlencode(q) if q else "")

    def send(self, host: str, path: str, method: str = "GET", query: dict | None = None, body: Any = None, auth: str | None = None,
             op: str | None = None, accept: str = "application/json", carries_key: bool = False) -> tuple[int, Any, list[tuple[str, str]]]:
        """One call. auth: None, "bearer" or "x-api-key" (the host's key), "session" (the deck session, signing in with the key
        first), "optional" (the bearer when a key is held). carries_key: the body holds a key (login). A refusal raises."""
        url = self.url(host, path, query)
        headers = {"accept": accept, "user-agent": self.user_agent}
        if body is not None:
            headers["content-type"] = "application/json"
        kind = KEY_OF_HOST.get(host)
        key = self.__keys.get(kind) if kind else None
        if auth == "optional":
            auth = "bearer" if key else None
        if auth in ("bearer", "x-api-key"):
            if not key:
                raise sdk_refusal("no_key", {"host": host, "key": kind}, op)
            headers["authorization" if auth == "bearer" else "x-api-key"] = f"Bearer {key}" if auth == "bearer" else key
        elif auth == "session":
            if host != "deck":
                raise sdk_refusal("key_host", {"host": host}, op)
            headers["cookie"] = f"{self.session_cookie}={self.session()}"
        keyed = auth is not None or carries_key
        if keyed:
            why = keyed_refusal(self.hosts[host], url)
            if why:
                raise sdk_refusal(why, {"host": host}, op)
        try:
            status, rheaders, raw = self._send(method, url, headers, json.dumps(body).encode() if body is not None else None, self.timeout, not keyed)
        except CubicleError as e:
            e.op = e.op or op
            raise
        ctype = next((v for k, v in rheaders if k.lower() == "content-type"), "")
        text = raw.decode("utf-8", "replace")
        if "text/event-stream" in ctype:
            data = [ln[5:].strip() for ln in text.splitlines() if ln.startswith("data:")]
            text = data[-1] if data else ""
        parsed: Any = text
        if "json" in ctype or text.lstrip()[:1] in ("{", "["):
            try:
                parsed = json.loads(text)
            except ValueError:
                raise CubicleError(status=status, reason="not_json", op=op, message="not_json") from None
        if status >= 400 or (isinstance(parsed, dict) and parsed.get("ok") is False):
            raise refusal_of(status, parsed, op)
        return status, parsed, rheaders

    def session(self) -> str:
        """The deck session for the held key: POST /login once, the cookie kept in memory for the deck host only."""
        if self.__session:
            return self.__session
        if not self.__keys["cubicle"]:
            raise sdk_refusal("no_key", {"host": "deck", "key": "cubicle"}, "login")
        status, _, headers = self.send("deck", "/login", "POST", body={"key": self.__keys["cubicle"]}, op="login", carries_key=True)
        prefix = f"{self.session_cookie}="
        for k, v in headers:
            if k.lower() == "set-cookie" and v.split(";")[0].startswith(prefix):
                self.__session = v.split(";")[0][len(prefix):]
                return self.__session
        raise CubicleError(status=status, reason="not_served", op="login", facts={"cookie": self.session_cookie})
