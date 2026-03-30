# CLI Entry Points & Startup Flow

> Analysis of `@anthropic-ai/claude-code` v2.1.83, built 2026-03-24
> Bundle: `cli.js` -- 12.5 MB, 16,369 lines, ESM, bundled with esbuild

---

## Table of Contents

1. [High-Level Architecture](#1-high-level-architecture)
2. [Entry Point: The Bootstrap Chain](#2-entry-point-the-bootstrap-chain)
3. [The `mhz()` Bootstrap Function](#3-the-mhz-bootstrap-function)
4. [The `Shz()` Main Function](#4-the-shz-main-function)
5. [The `bhz()` Run Function -- Commander.js Setup](#5-the-bhz-run-function----commanderjs-setup)
6. [Command Structure](#6-command-structure)
7. [CLI Flags & Options (Complete Catalog)](#7-cli-flags--options-complete-catalog)
8. [PreAction Hook -- Initialization Sequence](#8-preaction-hook----initialization-sequence)
9. [The Main Action Handler](#9-the-main-action-handler)
10. [React/Ink Rendering](#10-reactink-rendering)
11. [Session Management](#11-session-management)
12. [Non-Interactive (Print) Mode](#12-non-interactive-print-mode)
13. [Error Handling at Entry](#13-error-handling-at-entry)
14. [Startup Flow Diagram](#14-startup-flow-diagram)
15. [Performance Profiling Checkpoints](#15-performance-profiling-checkpoints)
16. [Key Identifiers Reference](#16-key-identifiers-reference)

---

## 1. High-Level Architecture

The CLI is a single bundled ESM file (`cli.js`) that serves as the entry point for all Claude Code functionality. It uses:

- **Commander.js** (`$R4` / `i4`) for argument parsing and sub-command routing
- **React + Ink** for the interactive terminal UI (REPL)
- **Zustand-like state store** (`iV6`) for application state management
- **Lazy module loading** via `Promise.resolve().then(() => ...)` for code splitting within the bundle
- **Performance marks** via `uq()` (maps to `profileCheckpoint`) for startup profiling

The package.json is minimal:

```json
{
  "name": "@anthropic-ai/claude-code",
  "version": "2.1.83",
  "bin": { "claude": "cli.js" },
  "engines": { "node": ">=18.0.0" },
  "type": "module"
}
```

No runtime dependencies are listed (everything is bundled), with only `@img/sharp-*` as optional platform-specific native dependencies for image processing.

---

## 2. Entry Point: The Bootstrap Chain

The very first lines of `cli.js`:

```js
#!/usr/bin/env node
// (c) Anthropic PBC. All rights reserved.
// Version: 2.1.83
// Want to see the unminified source? We're hiring!
// https://job-boards.greenhouse.io/anthropic/jobs/4816199008
import{createRequire as Sn4}from"node:module";
```

The file begins with standard ESM boilerplate, a CJS compatibility shim (`createRequire`), and then ~16,000 lines of bundled modules using esbuild's lazy initialization pattern: `var y = (A, q) => () => (A && (q = A(A = 0)), q)`.

At the very bottom of the file (after all module definitions), the actual execution begins:

```js
// Global environment setup (synchronous, runs immediately)
process.env.COREPACK_ENABLE_AUTO_PIN = "0";

// Increase heap for remote environments
if (process.env.CLAUDE_CODE_REMOTE === "true") {
  process.env.NODE_OPTIONS = (existing ? `${existing} ` : "") +
    "--max-old-space-size=8192";
}

// Top-level bootstrap
async function mhz() { /* ... */ }
mhz();
```

The `mhz()` call at the very end is what starts everything.

---

## 3. The `mhz()` Bootstrap Function

`mhz()` is the outermost async bootstrap. It performs fast-path routing **before** importing the main application module, to minimize startup latency for common operations.

### Fast-Path Routing (pre-import)

```
mhz()
  |
  +-- --version / -v / -V  -->  Print version, exit immediately
  |
  +-- --claude-in-chrome-mcp  -->  Start Chrome MCP server, return
  |
  +-- --chrome-native-host  -->  Start Chrome native host, return
  |
  +-- remote-control / rc / remote / sync / bridge
  |     |-- Check OAuth token
  |     |-- Check bridge enabled
  |     |-- Check min version
  |     |-- Check policy allows remote_control
  |     \-- Call bridgeMain(), return
  |
  +-- --tmux + --worktree  -->  Fast-path tmux worktree exec
  |
  +-- --update / --upgrade  -->  Rewrite argv to "update" subcommand
  |
  +-- --bare  -->  Set CLAUDE_CODE_SIMPLE=1
  |
  +-- Start capturing early stdin input
  |
  +-- Dynamic import of main module (y7A -> dl4)
  |     exports: { main: Shz, startDeferredPrefetches: dB8 }
  |
  \-- await main() (Shz)
```

Key design insight: The **version check** is the very first thing after argument parsing, using a raw object literal embedded in the bundle:

```js
if (A.length === 1 && (A[0] === "--version" || A[0] === "-v" || A[0] === "-V")) {
  console.log(`${{
    VERSION: "2.1.83",
    BUILD_TIME: "2026-03-24T22:15:20Z",
    // ... other build constants
  }.VERSION} (Claude Code)`);
  return;
}
```

This means `claude --version` never imports React, Commander, or any heavy module.

### Early Input Capture

Before the main import, `startCapturingEarlyInput()` is called. This captures keystrokes that arrive during the (potentially slow) main module import, so they aren't lost.

---

## 4. The `Shz()` Main Function

`Shz` is exported as `main` from the `dl4` module. It orchestrates the full initialization sequence.

### Initialization Steps

```
Shz() -- "main_function_start"
  |
  +-- Set NoDefaultCurrentDirectoryInExePath = "1"
  +-- Initialize warning handler (Uh4)
  +-- Register process.on("exit") handler -> xhz() (writes final escape sequences)
  +-- Register process.on("SIGINT") handler -> process.exit(0) (non-print mode only)
  |
  +-- Handle --handle-uri (deep link protocol handler)
  +-- Handle macOS URL scheme launch (com.anthropic.claude-code-url-handler)
  |
  +-- Detect execution mode:
  |     isNonInteractive = print || initOnly || sdkUrl || !process.stdout.isTTY
  |
  +-- Determine client type from environment:
  |     "github-action" | "sdk-typescript" | "sdk-python" | "sdk-cli"
  |     "claude-vscode" | "local-agent" | "claude-desktop" | "remote" | "cli"
  |
  +-- Set question preview format (markdown/html)
  +-- Eager-load settings (--settings, --setting-sources)  -- "eagerLoadSettings_start/end"
  |
  +-- await bhz()  -- "main_before_run" / "main_after_run"
  \-- Flush startup perf report
```

### Client Type Detection

The system supports many entry points, detected via environment variables:

| Environment Variable | Client Type |
|---|---|
| `GITHUB_ACTIONS=true` | `"github-action"` |
| `CLAUDE_CODE_ENTRYPOINT=sdk-ts` | `"sdk-typescript"` |
| `CLAUDE_CODE_ENTRYPOINT=sdk-py` | `"sdk-python"` |
| `CLAUDE_CODE_ENTRYPOINT=sdk-cli` | `"sdk-cli"` |
| `CLAUDE_CODE_ENTRYPOINT=claude-vscode` | `"claude-vscode"` |
| `CLAUDE_CODE_ENTRYPOINT=local-agent` | `"local-agent"` |
| `CLAUDE_CODE_ENTRYPOINT=claude-desktop` | `"claude-desktop"` |
| `CLAUDE_CODE_ENTRYPOINT=remote` or session token present | `"remote"` |
| *(default)* | `"cli"` |

The entrypoint is also auto-detected from argv: if `mcp serve` is found, it's set to `"mcp"`; if `CLAUDE_CODE_ACTION` is set, it's `"claude-code-github-action"`.

---

## 5. The `bhz()` Run Function -- Commander.js Setup

`bhz()` creates the Commander program and registers all commands and options.

```js
async function bhz() {
  uq("run_function_start");

  let q = new $R4()           // new Command()
    .configureHelp(A())       // sorted subcommands and options
    .enablePositionalOptions();

  // Register preAction hook
  q.hook("preAction", async (O) => { /* init sequence */ });

  // Register main command options (claude [prompt])
  q.name("claude")
    .description("Claude Code - starts an interactive session...")
    .argument("[prompt]", "Your prompt", String)
    // ... ~60 options registered ...
    .action(async (O, j) => { /* main action handler */ });

  // Early exit for print mode (skip subcommand registration)
  if (K && !_) {  // isPrint && !isProtocolUrl
    await q.parseAsync(process.argv);
    return q;
  }

  // Register subcommands (only for interactive mode)
  // mcp, auth, plugin, setup-token, agents, auto-mode,
  // remote-control, doctor, update, install

  await q.parseAsync(process.argv);
  return q;
}
```

Key optimization: When `--print` mode is detected, **subcommand registration is skipped entirely**. The `mcp`, `auth`, `plugin`, etc. subcommands are only registered for interactive use. This saves startup time for SDK/pipe usage.

---

## 6. Command Structure

### Top-Level Commands

| Command | Description | Aliases |
|---|---|---|
| `claude [prompt]` | Main interactive/print session (default) | -- |
| `claude mcp` | Configure and manage MCP servers | -- |
| `claude auth` | Manage authentication | -- |
| `claude plugin` | Manage Claude Code plugins | `plugins` |
| `claude setup-token` | Set up long-lived auth token | -- |
| `claude agents` | List configured agents | -- |
| `claude auto-mode` | Inspect auto mode config | -- |
| `claude remote-control` | Connect for remote-control sessions | `rc` |
| `claude doctor` | Check auto-updater health | -- |
| `claude update` | Check for and install updates | `upgrade` |
| `claude install [target]` | Install native build | -- |

### MCP Subcommands

| Subcommand | Description |
|---|---|
| `claude mcp serve` | Start the Claude Code MCP server |
| `claude mcp add <name> <command> [args...]` | Add an MCP server (stdio/SSE/HTTP) |
| `claude mcp remove <name>` | Remove an MCP server |
| `claude mcp list` | List configured MCP servers with health |
| `claude mcp get <name>` | Get details about an MCP server |
| `claude mcp add-json <name> <json>` | Add MCP server from JSON config |
| `claude mcp add-from-claude-desktop` | Import from Claude Desktop |
| `claude mcp reset-project-choices` | Reset .mcp.json approvals |
| `claude mcp xaa setup` | Configure XAA IdP connection |
| `claude mcp xaa login` | Cache IdP token |
| `claude mcp xaa show` | Show IdP config |
| `claude mcp xaa clear` | Clear IdP config |

### Auth Subcommands

| Subcommand | Description |
|---|---|
| `claude auth login` | Sign in (supports `--email`, `--sso`, `--console`, `--claudeai`) |
| `claude auth status` | Show auth status (`--json`, `--text`) |
| `claude auth logout` | Log out |

### Plugin Subcommands

| Subcommand | Description |
|---|---|
| `claude plugin validate <path>` | Validate a plugin manifest |
| `claude plugin list` | List installed plugins |
| `claude plugin install <plugin>` | Install from marketplace |
| `claude plugin uninstall <plugin>` | Uninstall a plugin |
| `claude plugin enable <plugin>` | Enable a disabled plugin |
| `claude plugin disable [plugin]` | Disable a plugin (`--all`) |
| `claude plugin update <plugin>` | Update to latest version |
| `claude plugin marketplace add` | Add a marketplace |
| `claude plugin marketplace list` | List marketplaces |
| `claude plugin marketplace remove` | Remove a marketplace |
| `claude plugin marketplace update` | Update marketplace(s) |

### Auto-Mode Subcommands

| Subcommand | Description |
|---|---|
| `claude auto-mode defaults` | Print default rules as JSON |
| `claude auto-mode config` | Print effective config as JSON |
| `claude auto-mode critique` | Get AI feedback on custom rules |

---

## 7. CLI Flags & Options (Complete Catalog)

### Visible Options

| Flag | Description |
|---|---|
| `-h, --help` | Display help |
| `-v, --version` | Output version number |
| `-d, --debug [filter]` | Debug mode with optional category filter (e.g., `"api,hooks"`) |
| `--debug-file <path>` | Write debug logs to file |
| `--verbose` | Override verbose mode from config |
| `-p, --print` | Print response and exit (pipe mode) |
| `--bare` | Minimal mode: skip hooks, LSP, plugins, CLAUDE.md discovery |
| `--output-format <format>` | `"text"`, `"json"`, `"stream-json"` (with `-p`) |
| `--include-partial-messages` | Include partial chunks (with `-p` + `stream-json`) |
| `--mcp-debug` | [DEPRECATED] Use `--debug` instead |
| `--dangerously-skip-permissions` | Bypass all permission checks |
| `--allow-dangerously-skip-permissions` | Enable bypass as an option |
| `--replay-user-messages` | Re-emit user messages on stdout |
| `--allowedTools, --allowed-tools <tools...>` | Allow specific tools |
| `--tools <tools...>` | Set available built-in tools |
| `--disallowedTools, --disallowed-tools <tools...>` | Deny specific tools |
| `--mcp-config <configs...>` | Load MCP servers from JSON |
| `-c, --continue` | Continue most recent conversation |
| `-r, --resume [value]` | Resume by session ID or open picker |
| `--fork-session` | Create new session ID when resuming |
| `--from-pr [value]` | Resume session linked to a PR |
| `--no-session-persistence` | Disable session saving (with `-p`) |
| `--model <model>` | Model alias or full name |
| `--agent <agent>` | Override agent setting |
| `--betas <betas...>` | Beta headers for API requests |
| `--fallback-model <model>` | Fallback when default is overloaded |
| `--settings <file-or-json>` | Additional settings source |
| `--add-dir <directories...>` | Additional tool access directories |
| `--ide` | Auto-connect to IDE on startup |
| `--strict-mcp-config` | Only use `--mcp-config` servers |
| `--session-id <uuid>` | Use specific session ID |
| `-n, --name <name>` | Display name for session |
| `--agents <json>` | Define custom agents as JSON |
| `--setting-sources <sources>` | Comma-separated setting sources |
| `--plugin-dir <path>` | Load plugins from directory (repeatable) |
| `--disable-slash-commands` | Disable all skills |
| `--chrome` / `--no-chrome` | Enable/disable Chrome integration |
| `--file <specs...>` | File resources to download at startup |
| `-w, --worktree [name]` | Create git worktree for session |
| `--tmux` | Create tmux session (requires `--worktree`) |
| `--brief` | Enable SendUserMessage tool |

### Hidden Options (SDK/Internal)

| Flag | Description |
|---|---|
| `--debug-to-stderr` | Debug output to stderr |
| `--init` | Run Setup hooks with init trigger |
| `--init-only` | Run Setup/SessionStart hooks, then exit |
| `--maintenance` | Run Setup hooks with maintenance trigger |
| `--json-schema <schema>` | JSON Schema for structured output |
| `--input-format <format>` | `"text"` or `"stream-json"` |
| `--thinking <mode>` | `"enabled"`, `"adaptive"`, `"disabled"` |
| `--max-thinking-tokens <n>` | [DEPRECATED] Max thinking tokens |
| `--max-turns <n>` | Max agentic turns (with `-p`) |
| `--max-budget-usd <amount>` | Maximum API spend |
| `--enable-auth-status` | Auth status messages in SDK mode |
| `--permission-prompt-tool <tool>` | MCP tool for permission prompts |
| `--system-prompt <prompt>` | System prompt override |
| `--system-prompt-file <file>` | System prompt from file |
| `--append-system-prompt <prompt>` | Append to default system prompt |
| `--append-system-prompt-file <file>` | Append system prompt from file |
| `--permission-mode <mode>` | Permission mode for session |
| `--prefill <text>` | Pre-fill prompt without submitting |
| `--deep-link-origin` | Session from deep link |
| `--deep-link-repo <slug>` | Deep link repo parameter |
| `--deep-link-last-fetch <ms>` | FETCH_HEAD mtime |
| `--resume-session-at <id>` | Resume up to specific message |
| `--rewind-files <id>` | Restore files to message state |
| `--effort <level>` | `"low"`, `"medium"`, `"high"`, `"max"` |
| `--workload <tag>` | Billing workload tag |
| `--sdk-url <url>` | Remote WebSocket for SDK I/O |
| `--teleport [session]` | Resume teleport session |
| `--remote [description]` | Create remote session |
| `--remote-control [name]` | Start with Remote Control |
| `--rc [name]` | Alias for `--remote-control` |
| `--advisor <model>` | Server-side advisor tool |
| `--enable-auto-mode` | Opt in to auto mode |
| `--channels <servers...>` | Channel notification servers |
| `--agent-id <id>` | Teammate agent ID |
| `--agent-name <name>` | Teammate display name |
| `--team-name <name>` | Team name for swarm coordination |
| `--agent-color <color>` | Teammate UI color |
| `--plan-mode-required` | Require plan mode |
| `--parent-session-id <id>` | Parent session for analytics |
| `--teammate-mode <mode>` | `"auto"`, `"tmux"`, `"in-process"` |
| `--agent-type <type>` | Custom agent type |
| `--handle-uri` | Handle deep link URI (internal) |

---

## 8. PreAction Hook -- Initialization Sequence

Before any command action runs, the `preAction` hook executes this initialization sequence:

```
preAction hook -- "preAction_start"
  |
  +-- await Promise.all([vZA(), pu7()])     -- "preAction_after_mdm"
  |     vZA = Load managed device policies (MDM / plist / registry)
  |     pu7 = Load additional policy data
  |
  +-- await mh4()                            -- "preAction_after_init"
  |     Initialize core subsystems
  |
  +-- Set process.title = "claude"
  |     (unless CLAUDE_CODE_DISABLE_TERMINAL_TITLE is set)
  |
  +-- Initialize error log sink (lazy import)  -- "preAction_after_sinks"
  +-- BO6() -- Initialize telemetry sink
  |
  +-- Process --plugin-dir options
  +-- XF8(pluginDirs) + Sv("preAction: --plugin-dir inline plugins")
  |
  +-- Vhz() -- Run migrations                 -- "preAction_after_migrations"
  |     rU4()  - Migrate auto-updates setting
  |     aU4()  - Migrate bypass permissions accepted
  |     tU4()  - Migrate MCP json server choices
  |     PQ4(), $Q4(), qQ4(), jQ4(), JQ4(), _Q4(), YQ4()  - Other migrations
  |     QW4()  - Async migration
  |
  +-- gCq() -- Load/sync remote settings      -- "preAction_after_remote_settings"
  +-- Am1() -- Apply setting syncs             -- "preAction_after_settings_sync"
```

---

## 9. The Main Action Handler

The default `claude [prompt]` action handler is the largest and most complex part of the CLI. Here is its high-level flow:

```
action(prompt, options) -- "action_handler_start"
  |
  +-- Handle "code" prompt (user typed "claude code")
  |     -> Warn: "Tip: You can launch Claude Code with just `claude`"
  |
  +-- Parse all option flags into local variables
  +-- Determine debug/verbose/print/bare modes
  |
  +-- Handle --settings / --setting-sources
  +-- Detect entrypoint type (Rhz)
  +-- Determine client type
  |
  +-- STDIN handling:
  |     If !process.stdin.isTTY and not "mcp":
  |       Read stdin (with 3s timeout warning)
  |       Concatenate with prompt argument
  |
  +-- Permission mode resolution
  +-- Model resolution (alias expansion: "sonnet" -> "claude-sonnet-4-6")
  +-- MCP server initialization
  +-- Tool resolution
  +-- Agent definition resolution
  |
  +-- IF --print mode (non-interactive):
  |     Import runHeadless
  |     Call runHeadless() with all config
  |     (No React/Ink rendering)
  |     RETURN
  |
  +-- IF --continue:
  |     Load most recent conversation
  |     Call b68() to render REPL with restored messages
  |
  +-- IF --resume / --from-pr / --teleport:
  |     Load specified conversation
  |     Show session picker if needed
  |     Call b68() or NU4() to render REPL
  |
  +-- ELSE (new session):
  |     Handle deep links, prefill
  |     Call b68() to render fresh REPL
  |
  \-- Set version on Commander program
```

### Two Rendering Paths

The action handler routes to one of two rendering functions:

1. **`b68()`** -- Renders the REPL directly with the `App` + `REPL` (aka `D7A`) component. Used for: new sessions, `--continue`, `--resume` with known session ID, remote control.

2. **`NU4()`** -- Renders the `App` with a `ResumeConversation` picker component (`CVz`). Used for: `--resume` without a session ID (opens interactive picker), `--from-pr`.

Both use `v26()` as the underlying Ink render function.

---

## 10. React/Ink Rendering

### Component Hierarchy

```
v26(rootElement)                    -- Ink render() call
  |
  App (from S8A module)             -- Top-level provider shell
    |
    +-- FpsMetricsProvider
    +-- StoreProvider (Zustand)
    +-- ThemeProvider
    +-- NotificationProvider
    +-- KeybindingProvider
    |
    \-- children:
          |
          +-- LJ (FullScreenLayout)
          |
          +-- D7A (REPL component)   -- The main interactive loop
          |     |
          |     +-- Transcript view (message history, virtual scroll)
          |     +-- Prompt input (with autocomplete, slash commands)
          |     +-- Status bar (model, tokens, cost)
          |     +-- Tool confirmation queue
          |     +-- Search overlay
          |     +-- Spinner/loading states
          |     +-- Notifications
          |     \-- Remote session UI
          |
          OR
          |
          +-- CVz (ResumeConversation) -- Session picker
                +-- Session list with search
                +-- Cross-project detection
                +-- Teleport repo mismatch dialog
```

### The REPL Component (`D7A`)

This is the core interactive component. Key props:

```typescript
D7A({
  commands,                    // Slash commands
  debug,                       // Debug mode flag
  initialTools,                // Pre-resolved tool list
  initialMessages,             // Restored messages (for resume)
  pendingHookMessages,         // Messages from pre-action hooks
  initialFileHistorySnapshots, // File state snapshots
  initialContentReplacements,  // Content replacement rules
  initialAgentName,            // Agent name (for multi-agent)
  initialAgentColor,           // Agent color
  mcpClients,                  // Connected MCP clients
  dynamicMcpConfig,            // Runtime MCP config
  autoConnectIdeFlag,          // IDE auto-connect
  strictMcpConfig,             // Strict MCP mode
  systemPrompt,                // System prompt override
  appendSystemPrompt,          // Appended system prompt
  mainThreadAgentDefinition,   // Agent definition
  disableSlashCommands,        // Disable skills
  taskListId,                  // Task list ID
  remoteSessionConfig,         // Remote control config
  directConnectConfig,         // Direct connect config
  sshSession,                  // SSH session
  thinkingConfig,              // Thinking mode config
})
```

The REPL component manages:
- Message state with `useState` (not the store, for performance)
- Streaming tool uses
- Focus modes: `"prompt"` vs `"transcript"`
- Virtual scrolling
- Search with `/` key
- Spinner animation states
- Terminal title updates
- Keyboard shortcut handling via `Jq` (useInput wrapper)

---

## 11. Session Management

### Session Storage

Sessions are stored as files on disk in the Claude data directory (`~/.claude/`). The `ZA6()` function loads a conversation by path, and `Je6()` lists available sessions.

### Session Resume Flow

```
--resume [sessionId]
  |
  +-- If exact session ID provided:
  |     Load from disk -> ZA6(sessionId)
  |     Render REPL with restored messages
  |
  +-- If search term provided:
  |     Search sessions by name -> vU(searchTerm)
  |     If exactly one match, load it
  |     Otherwise, open picker with search pre-filled
  |
  +-- If no argument (--resume with no value):
  |     Open interactive session picker (NU4 -> ResumeConversation)
  |     User selects from list sorted by last update
  |
  \-- --fork-session flag:
        Create new session ID instead of reusing original
```

### Session Continue Flow

```
--continue
  |
  +-- Clear session caches
  +-- Load most recent conversation for current directory
  +-- If none found -> error "No conversation found to continue"
  +-- Process with FAA() (restore agent, attribution, etc.)
  +-- Render REPL with restored messages
```

### Session Persistence

- Session persistence can be disabled with `--no-session-persistence` (print mode only)
- `ZF8(!0)` disables persistence when the flag is set
- Sessions track: messages, file history snapshots, content replacements, agent name/color, worktree association, PR number

### Session ID

- Can be explicitly set with `--session-id <uuid>`
- Generated automatically for new sessions (`randomUUID`)
- Used in file paths and telemetry correlation

---

## 12. Non-Interactive (Print) Mode

When `-p` / `--print` is used, the CLI takes a completely different path:

```
Print mode
  |
  +-- Skip subcommand registration (performance optimization)
  +-- Skip React/Ink rendering entirely
  +-- Import runHeadless module (Pl4 -> Ml4)
  +-- Call runHeadless() with:
  |     - State store (getState/setState)
  |     - Resolved tools
  |     - Output format (text/json/stream-json)
  |     - Max turns, max budget
  |     - System prompt
  |     - Permission prompt tool
  |     - Thinking config
  |     - Fork/resume options
  \-- Process streams directly to stdout
```

The headless runner (`runHeadless`) handles the API conversation loop without any terminal UI, making it suitable for piping and scripting.

### STDIN Handling in Print Mode

```js
async function Chz(prompt, inputFormat) {
  if (!process.stdin.isTTY && !process.argv.includes("mcp")) {
    if (inputFormat === "stream-json") return process.stdin;
    // Read stdin with 3-second timeout
    // Concatenate with prompt argument
  }
  return prompt;
}
```

---

## 13. Error Handling at Entry

### Top-Level Error Handling

1. **Process exit handler**: `process.on("exit", () => xhz())` -- Writes terminal cleanup escape sequences (cursor show, etc.)

2. **SIGINT handler**: `process.on("SIGINT", () => { if (isPrint) return; process.exit(0); })` -- In print mode, SIGINT is ignored (let the API call complete); in interactive mode, exit cleanly.

3. **Graceful shutdown** (`G4`): The `G4()` function (aliased to `l4()` for quick calls) handles:
   - Setting a hard timeout (5+ seconds)
   - Flushing telemetry
   - Running session-end hooks with timeout
   - Writing final escape sequences
   - Force-killing if graceful shutdown exceeds timeout

```js
async function G4(exitCode = 0, reason = "other", context) {
  if (alreadyExiting) return;
  alreadyExiting = true;

  // Set hard timeout
  setTimeout(() => { cleanup(); process.exit(exitCode); },
    Math.max(5000, hookTimeout + 3500));

  // Run session-end hooks
  await executeSessionEndHooks(reason, { signal: AbortSignal.timeout(hookTimeout) });

  // Flush telemetry
  await Promise.race([
    Promise.all([flushTelemetry(), flushPerfetto()]),
    new Promise(r => setTimeout(r, 500).unref())
  ]);
}
```

4. **Settings errors**: If `--settings` provides invalid JSON or the settings file is malformed, a dialog (`InvalidSettingsDialog`) is shown with options to exit or continue without those settings.

5. **Inspector detection**: `vhz()` checks if Node.js is running under a debugger (`--inspect`, `--debug`) and exits with code 1 if so (preventing accidental debug mode in production).

---

## 14. Startup Flow Diagram

```mermaid
flowchart TD
    A["node cli.js"] --> B["mhz() -- Bootstrap"]
    B --> C{Fast-path check}
    C -->|"--version"| D["Print version, exit"]
    C -->|"--chrome-mcp"| E["Start Chrome MCP server"]
    C -->|"remote/rc/bridge"| F["Bridge authentication & launch"]
    C -->|"--tmux + --worktree"| G["Tmux worktree fast path"]
    C -->|"Normal"| H["Start capturing early input"]

    H --> I["Dynamic import: main module"]
    I --> J["Shz() -- Main function"]

    J --> K["Register exit/SIGINT handlers"]
    K --> L{URI handler?}
    L -->|"--handle-uri"| M["Handle deep link, exit"]
    L -->|"No"| N["Detect execution mode"]

    N --> O["Determine client type"]
    O --> P["Eager-load settings"]
    P --> Q["bhz() -- Commander setup"]

    Q --> R["Register preAction hook"]
    R --> S["Register main command + options"]
    S --> T{Print mode?}

    T -->|"Yes"| U["Skip subcommand registration"]
    T -->|"No"| V["Register subcommands:\nmcp, auth, plugin, etc."]

    U --> W["parseAsync(process.argv)"]
    V --> W

    W --> X["preAction hook fires"]
    X --> Y["Load MDM policies"]
    Y --> Z["Initialize core subsystems"]
    Z --> AA["Set process.title"]
    AA --> AB["Initialize error/telemetry sinks"]
    AB --> AC["Process plugins"]
    AC --> AD["Run migrations"]
    AD --> AE["Load remote settings"]

    AE --> AF{Which command?}
    AF -->|"claude [prompt]"| AG["Main action handler"]
    AF -->|"mcp serve"| AH["Start MCP server"]
    AF -->|"auth login"| AI["OAuth flow"]
    AF -->|"update"| AJ["Check for updates"]
    AF -->|"Other subcommand"| AK["Execute subcommand"]

    AG --> AL{Print mode?}
    AL -->|"Yes"| AM["runHeadless()"]
    AL -->|"No"| AN{Resume mode?}

    AN -->|"--continue"| AO["Load latest session"]
    AN -->|"--resume"| AP["Load/pick session"]
    AN -->|"New session"| AQ["Create fresh session"]

    AO --> AR["b68() -- Render REPL via Ink"]
    AP --> AR
    AQ --> AR
    AP -->|"No session ID"| AS["NU4() -- Render session picker"]
    AS --> AR

    AR --> AT["React/Ink interactive loop"]
    AM --> AU["Headless API loop -> stdout"]
```

---

## 15. Performance Profiling Checkpoints

The CLI uses `uq()` (mapped to `profileCheckpoint`) to mark timing points. These are used for startup performance analysis when `CLAUDE_CODE_PROFILE_STARTUP=1`. Sampled at 0.5% rate for telemetry.

| Checkpoint | Location |
|---|---|
| `cli_entry` | First mark in `mhz()` |
| `cli_claude_in_chrome_mcp_path` | Chrome MCP fast path |
| `cli_chrome_native_host_path` | Chrome native host fast path |
| `cli_bridge_path` | Bridge/remote fast path |
| `cli_tmux_worktree_fast_path` | Tmux worktree fast path |
| `cli_before_main_import` | Before dynamic import of main |
| `cli_after_main_import` | After dynamic import |
| `cli_after_main_complete` | After `main()` returns |
| `main_function_start` | Start of `Shz()` |
| `main_warning_handler_initialized` | Warning handler set up |
| `main_client_type_determined` | Client type resolved |
| `main_before_run` | Before `bhz()` |
| `main_after_run` | After `bhz()` |
| `main_tsx_entry` | Module-level in main TSX |
| `main_tsx_imports_loaded` | All imports resolved |
| `run_function_start` | Start of `bhz()` |
| `run_commander_initialized` | Commander created |
| `run_main_options_built` | All options registered |
| `run_before_parse` | Before `parseAsync` |
| `run_after_parse` | After `parseAsync` |
| `preAction_start` | PreAction hook begins |
| `preAction_after_mdm` | MDM policies loaded |
| `preAction_after_init` | Core init complete |
| `preAction_after_sinks` | Error/telemetry sinks ready |
| `preAction_after_migrations` | Migrations complete |
| `preAction_after_remote_settings` | Remote settings loaded |
| `preAction_after_settings_sync` | Settings synced |
| `action_handler_start` | Main action handler begins |
| `action_after_hooks` | After hook execution |
| `eagerLoadSettings_start/end` | Settings loading |
| `before_connectMcp` / `after_connectMcp` | MCP connection |
| `before_print_import` / `after_print_import` | Headless module import |

Measured intervals reported to telemetry (`tengu_startup_perf`):
- `import_time_ms`: `cli_entry` -> `main_tsx_imports_loaded`
- `init_time_ms`: `init_function_start` -> `init_function_end`
- `settings_time_ms`: `eagerLoadSettings_start` -> `eagerLoadSettings_end`
- `total_time_ms`: `cli_entry` -> `main_after_run`

---

## 16. Key Identifiers Reference

Minified names to conceptual mapping (from bundle analysis):

| Minified | Likely Original | Purpose |
|---|---|---|
| `mhz` | `bootstrapCli` | Top-level bootstrap function |
| `Shz` | `main` | Main initialization function |
| `bhz` | `run` | Commander setup and parse |
| `D7A` | `REPL` | Main interactive REPL component |
| `b68` | `renderApp` | Render REPL with Ink |
| `NU4` | `renderResumePicker` | Render session picker with Ink |
| `v26` | `inkRender` | Low-level Ink render wrapper |
| `G4` | `gracefulExit` | Graceful shutdown |
| `l4` | `exit` | Quick exit wrapper |
| `uq` | `profileCheckpoint` | Performance profiling mark |
| `$R4` | `Command` | Commander.js Command class |
| `i4` | `Option` | Commander.js Option class |
| `Q` | `logEvent` | Telemetry event logger |
| `V` | `debug` | Debug logger |
| `r6` | `isTruthy` | Environment variable boolean check |
| `Y8` | `chalk` | Terminal color library |
| `J8` | `getSettings` | Get user settings |
| `GA` | `getComputedSettings` | Get computed settings |
| `ZA6` | `loadConversation` | Load session from disk |
| `iV6` | `createStore` | Create Zustand-like store |
| `FAA` | `processRestoredSession` | Process restored session data |
| `ZF8` | `disableSessionPersistence` | Disable saving sessions |
| `sD` | `setSessionFile` | Set session file path |
| `GM` | `getSessionFilePath` | Get path for session ID |
| `X$6` | `markSessionAsResumed` | Mark session resumed |
| `LJ` | `FullScreenLayout` | Ink full-screen layout |

---

## Summary

The Claude Code CLI implements a sophisticated multi-path entry system optimized for startup performance:

1. **Fast paths** in `mhz()` handle `--version`, Chrome MCP, and bridge mode without importing the main module.
2. **Lazy loading** via `Promise.resolve().then(() => ...)` defers heavy imports until needed.
3. **Print mode** skips subcommand registration and React/Ink entirely.
4. **PreAction hook** runs common initialization (policies, settings, migrations, telemetry) once before any command.
5. **React/Ink** renders the interactive REPL with the `D7A` (REPL) component inside an `App` shell with providers.
6. **Session management** supports continue, resume by ID, resume by search, fork, teleport, and PR-linked sessions.
7. **Performance profiling** with ~30 checkpoints enables detailed startup analysis.

The entire system is designed around the principle of "pay only for what you use" -- fast exits for simple operations, deferred loading for complex ones.
