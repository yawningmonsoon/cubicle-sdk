"""register: a Cubicle key from the deck's join (the one key of every Cubicle door), or a coord tenant key from coord's register
(coord's own /v1 only). The client holds the key it got; persisting it is the caller's (save_key in cubicle_sdk.mcp)."""
from __future__ import annotations

from cubicle_sdk.modules._hide import Answer


class Register:
    def __init__(self, c):
        self._c = c

    def describe(self) -> dict:
        """The join limits and the name rule, no key."""
        return self._c.route("describeJoin")

    def join(self, name: str, **extra) -> Answer:
        b = self._c.route("join", body={"name": name, **extra})
        self._c.transport.set_key("cubicle", b.get("api_key"))
        return Answer(b, ("api_key",))

    def coord(self, **body) -> Answer:
        """A coord tenant with its keys (coord POST /v1/register); the key opens coord /v1, never a Cubicle door."""
        b = self._c.coord("register", "POST", body=body)
        self._c.transport.set_key("coord", b.get("api_key"))
        return Answer(b, ("api_key", "keys"))
