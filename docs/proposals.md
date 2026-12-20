# Proposals in For you

For you can show proposals for the user to decide on: what to build, put off or drop. The host part
lives in `packages/host-service/src/proposals/`. It is **off** by default, and no build connects to a
place where a decision can be written.

## Modes

Set the mode in `<app home>/proposals/<organization id>/proposals.json`. The file is read on every
call, so a change needs no restart. A file that cannot be read keeps proposals off.

| Mode | What For you shows |
|---|---|
| `off` (default) | Nothing |
| `fixture` | Invented proposals, to try the cards and the choices. Nothing leaves the machine |
| `read-only` | The user's open Linear issues with one label, with a link to decide there |
| `write` | Reserved. Says that the source is not available |

```json
{ "mode": "read-only", "linear": { "label": "your-label" } }
```

`read-only` uses the user's own Linear connection at the API. It needs the label and writes nothing.

## Rules

- Only a click in the app decides. There is no CLI command for it, so that an agent cannot decide for
  the user.
- A choice is not final until the source confirms it. It waits on the host, also over a restart, and
  goes out again under the same id.
- A choice starts no session and no build.

Research rounds, which make the proposals: [`agent-tooling.md`](agent-tooling.md#research-rounds).

## Technical orders

`packages/host-service/src/technical-orders/` takes in work that a colleague released from a customer
ticket. Nothing in the app calls it yet, and only a fake executor exists, in its test. One order
version runs once; reports go to the internal task in fixed words, never to a customer.
