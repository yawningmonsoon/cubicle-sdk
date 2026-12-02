"""rehearse: a cubicle.script checked, rehearsed on the deck's bars with the future withheld (metered), or ported from Pine."""
from __future__ import annotations


class Rehearse:
    def __init__(self, c):
        self._c = c

    def validate(self, script):
        return self._c.tool("script_validate", {"script": script})

    def rehearse(self, script, **options):
        return self._c.tool("script_rehearse", {"script": script, **options})

    def port_pine(self, pine, **options):
        return self._c.tool("script_import_pine", {"pine": pine, **options})
