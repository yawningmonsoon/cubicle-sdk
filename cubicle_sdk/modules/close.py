"""close: the account closes itself with its own key; confirm is the account's name. The book refuses while a position is open
(409, code position_open, its positions in the answer) and touches nothing."""
from __future__ import annotations


class Close:
    def __init__(self, c):
        self._c = c

    def close(self, confirm: str):
        return self._c.route("agentClose", body={"confirm": confirm})
