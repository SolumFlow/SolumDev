# Central planner

The host-service can run a planner that decides, for every phase of every linked project,
whether it may start, why it waits, and what happens next. It also watches pull request
checks, groups failures that share a cause, and keeps notifications in an outbox. The code
lives in `packages/host-service/src/planner/`; the desktop app shows it on the Planner tab
of For you. The board gets the open phases, each with where its plan and phase file live, a
count of the finished ones, and which app project each planner project is.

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
file that cannot be read or parsed keeps the planner off.

The app switches between `off` and `read-only` without a restart: `planner.setMode` writes the
mode to `planner.json`, keeps the other settings, and starts or stops the coordinator. It
refuses when `PLANNER_MODE` names the mode, when the planner runs the simulation, and when
`planner.json` cannot be read. The simulation is set in the file or the environment only.

`PLANNER_DIR`, `PLANNER_DB_PATH` and `PLANNER_SIM_DB_PATH` move the files, for tests and a
local trial.

## The Planner tab

For you opens on the Planner tab when no mock-up and no action waits on the user. The tab answers two
questions.

- **Running now** comes from the app itself: the sessions that work and the checks that run.
  It does not come from the planner, so it stays right when the planner is off, stands still
  or reads another project.
- **Next** is the order the planner set for the project of the pane, each row with its reason.
  Per plan it shows the first phase that waits, and every phase that can start.
- **Does not come up by itself** lists the phases no round will start, grouped by the reason,
  with what the user can do about each group.

Where a project calls a phase running and the app sees no session on it, the tab lists the
phase as work nobody is on. It says so only for a phase the app's own plan list has.

A start on a row is the user's own act and goes through the route the plan list uses; the
planner starts nothing. That route acts on the first open phase of a plan, so only the row of
that phase offers it. When the order may be wrong, a notice says why and no row offers a
start: the coordinator missed its heartbeat, the database is from another version, the
coordinator that runs now has not finished a round of its own (after it was turned on, after
a restart, or when its last round is older than the oldest data it accepts), the data of the
project is old, the project's script is not trusted, or the host service does not answer.

For a project the planner does not read, the tab says so and shows Running now only: there is
no order to show. While the coordinator works on its first round, the pane asks for the board
every two seconds for at most ninety seconds, then every minute as usual.

"Turn on: watches" sets `read-only`, "Turn the planner off" sets `off`. In simulation the tab
shows the fictive projects and no switch.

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
`planning-snapshot-schema.ts`), the example is `src/planner/contract/example-snapshots/demo-001.json`.
A snapshot that does not parse blocks starts for that project and says why; it never leads to
a guess.

A project may say what it does not know, and the planner keeps it unknown:

- A status of `null` on a plan or a phase. A phase without a status counts as finished only
  when its own file says so (`fileStatus`) or its plan is finished; else it needs a decision
  (`status-unknown`) and whatever depends on it waits.
- A list of files that holds anything but paths inside the project is unknown as a whole.
  Unknown files never run beside other work in `simulation` (`files-unknown`). In `read-only`
  the planner offers such a phase anyway and marks it `filesUnchecked`: the tab says it cannot
  see whether the phase collides with work in progress, and the user decides.
- A plan or a pull request that does not fit costs only itself: the snapshot is read, and the
  problem (`plan-unreadable`, `pull-request-unreadable`) blocks starts for that project.
- Pull requests given as a bare list (`number`, `headSha`, `checks`) are counted, not watched
  (`pull-requests-unwatched`). The monitor needs one state per pull request.
- A source may report `ok`, `failed`, `unknown` or `stale`, and also `error` and `missing`.

`example-snapshots/unknown-statuses-and-listed-pull-requests.json` shows all of these.

### Producer requirements

The snapshot comes from a producer script inside the project. The command per project is
fixed in `trusted-producers.ts`; nothing in the project, an issue or a branch can change it.
The producer:

- lives in a folder of its own, not at the top of the repository; that folder holds plain
  files only (no links, no submodules);
- imports only `node:` modules and files of that folder, in itself and in every module it
  imports;
- finds the project through git and its working directory, not through its own location: it
  runs from a copy outside the repository, with `GIT_DIR` and `GIT_WORK_TREE` set;
- writes exactly one JSON object to stdout (at most 8 MB) and diagnostics to stderr;
- finishes within 60 seconds, or the limit its command names;
- starts no work and changes nothing.

A command may name the branch whose checkout the producer reads (`checkoutBranch`); the planner
finds that worktree with `git worktree list` and shows `producer-missing` when there is none.

### Trust per folder

The planner runs a producer only as the folder the owner of the machine trusted. The trust
file `<planner dir>/trusted-producers.json` (mode 0600) records, per project, the commit, the
path of the script and the git tree hash of its folder at that commit. That hash covers every
file in the folder. Before each run the planner checks that the folder at that commit still
has that hash and that the imports stay inside it; otherwise the project shows
`untrusted-version`. It then writes the folder from git into
`<planner dir>/producers/` (mode 0700), runs that copy, and removes it. A file of the working
tree never runs. What the scripts start as other programs (git, a CLI) is not checked: the
owner trusts the folder as a whole.

The planner never writes the trust file itself. The owner does, with

```bash
bun run --cwd packages/host-service planner:trust <project> --repo <path to the clone>
```

which shows the commit, the files and the hash, and what changed since the version trusted
before, and writes only after `yes`. A later commit of the project does not run until it is
trusted the same way.

Run it in a terminal of the app. The trust file is found through the app home, and the app
passes it to its terminals as `SUPERSET_HOME_DIR`; in another terminal, set that variable to
the app home first. The Planner tab shows this command when a project is not trusted.

### How often

A producer asks the issue tracker and the code host, so it runs at most once per five minutes
per project. Between runs, and after a run that failed, the planner answers with the last good
output and its own time of measurement; after a failure it adds the problem, which blocks
starts. The board shows how old the measurement is.

## Monitor

Each round the monitor classifies the checks of every open pull request (waiting for GitHub,
in the server queue, running, failed, passed) and marks a check stuck after a set time. A
failure that two or more pull requests share in the same step with the same error signature,
and that the snapshot marks as shared infrastructure, becomes one incident, with one diagnosis. A repair that failed twice asks for a decision.

## Notifications

Every notification gets a stable id from its kind, subject, head commit and occurrence, and
is stored in the outbox in the same transaction as the event. Delivery runs after the round.
Delivery is **at least once**: a real channel (a card or notification in the desktop app)
must deduplicate on the notification id. In this build the only channel is local: the
Planner tab.

## External watchdog

`bun run --cwd packages/host-service planner:watchdog` reads the lease every two minutes. After
three missed heartbeats it writes `<planner dir>/planner-alarm.json`; the Planner tab then says the planner stands still. A
gap longer than twice the interval counts as sleep, not as a missed round. Add `--simulation` to
watch `planner-sim.db`. It is a command, not a service.

## Local trial

```bash
bun run --cwd packages/host-service planner:simulate   # all scenarios, prints the decisions
PLANNER_MODE=simulation bun dev                         # the app with the Planner tab
bun run --cwd packages/host-service planner:watchdog --simulation
```

The scenarios in `src/planner/simulation/scenarios/` run on a temporary database each and are
also part of `bun test`.

## Open integration work

- The state of each pull request's checks from a project that only lists them, so the monitor
  and the shared-cause grouping work on real data.
- Real weekly usage. In `read-only` the planner does not know it: the capacity is marked
  unknown and the number of places comes from `unknownMost` in the weekly table.
- A real executor. It must pass `expectedAgent` with `launchId` and `agentSessionId`, and must
  not leave text in the input line of a new agent.
- A real notification channel that deduplicates on the notification id.
- A real alarm from the watchdog, and running it as a service.
