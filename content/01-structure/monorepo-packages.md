# Claude Code: Monorepo and Package Structure

## 1. Overview

Claude Code exists as two distinct artifacts:

1. **The open-source GitHub repository** (`anthropics/claude-code`) -- a documentation-and-plugin monorepo with no application source code.
2. **The compiled npm package** (`@anthropic-ai/claude-code`) -- a self-contained, minified single-file CLI bundled with native binaries.

The open-source repo is **not** a traditional monorepo with `packages/` workspaces or a build system. It contains only plugins, operational scripts, CI workflows, examples, and a devcontainer -- all supporting an application whose source is proprietary and never published.

---

## 2. GitHub Repository Structure

**Path:** `repo/`

```
anthropics/claude-code/
├── .claude/                    # Claude Code's own commands (used in CI)
│   └── commands/
│       ├── commit-push-pr.md   # /commit-push-pr slash command
│       ├── dedupe.md           # /dedupe slash command (issue deduplication)
│       └── triage-issue.md     # /triage-issue slash command
├── .claude-plugin/
│   └── marketplace.json        # Plugin registry manifest (12 plugins)
├── .devcontainer/              # Sandboxed dev environment for Claude Code
│   ├── devcontainer.json
│   ├── Dockerfile
│   └── init-firewall.sh        # Network-restricted sandbox firewall
├── .github/
│   ├── ISSUE_TEMPLATE/         # 5 issue templates
│   └── workflows/              # 12 GitHub Actions workflows
├── .vscode/
│   └── extensions.json
├── examples/
│   ├── hooks/                  # 1 example hook (Python)
│   └── settings/               # 3 example settings profiles + README
├── plugins/                    # 13 official plugins
│   ├── README.md
│   ├── agent-sdk-dev/
│   ├── claude-opus-4-5-migration/
│   ├── code-review/
│   ├── commit-commands/
│   ├── explanatory-output-style/
│   ├── feature-dev/
│   ├── frontend-design/
│   ├── hookify/
│   ├── learning-output-style/
│   ├── plugin-dev/
│   ├── pr-review-toolkit/
│   ├── ralph-wiggum/
│   └── security-guidance/
├── Script/
│   └── run_devcontainer_claude_code.ps1   # Windows devcontainer launcher
├── scripts/                    # CI/operational scripts (8 files)
├── CHANGELOG.md                # 174 KB changelog
├── README.md
├── LICENSE.md                  # Proprietary (Anthropic Commercial ToS)
├── SECURITY.md
├── .gitattributes
└── .gitignore
```

### Key Observation

There is **no source code** in this repository -- no `src/`, no `tsconfig.json`, no `package.json` with build scripts. The entire application is developed in a private repository and only the compiled bundle is published to npm. The open-source repo serves as:

- The community-facing issue tracker
- The plugin ecosystem hub
- Operational automation (CI workflows, issue triage)
- Documentation and examples

---

## 3. npm Package Structure

**Package:** `@anthropic-ai/claude-code` v2.1.83
**Path:** `npm-package/package/`

| File/Dir | Size | Description |
|---|---|---|
| `cli.js` | 12 MB (16,369 lines) | Single minified bundle -- entire application |
| `vendor/` | 42 MB | Platform-specific native binaries |
| `vendor/ripgrep/` | 29 MB | `rg` binary (6 platforms) |
| `vendor/tree-sitter-bash/` | 10 MB | `.node` addon (6 platforms) |
| `vendor/audio-capture/` | 2.6 MB | `.node` addon (6 platforms) |
| `resvg.wasm` | 2.4 MB | SVG rendering (for OG images / screenshots) |
| `sdk-tools.d.ts` | 120 KB (2,819 lines) | TypeScript type definitions for SDK tool I/O |
| `package.json` | 1.2 KB | Package manifest |
| `bun.lock` | 596 B | Lock file (optional deps only) |
| `README.md` | 2 KB | Install instructions |
| `LICENSE.md` | 147 B | Proprietary license reference |
| **Total** | **~57 MB** | |

### package.json Analysis

```json
{
  "name": "@anthropic-ai/claude-code",
  "version": "2.1.83",
  "bin": { "claude": "cli.js" },
  "engines": { "node": ">=18.0.0" },
  "type": "module",
  "dependencies": {},
  "optionalDependencies": {
    "@img/sharp-darwin-arm64": "^0.34.2",
    "@img/sharp-darwin-x64": "^0.34.2",
    "@img/sharp-linux-arm": "^0.34.2",
    "@img/sharp-linux-arm64": "^0.34.2",
    "@img/sharp-linux-x64": "^0.34.2",
    "@img/sharp-linuxmusl-arm64": "^0.34.2",
    "@img/sharp-linuxmusl-x64": "^0.34.2",
    "@img/sharp-win32-arm64": "^0.34.2",
    "@img/sharp-win32-x64": "^0.34.2"
  }
}
```

Source: `npm-package/package/package.json`

Key points:
- **Zero runtime dependencies** -- everything is bundled into `cli.js`
- **Optional dependencies** are only `@img/sharp` platform binaries (for image processing)
- The `prepare` script explicitly prevents direct npm publishing -- requires an `AUTHORIZED` env var, indicating a controlled release pipeline
- The `bin` entry registers the global `claude` command

### cli.js -- The Monolithic Bundle

The entire application is a single minified JavaScript file (12 MB, 16,369 lines). Key details extracted from the bundle:

**Header (lines 1-3):**
```js
#!/usr/bin/env node
// (c) Anthropic PBC. All rights reserved.
// Version: 2.1.83
```

**Build metadata embedded in the bundle:**
```js
{
  ISSUES_EXPLAINER: "report the issue at https://github.com/anthropics/claude-code/issues",
  PACKAGE_URL: "@anthropic-ai/claude-code",
  README_URL: "https://code.claude.com/docs/en/overview",
  VERSION: "2.1.83",
  FEEDBACK_CHANNEL: "https://github.com/anthropics/claude-code/issues",
  BUILD_TIME: "2026-03-24T22:15:20Z"
}
```

**CLI subcommands visible in the bundle:**
- `claude` (main interactive/print mode)
- `claude mcp serve|add-json|remove|list|get|add-from-claude-desktop|reset-project-choices`
- `claude auth login|status|logout`
- `claude plugin validate|list|install|uninstall|enable|disable|update`
- `claude plugin marketplace add|list|remove|update`
- `claude agents` (list configured agents)
- `claude auto-mode defaults|config|critique`
- `claude remote-control` / `claude rc`
- `claude doctor`
- `claude update` / `claude upgrade`
- `claude install [target]`
- `claude setup-token`

### Vendor Binaries -- Platform Matrix

Each vendor binary ships for 6 platform/architecture combinations:

| Platform | ripgrep | tree-sitter-bash | audio-capture |
|---|---|---|---|
| `arm64-darwin` | `rg` (4.2 MB) | `.node` (1.8 MB) | `.node` (430 KB) |
| `arm64-linux` | `rg` (5.0 MB) | `.node` (1.7 MB) | `.node` (449 KB) |
| `arm64-win32` | `rg.exe` (3.8 MB) | `.node` (1.6 MB) | `.node` (437 KB) |
| `x64-darwin` | `rg` (4.9 MB) | `.node` (1.8 MB) | `.node` (421 KB) |
| `x64-linux` | `rg` (6.3 MB) | `.node` (1.7 MB) | `.node` (483 KB) |
| `x64-win32` | `rg.exe` (5.2 MB) | `.node` (1.6 MB) | `.node` (481 KB) |

- **ripgrep** -- powers the `Grep` tool (content search)
- **tree-sitter-bash** -- parses bash commands for sandboxing/validation
- **audio-capture** -- native audio input for voice mode

### sdk-tools.d.ts -- Tool Type Definitions

Auto-generated TypeScript definitions for all tool input/output schemas. Defines types for 22 tools:

`Agent`, `Bash`, `TaskOutput`, `ExitPlanMode`, `FileEdit`, `FileRead`, `FileWrite`, `Glob`, `Grep`, `TaskStop`, `ListMcpResources`, `Mcp`, `NotebookEdit`, `ReadMcpResource`, `SubscribeMcpResource`, `UnsubscribeMcpResource`, `SubscribePolling`, `UnsubscribePolling`, `TodoWrite`, `WebFetch`, `WebSearch`, `AskUserQuestion`, `Config`, `EnterWorktree`, `ExitWorktree`

Source: `npm-package/package/sdk-tools.d.ts:1-62`

---

## 4. Plugin Ecosystem

### 4.1 Marketplace Manifest

The repository itself acts as a plugin marketplace via `.claude-plugin/marketplace.json`. This file follows a `$schema` at `https://anthropic.com/claude-code/marketplace.schema.json` and registers 12 plugins.

Source: `repo/.claude-plugin/marketplace.json`

### 4.2 Plugin Architecture

Every plugin follows this canonical structure:

```
plugin-name/
├── .claude-plugin/
│   └── plugin.json          # Required: name, version, description, author
├── commands/                # Slash commands (*.md with YAML frontmatter)
├── agents/                  # Specialized sub-agents (*.md)
├── skills/                  # Auto-triggered knowledge (SKILL.md + references/)
├── hooks/                   # Event handlers (hooks.json + scripts)
│   └── hooks.json           # Hook event registrations
├── examples/                # Example files (optional)
├── core/                    # Runtime code (optional, e.g. Python modules)
└── README.md
```

### 4.3 Plugin Inventory

| Plugin | Category | Commands | Agents | Skills | Hooks | Script Lang | File Count |
|---|---|---|---|---|---|---|---|
| `agent-sdk-dev` | development | 1 (`/new-sdk-app`) | 2 (`agent-sdk-verifier-py`, `agent-sdk-verifier-ts`) | 0 | 0 | -- | 5 |
| `claude-opus-4-5-migration` | development | 0 | 0 | 1 (`claude-opus-4-5-migration`) | 0 | -- | 5 |
| `code-review` | productivity | 1 (`/code-review`) | 0* | 0 | 0 | -- | 3 |
| `commit-commands` | productivity | 3 (`/commit`, `/commit-push-pr`, `/clean_gone`) | 0 | 0 | 0 | -- | 5 |
| `explanatory-output-style` | learning | 0 | 0 | 0 | 1 (SessionStart) | Shell | 4 |
| `feature-dev` | development | 1 (`/feature-dev`) | 3 (`code-explorer`, `code-architect`, `code-reviewer`) | 0 | 0 | -- | 6 |
| `frontend-design` | development | 0 | 0 | 1 (`frontend-design`) | 0 | -- | 4 |
| `hookify` | productivity | 4 (`/hookify`, `/list`, `/configure`, `/help`) | 1 (`conversation-analyzer`) | 1 (`writing-rules`) | 4 (PreToolUse, PostToolUse, Stop, UserPromptSubmit) | Python | 24 |
| `learning-output-style` | learning | 0 | 0 | 0 | 1 (SessionStart) | Shell | 4 |
| `plugin-dev` | development | 1 (`/create-plugin`) | 3 (`agent-creator`, `plugin-validator`, `skill-reviewer`) | 7 | 0 | Shell | 57 |
| `pr-review-toolkit` | productivity | 1 (`/review-pr`) | 6 | 0 | 0 | -- | 9 |
| `ralph-wiggum` | development | 3 (`/ralph-loop`, `/cancel-ralph`, `/help`) | 0 | 0 | 1 (Stop) | Shell | 7 |
| `security-guidance` | security | 0 | 0 | 0 | 1 (PreToolUse) | Python | 3 |

*\* code-review uses 5 parallel Sonnet agents orchestrated within its command, not declared as separate agent files.*

### 4.4 Hook Event Types Used

| Hook Event | Plugins Using It | Purpose |
|---|---|---|
| `SessionStart` | explanatory-output-style, learning-output-style | Inject instructions at session start |
| `PreToolUse` | hookify, security-guidance | Validate/intercept tool calls before execution |
| `PostToolUse` | hookify | React to tool calls after execution |
| `Stop` | hookify, ralph-wiggum | Intercept session exit |
| `UserPromptSubmit` | hookify | Process user input before sending |

### 4.5 Hook Implementation Languages

Hooks are implemented as external commands invoked by Claude Code:

- **Shell** (`.sh`): Used by explanatory-output-style, learning-output-style, ralph-wiggum
- **Python** (`.py`): Used by hookify (full Python package with `core/`, `hooks/`, `matchers/`, `utils/`), security-guidance
- Environment variable `${CLAUDE_PLUGIN_ROOT}` resolves to the plugin's installation directory

### 4.6 Largest Plugin: `plugin-dev`

The `plugin-dev` plugin is the most comprehensive, with 57 files organized across 7 skills:

| Skill | Purpose |
|---|---|
| `agent-development` | Agent creation patterns, system prompt design, triggering |
| `command-development` | Command frontmatter, workflows, testing |
| `hook-development` | Hook patterns, migration, linting scripts |
| `mcp-integration` | MCP server types, authentication, tool usage |
| `plugin-settings` | Settings parsing, validation |
| `plugin-structure` | Manifest reference, component patterns, examples |
| `skill-development` | Skill creation guidance |

Each skill follows the structure: `SKILL.md` (main), `references/` (deep docs), `examples/` (code samples), `scripts/` (tooling).

---

## 5. CI/CD and Operational Infrastructure

### 5.1 GitHub Actions Workflows (12 total)

| Workflow File | Trigger | Purpose |
|---|---|---|
| `claude.yml` | `@claude` mentions | Runs Claude Code Action (Sonnet 4.5) on issues/PRs |
| `claude-issue-triage.yml` | Issue opened/commented | Auto-triages issues with `/triage-issue` (Opus 4.6) |
| `claude-dedupe-issues.yml` | Issue opened | Runs `/dedupe` to find duplicate issues (Sonnet 4.5) |
| `auto-close-duplicates.yml` | Daily cron (9am UTC) | Closes confirmed duplicates via `scripts/auto-close-duplicates.ts` |
| `backfill-duplicate-comments.yml` | Manual dispatch | Retroactively finds duplicates for older issues |
| `issue-lifecycle-comment.yml` | Issue labeled | Posts lifecycle comments (needs-repro, needs-info) |
| `issue-opened-dispatch.yml` | Issue opened | Dispatches event to internal target repo |
| `lock-closed-issues.yml` | Daily cron (2pm UTC) | Locks issues closed for 7+ days |
| `log-issue-events.yml` | Issue opened/closed | Logs to Statsig analytics |
| `non-write-users-check.yml` | PR touching `.github/` | Warns about `allowed_non_write_users` changes |
| `remove-autoclose-label.yml` | Issue comment | Removes autoclose label on new activity |
| `sweep.yml` | Twice-daily cron | Enforces lifecycle label timeouts |

**Runner:** All workflows use `ubuntu-latest`.
**Script runtime:** Bun (for TypeScript scripts) and shell.

### 5.2 Operational Scripts (8 files)

| Script | Language | Purpose |
|---|---|---|
| `gh.sh` | Shell | Restricted `gh` CLI wrapper (only allows `issue view/list`, `search issues`, `label list`) |
| `edit-issue-labels.sh` | Shell | Adds/removes labels on issues |
| `comment-on-duplicates.sh` | Shell | Posts duplicate issue comments |
| `sweep.ts` | TypeScript | Enforces lifecycle timeouts (stale/autoclose) |
| `auto-close-duplicates.ts` | TypeScript | Closes issues marked as duplicates |
| `backfill-duplicate-comments.ts` | TypeScript | Retroactive duplicate detection |
| `issue-lifecycle.ts` | TypeScript | Shared lifecycle timeout definitions |
| `lifecycle-comment.ts` | TypeScript | Posts lifecycle notification comments |

### 5.3 Claude Code Slash Commands (repo-level)

The `.claude/commands/` directory contains 3 slash commands used by the CI workflows:

| Command | Allowed Tools | Used By |
|---|---|---|
| `/commit-push-pr` | git, gh pr create | Direct invocation |
| `/dedupe` | `./scripts/gh.sh`, `./scripts/comment-on-duplicates.sh` | `claude-dedupe-issues.yml` |
| `/triage-issue` | `./scripts/gh.sh`, `./scripts/edit-issue-labels.sh` | `claude-issue-triage.yml` |

Each command uses YAML frontmatter to restrict available tools, then provides structured prompts with inline bash expansions (e.g., `` !`git status` ``).

---

## 6. DevContainer -- Sandboxed Execution Environment

The `.devcontainer/` provides a Docker-based sandbox for running Claude Code in a network-restricted environment.

### Dockerfile Highlights

- **Base:** `node:20`
- **Installs:** git, gh, zsh, fzf, iptables, ipset, nano, vim, jq
- **Shell:** zsh with Powerlevel10k theme
- **Claude Code:** `npm install -g @anthropic-ai/claude-code@${CLAUDE_CODE_VERSION}`
- **User:** Runs as non-root `node` user

Source: `repo/.devcontainer/Dockerfile`

### Network Firewall (`init-firewall.sh`)

The firewall script (`130 lines`) implements strict network isolation:

**Allowed domains:**
- GitHub (IPs fetched from `api.github.com/meta`)
- `registry.npmjs.org`
- `api.anthropic.com`
- `sentry.io`
- `statsig.anthropic.com` / `statsig.com`
- VS Code marketplace domains

**Blocked:** Everything else (DROP policy, verified by testing `example.com`).

Source: `repo/.devcontainer/init-firewall.sh`

### Windows Support

`Script/run_devcontainer_claude_code.ps1` automates DevContainer setup on Windows using Docker or Podman backends.

---

## 7. Examples Directory

### Hook Example

`examples/hooks/bash_command_validator_example.py` -- A Python `PreToolUse` hook that intercepts `Bash` tool calls and suggests `rg` over `grep` and `rg --files` over `find -name`.

Source: `repo/examples/hooks/bash_command_validator_example.py`

### Settings Profiles

Three example settings configurations for enterprise deployments:

| Profile | Key Features |
|---|---|
| `settings-lax.json` | Disables bypass permissions mode, blocks plugin marketplaces |
| `settings-strict.json` | Everything in lax + blocks user hooks/permission rules, denies WebSearch/WebFetch, Bash requires approval |
| `settings-bash-sandbox.json` | Blocks user permission rules, requires Bash sandbox |

Source: `repo/examples/settings/`

---

## 8. Relationship Between Open-Source Repo and npm Package

```mermaid
graph TB
    subgraph "Private Repo (not published)"
        SRC[Application Source Code<br/>TypeScript]
        BUILD[Build Pipeline]
    end

    subgraph "npm Package (@anthropic-ai/claude-code)"
        CLI[cli.js<br/>12 MB minified bundle]
        VENDOR[vendor/<br/>ripgrep + tree-sitter + audio-capture]
        RESVG[resvg.wasm<br/>SVG rendering]
        TYPES[sdk-tools.d.ts<br/>Tool type definitions]
        PKG[package.json<br/>Zero dependencies]
    end

    subgraph "GitHub Repo (anthropics/claude-code)"
        PLUGINS[plugins/<br/>13 official plugins]
        MARKETPLACE[.claude-plugin/marketplace.json<br/>Plugin registry]
        WORKFLOWS[.github/workflows/<br/>12 CI workflows]
        SCRIPTS[scripts/<br/>8 operational scripts]
        COMMANDS[.claude/commands/<br/>3 slash commands]
        DEVCONTAINER[.devcontainer/<br/>Sandboxed Docker env]
        EXAMPLES[examples/<br/>Hooks + Settings]
        ISSUES[Issue Tracker]
    end

    SRC --> BUILD
    BUILD --> CLI
    BUILD --> TYPES

    MARKETPLACE --> PLUGINS
    WORKFLOWS --> SCRIPTS
    WORKFLOWS --> COMMANDS
    WORKFLOWS -->|uses| CLI
    DEVCONTAINER -->|installs| CLI

    PLUGINS -.->|installed by users via| CLI
    CLI -->|ships with| VENDOR
    CLI -->|ships with| RESVG
```

### Key Relationships

1. **The npm package contains no plugins.** Plugins live in the open-source repo and are installed separately via `claude plugin marketplace add` and `claude plugin install`.

2. **The open-source repo contains no application code.** It is purely community-facing infrastructure (plugins, automation, examples).

3. **CI workflows use Claude Code itself** -- the `claude-code-action@v1` GitHub Action runs Claude Code to triage issues, find duplicates, and respond to `@claude` mentions. This is a self-referential relationship: the tool's own issue management is powered by the tool.

4. **The devcontainer installs from npm** -- it pulls the published package, creating a sandboxed environment for development.

5. **sdk-tools.d.ts bridges the gap** -- it provides TypeScript types for tool inputs/outputs, enabling SDK consumers to build integrations without source access.

6. **The `prepare` script in package.json acts as a publish guard** -- it prevents unauthorized direct `npm publish`, requiring an `AUTHORIZED` environment variable that is set only by the internal release pipeline.

---

## 9. Quantitative Summary

### GitHub Repository

| Category | Count |
|---|---|
| Top-level directories | 10 |
| Plugins | 13 (12 in marketplace manifest, + plugin-dev has no marketplace entry) |
| Total plugin files (*.md, *.py, *.sh, *.json) | ~135 |
| GitHub Actions workflows | 12 |
| Operational scripts | 8 |
| Repo-level slash commands | 3 |
| Issue templates | 5 |
| Example files | 5 |

### npm Package

| Metric | Value |
|---|---|
| Package size (unpacked) | ~57 MB |
| cli.js size | 12 MB / 16,369 lines |
| Vendor binaries | 42 MB (18 binaries across 3 tools x 6 platforms) |
| Runtime dependencies | 0 |
| Optional dependencies | 9 (sharp platform binaries) |
| Tool types defined | 22 tools (input + output schemas) |
| Node.js version required | >=18.0.0 |
| Module system | ESM (`"type": "module"`) |

### Plugin Ecosystem Totals

| Component Type | Total Across All Plugins |
|---|---|
| Slash commands | 15 |
| Declared agents | 15 |
| Skills | 10 |
| Hook registrations | 8 (across 5 event types) |
| Python hook scripts | 5 |
| Shell hook scripts | 4 |

---

## 10. Design Observations

1. **Closed-source core, open-source periphery.** The application logic is proprietary and distributed as a minified bundle. The open-source repository provides the extensibility layer (plugins) and community infrastructure (issues, examples) but no visibility into the core implementation.

2. **Single-file distribution.** All application code is bundled into one 12 MB JavaScript file with zero npm dependencies. This eliminates supply chain risks from transitive dependencies and simplifies installation.

3. **Fat binary packaging.** The package ships native binaries for 6 platforms (3 architectures x 2 OS families + Windows), making it self-contained without requiring users to install ripgrep, tree-sitter, or audio capture tools separately.

4. **Plugin system is markdown-native.** Commands, agents, and skills are defined as Markdown files with optional YAML frontmatter. This makes plugins human-readable and LLM-friendly -- they are essentially structured prompts.

5. **Self-hosting pattern.** The repository uses Claude Code (via `claude-code-action`) to manage its own issues, creating a recursive feedback loop where the tool maintains its own community infrastructure.

6. **Strict separation of concerns.** The npm package is delivery-only (no build, no test, no source maps). The GitHub repo is community-only (no source code, no build artifacts). The private repo presumably contains the TypeScript source, build system, and tests.
