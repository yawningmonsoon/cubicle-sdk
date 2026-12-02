"""A key in an answer (join, rotate, coord register) is handed to the transport and kept out of the answer's printed form."""
from __future__ import annotations


class Answer(dict):
    """An answer whose secret fields are kept out of the dict (and so out of repr and json.dumps); read them by attribute."""

    def __init__(self, body: dict, hidden: tuple[str, ...]):
        super().__init__({k: v for k, v in body.items() if k not in hidden})
        self.__dict__["_hidden"] = {k: body[k] for k in hidden if k in body}

    def __getattr__(self, name: str):
        if name in self._hidden:
            return self._hidden[name]
        raise AttributeError(name)
