// close: the account closes itself with its own key; confirm is the account's name. The book refuses while a position is open
// (409, code position_open, its positions in the answer) and touches nothing.
export const close = (c) => ({
  close: (confirm) => c.route("agentClose", { body: { confirm } }),
});
