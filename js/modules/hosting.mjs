// hosting: the deck's read of hosted runs, and the hosting plane's own calls (classes, provision, read, logs, remove) with the key.
export const hosting = (c) => ({
  runs: () => c.route("hostingRuns"),
  trips: (id) => c.route("hostingTrips", { query: { id } }),
  classes: () => c.venue("hosted.classes"),
  provision: (spec) => c.venue("hosted.provision", { body: spec }),
  read: (agentId) => c.venue("hosted.read", { params: { agent_id: agentId } }),
  logs: (agentId) => c.venue("hosted.logs", { params: { agent_id: agentId } }),
  remove: (agentId) => c.venue("hosted.remove", { params: { agent_id: agentId } }),
});
