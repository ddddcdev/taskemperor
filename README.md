# Taskemperor

A kanban board for [Taskwarrior 3](https://taskwarrior.org/), in the browser.

Taskemperor reads the same data the `task` command uses and shows it as
columns of cards: by project, by status, by tag or by any user-defined
attribute. @@@

> **Alpha.** The board starts, stops, completes and reopens tasks and adds
> annotations; adding and editing are planned. It already works well next to the `task` command, or an AI coding agent that
> runs `task` for you: the agent writes, Taskemperor shows the result live.

## Features

- Boards: `project` (top-level project per column), `status` (active, pending,
  waiting, completed), `tag` (one column per tag), `attribute` (one column per
  value of a user-defined attribute), `all` (everything but deleted tasks,
  recurring templates included) and `flow` (one list across projects, newest
  activity first, cards that stay where they are placed)
- Filters by project, priority, status, due date and tag, kept in the page
  address, so a bookmark is a saved view
- Cards in project colours, one per project path (`home.garden` differs from
  `home`): set them in a config file, or let each take one from a hash of its
  name
- Card width set by hand: drag a column's right edge (arrow keys on it
  step it, a double click resets); kept in the browser
- Live: the board reloads whenever the Taskwarrior data changes, whoever
  writes it (`task`, a sync, a script)
- Taskwarrior's own words throughout: status names, `+tag`, `attribute:value`,
  `[n]` for annotations
- A value that is another task's UUID shows as that task's description
- One binary with the web UI built in; installable as an app from Chrome or Edge

## Requirements

- Taskwarrior 3 (tested with 3.5). Taskwarrior 2 keeps its data in another
  format and is not supported.
- Linux, macOS, or Windows through WSL (Taskwarrior runs in WSL on Windows)
- A current browser

## Install

### Linux and WSL

Download the archive for `x86_64-unknown-linux-musl` from the
[releases](https://github.com/ddddcdev/taskemperor/releases), then:

```bash
tar xzf temperor-<version>-x86_64-unknown-linux-musl.tar.gz
install -m 755 temperor-<version>-x86_64-unknown-linux-musl/temperor ~/.local/bin/
temperor
```

Open <http://127.0.0.1:3100/>. On WSL, open the same address in a Windows
browser: WSL forwards `localhost` to Windows.

The binary is static and needs nothing else installed.

### macOS and other platforms

Build from source (below). Prebuilt binaries for macOS are planned.

## Use

```bash
temperor                         # ~/.task on 127.0.0.1:3100
temperor --data ~/.local/share/task --bind 127.0.0.1:8080
```

| flag | environment variable | default |
|---|---|---|
| `--data` | `TASKEMPEROR_DATA` | `~/.task` |
| `--config` | `TASKEMPEROR_CONFIG` | `~/.config/taskemperor/config.toml` |
| `--bind` | `TASKEMPEROR_BIND` | `127.0.0.1:3100` |
| `--task` | `TASKEMPEROR_TASK` | `task` |
| `--allow-host` | `TASKEMPEROR_ALLOW_HOST` | none |
| `--read-only` | `TASKEMPEROR_READ_ONLY` | off |

`--data` is the directory that holds `taskchampion.sqlite3`: Taskwarrior's
`data.location`.

There is no authentication. Keep the address on loopback (`127.0.0.1`).
The server answers only requests addressed to `localhost`, a loopback
address, the `--bind` address or an `--allow-host` name (a proxy in front,
such as `box.tailnet.ts.net`), and takes changes only from its own page (a
custom header and the `Origin` checked), so other sites open in the same
browser cannot change tasks. Behind a proxy that others can reach, anyone
who reaches it can change tasks: add `--read-only` there.

Taskemperor opens the data read-only for every request. It never takes a
write lock, so it can run next to `task` and its hooks.

### Changing tasks

The detail of a task (click a card) has `start` / `stop` and `done` (a
pending task), `reopen` (a completed or deleted one, back to pending: `modify
status:pending`) and an annotation field (Enter adds it). Each runs `task
<uuid> <command>` with
`TASKDATA` set to `--data`, so hooks, `.taskrc` and sync work as on the
command line, and the board shows the result like any other write. What
`task` says on a failure shows under the buttons. `--task` names another
command (a wrapper, a full path); `--read-only` hides the buttons and refuses
changes.

### Project colours

Each project path has a colour of its own: `home.garden` and `home.kitchen`
are told apart from each other and from `home`. Without a config file every
path takes a colour from a hash of the path; a sub-project whose hash lands on
its parent's colour takes the next one. To choose, create
`~/.config/taskemperor/config.toml`:

```toml
# Project path = palette colour. Top-level projects named here (on their own
# or through a sub-project) come first on the project board, in this order;
# the others follow by name.
[projects]
work = "blue"
home = "green"
"home.garden" = "yellow"

# A table names sub-projects: errands.shop, errands.post.
[projects.errands]
shop = "orange"
post = "red"
```

Colours: `gray`, `brown`, `orange`, `yellow`, `green`, `teal`, `blue`,
`purple`, `pink`, `red`, `black`. TOML allows one value per key, so a project
with its own colour (`work = "blue"`) names its sub-projects as quoted keys
(`"work.mail"`), not as a `[projects.work]` table. The file is read at start;
restart `temperor` after a change.

The project filter lists every path and its parents as a tree, each in its
colour. Picking a project keeps it and its sub-projects: `home` keeps
`home.garden`, `home.garden` keeps `home.garden.bed`.

### Boards and attributes

User-defined attributes (UDAs, `uda.<name>.type` in `.taskrc`) show on the
cards as `name:value`. The `attribute` board makes one column per value of
the one you pick. When the values are UUIDs of other tasks, it groups tasks
under those tasks: give each child the parent's UUID (`task 12 modify
goal:<uuid>`), pick `goal`, and every parent becomes a column titled with its
description.

## Build from source

Requirements:

- Rust through [rustup](https://rustup.rs/); `rust-toolchain.toml` pins the
  version and rustup installs it on first use
- Node.js (version in `web/.nvmrc`) and npm
- [just](https://github.com/casey/just)

```bash
just setup    # web dependencies
just build    # target/release/temperor, with the UI built in
just serve    # build and run
```

## Develop

```bash
just dev-server   # API on :3100
just dev-web      # Vite on :5173, proxies /api to :3100
just check        # everything CI runs: fmt, clippy, tests, deny, machete, web build
just fmt          # format Rust and web
```

`just check` also needs [cargo-nextest](https://nexte.st/),
[cargo-deny](https://github.com/EmbarkStudios/cargo-deny) and
[cargo-machete](https://github.com/bnjbvr/cargo-machete). On macOS:
`brew install rustup just cargo-nextest cargo-deny` and `cargo install cargo-machete`.

| path | what |
|---|---|
| `crates/taskemperor-core` | library: opens the replica read-only, changes go through `task` ([taskchampion](https://crates.io/crates/taskchampion)), turns tasks into `task export`-shaped JSON, reports writes |
| `crates/taskemperor-server` | the `temperor` binary: an [axum](https://github.com/tokio-rs/axum) server with `GET /api/tasks`, `GET /api/config`, `GET /api/events` (server-sent events, one `changed` per write) and the built-in UI |
| `web` | the UI: React, Vite, TypeScript, Tailwind CSS |

The JSON between server and UI has the shape of `task export`, so any
producer of that shape can feed the UI.

Snapshot tests: after an intended change of the export shape, review and
accept with `cargo insta review` (or `INSTA_UPDATE=always cargo nextest run`).

## Credits

Colour palette inspired by Notion's dark theme. Notion is a trademark of
Notion Labs, Inc.; this project is not affiliated with or endorsed by it.

Release archives list the licenses of the bundled dependencies in
`THIRD-PARTY-RUST.md` and `THIRD-PARTY-WEB.md`.

## License

[MIT](LICENSE)
