# Central planner

The host-service can run a planner that decides, for every phase of every linked project,
whether it may start, why it waits, and what happens next. It also watches pull request
checks, groups failures that share a cause, and keeps notifications in an outbox. The code
lives in `packages/host-service/src/planner/`; the board is the top of For you → Plans.

In this build the planner never hands out real work. It is **off** by default.

## Modes

| Mode | What runs | Database |
|---|---|---|
| `off` (default) | Nothing. No file is opened or created. | none |
| `read-only` | Reads the linked projects, decides and shows the result. No reservation, no assignment. | `planner.db` |
| `simulation` | Fictive projects (`sim-…`) with a local test executor. Reservations and assignments exist only in the simulation database. | `planner-sim.db` |

Set the mode in `<app home>/planner/planner.json`:

```json
{ "mode": "simulation" }
```

or start the app with `PLANNER_MODE=simulation` (`PLANNER_MODE` wins over the file). A
file that cannot be read or parsed keeps the planner off. To turn it off again, remove the
line or set `"off"` and restart the app.

`PLANNER_DIR`, `PLANNER_DB_PATH` and `PLANNER_SIM_DB_PATH` move the files, for tests and a
local trial.

## One coordinator

Several hosts and app windows may run the host-service, but one coordinator hands out work at a
time. It holds a lease in the planner database with a generation number (5 minutes, renewed
every 30 seconds). Every write checks the lease inside its own transaction, so a holder that
lost the lease writes nothing more. A round:

1. takes the commands from the inbox (pause, priority, emergency stop, …), deduplicated by key;
2. reconciles open reservations with the executor;
3. reads every project and decides per phase;
4. stores the decisions and runs the monitor;
5. in simulation only: reserves and registers the proposals, checking capacity, the
   emergency stop and the lease again before each one.

Commands from the board go through `planner.command` and `planner.emergencyStop` and land in
the inbox; only the coordinator acts on them. An emergency stop needs `confirmed: true`.

## Planning snapshot, contract v1

A project describes itself with one JSON object: the schema is
`src/planner/contract/planning-snapshot.v1.schema.json` (generated from
`planning-snapshot-schema.ts`), the example is `src/planner/contract/examples/demo-001.json`.
A snapshot that does not parse blocks starts for that project and says why; it never leads to
a guess.

### Producer requirements

The snapshot comes from a producer script inside the project. The command per project is
fixed in `trusted-producers.ts`; nothing in the project, an issue or a branch can change it.
The producer:

- is one file and imports only `node:` modules;
- writes exactly one JSON object to stdout (at most 1 MB) and diagnostics to stderr;
- finishes within 60 seconds;
- starts no work and changes nothing.

### Trust per commit

The planner runs a producer only at a commit that the owner of the machine trusted. The
trust file `<planner dir>/trusted-producers.json` (mode 0600) records the commit, the path and
the blob hash per project. Before each run the planner checks that the blob at that commit is
still the trusted one and that it imports `node:` modules only; otherwise the project shows
`untrusted-version`. The planner never writes this file itself.

## Monitor

Each round the monitor classifies the checks of every open pull request (waiting for GitHub,
in the server queue, running, failed, passed) and marks a check stuck after a set time. A
failure that two or more pull requests share in the same step with the same error signature,
and that the snapshot marks as shared infrastructure, becomes one incident, with one diagnosis. A repair that failed twice asks for a decision.

## Notifications

Every notification gets a stable id from its kind, subject, head commit and occurrence, and
is stored in the outbox in the same transaction as the event. Delivery runs after the round.
Delivery is **at least once**: a real channel (a card or notification in the desktop app)
must deduplicate on the notification id. In this build the only channel is local: the board.

## External watchdog

`bun run --cwd packages/host-service planner:watchdog` reads the lease every two minutes. After
three missed heartbeats it writes `<planner dir>/planner-alarm.json`, which the board shows. A
gap longer than twice the interval counts as sleep, not as a missed round. Add `--simulation` to
watch `planner-sim.db`. It is a command, not a service.

## Local trial

```bash
bun run --cwd packages/host-service planner:simulate   # all scenarios, prints the decisions
PLANNER_MODE=simulation bun dev                         # the app with the planner board
bun run --cwd packages/host-service planner:watchdog --simulation
```

The scenarios in `src/planner/simulation/scenarios/` run on a temporary database each and are
also part of `bun test`.

## Open integration work

- Read-only coupling with the project's real producer, once its output follows contract v1.
- Real weekly usage instead of the simulated capacity.
- A real executor. It must pass `expectedAgent` with `launchId` and `agentSessionId`, and must
  not leave text in the input line of a new agent.
- A real notification channel that deduplicates on the notification id.
- A real alarm from the watchdog, and running it as a service.
