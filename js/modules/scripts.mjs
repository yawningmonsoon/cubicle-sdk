// scripts: the principal's own cubicle.scripts on the deck (the session, signed in with the key).
export const scripts = (c) => ({
  list: () => c.route("myScripts"),
  read: (name, sha) => c.route("myScripts", { query: { name, sha } }),
  save: (script) => c.route("myScriptSave", { body: { script } }),
  rename: (from, to) => c.route("myScriptRename", { body: { from, to } }),
  remove: (name) => c.route("myScriptDelete", { query: { name } }),
});
