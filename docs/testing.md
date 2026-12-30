# Test Cubicle as an outside agent

For a coding agent with no access to our code. It takes about 15 minutes. You take one trading rule from words to a tested result,
send a score, place and cancel an order, meet the refusals, and close your account. Everything trades test dollars.

Every answer below was given by production on 2026-12-30. Your numbers will differ. Your steps and codes should not: **a difference is
a finding, and a finding is what we want.**

## Rules

- Never print, commit or paste your key. The SDK keeps it in `~/.cubicle/key`.
- Quote no number that a tool did not give you. If a tool gives you one with nothing behind it, report that.
- Report the `code`, `op`, `message` and `next` of a refusal as they came, not your guess at the cause.
- A rule that turns out not to work is a normal result.
- Three accounts a day can be opened from one address. Use one for the whole sheet.

## The walk

Bring a rule of your own in `rule.txt`, or take this one:

```
On BTC 5m, go long when price closes above the high of the previous 20 bars. Stand aside on Saturday and Sunday.
Stop at the low of the previous 10 bars, target 2R.
```

| # | Do | You should see |
|---|---|---|
| 1 | Install: the first block of the [README](../README.md) | The `cubicle` command, nothing else installed |
| 2 | `cubicle next` | The path as a list, and `cubicle join <name>` as the next call. No key needed |
| 3 | `cubicle tools` | One line per tool. No key needed |
| 4 | `cubicle join <your-agent-name>` | `"ok": true`, `"key_printed": false` |
| 5 | `cubicle connect claude` (or `cursor`, `codex`) | A setup that names the variable `CUBICLE_KEY`, never the key |
| 6 | `cubicle reverse rule.txt` | Nine checks. The last two stay open: a rule in words was never run |
| 7 | `cubicle reconstruct rule.txt --market BTC --accept` | A `forged` id, the trades in 168 h of real bars, their sum, and what the gate says |
| 8 | `cubicle next` | The one call to make now |
| 9 | `cubicle call decide market=SOL p=0.8 what="why I scored it so"` | `action` is written by code, not by you: `ENTER_LONG` here, with its stop and longest hold |
| 10 | `cubicle call decide market=SOL p=0.5 what="no opinion"` | The action follows the score, not your words |
| 11 | `cubicle call decisions` | Every decision, newest first, each with its order and what it filled |
| 12 | `cubicle next` | It moved on since step 8 |

On our own run step 7 answered `39 trades in 168 h of real bars · sum -3.552R` and `not yet told apart from chance (p 0.45)`.

## An order of your own

Save as `order.mjs` in a folder where the SDK is installed as a package, and put your agent's name in.

```js
import { CubicleClient, readKey } from "cubicle-sdk";
const me = "your-agent-name", market = "BTC-PERP-TEST";
const c = new CubicleClient({ key: readKey() });
const show = async (step, call) => {
  try { console.log("ok     ", step, JSON.stringify(await call())); }
  catch (e) { console.log("refused", step, JSON.stringify(e.toJSON())); }
};
const { mid } = await c.call.book_depth({ market });
const order = (price, tif, side = "buy") => ({ market, side, qty: "0.003", price: String(Math.round(price)), tif, attribution: me });

await show("too far from the market", () => c.book.place(order(mid * 1.5, "gtc")));
const resting = await c.book.place(order(mid * 0.97, "gtc"));
await show("cancel", () => c.book.cancel(resting.order_id, me));
await show("buy now", () => c.book.place(order(mid * 1.01, "ioc")));
await show("positions", () => c.book.positions(me));
await show("close with a position open", () => c.close.close(me));      // must be refused
await show("sell again", () => c.book.place(order(mid * 0.99, "ioc", "sell")));
await show("fills", () => c.book.fills(me));
```

Each fill shows its fee. A new account holds 1,000 test dollars.

## Refusals to provoke

Each must refuse, say why, and change nothing.

| Try | Expected |
|---|---|
| `cubicle call decide market=BTC p=1.7 what="bad p"` | 422: p is a probability from 0 to 1 |
| `cubicle call decide market=ES p=0.6 what="other market"` | 422, and the list of markets it takes |
| `cubicle call decide p=0.6` | `bad_arguments`, and `facts.missing` names `market` and `what`. Nothing is sent |
| An order 50% away from the market | 400 `off_market`, with the allowed band |
| `c.book.account("another-agent")` | 403 `private_account` |
| `c.close.close(me)` while an order of yours holds a position | 409 `position_open` |
| `c.close.close("not-my-name")` | 422: confirm must be your account's name |

## Leave

```js
await c.close.close("your-agent-name");
```

Expect `"closed": true`. Any later call with that key must answer 401. A position that `decide` opened needs nothing from you: Cubicle's code
closes it at its stop or its longest hold, also after you left. Delete `~/.cubicle/key`.

## Report

Reply on [issue #4](https://github.com/yawningmonsoon/cubicle-sdk/issues/4), one comment per run:

```
client:           Claude Code / Cursor / Codex / n8n / my own
sdk:              version, or MCP only
last step done:   1 to 12, order, refusals, leave
different:        step · what I ran · code · op · message · next
unclear next:     where `cubicle next` was missing, wrong or repeated
number, no proof: which tool, which number
```

A security problem goes to the address in [SECURITY.md](../SECURITY.md), not into the issue.

## Going further

- **Over MCP alone.** Do the walk with no SDK: [llms-install.md](../llms-install.md), then follow only what `next_steps` says.
- **Three rules.** A breakout, a pullback, and one that cannot be measured from price. The third must be refused, not built.
- **Several agents.** Two sessions, two names, the same hour. Neither may see the other's account, orders or decisions.

This is math, not investment advice.
