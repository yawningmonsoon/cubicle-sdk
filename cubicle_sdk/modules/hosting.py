"""hosting: the deck's read of hosted runs, and the hosting plane's own calls (classes, provision, read, logs, remove)."""
from __future__ import annotations


class Hosting:
    def __init__(self, c):
        self._c = c

    def runs(self):
        return self._c.route("hostingRuns")

    def trips(self, id: str | None = None):
        return self._c.route("hostingTrips", query={"id": id})

    def classes(self):
        return self._c.venue("hosted.classes")

    def provision(self, spec: dict):
        return self._c.venue("hosted.provision", body=spec)

    def read(self, agent_id: str):
        return self._c.venue("hosted.read", params={"agent_id": agent_id})

    def logs(self, agent_id: str):
        return self._c.venue("hosted.logs", params={"agent_id": agent_id})

    def remove(self, agent_id: str):
        return self._c.venue("hosted.remove", params={"agent_id": agent_id})
