"""scripts: the principal's own cubicle.scripts on the deck (the session)."""
from __future__ import annotations


class Scripts:
    def __init__(self, c):
        self._c = c

    def list(self):
        return self._c.route("myScripts")

    def read(self, name: str, sha: str | None = None):
        return self._c.route("myScripts", query={"name": name, "sha": sha})

    def save(self, script: str):
        return self._c.route("myScriptSave", body={"script": script})

    def rename(self, frm: str, to: str):
        return self._c.route("myScriptRename", body={"from": frm, "to": to})

    def remove(self, name: str):
        return self._c.route("myScriptDelete", query={"name": name})
