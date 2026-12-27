# WSL Terminal for DeepSeek Harness

English | [简体中文](README.zh-CN.md)

[![npm version](https://img.shields.io/npm/v/dsh-wsl-terminal?color=0f766e)](https://www.npmjs.com/package/dsh-wsl-terminal)
[![License: MIT](https://img.shields.io/badge/license-MIT-0f766e.svg)](LICENSE)
[![DSH](https://img.shields.io/badge/DSH-%5E0.4.0--rc.1-0f766e.svg)](#requirements)

Give **Windows-side DeepSeek Harness (DSH)** a real WSL workbench: a sidebar entry, a one-click switch between Windows and WSL filesystems, and agent tools that run Linux commands, read and edit WSL files, and keep persistent bash terminals. In WSL mode, DSH's own workspace list and new sessions follow your WSL project folder too.

![WSL Terminal demo: open the workbench, apply WSL mode, and DSH switches to the WSL workspace](docs/assets/demo.gif)

## Why use it

- **Use Linux toolchains from DSH on Windows** — run `node`, `npm`, `python3`, `git`, `gcc`, `make`, and anything else installed in WSL through `wsl_exec`.
- **Keep projects where they belong** — work on Windows projects through WSL's `/mnt/<drive>/...` mount, or switch to a project stored entirely inside WSL.
- **Sessions that follow the project** — applying WSL settings creates or reuses a DSH workspace named `WSL · <folder>` using the folder's `\\wsl.localhost\<distro>\...` view, opens it, and starts a blank session there.
- **Persistent terminals and file tools** — `wsl_terminal` keeps an interactive bash session for builds, REPLs, and debuggers; `wsl_fs` reads, writes, edits, and lists files inside WSL.
- **Zero runtime dependencies** — the plugin is plain ESM + a browser module, with no build step and no npm dependencies.
- **No telemetry** — the plugin adds no analytics and makes no network requests of its own.

## Requirements

- Windows 10 or 11 with WSL 2 and at least one installed distribution, for example Ubuntu 24.04.
- DeepSeek Harness with `engines.dsh` matching `^0.4.0-rc.1` (tested on DSH `0.4.0-rc.1`, Windows Desktop).
- A DSH profile with the standard workspace, storage, and subprocess services. The panel also uses the DSH workspace service to sync the sidebar workspace; without it, everything except workspace sync still works.

Check WSL from PowerShell:

```powershell
wsl --status
wsl -l -v
wsl -d Ubuntu-24.04 -- bash -lc "node --version; python3 --version"
```

## Install

### From npm (recommended)

1. Open **Plugins** in the DSH sidebar.
2. Choose **Add plugin**, enter the package name `dsh-wsl-terminal`, and confirm **Install**.
3. Keep the bundle enabled. **WSL 终端** (WSL Terminal) appears in the left sidebar; open it to reach the **WSL 工作台** (WSL workbench).

Pin a version with `dsh-wsl-terminal@1.0.0` if you need a reproducible install.

### From source

```powershell
git clone https://github.com/x1aomuchong/dsh-wsl-terminal.git
cd dsh-wsl-terminal
node --test test/*.test.mjs
```

Then in DSH choose **Plugins → Add plugin** and enter the absolute path of the cloned directory. DSH links local bundles, so source changes reload when the profile recomposes.

### From Discover (experimental plugin indexes)

1. In **Plugins**, open **Experimental plugins** and enable **Custom plugin indexes**.
2. Open the new **Discover** tab, choose **Add index source**, and enter:
   ```
   https://x1aomuchong.github.io/dsh-wsl-terminal/index.json
   ```
3. Search for **WSL Terminal**, open its page, and install the listed version.

DSH ships no official index; Discover lists only index sources you add yourself. The index in this repository is maintained by the plugin author, so check the source shown in the install confirmation.

## Quick start

1. Open **WSL 终端** in the sidebar. The workbench shows the WSL distribution, detected Linux tools, the active DSH workspace, and the current security boundary.
2. Under **环境与工具链** (Environment & toolchain), pick the distribution and one of the two filesystem modes, fill in the matching root, then click **应用设置** (Apply settings).
3. DSH saves the settings and switches to the workspace for that root. In WSL mode, a blank session opens inside `WSL · <folder>`; its session directory is the `\\wsl.localhost\...` view of the WSL root.
4. Ask the agent to work in the project. For example:

   > This project lives in WSL. Inspect `package.json` with `wsl_fs`, add a small test, run `npm test` with `wsl_exec`, and fix any failures.

5. Use the **Linux 工具链终端** console at the bottom of the workbench for quick one-off commands such as `node --version` or `python3 --version`. For interactive agent terminals, ask the agent to use `wsl_terminal`.

![WSL workbench showing the WSL filesystem mode, detected tools, and the synced DSH workspace](docs/assets/workbench.webp)

## How it works

| | Windows filesystem mode | WSL filesystem mode |
|---|---|---|
| Where project files live | On Windows, for example `D:\work\app` | Inside WSL, for example `/home/you/app` |
| DSH built-in `read` / `write` / `edit` | Continue to use Windows paths | Not reliable on WSL paths; use `wsl_fs` |
| Linux toolchain access | Through `/mnt/d/work/app` | Directly at the WSL root |
| Default directory for board commands | Configured Windows root | Configured WSL root |
| Default `wsl_exec` directory for an agent | The calling session's Windows directory mapped under `/mnt/<drive>` | Configured WSL root |
| Default persistent terminal directory | Session directory mapped under `/mnt`, or configured Windows root | Configured WSL root |
| DSH workspace created or reused | The Windows root workspace (for example `dsh-wsl-terminal`) | `WSL · <folder>` using the root's UNC view |

Changes are global to the current DSH profile and immediately update the tool guidance for later model requests. The workbench form only takes effect after you click **应用设置**; the 7-second status poll never overwrites unsaved edits. WSL connection health is re-probed when you refresh or apply settings.

### Workspace sync

- Applying settings creates or reuses the workspace for the active root with DSH's `workspaceRegistry.create`.
- In WSL mode the workspace path is the root's Windows view, `\\wsl.localhost\<distro>\...`, and the title is `WSL · <folder>`. The plugin also ensures the browser's workspace list knows about that workspace and then opens it, so the sidebar and the new blank session are in the right place right away.
- Switching back to Windows mode opens the configured Windows workspace again.
- One workspace record is kept per root. Older `WSL · ...` workspaces are not deleted when you change roots; manage them from DSH's workspace menu.
- If workspace creation fails or the profile has no workspace service, the mode and root still save. The workbench reports the sync error instead of rolling back your settings.
- The UNC path is used as the workspace identity and session directory. **DSH's native Windows file tools, Windows shell, and diff views are not reliable on WSL paths; keep using `wsl_fs`, `wsl_exec`, and `wsl_terminal` for actual WSL project work.**

![DSH workspace list with WSL · xiaomuchong selected and a blank session](docs/assets/workspace.webp)

## Agent tools

| Tool | What it does |
|---|---|
| `wsl_environment` | `action: "get"` inspects the selection, tools, DSH workspace, and terminals. `action: "set"` changes and persists `mode`, `distro`, `windows_root`, and `wsl_root`. |
| `wsl_exec` | Runs one command in WSL via `bash -lc` and returns stdout, stderr, exit code, duration, and truncation flags. Override the directory with `cwd`; set `timeout_ms` up to 600000 ms. |
| `wsl_fs` | Performs `list`, `read`, `write`, `edit`, `stat`, and `mkdir` in WSL. `write` creates parent directories; `edit` requires a unique match unless `replace_all: true`. |
| `wsl_terminal` | Manages per-agent persistent WSL bash sessions with `open`, `send`, `read`, `signal`, `close`, and `list`. `open` returns a `session_id` and startup output. |

The plugin also adds a mode-aware **WSL toolchain** system-prompt section so the model knows which filesystem tools to use and where commands start by default.

Example prompts:

- “Create a minimal Node.js project in this WSL workspace, add a test, run it with `npm test` via `wsl_exec`, and summarize the files.”
- “The project is stored in WSL. Search for `TODO` with `wsl_exec`, read the matching files with `wsl_fs`, and propose edits.”
- “Open a persistent WSL terminal in this project, start the dev server there, and show me the last 50 lines of output.”

## Safety and limitations

- **WSL runs outside DSH's Windows sandbox.** WSL commands, Linux tools called through `wsl_fs`, and persistent WSL terminals run with the WSL user's permissions. DSH's tool approval policy still applies, but a Windows filesystem sandbox does not constrain processes inside WSL.
- **Read-only sessions are refused.** `wsl_exec`, `wsl_fs` writes/mkdir, and persistent terminals are rejected in read-only sessions.
- **`workspace-write` is only a partial boundary.** `wsl_fs` checks workspace containment for writes (and allows `/tmp`), but arbitrary Linux commands and writes through symlinks cannot be contained by the Windows sandbox. Do not treat these tools as a security sandbox for untrusted code.
- **Output limits.** `wsl_fs` reads up to 2 MiB and skips binary files. `wsl_exec` keeps the last 64 KiB of stdout and stderr by default and marks truncated output.
- **Line-oriented terminals.** Persistent WSL terminals use `TERM=dumb` and load the WSL user's login environment (`/etc/profile`, `~/.profile`, and so on). They are good for REPLs, builds, and debuggers, not full-screen TUI applications. Terminal sessions disappear when the DSH process exits or the plugin reloads.
- **Windows mode needs `/mnt` automount.** If WSL cannot see the mapped folder, applying settings returns an explicit error.
- **WSL hiccups are retried once.** On errors such as `E_UNEXPECTED`, the plugin retries once; if the failure persists, run `wsl --shutdown` and try again.
- **Compatibility.** `engines.dsh` is `^0.4.0-rc.1`. DSH is still in release-candidate stage; report compatibility issues on GitHub.

## Configuration

The bundle row accepts these optional defaults. After you click **应用设置**, the saved selection is authoritative.

| Field | Default | Meaning |
|---|---|---|
| `mode` | `windows` | `windows` or `wsl`. |
| `distro` | First installed distribution | WSL distribution name. |
| `windowsRoot` | User home directory | Windows project root for the workbench and calls without a session; with a session, Windows mode follows the session directory. |
| `wslRoot` | `~` | WSL project root, resolved to an absolute path when saved. |
| `maxOutputBytes` | `65536` | UTF-8 byte cap per output stream (stdout / stderr) for one command. |
| `commandTimeoutMs` | `120000` | Default command timeout. |
| `terminalTimeoutMs` | `30000` | Maximum wait for one persistent-terminal send. |
| `terminalIdleSilenceMs` | `2500` | Output silence after which a missing shell prompt is treated as likely idle. |
| `terminalStartupTimeoutMs` | `20000` | Persistent-terminal startup timeout. |

The selected mode, distribution, and roots are persisted through DSH's `storage` backend under unit `wsl_terminal`. If a profile has no usable storage, the workbench warns that settings last only for this run.

## Troubleshooting

| Symptom | What to try |
|---|---|
| Workbench shows WSL unavailable | Run `wsl -l -v` and `wsl --status`; start the distribution once (`wsl -d <distro>`), then refresh the workbench. |
| `E_UNEXPECTED` or a WSL service error | Run `wsl --shutdown`, reopen WSL, then apply settings again. |
| “WSL cannot see this Windows directory” | Confirm `/mnt` automount is enabled in `/etc/wsl.conf` and that the mapped directory exists. |
| Sidebar workspace not synced | Check the workbench notice. Your mode and roots are still saved; ensure the profile has the workspace service and that `\\wsl.localhost\<distro>\...` is reachable. |
| Built-in `read` / `write` fail in a WSL workspace | Expected on WSL UNC paths. Use `wsl_fs`, `wsl_exec`, and `wsl_terminal`. |
| Agent terminal has no colors or TUI rendering | Persistent terminals are line-oriented (`TERM=dumb`). Use them for REPLs, builds, and debuggers. |

## Development

```powershell
node --test test/*.test.mjs       # unit tests
npm pack --dry-run                # inspect publish contents
python scripts/build-demo-assets.py --workbench <workbench.png> --workspace <workspace.png> --out docs/assets
```

Repository layout:

- `index.js` — Host entry: tools, routes, workspace sync, prompt section.
- `client.js` — browser module registering the sidebar icon and the WSL workbench; no DSH client package dependency.
- `lib/manager.js` — shared state, persistence, validation, workspace sync, commands, and file operations.
- `lib/terminal-session.js` — persistent WSL bash sessions used by `wsl_terminal`.
- `lib/wsl-process.js`, `lib/wsl-path.js` — WSL process wrapper and path conversion.
- `lib/tools.js`, `lib/routes.js`, `lib/guidance.js` — agent tools, workbench HTTP routes, and model guidance.
- `icon.svg`, `locale/*.json` — icon and English / Chinese display metadata.
- `scripts/build-demo-assets.py` — builds the README screenshots and demo GIFs from real DSH captures; see [scripts/README.md](scripts/README.md).
- `site/index.json` and `.github/workflows/pages.yml` — the self-hosted DSH plugin index and its GitHub Pages deployment.

## Contributing

Issues and pull requests are welcome: [github.com/x1aomuchong/dsh-wsl-terminal/issues](https://github.com/x1aomuchong/dsh-wsl-terminal/issues). Please include your DSH version, Windows version, WSL distribution, and the exact workbench or tool error when reporting a problem.

## License

[MIT](LICENSE) © 2026 MuChen Xiao. This is a community plugin, not an official DeepSeek release.
