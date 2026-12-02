"""key: what the key opens, what it used, and a fresh key in its place (the deck's rotate takes the session)."""
from __future__ import annotations

from cubicle_sdk.modules._hide import Answer


class Key:
    def __init__(self, c):
        self._c = c

    def account(self):
        return self._c.tool("account")

    def usage(self):
        return self._c.route("meter")

    def rotate(self) -> Answer:
        """A fresh key; the previous one stops at that instant. The confirmation word is the one the route's schema names."""
        confirm = ((((self._c.ops.route("rotateKey").get("body") or {}).get("properties") or {}).get("confirm") or {}).get("enum") or [None])[0]
        b = self._c.route("rotateKey", body={"confirm": confirm})
        self._c.transport.set_key("cubicle", b.get("api_key"))
        return Answer(b, ("api_key",))
