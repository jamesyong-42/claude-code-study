# Hook & Plugin System

## Table of Contents

1. [Architecture Overview](#1-architecture-overview)
2. [Plugin Manifest Schema](#2-plugin-manifest-schema)
3. [Plugin Directory Structure & Auto-Discovery](#3-plugin-directory-structure--auto-discovery)
4. [Hook System Deep Dive](#4-hook-system-deep-dive)
5. [Skill System](#5-skill-system)
6. [Agent System](#6-agent-system)
7. [Command System](#7-command-system)
8. [MCP Integration in Plugins](#8-mcp-integration-in-plugins)
9. [Plugin Settings Pattern](#9-plugin-settings-pattern)
10. [Per-Plugin Analysis](#10-per-plugin-analysis)
11. [Plugin Discovery & Marketplace](#11-plugin-discovery--marketplace)
12. [Environment Variables](#12-environment-variables)
13. [Key Findings & Architectural Insights](#13-key-findings--architectural-insights)

---

## 1. Architecture Overview

The Claude Code plugin system is a convention-over-configuration extensibility layer that allows users, teams, and the community to extend Claude Code with custom commands, autonomous agents, domain-specific skills, event-driven hooks, and MCP server integrations. The official repository contains 13 plugins authored by Anthropic engineers, serving as both production tools and canonical examples.

### Component Taxonomy

```
Plugin
  |
  +-- .claude-plugin/plugin.json   (manifest - identity & metadata)
  |
  +-- commands/*.md                (slash commands - user-initiated prompts)
  |
  +-- agents/*.md                  (subagent definitions - autonomous workers)
  |
  +-- skills/*/SKILL.md            (knowledge modules - progressive disclosure)
  |
  +-- hooks/hooks.json             (event handlers - lifecycle automation)
  |     +-- *.sh, *.py             (hook scripts - command-type handlers)
  |
  +-- .mcp.json                    (MCP server definitions - external tools)
  |
  +-- scripts/                     (helper utilities)
```

### Design Principles

1. **Convention-based discovery** -- Place files in standard directories; Claude Code auto-discovers them
2. **Markdown-native** -- Commands, agents, and skills are all Markdown files with YAML frontmatter
3. **Portable paths** -- `${CLAUDE_PLUGIN_ROOT}` variable for all intra-plugin references
4. **Progressive disclosure** -- Skills load metadata always, body on trigger, references on demand
5. **Parallel hook execution** -- All matching hooks run concurrently; design for independence
6. **Fail-safe defaults** -- Hook errors should never block user operations

---

## 2. Plugin Manifest Schema

**Location**: `.claude-plugin/plugin.json` (MUST be in `.claude-plugin/` directory at plugin root)

### Complete Field Reference

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `name` | string | YES | Unique kebab-case identifier. Pattern: `/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/` |
| `version` | string | No | Semantic versioning (MAJOR.MINOR.PATCH), e.g., `"1.0.0"` |
| `description` | string | No | 50-200 character explanation of plugin purpose |
| `author` | object/string | No | `{name, email?, url?}` or single-string format |
| `homepage` | string | No | URL to plugin documentation |
| `repository` | string/object | No | Source code URL or `{type, url, directory?}` |
| `license` | string | No | SPDX identifier (e.g., `"MIT"`, `"Apache-2.0"`) |
| `keywords` | string[] | No | Tags for discovery/categorization |
| `commands` | string/string[] | No | Additional command directories (supplements `./commands/`) |
| `agents` | string/string[] | No | Additional agent directories (supplements `./agents/`) |
| `hooks` | string/object | No | Path to hooks.json or inline hook config |
| `mcpServers` | string/object | No | Path to .mcp.json or inline MCP config |

### Minimal vs. Complete Examples

**Minimal** (bare minimum for a working plugin):
```json
{
  "name": "hello-world"
}
```

**Complete** (all fields populated):
```json
{
  "name": "enterprise-devops",
  "version": "2.3.1",
  "description": "Comprehensive DevOps automation for enterprise CI/CD pipelines",
  "author": {
    "name": "DevOps Team",
    "email": "devops@company.com",
    "url": "https://company.com/devops"
  },
  "homepage": "https://docs.company.com/plugins/devops",
  "repository": {
    "type": "git",
    "url": "https://github.com/company/devops-plugin.git"
  },
  "license": "Apache-2.0",
  "keywords": ["devops", "ci-cd", "automation"],
  "commands": ["./commands", "./admin-commands"],
  "agents": "./specialized-agents",
  "hooks": "./config/hooks.json",
  "mcpServers": "./.mcp.json"
}
```

### All 13 Official Plugin Manifests

| Plugin | Version | Author | Description |
|--------|---------|--------|-------------|
| agent-sdk-dev | 1.0.0 | Ashwin Bhat | Claude Agent SDK Development Plugin |
| claude-opus-4-5-migration | 1.0.0 | William Hu | Migrate code/prompts from Sonnet 4.x and Opus 4.1 to Opus 4.5 |
| code-review | 1.0.0 | Boris Cherny | Automated code review with confidence-based scoring |
| commit-commands | 1.0.0 | Anthropic | Git workflow automation |
| explanatory-output-style | 1.0.0 | Dickson Tsai | Educational insights about implementation choices |
| feature-dev | 1.0.0 | Sid Bidasaria | 7-phase feature development workflow |
| frontend-design | 1.0.0 | Prithvi Rajasekaran, Alexander Bricken | Distinctive frontend interface creation |
| hookify | 0.1.0 | Daisy Hollman | User-configurable hooks from conversation analysis |
| learning-output-style | 1.0.0 | Boris Cherny | Interactive learning mode with code contributions |
| plugin-dev | (none) | (none) | Plugin development toolkit (no manifest file -- relies on auto-discovery) |
| pr-review-toolkit | 1.0.0 | Daisy | Comprehensive PR review with 6 specialized agents |
| ralph-wiggum | 1.0.0 | Daisy Hollman | Self-referential AI loops for iterative development |
| security-guidance | 1.0.0 | David Dworken | Security pattern detection for file edits |

**Notable**: `plugin-dev` has no `.claude-plugin/` directory at all -- it appears to work purely through auto-discovery conventions or is loaded differently.

---

## 3. Plugin Directory Structure & Auto-Discovery

### Discovery Mechanism

Claude Code discovers and loads plugin components in this order:

1. **Plugin manifest**: Reads `.claude-plugin/plugin.json` when plugin is enabled
2. **Commands**: Scans `commands/` directory for `.md` files
3. **Agents**: Scans `agents/` directory for `.md` files
4. **Skills**: Scans `skills/` for subdirectories containing `SKILL.md`
5. **Hooks**: Loads configuration from `hooks/hooks.json` or manifest
6. **MCP servers**: Loads configuration from `.mcp.json` or manifest

Custom paths in `plugin.json` **supplement** (not replace) default directories. Components in both standard and custom locations will load.

### Critical Rules

- The `plugin.json` manifest MUST be in `.claude-plugin/` directory
- Component directories (commands, agents, skills, hooks) MUST be at plugin root level, NOT nested inside `.claude-plugin/`
- All paths must be relative, starting with `./`
- File naming uses kebab-case throughout

### Component File Counts Across All Official Plugins

| Plugin | Commands | Agents | Skills | Hooks | Scripts | Total Files |
|--------|----------|--------|--------|-------|---------|-------------|
| agent-sdk-dev | 1 | 2 | 0 | 0 | 0 | 3 |
| claude-opus-4-5-migration | 0 | 0 | 1 | 0 | 0 | 1 |
| code-review | 1 | 0 | 0 | 0 | 0 | 1 |
| commit-commands | 3 | 0 | 0 | 0 | 0 | 3 |
| explanatory-output-style | 0 | 0 | 0 | 1 (SessionStart) | 1 | 2 |
| feature-dev | 1 | 3 | 0 | 0 | 0 | 4 |
| frontend-design | 0 | 0 | 1 | 0 | 0 | 1 |
| hookify | 4 | 1 | 1 | 4 (all events) | 4 Python | 14 |
| learning-output-style | 0 | 0 | 0 | 1 (SessionStart) | 1 | 2 |
| plugin-dev | 1 | 3 | 7 | 0 | ~10 | ~50+ |
| pr-review-toolkit | 1 | 6 | 0 | 0 | 0 | 7 |
| ralph-wiggum | 3 | 0 | 0 | 1 (Stop) | 2 | 6 |
| security-guidance | 0 | 0 | 0 | 1 (PreToolUse) | 1 Python | 2 |

---

## 4. Hook System Deep Dive

### Hook Events

Claude Code defines 10 hook events, each with a specific lifecycle position:

| Event | When | Matcher Field | Can Block? | Key Capability |
|-------|------|---------------|------------|----------------|
| **PreToolUse** | Before tool executes | `tool_name` | Yes (deny/allow/ask) | Validate, modify, or block tool calls |
| **PostToolUse** | After successful tool | `tool_name` | No (advisory) | React to results, provide feedback |
| **PostToolUseFailure** | After tool fails | `tool_name` | No | React to failures |
| **Stop** | When main agent stops | (none) | Yes (block/approve) | Validate completeness, force continuation |
| **SubagentStop** | When subagent stops | `agent_type` | Yes (block/approve) | Ensure subagent task completion |
| **UserPromptSubmit** | User submits prompt | (none) | Yes (block) | Add context, validate input |
| **SessionStart** | Session begins | (none) | No | Load context, set environment |
| **SessionEnd** | Session ends | (none) | No | Cleanup, logging |
| **PreCompact** | Before compaction | `trigger` (manual/auto) | No | Preserve critical context |
| **PostCompact** | After compaction | `trigger` (manual/auto) | No | React to compaction summary |
| **Notification** | Notification sent | notification type | No | React to notifications |
| **PermissionRequest** | Before permission prompt | `tool_name` | Yes (allow/deny/ask) | Auto-approve/deny permissions |

### Hook Types

**1. Command Hook** -- Runs a shell command:
```json
{
  "type": "command",
  "command": "python3 ${CLAUDE_PLUGIN_ROOT}/hooks/validate.py",
  "timeout": 60
}
```

**2. Prompt Hook** -- Evaluates with LLM reasoning:
```json
{
  "type": "prompt",
  "prompt": "Is this tool use safe? Evaluate: $TOOL_INPUT",
  "timeout": 30
}
```
Only for: PreToolUse, PostToolUse, PermissionRequest.

**3. Agent Hook** -- Runs an agent with tool access:
```json
{
  "type": "agent",
  "prompt": "Verify tests pass: $ARGUMENTS"
}
```
Only for: PreToolUse, PostToolUse, PermissionRequest.

### Hook Configuration Formats

**Plugin format** (`hooks/hooks.json`):
```json
{
  "description": "Optional description",
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Edit|Write|MultiEdit",
        "hooks": [
          {
            "type": "command",
            "command": "python3 ${CLAUDE_PLUGIN_ROOT}/hooks/security.py"
          }
        ]
      }
    ]
  }
}
```

**Settings format** (`.claude/settings.json` or `.claude/settings.local.json`):
```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Write|Edit",
        "hooks": [
          {
            "type": "command",
            "command": "prettier --write $FILE"
          }
        ]
      }
    ]
  }
}
```

### Hook Input (stdin JSON)

All hooks receive JSON via stdin with common fields:

```json
{
  "session_id": "abc123",
  "transcript_path": "/path/to/transcript.txt",
  "cwd": "/current/working/dir",
  "permission_mode": "ask|allow",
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
- **SubagentStop**: `agent_id`, `agent_type`, `agent_transcript_path`
- **PreCompact/PostCompact**: compaction details, `trigger` (manual/auto)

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
    "permissionDecision": "allow|deny|ask",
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
- **Case-sensitive**: Matchers are case-sensitive

### Execution Model

- All matching hooks for an event run **in parallel**
- Hooks don't see each other's output
- Execution order is non-deterministic
- Design each hook to be independent
- Plugin hooks merge with user hooks and run in parallel
- Default timeout: 60s for command hooks, 30s for prompt hooks

### Hook Lifecycle Limitations

- **Hooks load at session start** -- changes to `hooks.json` require restarting Claude Code
- **Cannot hot-swap** -- editing hook scripts or configuration won't affect the current session
- **Exception**: Hookify rules stored in `.claude/hookify.*.local.md` files are read dynamically each time (they're loaded by the Python hook scripts, not by the hooks infrastructure itself)
- **Validation at startup** -- invalid JSON causes loading failure; use `claude --debug` to diagnose

---

## 5. Skill System

### What is a Skill?

Skills are modular, self-contained knowledge packages that extend Claude's capabilities. They transform Claude from a general-purpose agent into a specialist equipped with domain-specific procedural knowledge. Skills are the "onboarding guide" metaphor -- they tell Claude how to approach a specific class of tasks.

### SKILL.md Structure

```markdown
---
name: Skill Name
description: This skill should be used when the user asks to "specific phrase 1",
  "specific phrase 2", or "specific phrase 3". Third-person format required.
version: 0.1.0
---

Core instructions in imperative/infinitive form.
Target 1,500-2,000 words for the body.

## Additional Resources

### Reference Files
- **`references/patterns.md`** - Detailed patterns
- **`references/advanced.md`** - Advanced techniques

### Example Files
- **`examples/script.sh`** - Working example
```

### Frontmatter Fields

| Field | Required | Purpose |
|-------|----------|---------|
| `name` | Yes | Display name for the skill |
| `description` | Yes | Trigger conditions -- MUST use third-person, include specific user phrases |
| `version` | No | Semantic version |
| `license` | No | License information |

### Progressive Disclosure (Three Levels)

1. **Metadata** (name + description) -- Always in context (~100 words). Determines when skill triggers.
2. **SKILL.md body** -- Loaded when skill triggers (<5k words). Core procedures and workflows.
3. **Bundled resources** -- Loaded as needed by Claude. Unlimited size.

### Bundled Resource Types

| Directory | Purpose | When Loaded |
|-----------|---------|-------------|
| `references/` | Documentation for Claude to read while working | When Claude determines it's needed |
| `examples/` | Working code samples users can copy/adapt | On demand |
| `scripts/` | Executable utilities (Python, Bash) | Executed without reading into context |
| `assets/` | Files used in output (templates, images) | Used without loading into context |

### Writing Style Requirements

- **Description**: Third-person ("This skill should be used when...")
- **Body**: Imperative/infinitive form ("Configure the server..." NOT "You should configure...")
- **Never**: Second person ("You should...", "You need to...")

### How Skills Are Discovered

Claude Code scans `skills/` for subdirectories containing `SKILL.md`. Skill metadata is always in context. When a user query matches trigger phrases in the description, the full SKILL.md body loads. Claude then loads references/examples as needed during task execution.

---

## 6. Agent System

### What is an Agent?

Agents are autonomous subprocesses defined as Markdown files. Unlike commands (user-initiated), agents can be triggered automatically by Claude based on task context. They run as subagents via the Task tool, each with their own system prompt, model, tool access, and visual identity.

### Agent Markdown Structure

```markdown
---
name: code-reviewer
description: Use this agent when [conditions]. Examples:

<example>
Context: [Scenario]
user: "[Request]"
assistant: "[Response using agent]"
<commentary>
[Why this agent is appropriate]
</commentary>
</example>

model: inherit
color: blue
tools: ["Read", "Grep", "Glob"]
---

You are an expert [role] specializing in [domain].

**Your Core Responsibilities:**
1. [Primary task]
2. [Secondary task]

**Analysis Process:**
[Step-by-step workflow]

**Output Format:**
[What to return]
```

### Agent Frontmatter Fields

| Field | Required | Type | Options/Format |
|-------|----------|------|----------------|
| `name` | Yes | string | Lowercase, hyphens, 3-50 chars, alphanumeric start/end |
| `description` | Yes | string | MUST include triggering conditions + `<example>` blocks (2-4) |
| `model` | Yes | string | `inherit`, `sonnet`, `opus`, `haiku` |
| `color` | Yes | string | `blue`, `cyan`, `green`, `yellow`, `magenta`, `red` |
| `tools` | No | string[] | Tool names; omit for all tools |

### Triggering Mechanism

The `description` field is the most critical. It contains:
1. **Triggering conditions** -- "Use this agent when..."
2. **Example blocks** -- 2-4 `<example>` blocks with context, user request, assistant response, and commentary
3. Claude evaluates these descriptions to decide when to autonomously launch agents

### All Agents Across Official Plugins

| Plugin | Agent | Model | Color | Purpose |
|--------|-------|-------|-------|---------|
| agent-sdk-dev | agent-sdk-verifier-py | sonnet | -- | Validate Python SDK apps |
| agent-sdk-dev | agent-sdk-verifier-ts | sonnet | -- | Validate TypeScript SDK apps |
| code-review | (inline via command) | haiku/sonnet/opus | -- | 5 parallel review agents |
| feature-dev | code-explorer | sonnet | yellow | Trace code implementations |
| feature-dev | code-architect | sonnet | green | Design feature architectures |
| feature-dev | code-reviewer | sonnet | red | Review code quality |
| hookify | conversation-analyzer | inherit | yellow | Analyze conversations for unwanted behaviors |
| plugin-dev | agent-creator | -- | -- | AI-assisted agent generation |
| plugin-dev | plugin-validator | inherit | yellow | Comprehensive plugin validation |
| plugin-dev | skill-reviewer | -- | -- | Review skill quality |
| pr-review-toolkit | comment-analyzer | inherit | green | Verify comment accuracy |
| pr-review-toolkit | pr-test-analyzer | -- | -- | Review test coverage |
| pr-review-toolkit | silent-failure-hunter | -- | -- | Find silent failures |
| pr-review-toolkit | type-design-analyzer | -- | -- | Analyze type design |
| pr-review-toolkit | code-reviewer | -- | -- | General code quality |
| pr-review-toolkit | code-simplifier | opus | -- | Simplify code for clarity |

---

## 7. Command System

### What is a Command?

Slash commands are Markdown files containing prompts that Claude executes when a user invokes `/command-name`. Commands are written as instructions FOR Claude (agent consumption), not messages to the user.

### Command Locations

| Location | Scope | Label in `/help` |
|----------|-------|------------------|
| `.claude/commands/` | Project (shared with team) | `(project)` |
| `~/.claude/commands/` | Personal (all projects) | `(user)` |
| `plugin-name/commands/` | Plugin-scoped | `(plugin-name)` |

### Command Frontmatter Fields

| Field | Type | Default | Purpose |
|-------|------|---------|---------|
| `description` | string | First line of prompt | Shown in `/help` (keep <60 chars) |
| `allowed-tools` | string/string[] | Inherits from conversation | Restrict tool access (e.g., `Bash(git:*)`) |
| `model` | string | Inherits | `haiku`, `sonnet`, `opus` |
| `argument-hint` | string | None | Document expected args for autocomplete |
| `disable-model-invocation` | boolean | false | Prevent programmatic invocation |
| `hide-from-slash-command-tool` | string | -- | Hide from SlashCommand tool |

### Dynamic Features

**Arguments**:
- `$ARGUMENTS` -- All arguments as single string
- `$1`, `$2`, `$3` -- Positional arguments

**File references**:
- `@$1` -- Include file contents
- `@src/file.ts` -- Static file reference

**Inline bash execution** (context gathering):
- `!`git status`` -- Execute bash and include output as context
- `!`git diff HEAD`` -- Dynamic context before Claude processes command

### All Commands Across Official Plugins

| Plugin | Command | Description | Key Feature |
|--------|---------|-------------|-------------|
| agent-sdk-dev | `/new-sdk-app` | Create Agent SDK app | Interactive 5-question setup |
| code-review | `/code-review` | PR code review | 5 parallel Sonnet agents + confidence scoring |
| commit-commands | `/commit` | Git commit | Auto-stage + commit from diff |
| commit-commands | `/commit-push-pr` | Commit, push, PR | Full git workflow in one command |
| commit-commands | `/clean_gone` | Clean stale branches | Remove `[gone]` branches + worktrees |
| feature-dev | `/feature-dev` | 7-phase feature development | Structured with explorer/architect/reviewer agents |
| hookify | `/hookify` | Create hook rules | Conversation analysis or explicit instructions |
| hookify | `/hookify:list` | List hookify rules | Show all `.claude/hookify.*.local.md` files |
| hookify | `/hookify:configure` | Toggle rules | Interactive enable/disable |
| hookify | `/hookify:help` | Documentation | Show hookify help |
| plugin-dev | `/plugin-dev:create-plugin` | 8-phase plugin creation | Load skills + use specialized agents |
| pr-review-toolkit | `/pr-review-toolkit:review-pr` | Multi-agent PR review | 6 aspect-specific agents |
| ralph-wiggum | `/ralph-loop` | Start iteration loop | Creates `.claude/ralph-loop.local.md` state |
| ralph-wiggum | `/cancel-ralph` | Cancel loop | Removes state file |
| ralph-wiggum | `/help` | Ralph help | Documentation |

---

## 8. MCP Integration in Plugins

### Configuration Methods

**Method 1: Dedicated `.mcp.json`** (recommended):
```json
{
  "database-tools": {
    "command": "${CLAUDE_PLUGIN_ROOT}/servers/db-server",
    "args": ["--config", "${CLAUDE_PLUGIN_ROOT}/config.json"],
    "env": { "DB_URL": "${DB_URL}" }
  }
}
```

**Method 2: Inline in `plugin.json`**:
```json
{
  "name": "my-plugin",
  "mcpServers": {
    "plugin-api": {
      "command": "${CLAUDE_PLUGIN_ROOT}/servers/api-server",
      "args": ["--port", "8080"]
    }
  }
}
```

### MCP Server Types

| Type | Transport | Best For | Auth Pattern |
|------|-----------|----------|--------------|
| `stdio` | Process stdin/stdout | Local tools, custom servers | Environment variables |
| `sse` | Server-Sent Events | Hosted cloud services | OAuth (automatic) |
| `http` | REST API | Token-based backends | Headers with tokens |
| `ws` | WebSocket | Real-time streaming | Headers with tokens |

### Tool Naming Convention

MCP tools from plugins get automatically prefixed:
```
mcp__plugin_<plugin-name>_<server-name>__<tool-name>
```
Example: `mcp__plugin_asana_asana__asana_create_task`

### Lifecycle

1. Plugin loads
2. MCP configuration parsed
3. Server process started (stdio) or connection established (SSE/HTTP/WS)
4. Tools discovered and registered
5. Tools available as `mcp__plugin_...`

None of the 13 official plugins include MCP server configurations. The MCP integration guidance is purely in the `plugin-dev` skill documentation as patterns for plugin developers.

---

## 9. Plugin Settings Pattern

### The `.local.md` Convention

Plugins store user-configurable state in `.claude/plugin-name.local.md` files within the project directory. These use YAML frontmatter for structured config and markdown body for prompts/instructions.

```markdown
---
enabled: true
iteration: 3
max_iterations: 10
completion_promise: "All tests passing"
---

Fix all the linting errors in the project.
Make sure tests pass after each fix.
```

### Key Characteristics

- **Location**: `.claude/plugin-name.local.md` in project root
- **Not committed**: Should be in `.gitignore` (`.claude/*.local.md`)
- **Read dynamically**: Unlike hooks.json, these files are read by hook scripts on each execution
- **No restart needed**: Changes take effect on next tool use (when a hook script reads the file)

### Parsing in Bash

```bash
# Extract frontmatter
FRONTMATTER=$(sed -n '/^---$/,/^---$/{ /^---$/d; p; }' "$FILE")

# Read a field
VALUE=$(echo "$FRONTMATTER" | grep '^field:' | sed 's/field: *//' | sed 's/^"\(.*\)"$/\1/')

# Extract body (after second ---)
BODY=$(awk '/^---$/{i++; next} i>=2' "$FILE")
```

### Plugins Using This Pattern

- **ralph-wiggum**: `.claude/ralph-loop.local.md` -- iteration state, completion promise, prompt text
- **hookify**: `.claude/hookify.*.local.md` -- per-rule configuration with name, event, pattern, action

---

## 10. Per-Plugin Analysis

### 10.1 agent-sdk-dev

**Author**: Ashwin Bhat (Anthropic)
**Purpose**: Development kit for Claude Agent SDK applications

**Components**:
- **Command**: `/new-sdk-app` -- Interactive 5-question setup flow (language, name, type, starting point, tooling). Fetches latest SDK docs via WebFetch. Runs TypeScript type-checking or Python syntax verification.
- **Agent**: `agent-sdk-verifier-py` (sonnet) -- Validates Python SDK apps against 8 categories: installation, environment, SDK usage, code quality, security, best practices, functionality, documentation.
- **Agent**: `agent-sdk-verifier-ts` (sonnet) -- Same validation for TypeScript apps.

**Architecture Pattern**: Command-orchestrated workflow that launches verifier agents as a final step. The command itself is heavily procedural with explicit phase ordering.

---

### 10.2 claude-opus-4-5-migration

**Author**: William Hu (Anthropic)
**Purpose**: Migrate codebases from older Claude models to Opus 4.5

**Components**:
- **Skill**: `claude-opus-4-5-migration` -- Contains model string mapping tables for all platforms (Anthropic API, AWS Bedrock, Google Vertex AI, Azure AI Foundry). Documents 5 behavioral adjustments (tool overtriggering, over-engineering, code exploration, frontend design, thinking sensitivity). References two detailed docs: `references/effort.md` and `references/prompt-snippets.md`.

**Architecture Pattern**: Pure skill-only plugin -- no commands, agents, or hooks. The skill auto-triggers when users mention migration. Follows progressive disclosure: core migration workflow in SKILL.md, prompt snippets in references.

---

### 10.3 code-review

**Author**: Boris Cherny (Anthropic)
**Purpose**: Automated PR code review with high-signal filtering

**Components**:
- **Command**: `/code-review` -- Orchestrates a 9-step multi-agent review pipeline:
  1. Haiku agent: Check PR eligibility (closed? draft? already reviewed?)
  2. Haiku agent: Find relevant CLAUDE.md files
  3. Sonnet agent: Summarize PR changes
  4. Four parallel agents: 2x Sonnet for CLAUDE.md compliance, 2x Opus for bug detection
  5. Parallel validation subagents: Verify each flagged issue
  6. Filter unvalidated issues
  7. Output summary (or post inline GitHub comments if `--comment` flag)

**Key Design**: Uses `allowed-tools` to restrict to `gh` CLI commands and an MCP inline comment tool. Explicitly defines false positive categories. Confidence-based scoring to filter noise.

**Architecture Pattern**: Single command that dynamically spawns a pipeline of 5+ agents. Most complex orchestration of any plugin.

---

### 10.4 commit-commands

**Author**: Anthropic
**Purpose**: Streamline git workflow

**Components**:
- `/commit` -- Stage and commit with auto-generated message. Uses inline bash (`!`git status``, `!`git diff HEAD``) to inject context.
- `/commit-push-pr` -- Full workflow: create branch, commit, push, create PR via `gh pr create`.
- `/clean_gone` -- Delete local branches with `[gone]` status, including worktree cleanup.

**Architecture Pattern**: Minimal commands that leverage inline bash execution for context. No agents or hooks. The `allowed-tools` field carefully restricts to only necessary git operations.

---

### 10.5 explanatory-output-style

**Author**: Dickson Tsai (Anthropic)
**Purpose**: Recreate the deprecated "Explanatory" output style

**Components**:
- **Hook**: SessionStart -- Shell script that outputs JSON with `hookSpecificOutput.additionalContext` to inject explanatory mode instructions.

**Implementation**: The session-start shell script outputs a static JSON blob containing the entire explanatory mode system prompt. This gets injected as `additionalContext` at session start, effectively modifying Claude's behavior for the entire session.

```bash
cat << 'EOF'
{
  "hookSpecificOutput": {
    "hookEventName": "SessionStart",
    "additionalContext": "You are in 'explanatory' output style mode..."
  }
}
EOF
```

**Architecture Pattern**: Minimal hook-only plugin. Uses SessionStart `additionalContext` injection to modify Claude's persona. This is the simplest way to change Claude's behavior globally.

---

### 10.6 feature-dev

**Author**: Sid Bidasaria (Anthropic)
**Purpose**: Structured 7-phase feature development

**Components**:
- **Command**: `/feature-dev` -- 7-phase workflow: Discovery, Codebase Exploration, Clarifying Questions, Architecture Design, Implementation, Quality Review, Summary. Uses `$ARGUMENTS` for initial feature description.
- **Agents**:
  - `code-explorer` (sonnet, yellow) -- Traces execution paths, maps architecture layers, documents dependencies. Limited tools: read-only analysis.
  - `code-architect` (sonnet, green) -- Designs complete implementation blueprints. Makes decisive architectural choices.
  - `code-reviewer` (sonnet, red) -- Reviews code with confidence scoring (0-100). Only reports issues at confidence >= 80.

**Architecture Pattern**: Command-orchestrated multi-agent workflow with human-in-the-loop at each phase boundary. Agents are launched in parallel where possible (2-3 explorers, 2-3 architects, 3 reviewers). Each agent has a distinct color for visual identification.

---

### 10.7 frontend-design

**Author**: Prithvi Rajasekaran, Alexander Bricken (Anthropic)
**Purpose**: Create distinctive, non-generic frontend interfaces

**Components**:
- **Skill**: `frontend-design` -- Auto-invoked for frontend work. Emphasizes bold aesthetic direction (brutalist, maximalist, retro-futuristic, etc.). Explicitly bans "AI slop" aesthetics: Inter/Roboto fonts, purple gradients, cookie-cutter layouts. Provides detailed guidance on typography, color, motion, spatial composition, and backgrounds.

**Architecture Pattern**: Pure skill-only plugin that auto-triggers on frontend tasks. Focuses entirely on aesthetic philosophy rather than technical implementation patterns.

---

### 10.8 hookify

**Author**: Daisy Hollman (Anthropic)
**Purpose**: User-configurable hooks from conversation analysis

**This is the most architecturally interesting plugin** -- a meta-plugin that creates hooks dynamically.

**Components**:
- **Commands**: `/hookify` (create rules), `/hookify:list` (show rules), `/hookify:configure` (toggle rules), `/hookify:help` (docs)
- **Agent**: `conversation-analyzer` (inherit, yellow) -- Scans user messages for frustration signals, corrections, repeated issues
- **Skill**: `writing-rules` -- Complete reference on rule file format and regex patterns
- **Hooks**: 4 Python scripts covering all major events:
  - `pretooluse.py` -- Checks rules before tool execution
  - `posttooluse.py` -- Checks rules after tool execution
  - `stop.py` -- Checks rules when agent wants to stop
  - `userpromptsubmit.py` -- Checks rules when user submits prompt

**Core Python Architecture** (`core/` package):
- `config_loader.py` -- Loads `.claude/hookify.*.local.md` files, parses YAML frontmatter (custom parser, not PyYAML), extracts `Rule` and `Condition` dataclasses
- `rule_engine.py` -- Evaluates rules against hook input data. Supports operators: `regex_match`, `contains`, `equals`, `not_contains`, `starts_with`, `ends_with`. Uses LRU-cached compiled regexes (max 128 patterns).

**Rule File Format** (`.claude/hookify.{name}.local.md`):
```markdown
---
name: block-dangerous-rm
enabled: true
event: bash
pattern: rm\s+-rf
action: block
---

Warning message shown to Claude when rule triggers.
```

**Advanced Conditions**:
```markdown
---
name: warn-env-edits
enabled: true
event: file
conditions:
  - field: file_path
    operator: regex_match
    pattern: \.env$
  - field: new_text
    operator: contains
    pattern: API_KEY
---
```

**Key Design Decision**: Rules are read dynamically on every hook invocation (not cached at session start). This means rule changes take effect immediately without restarting Claude Code -- a deliberate circumvention of the normal hook reload limitation.

**Rule Engine Decision Flow**:
1. Load all enabled rules from `.claude/hookify.*.local.md`
2. Filter rules by event type (bash, file, stop, prompt, all)
3. For each rule: check tool matcher, then evaluate all conditions (AND logic)
4. Blocking rules take priority over warning rules
5. Output combined messages as `systemMessage` in JSON response
6. For blocking: output `permissionDecision: "deny"` (PreToolUse) or `decision: "block"` (Stop)
7. **Always exit 0** -- never block operations due to hook infrastructure errors

---

### 10.9 learning-output-style

**Author**: Boris Cherny (Anthropic)
**Purpose**: Interactive learning mode (unshipped output style)

**Components**:
- **Hook**: SessionStart -- Injects learning mode instructions that request 5-10 lines of meaningful code from users at decision points. Combined with explanatory mode's insight formatting.

**Architecture Pattern**: Identical to explanatory-output-style -- a SessionStart hook injecting `additionalContext`. The learning mode philosophy: Claude identifies decision points (multiple valid approaches, meaningful trade-offs) and asks the user to write code rather than generating everything.

---

### 10.10 plugin-dev

**Author**: (unattributed -- no plugin.json manifest)
**Purpose**: Comprehensive plugin development toolkit

**This is the largest plugin** -- 50+ files spanning 7 skills, 1 command, and 3 agents.

**Command**: `/plugin-dev:create-plugin` -- 8-phase guided workflow:
1. Discovery -- understand requirements
2. Component Planning -- determine needed components
3. Detailed Design -- clarify ambiguities
4. Structure Creation -- scaffold directories
5. Component Implementation -- create each component (loads relevant skills)
6. Validation -- run validators
7. Testing -- verify in Claude Code
8. Documentation -- finalize README

**Agents**:
- `agent-creator` -- AI-assisted agent generation
- `plugin-validator` (inherit, yellow) -- Comprehensive validation: manifest, structure, naming, components, security
- `skill-reviewer` -- Review skill quality and progressive disclosure

**Skills** (7 total):

| Skill | Word Count | References | Examples | Scripts |
|-------|-----------|------------|----------|---------|
| hook-development | ~1,600 | 3 (patterns, migration, advanced) | 3 (validate-write, validate-bash, load-context) | 3 (validate-hook-schema, test-hook, hook-linter) |
| mcp-integration | ~1,500 | 3 (server-types, authentication, tool-usage) | 3 (stdio-server, sse-server, http-server) | 0 |
| plugin-structure | ~1,800 | 2 (component-patterns, manifest-reference) | 3 (minimal, standard, advanced) | 0 |
| plugin-settings | ~1,200 | 2 (parsing-techniques, real-world-examples) | 3 (read-settings-hook, create-settings-command, example-settings) | 2 (validate-settings, parse-frontmatter) |
| command-development | ~2,000 | 6 (frontmatter-reference, advanced-workflows, interactive-commands, plugin-features-reference, documentation-patterns, marketplace-considerations, testing-strategies) | 2 (simple-commands, plugin-commands) | 0 |
| agent-development | ~1,400 | 3 (system-prompt-design, triggering-examples, agent-creation-system-prompt) | 2 (agent-creation-prompt, complete-agent-examples) | 1 (validate-agent) |
| skill-development | ~1,600 | 1 (skill-creator-original) | 0 | 0 |

**Architecture Pattern**: Self-documenting plugin development platform. The plugin itself is the canonical example of every pattern it teaches. Each skill demonstrates progressive disclosure (lean SKILL.md + detailed references). The create-plugin command dynamically loads skills as needed for each phase.

---

### 10.11 pr-review-toolkit

**Author**: Daisy (Anthropic)
**Purpose**: Multi-agent PR review covering 6 specialized aspects

**Components**:
- **Command**: `/pr-review-toolkit:review-pr [aspects]` -- Determines applicable reviews based on changed files, launches agents sequentially or in parallel.
- **6 Agents**:

| Agent | Model | Focus |
|-------|-------|-------|
| comment-analyzer | inherit | Comment accuracy vs code, comment rot detection |
| pr-test-analyzer | -- | Behavioral test coverage, critical gaps |
| silent-failure-hunter | -- | Silent failures, catch blocks, error logging |
| type-design-analyzer | -- | Type encapsulation, invariant expression |
| code-reviewer | -- | CLAUDE.md compliance, bugs, general quality |
| code-simplifier | opus | Code simplification for clarity (uses Opus for highest quality) |

**Usage**: `/pr-review-toolkit:review-pr tests errors` (specific aspects) or `/pr-review-toolkit:review-pr all` (everything).

**Architecture Pattern**: Aspect-oriented review with specialized agents. Each agent is a domain expert. Results aggregated into Critical/Important/Suggestion tiers.

---

### 10.12 ralph-wiggum

**Author**: Daisy Hollman (Anthropic)
**Purpose**: Self-referential iteration loops -- Claude works on the same task repeatedly until completion

**This is the most creative plugin** -- it hijacks the Stop hook to prevent Claude from exiting.

**Components**:
- **Command**: `/ralph-loop PROMPT [--max-iterations N] [--completion-promise TEXT]` -- Creates state file and launches loop
- **Command**: `/cancel-ralph` -- Removes state file to break loop
- **Hook**: Stop -- Shell script that:
  1. Checks if `.claude/ralph-loop.local.md` exists
  2. Reads iteration count, max_iterations, completion_promise
  3. Checks if max iterations reached
  4. Reads transcript to get last assistant message
  5. Checks for `<promise>...</promise>` tags matching completion_promise
  6. If not complete: increments iteration, outputs `{"decision": "block", "reason": "$PROMPT"}` to feed prompt back
  7. If complete or error: removes state file, exits 0

**State File** (`.claude/ralph-loop.local.md`):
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

**Anti-Circumvention**: The plugin includes extensive warnings that Claude must NOT output a false completion promise to escape the loop. The `setup-ralph-loop.sh` script outputs:
```
STRICT REQUIREMENTS (DO NOT VIOLATE):
  The statement MUST be completely and unequivocally TRUE
  Do NOT output false statements to exit the loop
  Do NOT lie even if you think you should exit
```

**Architecture Pattern**: State machine powered by hook interception. The Stop hook is the engine -- it blocks normal exit, reads the same prompt from the state file, and feeds it back as the "reason" for blocking. Claude sees its previous work in files/git and iterates.

---

### 10.13 security-guidance

**Author**: David Dworken (Anthropic)
**Purpose**: Security pattern detection for file edits

**Components**:
- **Hook**: PreToolUse on `Edit|Write|MultiEdit` -- Python script that checks 9 security patterns:

| Rule Name | Detection Method | Trigger |
|-----------|-----------------|---------|
| github_actions_workflow | Path check | `.github/workflows/*.yml` |
| child_process_exec | Substring | `child_process.exec`, `exec(`, `execSync(` |
| new_function_injection | Substring | `new Function` |
| eval_injection | Substring | `eval(` |
| react_dangerously_set_html | Substring | `dangerouslySetInnerHTML` |
| document_write_xss | Substring | `document.write` |
| innerHTML_xss | Substring | `.innerHTML =`, `.innerHTML=` |
| pickle_deserialization | Substring | `pickle` |
| os_system_injection | Substring | `os.system`, `from os import system` |

**Deduplication**: Uses session-scoped state files (`~/.claude/security_warnings_state_{session_id}.json`) to track which warnings have been shown. Each file+rule combination is only warned once per session.

**Environment Control**: `ENABLE_SECURITY_REMINDER` env var (defaults to `1`). Set to `0` to disable.

**Exit Code Behavior**: Uses exit code 2 (blocking) for first occurrence, exit 0 for subsequent occurrences of the same warning.

**Architecture Pattern**: Stateful PreToolUse hook with pattern matching and session-scoped deduplication. Probabilistic cleanup of old state files (10% chance per run). The most production-ready hook implementation.

---

## 11. Plugin Discovery & Marketplace

### Installation Methods

1. **Marketplace installation**: `vercel link` + marketplace git repos or HTTP URLs
2. **Local plugin**: `cc --plugin-dir /path/to/plugin`
3. **Project plugin**: Copy plugin to `.claude-plugin/` in project
4. **Settings configuration**: Add to `.claude/settings.json`

### Default Marketplace

The official marketplace URL in cli.js:
```
https://github.com/anthropics/claude-code.git
```

The deprecated marketplace name `claude-code-plugins` has been replaced by `claude-plugins-official`.

### Plugin Validation Command

```bash
/plugin validate .claude-plugin/plugin.json
/plugin validate .claude-plugin/marketplace.json
```

When given a directory, automatically validates `marketplace.json` or `plugin.json` (prefers marketplace if both exist).

### Marketplace Error Handling

The cli.js includes specific error handling for:
- SSH host key changes ("REMOTE HOST IDENTIFICATION HAS CHANGED")
- SSH host key verification failure
- SSH authentication failure (publickey)
- Network timeouts
- HTTP errors when downloading marketplace files
- Deprecated marketplace names with migration guidance

---

## 12. Environment Variables

### Available in All Hook Scripts

| Variable | Description |
|----------|-------------|
| `$CLAUDE_PROJECT_DIR` | Project root path |
| `$CLAUDE_PLUGIN_ROOT` | Plugin directory (use for portable paths) |
| `$CLAUDE_ENV_FILE` | SessionStart only: append `export VAR=value` to persist env vars |
| `$CLAUDE_CODE_REMOTE` | Set if running in remote context |

### Usage Pattern

```json
{
  "type": "command",
  "command": "bash ${CLAUDE_PLUGIN_ROOT}/scripts/validate.sh"
}
```

`${CLAUDE_PLUGIN_ROOT}` is critical for portability -- plugins install in different locations depending on installation method, OS, and user preferences.

---

## 13. Key Findings & Architectural Insights

### 1. The Hook System is the Core Extension Point

Everything interesting in the plugin ecosystem flows through hooks. Even features that seem unrelated (ralph-wiggum's iteration loops, hookify's dynamic rules, output style modifications) are all implemented as hook handlers. The hook system's support for JSON output with `hookSpecificOutput`, `systemMessage`, and `decision` fields makes it remarkably expressive.

### 2. Two Patterns for Hook State

- **Static hooks** (security-guidance, explanatory-output-style): Loaded once at session start. Configuration changes require restart.
- **Dynamic hooks** (hookify, ralph-wiggum): The hook scripts themselves are static, but they read state from `.local.md` files on each invocation. This circumvents the "hooks load at session start" limitation.

### 3. Skills are the Knowledge Layer

Skills implement a three-tier progressive disclosure system that's genuinely novel:
- Metadata (~100 words) is always in context
- Body (~2,000 words) loads when triggered
- References (unlimited) load on demand

This means Claude can have awareness of dozens of skills without consuming context, only loading detailed knowledge when needed.

### 4. Agents are LLM-Triggered

Unlike commands (user-initiated via `/`), agents are triggered by Claude's own judgment based on the `description` field's example blocks. This makes agents the primary vehicle for autonomous behavior in plugins.

### 5. Commands are Prompts with Metadata

Commands are fundamentally just prompts stored as Markdown files. The frontmatter adds metadata (description, tool restrictions, model selection), but the body is simply instructions for Claude. The inline bash execution feature (`!`command``) is powerful -- it lets commands inject dynamic context before Claude processes them.

### 6. The Plugin Ecosystem is Self-Documenting

`plugin-dev` is both documentation AND implementation of every plugin pattern. Its 7 skills cover every aspect of plugin development, and its create-plugin command walks developers through an 8-phase process. This is remarkably comprehensive for a v1 plugin system.

### 7. Hook Scripts Span Multiple Languages

While the hook infrastructure is JavaScript (in cli.js), hook scripts themselves are written in:
- **Bash**: explanatory-output-style, learning-output-style, ralph-wiggum (shell scripts)
- **Python**: hookify (full Python package with `core/` module), security-guidance (standalone script)

Python hooks use `CLAUDE_PLUGIN_ROOT` to add the plugin to `sys.path` for imports.

### 8. The Permission Model is Granular

PreToolUse hooks can return three permission decisions:
- `allow` -- Let tool proceed
- `deny` -- Block tool execution
- `ask` -- Prompt user for permission

This enables sophisticated security policies (security-guidance) and user-configurable guardrails (hookify).

### 9. Parallel Execution is Default

All matching hooks for an event run in parallel. This is an important design constraint -- hooks must be independent and cannot rely on execution order. The code-review plugin exploits parallelism heavily, launching 4+ agents simultaneously.

### 10. No Plugin-to-Plugin Communication

There is no mechanism for plugins to communicate with each other. Each plugin is isolated. The only shared namespace is the `.claude/` directory for settings files. This simplifies the security model but limits composability.

---

## Source Files

All plugin source files are at:
`/Users/jamesyong/Projects/project100/research/claude-code-study/repo/plugins/`

Key files by plugin:
- **hookify core engine**: `hookify/core/rule_engine.py`, `hookify/core/config_loader.py`
- **security-guidance patterns**: `security-guidance/hooks/security_reminder_hook.py`
- **ralph-wiggum loop engine**: `ralph-wiggum/hooks/stop-hook.sh`
- **plugin-dev hook reference**: `plugin-dev/skills/hook-development/SKILL.md`
- **plugin-dev structure reference**: `plugin-dev/skills/plugin-structure/SKILL.md`
- **plugin-dev manifest reference**: `plugin-dev/skills/plugin-structure/references/manifest-reference.md`
- **code-review orchestration**: `code-review/commands/code-review.md`
- **feature-dev workflow**: `feature-dev/commands/feature-dev.md`
- **Hook system docs in cli.js**: Lines ~5710-8010 of `/Users/jamesyong/Projects/project100/research/claude-code-study/npm-package/package/cli.js`
