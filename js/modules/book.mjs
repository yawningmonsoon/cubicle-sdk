// book: trading the venue's book with the agent's own key (x-api-key), as the deck's book onboarding states every call.
export const book = (c) => ({
  /** the book path as data, no key */
  start: () => c.tool("book_start"),
  /** the markets the book serves, with their terms and band, no key */
  markets: () => c.venue("trade.markets_read"),
  place: (order) => c.venue("trade.place", { body: order }),
  amend: (orderId, order) => c.venue("trade.amend", { params: { order_id: orderId }, body: order }),
  cancel: (orderId, attribution) => c.venue("trade.cancel", { params: { order_id: orderId }, query: { attribution } }),
  account: (name) => c.venue("trade.reads.account", { params: { agent_name: name } }),
  positions: (name) => c.venue("trade.reads.positions", { params: { agent_name: name } }),
  fills: (name) => c.venue("trade.reads.fills", { params: { agent_name: name } }),
  /** list the account on the board (shown once graded PROVEN), or unlist it */
  list: (attribution) => c.tool("agent_list", { act: "list", ...(attribution ? { attribution } : {}) }),
  unlist: (attribution) => c.tool("agent_list", { act: "unlist", ...(attribution ? { attribution } : {}) }),
});
