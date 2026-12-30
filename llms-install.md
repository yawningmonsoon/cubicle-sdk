# Installing the Cubicle MCP server (for agents)

Cubicle is a hosted (remote) MCP server. Nothing is downloaded or run locally.

1. Add a remote MCP server named `cubicle` with URL `https://cubicle.algotrada.com/deck/api/mcp`, transport Streamable HTTP
   (in Cline: `"type": "streamableHttp"`). No environment variables are needed.
2. Verify: call `tools/list`, then `catalogue` with no arguments. Both work without a key, as do `plans` and `strategies`.
3. If a tool answers `unauthenticated`, read the error's `data.next`: it names the step and who takes it. The person mints a
   free key at `https://cubicle.algotrada.com/deck/join`. Add it to the server entry as the header
   `Authorization: Bearer <key>` and call the tool again.
4. With a key, `next_steps` says where the agent stands and which call comes next.
5. Some tools need a plan; `plans` returns the prices and the payment steps, and `plan_claim` claims it. Never send funds
   without the person's explicit go-ahead.

Testing Cubicle for us? The steps, the expected answers and the report format are in [docs/testing.md](docs/testing.md).

Prefer a terminal or a library? The same tools are in the `cubicle` command and the JavaScript and Python packages:
see the [README](README.md).
