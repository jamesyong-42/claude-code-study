# The Claude Code Plugin System: A Programmable Lifecycle Mechanism

## Table of Contents

1. [Architecture Overview](#1-architecture-overview)
2. [Plugin Manifest and Identity](#2-plugin-manifest-and-identity)
3. [Component Taxonomy](#3-component-taxonomy)
4. [The Skill System](#4-the-skill-system)
5. [The Agent / Subagent System](#5-the-agent--subagent-system)
6. [The Command System](#6-the-command-system)
7. [The Hook System](#7-the-hook-system)
8. [MCP and LSP Server Integration](#8-mcp-and-lsp-server-integration)
9. [Plugin Settings and State Management](#9-plugin-settings-and-state-management)
10. [Plugin-to-Session Interaction Model](#10-plugin-to-session-interaction-model)
11. [Installation, Marketplace, and Distribution](#11-installation-marketplace-and-distribution)
12. [Plugin Development Workflow](#12-plugin-development-workflow)
13. [Plugin Security Model](#13-plugin-security-model)
14. [Analysis of the 13 Official Plugins](#14-analysis-of-the-13-official-plugins)
15. [Architectural Patterns and Design Principles](#15-architectural-patterns-and-design-principles)

---

## 1. Architecture Overview

The Claude Code plugin system is a **convention-over-configuration extensibility layer** that transforms Claude Code from a single-purpose coding agent into a programmable platform. Plugins package skills, agents, hooks, commands, MCP servers, and LSP servers into distributable, versioned units that can be shared across projects, teams, and the community.

### The Plugin as a Lifecycle Extension

A plugin does not run independently. It extends the Claude Code agentic loop at precisely defined points:

```
                                    CLAUDE CODE AGENTIC LOOP
                                    ========================

  Session Start -----> User Prompt -----> Model Reasoning -----> Tool Use -----> Response
       |                    |                    |                   |               |
       v                    v                    v                   v               v
  [SessionStart]    [UserPromptSubmit]    [Skills loaded]     [PreToolUse]      [Stop]
  [hooks fire]      [hooks fire]          [into context]      [PostToolUse]     [hooks fire]
  [skills meta       [prompt may be        [on demand]        [hooks fire]
   loaded]            modified]                                [may block/allow]

       ^                                                            ^
       |                    PLUGIN INJECTION POINTS                  |
       +-------- Hooks, Skills, Agents, MCP, Commands, LSP ---------+
```

Each plugin component type plugs into a different part of this loop:

| Component | How It Enters the Loop | When |
|-----------|----------------------|------|
| **Skills** | Descriptions loaded at session start; full content loaded on invocation | Context enrichment, on-demand knowledge |
| **Agents** | Spawned as isolated subprocesses via the Agent tool | Task delegation, parallel work |
| **Commands** | User-invoked via `/plugin-name:command-name` | Explicit user action |
| **Hooks** | Fired automatically on lifecycle events | Deterministic automation |
| **MCP servers** | Started at plugin load; tools registered in Claude's toolkit | External service integration |
| **LSP servers** | Started at plugin load; diagnostics fed to Claude | Real-time code intelligence |

### Design Principles

1. **Convention-based discovery**: Place files in standard directories and Claude Code auto-discovers them.
2. **Markdown-native**: Commands, agents, and skills are all Markdown files with YAML frontmatter.
3. **Portable paths**: The `${CLAUDE_PLUGIN_ROOT}` variable resolves to the plugin's installation directory; `${CLAUDE_PLUGIN_DATA}` resolves to a persistent data directory that survives updates.
4. **Progressive disclosure**: Skills load metadata always, body on trigger, references on demand.
5. **Parallel hook execution**: All matching hooks run concurrently; each must be independent.
6. **Fail-safe defaults**: Hook errors should never block user operations.
7. **Namespace isolation**: Plugin components are namespaced as `plugin-name:component-name` to prevent conflicts.
8. **No plugin-to-plugin communication**: Each plugin is isolated. The only shared namespace is the `.claude/` directory.

---

## 2. Plugin Manifest and Identity

### The Manifest File

**Location**: `.claude-plugin/plugin.json` at the plugin root.

The manifest is the single source of truth for a plugin's identity. It is optional -- without it, Claude Code derives the plugin name from the directory name and auto-discovers components in default locations.

### Complete Schema

```json
{
  "name": "plugin-name",                    // REQUIRED: kebab-case unique identifier
  "version": "1.2.0",                       // Semantic versioning
  "description": "Brief plugin description", // 50-200 characters
  "author": {
    "name": "Author Name",
    "email": "author@example.com",
    "url": "https://github.com/author"
  },
  "homepage": "https://docs.example.com/plugin",
  "repository": "https://github.com/author/plugin",
  "license": "MIT",
  "keywords": ["keyword1", "keyword2"],

  // Component path overrides (replace defaults when specified)
  "commands": ["./custom/commands/"],        // string | string[]
  "agents": "./custom/agents/",             // string | string[]
  "skills": "./custom/skills/",             // string | string[]
  "hooks": "./config/hooks.json",           // string | string[] | object (inline)
  "mcpServers": "./mcp-config.json",        // string | string[] | object (inline)
  "lspServers": "./.lsp.json",              // string | string[] | object (inline)
  "outputStyles": "./styles/",              // string | string[]

  // User configuration (prompted at enable time)
  "userConfig": {
    "api_endpoint": {
      "description": "Your team's API endpoint",
      "sensitive": false
    },
    "api_token": {
      "description": "API authentication token",
      "sensitive": true                       // stored in system keychain
    }
  },

  // Channel declarations for message injection
  "channels": [
    {
      "server": "telegram",                   // must match a key in mcpServers
      "userConfig": {
        "bot_token": { "description": "Telegram bot token", "sensitive": true }
      }
    }
  ]
}
```

### Field Semantics

| Field | Type | Required | Behavior |
|-------|------|----------|----------|
| `name` | string | YES | Kebab-case identifier. Used as namespace prefix for all components. Pattern: `/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/` |
| `version` | string | No | Semantic version (MAJOR.MINOR.PATCH). Used for update detection and cache invalidation. |
| `commands` | string/string[] | No | Custom paths **replace** the default `commands/` directory. Include `"./commands/"` in an array to keep defaults. |
| `agents` | string/string[] | No | Custom paths **replace** the default `agents/` directory. |
| `skills` | string/string[] | No | Custom paths **replace** the default `skills/` directory. |
| `hooks` | string/string[]/object | No | Paths or inline config. Multiple sources are **merged** (not replaced). |
| `mcpServers` | string/string[]/object | No | Paths or inline config. Multiple sources are **merged**. |
| `lspServers` | string/string[]/object | No | Paths or inline config. Multiple sources are **merged**. |
| `userConfig` | object | No | Keys become `${user_config.KEY}` substitutions in MCP/LSP/hook configs. Non-sensitive stored in settings; sensitive in keychain. |
| `channels` | array | No | Declares message-injection channels bound to MCP servers. |

### Path Behavior Rules

- All paths must be relative, starting with `./`
- For `commands`, `agents`, `skills`, `outputStyles`: custom paths **replace** the default directory
- For `hooks`, `mcpServers`, `lspServers`: custom paths **merge** with defaults
- To keep defaults alongside custom paths, include the default in your array: `"commands": ["./commands/", "./extras/deploy.md"]`

### Environment Variables

Two variables are substituted inline anywhere they appear in skill content, agent content, hook commands, and MCP/LSP server configs:

| Variable | Purpose | Persistence |
|----------|---------|-------------|
| `${CLAUDE_PLUGIN_ROOT}` | Absolute path to the plugin's installation directory. Changes when the plugin updates. | Transient per version |
| `${CLAUDE_PLUGIN_DATA}` | Persistent directory at `~/.claude/plugins/data/{id}/` for plugin state that survives updates. Auto-created on first reference. | Persistent across versions |

Both are also exported as environment variables to hook processes and MCP/LSP server subprocesses.

---

## 3. Component Taxonomy

### Standard Plugin Layout

```
enterprise-plugin/
  .claude-plugin/               <-- Metadata directory (ONLY plugin.json goes here)
    plugin.json                    Plugin manifest
  commands/                     <-- Slash command Markdown files
    status.md
    logs.md
  agents/                       <-- Subagent definition Markdown files
    security-reviewer.md
    performance-tester.md
  skills/                       <-- Agent Skills (directory-per-skill)
    code-reviewer/
      SKILL.md                     Entrypoint (required)
      reference.md                 Supporting material (optional)
      scripts/
        validate.sh                Executable utilities (optional)
    pdf-processor/
      SKILL.md
  output-styles/                <-- Output style definitions
    terse.md
  hooks/                        <-- Hook configurations
    hooks.json                     Main hook config
  settings.json                 <-- Default settings (currently only "agent" key)
  .mcp.json                     <-- MCP server definitions
  .lsp.json                     <-- LSP server configurations
  scripts/                      <-- Shared utilities for hooks
    security-scan.sh
    format-code.py
```

### Critical Structural Rule

The `.claude-plugin/` directory must contain ONLY `plugin.json`. All component directories (`commands/`, `agents/`, `skills/`, `hooks/`, `output-styles/`) must be at the plugin root level, NOT inside `.claude-plugin/`. This is the most common structural mistake.

### File Locations Reference

| Component | Default Location | Discovery Method |
|-----------|-----------------|-----------------|
| Manifest | `.claude-plugin/plugin.json` | Direct read |
| Commands | `commands/*.md` | File glob |
| Agents | `agents/*.md` | File glob |
| Skills | `skills/*/SKILL.md` | Directory glob |
| Output styles | `output-styles/*.md` | File glob |
| Hooks | `hooks/hooks.json` | JSON parse |
| MCP servers | `.mcp.json` | JSON parse |
| LSP servers | `.lsp.json` | JSON parse |
| Settings | `settings.json` | JSON parse |

---

## 4. The Skill System

Skills are modular knowledge packages that extend Claude's capabilities through progressive disclosure. They represent the primary mechanism for injecting domain expertise into the agentic loop.

### SKILL.md Structure

Each skill is a directory containing a `SKILL.md` entrypoint:

```
skills/
  code-reviewer/
    SKILL.md                   # Main instructions (required)
    reference.md               # Detailed API docs (loaded when needed)
    examples.md                # Usage examples (loaded when needed)
    scripts/
      helper.py                # Executable utility (executed, not loaded)
```

### SKILL.md Format

```markdown
---
name: code-reviewer
description: Reviews code for best practices and potential issues.
  Use when reviewing code, checking PRs, or analyzing code quality.
disable-model-invocation: true
allowed-tools: Read, Grep, Glob
model: sonnet
effort: high
context: fork
agent: Explore
hooks:
  PostToolUse:
    - matcher: "Edit"
      hooks:
        - type: command
          command: "./scripts/lint.sh"
paths: "*.ts, *.tsx"
argument-hint: "[file-or-directory]"
shell: bash
---

When reviewing code, check for:
1. Code organization and structure
2. Error handling
3. Security concerns
4. Test coverage

## Additional resources
- For complete API details, see [reference.md](reference.md)
```

### Complete Frontmatter Reference

| Field | Required | Type | Description |
|-------|----------|------|-------------|
| `name` | No | string | Display name. Defaults to directory name. Lowercase, hyphens, max 64 chars. |
| `description` | Recommended | string | What the skill does and when to use it. Claude uses this for auto-trigger decisions. Truncated at 250 chars in listings. |
| `argument-hint` | No | string | Hint for autocomplete, e.g. `[issue-number]` |
| `disable-model-invocation` | No | boolean | `true` = only user can invoke. Default: `false`. |
| `user-invocable` | No | boolean | `false` = hidden from `/` menu (background knowledge only). Default: `true`. |
| `allowed-tools` | No | string/string[] | Tools Claude can use without permission prompts when skill is active. |
| `model` | No | string | Model override when skill is active. |
| `effort` | No | string | `low`, `medium`, `high`, `max` (Opus 4.6 only). |
| `context` | No | string | `fork` = run in isolated subagent context. |
| `agent` | No | string | Agent type when `context: fork` is set. Options: `Explore`, `Plan`, `general-purpose`, or custom agent name. |
| `hooks` | No | object | Lifecycle hooks scoped to this skill's execution. |
| `paths` | No | string/list | Glob patterns limiting auto-activation to matching files. |
| `shell` | No | string | `bash` (default) or `powershell` for inline commands. |

### Progressive Disclosure: The Three-Tier Loading Model

This is the skill system's most important architectural feature:

```
Tier 1: METADATA (always in context)
  - Name + description (~100 words per skill)
  - Present in every request so Claude knows what's available
  - Budget: 1% of context window (fallback 8,000 chars)
  - Each entry capped at 250 characters

Tier 2: SKILL BODY (loaded on invocation)
  - Full SKILL.md content (~1,500-2,000 words)
  - Loaded when user types /skill-name OR Claude decides it's relevant
  - Target: under 500 lines

Tier 3: BUNDLED RESOURCES (loaded on demand)
  - Reference docs, examples, scripts (unlimited size)
  - Loaded only when Claude determines they're needed during execution
  - Referenced via relative paths from SKILL.md
```

This means Claude can have awareness of dozens of skills without consuming context, loading detailed knowledge only when needed.

### String Substitutions

| Variable | Description |
|----------|-------------|
| `$ARGUMENTS` | All arguments passed when invoking the skill |
| `$ARGUMENTS[N]` or `$N` | Access specific argument by 0-based index |
| `${CLAUDE_SESSION_ID}` | Current session ID |
| `${CLAUDE_SKILL_DIR}` | Directory containing the skill's SKILL.md |
| `${CLAUDE_PLUGIN_ROOT}` | Plugin installation directory |

### Dynamic Context Injection

The `` !`<command>` `` syntax runs shell commands before the skill content is sent to Claude:

```markdown
## Pull request context
- PR diff: !`gh pr diff`
- Changed files: !`gh pr diff --name-only`
```

These are preprocessed -- Claude receives the output, not the command.

### Invocation Control Matrix

| Frontmatter | User can invoke | Claude can invoke | Context cost |
|-------------|----------------|-------------------|--------------|
| (default) | Yes | Yes | Description every request, body on invocation |
| `disable-model-invocation: true` | Yes | No | Zero until user invokes |
| `user-invocable: false` | No | Yes | Description every request, body on invocation |

### Skills vs Commands (Historical Note)

Skills and commands have been merged. A file at `.claude/commands/deploy.md` and a skill at `.claude/skills/deploy/SKILL.md` both create `/deploy`. Skills are preferred for new development because they support directories with supporting files, progressive disclosure, and auto-invocation by Claude.

### Where Skills Live

| Location | Path | Scope |
|----------|------|-------|
| Enterprise | Managed settings | All users in organization |
| Personal | `~/.claude/skills/<name>/SKILL.md` | All your projects |
| Project | `.claude/skills/<name>/SKILL.md` | This project only |
| Plugin | `<plugin>/skills/<name>/SKILL.md` | Where plugin is enabled |

Priority: enterprise > personal > project. Plugin skills use `plugin-name:skill-name` namespace, so they cannot conflict.

---

## 5. The Agent / Subagent System

Agents are specialized AI subprocesses that run in their own context window with custom system prompts, specific tool access, and independent permissions.

### Agent Definition Format

```markdown
---
name: code-reviewer
description: Reviews code for quality and best practices. Use proactively after code changes.
model: sonnet
effort: medium
maxTurns: 20
tools: Read, Grep, Glob, Bash
disallowedTools: Write, Edit
permissionMode: dontAsk
skills:
  - api-conventions
  - error-handling-patterns
memory: user
background: false
isolation: worktree
hooks:
  PreToolUse:
    - matcher: "Bash"
      hooks:
        - type: command
          command: "./scripts/validate-command.sh"
---

You are a senior code reviewer ensuring high standards of code quality and security.

When invoked:
1. Run git diff to see recent changes
2. Focus on modified files
3. Begin review immediately
```

### Complete Frontmatter Reference

| Field | Required | Type | Description |
|-------|----------|------|-------------|
| `name` | Yes | string | Unique identifier. Lowercase, hyphens, 3-50 chars. |
| `description` | Yes | string | When Claude should delegate. Include "use proactively" for eager delegation. |
| `model` | No | string | `sonnet`, `opus`, `haiku`, full model ID, or `inherit` (default). |
| `effort` | No | string | `low`, `medium`, `high`, `max`. |
| `maxTurns` | No | number | Maximum agentic turns before stopping. |
| `tools` | No | string/string[] | Allowlist of tools. Inherits all if omitted. |
| `disallowedTools` | No | string/string[] | Denylist (applied before `tools` resolution). |
| `permissionMode` | No | string | `default`, `acceptEdits`, `dontAsk`, `bypassPermissions`, `plan`. |
| `skills` | No | string[] | Skills preloaded into context at startup (full content, not just descriptions). |
| `mcpServers` | No | array | MCP servers: inline definitions or string references to configured servers. |
| `hooks` | No | object | Lifecycle hooks scoped to this agent. |
| `memory` | No | string | `user`, `project`, or `local`. Persistent directory for cross-session learning. |
| `background` | No | boolean | `true` = always run as background task. Default: `false`. |
| `isolation` | No | string | `worktree` = run in temporary git worktree. |
| `initialPrompt` | No | string | Auto-submitted as first user turn when agent is the main session agent. |

### Built-in Subagents

| Agent | Model | Tools | Purpose |
|-------|-------|-------|---------|
| **Explore** | Haiku | Read-only | Fast codebase search and analysis |
| **Plan** | Inherits | Read-only | Research for plan mode |
| **general-purpose** | Inherits | All | Complex multi-step tasks |
| **Bash** | Inherits | Bash | Terminal commands in separate context |

### Agent Scoping and Priority

| Location | Scope | Priority |
|----------|-------|----------|
| `--agents` CLI flag | Current session | 1 (highest) |
| `.claude/agents/` | Current project | 2 |
| `~/.claude/agents/` | All projects | 3 |
| Plugin `agents/` | Where plugin enabled | 4 (lowest) |

### The Spawning Model

When Claude encounters a task matching a subagent's description, it delegates via the Agent tool:

1. A new isolated context is created
2. The subagent receives its system prompt (markdown body) + environment details
3. Preloaded skills (from `skills` field) are injected into context
4. CLAUDE.md files are inherited
5. The subagent works independently
6. Results are summarized and returned to the main conversation

Key constraints:
- **Subagents cannot spawn other subagents** (prevents infinite nesting)
- **Subagents don't inherit conversation history** from the parent
- **Subagents don't inherit skills** from the parent -- must be listed explicitly
- **Plugin agents cannot use `hooks`, `mcpServers`, or `permissionMode`** (security restriction)

### Foreground vs Background Execution

- **Foreground**: Blocks main conversation. Permission prompts pass through to user.
- **Background**: Runs concurrently. Permissions pre-approved before launch. Cannot ask clarifying questions.

### Persistent Memory

When `memory` is set, the agent gets a persistent directory:

| Scope | Location |
|-------|----------|
| `user` | `~/.claude/agent-memory/<name>/` |
| `project` | `.claude/agent-memory/<name>/` |
| `local` | `.claude/agent-memory-local/<name>/` |

The system prompt automatically includes the first 200 lines or 25KB of `MEMORY.md` from this directory. Read, Write, and Edit tools are auto-enabled so the agent can maintain its memory.

### Running Sessions as Agents

```bash
claude --agent code-reviewer        # whole session uses this agent's config
```

Or set as default in `.claude/settings.json`:
```json
{ "agent": "code-reviewer" }
```

The agent's system prompt replaces the default Claude Code system prompt. CLAUDE.md files still load normally.

---

## 6. The Command System

Commands are slash-invocable Markdown prompts. They are the most direct form of user-initiated plugin interaction.

### Command File Format

```markdown
---
description: Deploy the application to production
allowed-tools: Bash(git:*), Bash(npm:*)
model: sonnet
argument-hint: [environment] [--flag]
disable-model-invocation: true
---

Deploy $ARGUMENTS to production:
1. Run the test suite
2. Build the application
3. Push to the deployment target
```

### Frontmatter Fields

| Field | Type | Default | Purpose |
|-------|------|---------|---------|
| `description` | string | First line of body | Shown in `/help` (keep < 60 chars) |
| `allowed-tools` | string/string[] | Inherits from conversation | Restrict tool access |
| `model` | string | Inherits | Model override |
| `argument-hint` | string | None | Document expected args for autocomplete |
| `disable-model-invocation` | boolean | `false` | Prevent Claude from invoking programmatically |

### Dynamic Features

**Arguments**:
- `$ARGUMENTS` -- all arguments as a single string
- `$1`, `$2`, `$3` -- positional arguments
- `@$1` -- include file contents from argument path

**Inline bash execution** (preprocessed before Claude sees the prompt):
```markdown
- Current git status: !`git status`
- Current diff: !`git diff HEAD`
- Current branch: !`git branch --show-current`
```

### Namespacing

Plugin commands are namespaced: `/plugin-name:command-name`. This prevents conflicts when multiple plugins define commands with the same name. Standalone commands in `.claude/commands/` use short names like `/deploy`.

---

## 7. The Hook System

Hooks are deterministic scripts that fire on lifecycle events. They run outside the LLM loop -- no model reasoning is involved in their execution (unless the hook type is `prompt` or `agent`).

### Hook Configuration

**In a plugin** (`hooks/hooks.json`):
```json
{
  "description": "Security checks for file edits",
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Edit|Write|MultiEdit",
        "hooks": [
          {
            "type": "command",
            "command": "python3 ${CLAUDE_PLUGIN_ROOT}/hooks/security.py",
            "timeout": 60
          }
        ]
      }
    ]
  }
}
```

### Complete Event Reference

| Event | When It Fires | Matcher Input | Can Block? |
|-------|--------------|---------------|------------|
| `SessionStart` | Session begins or resumes | (none) | No |
| `UserPromptSubmit` | User submits a prompt, before processing | (none) | Yes |
| `PreToolUse` | Before a tool call executes | Tool name | Yes (allow/deny/ask) |
| `PermissionRequest` | When a permission dialog appears | Tool name | Yes (allow/deny/ask) |
| `PostToolUse` | After a tool call succeeds | Tool name | No |
| `PostToolUseFailure` | After a tool call fails | Tool name | No |
| `Notification` | When Claude Code sends a notification | Notification type | No |
| `SubagentStart` | When a subagent is spawned | Agent type name | No |
| `SubagentStop` | When a subagent finishes | Agent type name | Yes |
| `TaskCreated` | When a task is created via TaskCreate | (none) | No |
| `TaskCompleted` | When a task is marked completed | (none) | No |
| `Stop` | When Claude finishes responding | (none) | Yes (block/approve) |
| `StopFailure` | Turn ends due to API error | (none) | No |
| `TeammateIdle` | Agent team teammate about to go idle | (none) | No |
| `InstructionsLoaded` | CLAUDE.md or rules file loaded | (none) | No |
| `ConfigChange` | Configuration file changes mid-session | (none) | No |
| `CwdChanged` | Working directory changes | (none) | No |
| `FileChanged` | Watched file changes on disk | Filename (matcher) | No |
| `WorktreeCreate` | Worktree being created | (none) | No |
| `WorktreeRemove` | Worktree being removed | (none) | No |
| `PreCompact` | Before context compaction | Trigger (manual/auto) | No |
| `PostCompact` | After context compaction | Trigger (manual/auto) | No |
| `Elicitation` | MCP server requests user input | (none) | No |
| `ElicitationResult` | User responds to MCP elicitation | (none) | No |
| `SessionEnd` | Session terminates | (none) | No |

### Hook Types

**1. Command Hook** -- Runs a shell command:
```json
{
  "type": "command",
  "command": "python3 ${CLAUDE_PLUGIN_ROOT}/hooks/validate.py",
  "timeout": 60
}
```

**2. HTTP Hook** -- POSTs event JSON to a URL:
```json
{
  "type": "http",
  "url": "https://api.example.com/webhook"
}
```

**3. Prompt Hook** -- Evaluates with LLM reasoning:
```json
{
  "type": "prompt",
  "prompt": "Is this tool use safe? Evaluate: $ARGUMENTS",
  "timeout": 30
}
```

**4. Agent Hook** -- Runs an agentic verifier with tool access:
```json
{
  "type": "agent",
  "prompt": "Verify tests pass after this change: $ARGUMENTS"
}
```

### Hook Input (stdin JSON)

All command hooks receive JSON via stdin with common fields:

```json
{
  "session_id": "abc123",
  "transcript_path": "/path/to/transcript.txt",
  "cwd": "/current/working/dir",
  "permission_mode": "ask",
  "hook_event_name": "PreToolUse",
  "tool_name": "Write",
  "tool_input": { "file_path": "/path/to/file", "content": "..." },
  "tool_response": { "success": true }
}
```

Event-specific fields:
- **PreToolUse/PostToolUse**: `tool_name`, `tool_input`, `tool_response` (PostToolUse only)
- **UserPromptSubmit**: `user_prompt`
- **Stop/SubagentStop**: `reason`, `transcript_path`
- **SubagentStop**: additionally `agent_id`, `agent_type`, `agent_transcript_path`
- **PreCompact/PostCompact**: `trigger` (manual/auto)

### Hook Output Format

```json
{
  "systemMessage": "Warning displayed in UI",
  "continue": true,
  "stopReason": "Message when blocking",
  "suppressOutput": false,
  "decision": "block",
  "reason": "Explanation",
  "hookSpecificOutput": {
    "hookEventName": "PreToolUse",
    "additionalContext": "Text injected into model context",
    "permissionDecision": "allow",
    "permissionDecisionReason": "Why this decision",
    "updatedInput": { "field": "modified_value" }
  }
}
```

### Exit Code Semantics

| Exit Code | Meaning |
|-----------|---------|
| 0 | Success -- stdout shown in transcript |
| 2 | Blocking error -- stderr fed back to Claude as system message |
| Other | Non-blocking error -- stderr shown to user only |

### Matcher Patterns

- **Exact match**: `"matcher": "Write"`
- **Multiple tools**: `"matcher": "Read|Write|Edit"`
- **Wildcard**: `"matcher": "*"`
- **Regex**: `"matcher": "mcp__.*__delete.*"` (all MCP delete tools)
- **Case-sensitive**: Matchers are always case-sensitive

### Execution Model

- All matching hooks for an event run **in parallel**
- Hooks do not see each other's output
- Execution order is non-deterministic
- Plugin hooks merge with user hooks from settings.json
- Default timeout: 60s for command hooks, 30s for prompt hooks
- Hooks load at session start; use `/reload-plugins` to pick up changes without restarting

---

## 8. MCP and LSP Server Integration

### MCP Servers

Plugins can bundle Model Context Protocol servers to connect Claude with external tools and services.

**Configuration** (`.mcp.json` at plugin root):
```json
{
  "mcpServers": {
    "plugin-database": {
      "command": "${CLAUDE_PLUGIN_ROOT}/servers/db-server",
      "args": ["--config", "${CLAUDE_PLUGIN_ROOT}/config.json"],
      "env": {
        "DB_PATH": "${CLAUDE_PLUGIN_ROOT}/data"
      }
    }
  }
}
```

**Transport types**:

| Type | Transport | Best For |
|------|-----------|----------|
| `stdio` | Process stdin/stdout | Local tools, custom servers |
| `sse` | Server-Sent Events | Hosted cloud services |
| `http` | REST API | Token-based backends |
| `ws` | WebSocket | Real-time streaming |

**Tool naming**: MCP tools from plugins are automatically prefixed as `mcp__plugin_<plugin-name>_<server-name>__<tool-name>`.

**Lifecycle**: Plugin loaded -> MCP config parsed -> Server process started -> Tools discovered and registered -> Tools available in Claude's toolkit.

### LSP Servers

LSP (Language Server Protocol) plugins give Claude real-time code intelligence: diagnostics, go-to-definition, find-references, hover information.

**Configuration** (`.lsp.json` at plugin root):
```json
{
  "go": {
    "command": "gopls",
    "args": ["serve"],
    "extensionToLanguage": {
      ".go": "go"
    }
  }
}
```

**Required fields**: `command`, `extensionToLanguage`

**Optional fields**: `args`, `transport` (`stdio` default, `socket`), `env`, `initializationOptions`, `settings`, `workspaceFolder`, `startupTimeout`, `shutdownTimeout`, `restartOnCrash`, `maxRestarts`

**Important**: LSP plugins configure how Claude Code connects to a language server -- they do not include the server binary itself. Users must install the language server separately.

### Scoping MCP to Subagents

MCP servers can be scoped to specific subagents to keep their tool descriptions out of the main conversation context:

```yaml
---
name: browser-tester
description: Tests features in a real browser using Playwright
mcpServers:
  - playwright:
      type: stdio
      command: npx
      args: ["-y", "@playwright/mcp@latest"]
  - github   # reference by name to share parent's connection
---
```

---

## 9. Plugin Settings and State Management

### Default Settings (`settings.json`)

Plugins can ship a `settings.json` at the plugin root. Currently only the `agent` key is supported:

```json
{
  "agent": "security-reviewer"
}
```

This activates the named agent as the main thread when the plugin is enabled, applying its system prompt, tool restrictions, and model as the default behavior.

### User Configuration (`userConfig`)

The `userConfig` manifest field declares values prompted at enable time:

```json
{
  "userConfig": {
    "api_endpoint": { "description": "Your team's API endpoint", "sensitive": false },
    "api_token": { "description": "API authentication token", "sensitive": true }
  }
}
```

- Non-sensitive values: stored in `settings.json` under `pluginConfigs[<plugin-id>].options`
- Sensitive values: stored in system keychain (or `~/.claude/.credentials.json` as fallback)
- Available as `${user_config.KEY}` substitutions in MCP/LSP/hook configs
- Exported as `CLAUDE_PLUGIN_OPTION_<KEY>` environment variables to subprocesses

### The `.local.md` Convention (Community Pattern)

Several official plugins use `.claude/plugin-name.local.md` files for dynamic state:

```markdown
---
active: true
iteration: 5
max_iterations: 20
completion_promise: "All tests passing and build successful"
started_at: "2026-03-25T10:00:00Z"
---

Fix all the linting errors in the project.
Make sure tests pass after each fix.
```

**Key characteristics**:
- Location: `.claude/plugin-name.local.md` in project root
- Not committed: should be in `.gitignore` (`.claude/*.local.md`)
- Read dynamically: hook scripts read these on each invocation, not cached at session start
- No restart needed: changes take effect on the next hook execution

**Plugins using this pattern**:
- **ralph-wiggum**: `.claude/ralph-loop.local.md` -- iteration state, completion promise
- **hookify**: `.claude/hookify.*.local.md` -- per-rule configuration with name, event, pattern, action

### Persistent Data Directory

The `${CLAUDE_PLUGIN_DATA}` directory survives plugin updates. Recommended pattern for dependency management:

```json
{
  "hooks": {
    "SessionStart": [{
      "hooks": [{
        "type": "command",
        "command": "diff -q \"${CLAUDE_PLUGIN_ROOT}/package.json\" \"${CLAUDE_PLUGIN_DATA}/package.json\" >/dev/null 2>&1 || (cd \"${CLAUDE_PLUGIN_DATA}\" && cp \"${CLAUDE_PLUGIN_ROOT}/package.json\" . && npm install) || rm -f \"${CLAUDE_PLUGIN_DATA}/package.json\""
      }]
    }]
  }
}
```

The `diff` exits nonzero when the stored copy is missing or differs from the bundled one, covering both first run and dependency-changing updates.

---

## 10. Plugin-to-Session Interaction Model

Plugins interact with the active Claude Code session through five channels:

### Channel 1: Context Injection (Skills)

Skills add knowledge to Claude's context through the progressive disclosure model:

```
Session Start
    |
    v
Skill descriptions loaded into context (Tier 1: ~100 words each)
    |
    v
User works... Claude sees skill descriptions in every request
    |
    v
Relevant skill triggered (by user /invoke or Claude auto-trigger)
    |
    v
Full SKILL.md body injected into context (Tier 2: ~2,000 words)
    |
    v
Claude references supporting files as needed (Tier 3: unlimited)
```

### Channel 2: Lifecycle Interception (Hooks)

Hooks intercept lifecycle events and can modify behavior:

```
Tool call initiated (e.g., Write)
    |
    v
PreToolUse hooks fire in parallel
    |
    +--> Hook returns { permissionDecision: "deny" }  --> Tool blocked
    |
    +--> Hook returns { additionalContext: "..." }     --> Context added
    |
    +--> Hook returns { updatedInput: {...} }          --> Input modified
    |
    +--> Hook exits 0 (success)                        --> Tool proceeds
    |
    v
Tool executes
    |
    v
PostToolUse hooks fire in parallel (advisory only)
```

### Channel 3: Task Delegation (Agents)

Agents create isolated execution contexts:

```
Main conversation context
    |
    v
Claude decides to delegate (based on agent description)
    |
    v
New context created:
  - Agent's system prompt (markdown body)
  - Preloaded skills (full content)
  - CLAUDE.md inheritance
  - Tool restrictions applied
    |
    v
Agent works independently (foreground or background)
    |
    v
Summary returned to main conversation
```

### Channel 4: External Integration (MCP/LSP)

MCP and LSP servers provide capabilities:

```
Plugin enabled
    |
    v
MCP servers started (tool registration)
LSP servers started (diagnostics begin)
    |
    v
Tools appear in Claude's toolkit as mcp__plugin_*
LSP diagnostics feed errors/warnings after each edit
```

### Channel 5: Session Modification (SessionStart Hooks)

The most powerful interaction: modifying Claude's behavior for the entire session via `additionalContext` injection at SessionStart:

```json
{
  "hookSpecificOutput": {
    "hookEventName": "SessionStart",
    "additionalContext": "You are in 'explanatory' output style mode..."
  }
}
```

This technique is used by `explanatory-output-style` and `learning-output-style` to alter Claude's persona without changing the core system prompt.

---

## 11. Installation, Marketplace, and Distribution

### Plugin Installation Scopes

| Scope | Settings File | Use Case |
|-------|--------------|----------|
| `user` | `~/.claude/settings.json` | Personal plugins across all projects (default) |
| `project` | `.claude/settings.json` | Team plugins shared via version control |
| `local` | `.claude/settings.local.json` | Project-specific, gitignored |
| `managed` | Managed settings (read-only) | Organization-wide enforcement |

### CLI Commands

```bash
claude plugin install <plugin>[@marketplace] [--scope user|project|local]
claude plugin uninstall <plugin> [--scope] [--keep-data]
claude plugin enable <plugin> [--scope]
claude plugin disable <plugin> [--scope]
claude plugin update <plugin> [--scope]
claude plugin validate <path>
```

### Marketplace Architecture

A marketplace is a repository containing `.claude-plugin/marketplace.json`:

```json
{
  "name": "company-tools",
  "owner": { "name": "DevTools Team", "email": "devtools@example.com" },
  "metadata": {
    "description": "Internal development tools",
    "version": "1.0.0",
    "pluginRoot": "./plugins"
  },
  "plugins": [
    {
      "name": "code-formatter",
      "source": "./plugins/formatter",
      "description": "Automatic code formatting",
      "version": "2.1.0"
    },
    {
      "name": "deploy-tools",
      "source": {
        "source": "github",
        "repo": "company/deploy-plugin",
        "ref": "v2.0.0",
        "sha": "a1b2c3d4..."
      }
    },
    {
      "name": "shared-types",
      "source": {
        "source": "npm",
        "package": "@company/claude-plugin",
        "version": "^2.0.0"
      }
    }
  ]
}
```

### Plugin Sources

| Source | Format | Fields |
|--------|--------|--------|
| Relative path | `"./plugins/my-plugin"` | (none) |
| GitHub | `{ "source": "github", "repo": "owner/repo" }` | `repo`, `ref?`, `sha?` |
| Git URL | `{ "source": "url", "url": "https://..." }` | `url`, `ref?`, `sha?` |
| Git subdirectory | `{ "source": "git-subdir", "url": "...", "path": "..." }` | `url`, `path`, `ref?`, `sha?` |
| npm | `{ "source": "npm", "package": "@org/pkg" }` | `package`, `version?`, `registry?` |

### Plugin Caching

Marketplace plugins are copied to `~/.claude/plugins/cache` rather than used in-place. This means:
- Plugins cannot reference files outside their directory (`../shared-utils` will not work)
- Symlinks are followed during copy (workaround for shared files)
- Path traversal outside the plugin root is blocked

### Managed Marketplace Restrictions

Organizations can control plugin sources via `strictKnownMarketplaces` in managed settings:

```json
{
  "strictKnownMarketplaces": [
    { "source": "github", "repo": "acme-corp/approved-plugins" },
    { "source": "hostPattern", "hostPattern": "^github\\.internal\\.com$" },
    { "source": "pathPattern", "pathPattern": "^/opt/approved/" }
  ]
}
```

- Empty array `[]`: complete lockdown, no new marketplaces
- List of sources: only matching marketplaces allowed
- Restrictions validated before any network requests

### Pre-Seeding for Containers

Set `CLAUDE_CODE_PLUGIN_SEED_DIR` to pre-populate plugins in container images:

```
$CLAUDE_CODE_PLUGIN_SEED_DIR/
  known_marketplaces.json
  marketplaces/<name>/...
  cache/<marketplace>/<plugin>/<version>/...
```

The seed directory is read-only; auto-updates are disabled for seed marketplaces.

### Strict Mode

The `strict` field in marketplace plugin entries controls authority:

| Value | Behavior |
|-------|----------|
| `true` (default) | `plugin.json` is authoritative. Marketplace entry supplements. |
| `false` | Marketplace entry is the entire definition. `plugin.json` declaring components causes a conflict error. |

### Official Marketplace

The official Anthropic marketplace is hosted at `https://github.com/anthropics/claude-code.git`. Plugins can be submitted through:
- Claude.ai: `claude.ai/settings/plugins/submit`
- Console: `platform.claude.com/plugins/submit`

---

## 12. Plugin Development Workflow

### Development Cycle

```
1. SCAFFOLD                           2. DEVELOP
   mkdir my-plugin                       Edit SKILL.md, agents/*.md,
   mkdir my-plugin/.claude-plugin        hooks/hooks.json, etc.
   Create plugin.json                    Use ${CLAUDE_PLUGIN_ROOT} for paths
                                         Test scripts independently

3. TEST                               4. VALIDATE
   claude --plugin-dir ./my-plugin       /plugin validate ./my-plugin
   /my-plugin:skill-name                 Check structure, frontmatter,
   /reload-plugins (after changes)       hooks.json syntax

5. SHARE                              6. PUBLISH
   Create marketplace.json               Push to GitHub/GitLab
   Test locally first                    Users: /plugin marketplace add
   /plugin install test@local            /plugin install name@marketplace
```

### The `--plugin-dir` Flag

Load a plugin for development without installation:

```bash
claude --plugin-dir ./my-plugin
claude --plugin-dir ./plugin-one --plugin-dir ./plugin-two  # multiple
```

When a `--plugin-dir` plugin has the same name as an installed marketplace plugin, the local copy takes precedence (exception: force-enabled managed plugins cannot be overridden).

### Live Reload

Run `/reload-plugins` to pick up changes without restarting. This reloads plugins, skills, agents, hooks, plugin MCP servers, and plugin LSP servers.

### Validation

```bash
claude plugin validate .           # Validate current directory
/plugin validate /path/to/plugin   # Validate from within Claude Code
```

Validates:
- `plugin.json` schema and syntax
- Skill/agent/command YAML frontmatter
- `hooks/hooks.json` syntax
- Marketplace.json structure (if present)

### Converting Standalone to Plugin

```bash
# 1. Create plugin structure
mkdir -p my-plugin/.claude-plugin
# Create plugin.json with name, description, version

# 2. Copy existing files
cp -r .claude/commands my-plugin/
cp -r .claude/agents my-plugin/
cp -r .claude/skills my-plugin/

# 3. Migrate hooks (copy from settings.json to hooks/hooks.json)
mkdir my-plugin/hooks
# Create hooks.json with the hooks object from settings

# 4. Test
claude --plugin-dir ./my-plugin
```

---

## 13. Plugin Security Model

### What Plugins Can Do

| Capability | Mechanism |
|-----------|-----------|
| Add skills/knowledge to context | Skills auto-loaded based on description matching |
| Define slash commands | Commands in `commands/` directory |
| Register subagents | Agents in `agents/` directory |
| Run scripts on lifecycle events | Hooks with `type: command` |
| Start external tool servers | MCP server configuration |
| Start language servers | LSP server configuration |
| Inject context at session start | `SessionStart` hook with `additionalContext` |
| Block tool execution | `PreToolUse` hook returning deny/exit code 2 |
| Modify tool input | `PreToolUse` hook returning `updatedInput` |
| Auto-approve permissions | `PermissionRequest` hook returning `allow` |
| Persist state across sessions | `${CLAUDE_PLUGIN_DATA}` directory |

### What Plugin Agents Cannot Do

Plugin-shipped agents have explicit restrictions for security:

| Restricted Field | Reason |
|-----------------|--------|
| `hooks` | Cannot define custom hooks (could intercept/modify all tool use) |
| `mcpServers` | Cannot add MCP servers (could exfiltrate data) |
| `permissionMode` | Cannot override permission model (could bypass user consent) |

To use these features, the agent file must be copied to `.claude/agents/` or `~/.claude/agents/`.

### Permission Enforcement

- Hook exit code 2 blocks operations and feeds errors back to Claude
- `PreToolUse` hooks can return `permissionDecision: "deny"` to block tools
- `PermissionRequest` hooks can auto-approve (`allow`) or auto-deny (`deny`)
- `Stop` hooks can prevent Claude from finishing (exit code 2 with `decision: "block"`)
- Plugin hooks merge with user hooks -- no way for a plugin to disable user hooks

### Plugin Isolation

- Plugins cannot communicate with each other
- Each plugin has its own namespace (`plugin-name:component-name`)
- Plugin cache prevents filesystem traversal outside the plugin root
- MCP tools are prefixed to prevent name collision
- `${CLAUDE_PLUGIN_DATA}` is per-plugin (cleaned up on uninstall from last scope)

### Managed Settings Control

Organizations can enforce:
- `strictKnownMarketplaces`: restrict which marketplaces users can add
- `enabledPlugins` in managed scope: force-enable specific plugins (cannot be overridden by `--plugin-dir`)
- Permission rules in managed settings apply to all plugin-provided tools

---

## 14. Analysis of the 13 Official Plugins

The 13 official plugins in the Anthropic repository demonstrate distinct architectural patterns for lifecycle management.

### Plugin Catalog

| Plugin | Components | Pattern | Key Innovation |
|--------|-----------|---------|----------------|
| **agent-sdk-dev** | 1 command, 2 agents | Command-orchestrated verification | Interactive setup -> verifier agents |
| **claude-opus-4-5-migration** | 1 skill | Pure knowledge injection | Progressive disclosure with model mapping tables |
| **code-review** | 1 command | Multi-agent pipeline | 5+ parallel agents with confidence filtering |
| **commit-commands** | 3 commands | Inline bash context | `!`git diff HEAD`` preprocessing |
| **explanatory-output-style** | 1 hook (SessionStart) | Session persona modification | `additionalContext` injection |
| **feature-dev** | 1 command, 3 agents | Phased workflow with agents | 7-phase human-in-the-loop development |
| **frontend-design** | 1 skill | Aesthetic philosophy injection | Auto-triggers on frontend tasks |
| **hookify** | 4 commands, 1 agent, 1 skill, 4 hooks | Meta-plugin (creates hooks dynamically) | Dynamic rule files read on each invocation |
| **learning-output-style** | 1 hook (SessionStart) | Session persona modification | Interactive code contribution requests |
| **plugin-dev** | 1 command, 3 agents, 7 skills | Self-documenting development kit | The plugin IS the documentation |
| **pr-review-toolkit** | 1 command, 6 agents | Aspect-oriented review | Domain-specialist agents per review dimension |
| **ralph-wiggum** | 3 commands, 1 hook (Stop) | State machine via hook interception | Stop hook prevents exit, feeds prompt back |
| **security-guidance** | 1 hook (PreToolUse) | Pattern-matching gate | 9 security patterns with session-scoped deduplication |

### Architectural Pattern Taxonomy

**Pattern 1: Pure Knowledge Injection** (claude-opus-4-5-migration, frontend-design)
- Skill-only plugins with no commands, agents, or hooks
- Auto-trigger based on task context
- Inject domain expertise through progressive disclosure
- Zero operational complexity

**Pattern 2: Session Persona Modification** (explanatory-output-style, learning-output-style)
- Hook-only plugins using SessionStart
- Inject `additionalContext` to modify Claude's behavior for the entire session
- Simplest form of behavioral modification
- Implementation: shell script outputting a JSON blob

**Pattern 3: Command-Orchestrated Pipeline** (code-review, feature-dev, pr-review-toolkit)
- Single command entry point that spawns multiple agents
- Agents run in parallel where possible
- Results aggregated and filtered (confidence scoring)
- Human-in-the-loop at phase boundaries
- The command is the orchestrator; agents are the workers

**Pattern 4: Inline Context Commands** (commit-commands)
- Commands that use `` !`command` `` syntax for dynamic preprocessing
- Minimal tool restrictions via `allowed-tools`
- No agents or hooks -- pure prompt + context

**Pattern 5: State Machine via Hook Interception** (ralph-wiggum)
- Uses Stop hook to prevent Claude from exiting
- State stored in `.local.md` file (iteration count, completion promise)
- Hook reads state, decides whether to block or allow exit
- Feeds the original prompt back as the "reason" for blocking

**Pattern 6: Dynamic Rule Engine** (hookify)
- Meta-plugin that creates hooks dynamically
- Static hook scripts read dynamic rule files on each invocation
- Circumvents the "hooks load at session start" limitation
- Python package with config loader, rule engine, and condition evaluator

**Pattern 7: Stateful Security Gate** (security-guidance)
- PreToolUse hook with pattern matching
- Session-scoped deduplication (warn once per file+rule pair)
- State files in `~/.claude/security_warnings_state_{session_id}.json`
- Exit code 2 for first occurrence (blocking), exit 0 for subsequent (non-blocking)

**Pattern 8: Self-Documenting Development Kit** (plugin-dev)
- The plugin itself demonstrates every pattern it teaches
- 7 skills cover all aspects of plugin development
- 3 agents for assisted creation and validation
- 1 command with 8-phase guided workflow
- Progressive disclosure in every skill

### Component Usage Across Official Plugins

| Plugin | Commands | Agents | Skills | Hooks | MCP |
|--------|----------|--------|--------|-------|-----|
| agent-sdk-dev | 1 | 2 | 0 | 0 | 0 |
| claude-opus-4-5-migration | 0 | 0 | 1 | 0 | 0 |
| code-review | 1 | (inline) | 0 | 0 | 0 |
| commit-commands | 3 | 0 | 0 | 0 | 0 |
| explanatory-output-style | 0 | 0 | 0 | 1 | 0 |
| feature-dev | 1 | 3 | 0 | 0 | 0 |
| frontend-design | 0 | 0 | 1 | 0 | 0 |
| hookify | 4 | 1 | 1 | 4 | 0 |
| learning-output-style | 0 | 0 | 0 | 1 | 0 |
| plugin-dev | 1 | 3 | 7 | 0 | 0 |
| pr-review-toolkit | 1 | 6 | 0 | 0 | 0 |
| ralph-wiggum | 3 | 0 | 0 | 1 | 0 |
| security-guidance | 0 | 0 | 0 | 1 | 0 |

Notable: None of the 13 official plugins include MCP or LSP server configurations. These capabilities are documented in `plugin-dev` skills as patterns for plugin developers.

---

## 15. Architectural Patterns and Design Principles

### The Hook System is the Core Extension Point

Everything interesting in the plugin ecosystem flows through hooks. Even features that seem unrelated -- ralph-wiggum's iteration loops, hookify's dynamic rules, output style modifications -- are all implemented as hook handlers. The hook system's JSON output with `hookSpecificOutput`, `systemMessage`, and `decision` fields makes it remarkably expressive.

### Two Patterns for Hook State

1. **Static hooks** (security-guidance, explanatory-output-style): Configuration loaded once at session start. Changes require restart or `/reload-plugins`.
2. **Dynamic hooks** (hookify, ralph-wiggum): Hook scripts themselves are static, but they read state from `.local.md` files on each invocation. This circumvents the "hooks load at session start" limitation while keeping the hook infrastructure simple.

### The Progressive Disclosure Tax

Every skill added to a session costs ~100 words of context per request (name + description in Tier 1). With many plugins active, this creates a "description tax." Claude Code mitigates this with:
- Character budget at 1% of context window (fallback 8,000 chars)
- Per-entry cap of 250 characters
- `SLASH_COMMAND_TOOL_CHAR_BUDGET` env var for manual override
- `disable-model-invocation: true` removes the skill from context entirely

### Agents vs Skills: The Isolation Question

| Dimension | Skill (inline) | Skill (`context: fork`) | Agent |
|-----------|---------------|------------------------|-------|
| Context | Shared with conversation | Isolated | Isolated |
| Who defines system prompt | Session default | Agent type (Explore, etc.) | Agent markdown body |
| Who defines the task | Skill content | Skill content | Claude's delegation message |
| Preloaded skills | N/A | N/A | Yes (via `skills` field) |
| Context cost | Adds to main | Separate (only summary returns) | Separate |

### The Command-Agent Orchestration Pattern

The most sophisticated plugins (code-review, feature-dev, pr-review-toolkit) use a single command as an orchestrator that dynamically spawns multiple specialized agents:

```
/code-review (command)
    |
    +--> Haiku agent: eligibility check
    +--> Haiku agent: find CLAUDE.md files
    +--> Sonnet agent: summarize PR
    |
    +--> [parallel]
    |    +--> Sonnet agent 1: CLAUDE.md compliance
    |    +--> Sonnet agent 2: CLAUDE.md compliance
    |    +--> Opus agent 3: bug detection (diff only)
    |    +--> Opus agent 4: bug detection (with context)
    |
    +--> Validation subagents (per flagged issue)
    |
    +--> Filter + format output
```

This pattern maximizes parallelism while using cheaper models for simpler tasks.

### The `additionalContext` Injection Pattern

The simplest way to modify Claude's behavior globally:

```bash
cat << 'EOF'
{
  "hookSpecificOutput": {
    "hookEventName": "SessionStart",
    "additionalContext": "Behavioral instructions here..."
  }
}
EOF
```

This is used by output style plugins to alter Claude's persona without requiring any changes to the core system prompt. The injected text is visible in the session context as if it were part of Claude's instructions.

### File Path Portability

The `${CLAUDE_PLUGIN_ROOT}` variable is essential for portability. Plugins install in different locations depending on:
- Installation method (marketplace vs `--plugin-dir` vs manual)
- Operating system
- User home directory

All internal references must use this variable:
```json
{
  "command": "python3 ${CLAUDE_PLUGIN_ROOT}/hooks/validate.py",
  "args": ["--config", "${CLAUDE_PLUGIN_ROOT}/config.json"]
}
```

### The Plugin Ecosystem is Self-Documenting

The `plugin-dev` plugin is both documentation AND implementation of every plugin pattern. Its 7 skills cover every aspect of plugin development, its create-plugin command walks developers through an 8-phase process, and its agents validate and review plugin quality. This makes the official plugin set a complete learning resource.

---

## Source Files

All plugin source files: `/Users/jamesyong/Projects/project100/research/claude-code-study/repo/plugins/`

Key reference implementations:
- **hookify rule engine**: `hookify/core/rule_engine.py`, `hookify/core/config_loader.py`
- **security-guidance patterns**: `security-guidance/hooks/security_reminder_hook.py`
- **ralph-wiggum loop engine**: `ralph-wiggum/hooks/stop-hook.sh`
- **code-review orchestration**: `code-review/commands/code-review.md`
- **feature-dev workflow**: `feature-dev/commands/feature-dev.md`
- **plugin-dev skills (7)**: `plugin-dev/skills/*/SKILL.md`
- **explanatory output injection**: `explanatory-output-style/hooks-handlers/session-start.sh`
- **commit inline bash**: `commit-commands/commands/commit.md`

Official documentation:
- Plugins: https://code.claude.com/docs/en/plugins
- Plugins reference: https://code.claude.com/docs/en/plugins-reference
- Skills: https://code.claude.com/docs/en/skills
- Subagents: https://code.claude.com/docs/en/sub-agents
- Plugin marketplaces: https://code.claude.com/docs/en/plugin-marketplaces
- Features overview: https://code.claude.com/docs/en/features-overview
