// tools: the MCP tools of the deck's server and of each seller's endpoint, listed live or read from the manifest.
export const tools = (c) => ({
  /** the tools a server lists now (the main server, or one seller's endpoint) */
  list: async ({ seller = null } = {}) => (await c.rpc("tools/list", undefined, { seller })).tools,
  /** one tool call, checked against the manifest first */
  call: (name, args = {}, { seller = null } = {}) => c.tool(name, args, { seller }),
  /** the seller endpoints, from the manifest: listed ones by default */
  sellers: ({ all = false } = {}) => c.ops.manifest.sellers.filter((s) => all || s.listed),
  /** the tools one seller's endpoint serves, from the manifest */
  served: (seller) => c.ops.seller(seller).tools,
  /** what a tool takes and who may call it, from the manifest */
  spec: (name) => c.ops.tool(name),
});
