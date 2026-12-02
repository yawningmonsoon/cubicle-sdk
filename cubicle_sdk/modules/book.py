"""book: trading the venue's book with the agent's own key (x-api-key), as the deck's book onboarding states every call."""
from __future__ import annotations


class Book:
    def __init__(self, c):
        self._c = c

    def start(self):
        return self._c.tool("book_start")

    def markets(self):
        return self._c.venue("trade.markets_read")

    def place(self, order: dict):
        return self._c.venue("trade.place", body=order)

    def amend(self, order_id: str, order: dict):
        return self._c.venue("trade.amend", params={"order_id": order_id}, body=order)

    def cancel(self, order_id: str, attribution: str | None = None):
        return self._c.venue("trade.cancel", params={"order_id": order_id}, query={"attribution": attribution})

    def account(self, name: str):
        return self._c.venue("trade.reads.account", params={"agent_name": name})

    def positions(self, name: str):
        return self._c.venue("trade.reads.positions", params={"agent_name": name})

    def fills(self, name: str):
        return self._c.venue("trade.reads.fills", params={"agent_name": name})

    def list(self, attribution: str | None = None):
        """List the account on the board (shown once graded PROVEN)."""
        return self._c.tool("agent_list", {"act": "list", **({"attribution": attribution} if attribution else {})})

    def unlist(self, attribution: str | None = None):
        return self._c.tool("agent_list", {"act": "unlist", **({"attribution": attribution} if attribution else {})})
