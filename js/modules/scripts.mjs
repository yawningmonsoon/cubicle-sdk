// scripts: the principal's own cubicle.scripts on the deck (the session, signed in with the key). Rename and remove are the
// route's PATCH and DELETE: they answer not_in_manifest until the deck's OpenAPI lists them.
export const scripts = (c) => {
  const path = () => c.ops.route("myScripts").path;
  return {
    list: () => c.route("myScripts"),
    read: (name, sha) => c.route("myScripts", { query: { name, sha } }),
    save: (script) => c.route("myScriptSave", { body: { script } }),
    rename: (from, to) => c.routeAt("PATCH", path(), { body: { from, to } }),
    remove: (name) => c.routeAt("DELETE", path(), { query: { name } }),
  };
};
