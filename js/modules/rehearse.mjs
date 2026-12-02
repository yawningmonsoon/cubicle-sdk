// rehearse: a cubicle.script checked, rehearsed on the deck's bars with the future withheld (metered on the key), or ported from Pine.
export const rehearse = (c) => ({
  validate: (script) => c.tool("script_validate", { script }),
  rehearse: (script, options = {}) => c.tool("script_rehearse", { script, ...options }),
  portPine: (pine, options = {}) => c.tool("script_import_pine", { pine, ...options }),
});
