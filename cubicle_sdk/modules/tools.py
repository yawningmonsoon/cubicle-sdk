"""tools: the MCP tools of the deck's server and of each seller's endpoint, listed live or read from the manifest."""
from __future__ import annotations


class Tools:
    def __init__(self, c):
        self._c = c

    def list(self, seller: str | None = None) -> list:
        return self._c.rpc("tools/list", seller=seller)["tools"]

    def call(self, name: str, seller: str | None = None, **args):
        return self._c.tool(name, args, seller=seller)

    def sellers(self, all: bool = False) -> list:
        return [s for s in self._c.ops.manifest["sellers"] if all or s["listed"]]

    def served(self, seller: str) -> list:
        return self._c.ops.seller(seller)["tools"]

    def spec(self, name: str) -> dict:
        return self._c.ops.tool(name)
