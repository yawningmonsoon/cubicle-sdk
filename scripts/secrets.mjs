// The secret patterns (scripts/secret-patterns.json) as a check: which ones a text holds, by name, never the value.
import { readFileSync } from "node:fs";

export const SECRET_PATTERNS = JSON.parse(readFileSync(new URL("./secret-patterns.json", import.meta.url), "utf8")).patterns.map((p) => ({ name: p.name, re: new RegExp(p.re) }));
export const secretsIn = (text) => SECRET_PATTERNS.filter((p) => p.re.test(text)).map((p) => p.name);
export function assertNoSecret(text, where) {
  const hits = secretsIn(text);
  if (hits.length) throw new Error(`refused to write ${where}: ${hits.join(", ")}`);
}
