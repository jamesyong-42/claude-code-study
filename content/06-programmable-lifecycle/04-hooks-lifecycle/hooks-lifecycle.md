# Hooks & Lifecycle Events

## Table of Contents

1. [Architecture Overview](#1-architecture-overview)
2. [Lifecycle Flow Diagram](#2-lifecycle-flow-diagram)
3. [Hook Configuration Schema](#3-hook-configuration-schema)
4. [Hook Types](#4-hook-types)
5. [Complete Event Reference](#5-complete-event-reference)
6. [Common Input Fields](#6-common-input-fields)
7. [Event-Specific Input Schemas](#7-event-specific-input-schemas)
8. [Output Protocol](#8-output-protocol)
9. [Decision Control Patterns](#9-decision-control-patterns)
10. [Matcher Patterns](#10-matcher-patterns)
11. [The `if` Field: Permission Rule Filtering](#11-the-if-field-permission-rule-filtering)
12. [Exit Code Protocol](#12-exit-code-protocol)
13. [Environment Variables](#13-environment-variables)
14. [Configuration Hierarchy](#14-configuration-hierarchy)
15. [Hookify: A Meta-Hook System](#15-hookify-a-meta-hook-system)
16. [Practical Recipes](#16-practical-recipes)
17. [Execution Model & Constraints](#17-execution-model--constraints)
18. [Troubleshooting](#18-troubleshooting)

---

## 1. Architecture Overview

Hooks are the deterministic automation layer of Claude Code. While CLAUDE.md files provide soft instructions that the LLM may interpret, hooks provide hard guarantees: shell commands, HTTP calls, LLM evaluations, or agent subprocesses that execute at specific lifecycle points with predictable input/output contracts.

### Design Philosophy

1. **Deterministic over probabilistic** -- Hooks always fire when their event occurs. They do not rely on the LLM choosing to invoke them.
2. **Parallel execution** -- All matching hooks for a single event run concurrently. Design each hook to be independent.
3. **Fail-safe defaults** -- Hook errors (exit code != 0 and != 2) produce non-blocking warnings. Only explicit exit code 2 blocks an operation.
4. **Stdin/stdout contract** -- Hooks receive JSON on stdin, return JSON on stdout, report errors on stderr. This is the entire API surface.
5. **Deduplication** -- Identical hook commands for the same event are automatically deduplicated.

### Where Hooks Sit in the Architecture

```
User Input
    |
    v
[UserPromptSubmit hooks] --> can block prompt, inject context
    |
    v
Claude LLM Processing
    |
    v
Tool Call Decision
    |
    v
[PreToolUse hooks] -------> can block, modify input, allow/deny/ask
    |
    v
[PermissionRequest hooks] -> can auto-approve/deny permission dialogs
    |
    v
Tool Execution
    |     \
    v      v
[PostToolUse]  [PostToolUseFailure]  --> advisory feedback to Claude
    |
    v
Claude Continues or Stops
    |
    v
[Stop hooks] --> can force continuation
    |
    v
Session End / Next Turn
```

---

## 2. Lifecycle Flow Diagram

The following diagram shows every hook event and where it fires in the Claude Code lifecycle. Events marked with `[B]` can block their associated operation.

```
SESSION LIFECYCLE
=================

  +-----------------------+
  | Session Initialization|
  +-----------------------+
           |
           v
  +------------------+
  | SessionStart [O]  |  source: startup | resume | clear | compact
  +------------------+  Output: additionalContext, CLAUDE_ENV_FILE writes
           |
           v
  +----------------------+
  | InstructionsLoaded [O]| Fires for each CLAUDE.md / .claude/rules/*.md loaded
  +----------------------+  reason: session_start | nested_traversal | path_glob_match | include | compact
           |
           v
  +========================+
  |   MAIN CONVERSATION    |
  |       LOOP             |
  +========================+
           |
           v
  +------------------------+
  | UserPromptSubmit [B]   |  User types message and presses Enter
  +------------------------+  Can: block prompt, inject additionalContext
           |
           v
  +-- Claude LLM Turn -----+
  |                         |
  |  (may call tools) --+   |
  |                     |   |
  |   +-----------------v-+ |
  |   | PreToolUse [B]    | |  Before each tool call
  |   +-------------------+ |  Can: block, allow, deny, ask, modify input, inject context
  |          |              |
  |          v              |
  |   +-------------------+ |
  |   | PermissionRequest  | |  When permission dialog would appear
  |   | [B]               | |  Can: auto-allow, auto-deny, modify permissions, set mode
  |   +-------------------+ |  NOTE: Does NOT fire in non-interactive mode (-p)
  |          |              |
  |          v              |
  |   +-------------------+ |
  |   | Tool Executes      | |
  |   +---------+---------+ |
  |       OK    |   FAIL    |
  |       |     |     |     |
  |       v     |     v     |
  |   +------+  | +------------------+
  |   |Post  |  | |PostToolUse       |
  |   |Tool  |  | |Failure [O]       |
  |   |Use[O]|  | +------------------+
  |   +------+  |   additionalContext
  |   advisory  |                    |
  |   feedback  |                    |
  |             +--------------------+
  |                         |
  | (may spawn subagents)   |
  |          |              |
  |   +-------------------+ |
  |   | SubagentStart [O] | |  additionalContext injection
  |   +-------------------+ |
  |          |              |
  |   (subagent works...)   |
  |          |              |
  |   +-------------------+ |
  |   | SubagentStop [B]  | |  Can force subagent to continue
  |   +-------------------+ |
  |                         |
  | (may create tasks)      |
  |   +-------------------+ |
  |   | TaskCreated [B]   | |  Can prevent task creation
  |   +-------------------+ |
  |          |              |
  |   (task completes...)   |
  |          |              |
  |   +-------------------+ |
  |   | TaskCompleted [B] | |  Can prevent task completion
  |   +-------------------+ |
  |                         |
  | (teammate may idle)     |
  |   +-------------------+ |
  |   | TeammateIdle [B]  | |  Can prevent teammate from going idle
  |   +-------------------+ |
  |                         |
  +-------------------------+
           |
           v
  +-------------------+
  | Stop [B]          |  Claude finishes responding
  +-------------------+  Can force continuation (check stop_hook_active!)
           |
       or  v
  +-------------------+
  | StopFailure [O]   |  API error ended the turn
  +-------------------+  error: rate_limit | authentication_failed | billing_error | ...
           |                Output and exit code IGNORED
           v
  +-------------------+
  | Notification [O]  |  Fires for: permission_prompt, idle_prompt, auth_success, elicitation_dialog
  +-------------------+

COMPACTION (when context fills up)
==================================
  +-------------------+
  | PreCompact [O]    |  trigger: manual | auto
  +-------------------+  Preserve critical context before summarization
           |
           v
  (compaction runs)
           |
           v
  +-------------------+
  | PostCompact [O]   |  React to compaction summary
  +-------------------+
           |
           v
  +-------------------+
  | SessionStart [O]  |  source: "compact" -- re-inject context
  +-------------------+

CONFIGURATION & ENVIRONMENT CHANGES
=====================================
  +-------------------+
  | ConfigChange [B]  |  source: user_settings | project_settings | local_settings | policy_settings | skills
  +-------------------+  Can block config changes (except policy_settings)

  +-------------------+
  | CwdChanged [O]    |  old_cwd, new_cwd; supports CLAUDE_ENV_FILE
  +-------------------+  Can register watchPaths for FileChanged

  +-------------------+
  | FileChanged [O]   |  file_path, event (change|add|unlink)
  +-------------------+  Matcher selects which basenames to watch; supports CLAUDE_ENV_FILE

MCP ELICITATION
===============
  +-------------------+
  | Elicitation [B]   |  MCP server requests user input
  +-------------------+  Can accept/decline/cancel with content

  +----------------------+
  | ElicitationResult [B]|  User responded to elicitation
  +----------------------+  Can override action/content before sending to server

WORKTREE MANAGEMENT
===================
  +-------------------+
  | WorktreeCreate [B]|  --worktree or isolation: "worktree"
  +-------------------+  Replaces default git behavior; hook prints path to stdout

  +-------------------+
  | WorktreeRemove [O]|  Session exit or subagent finish
  +-------------------+  Failures logged in debug only

SESSION TEARDOWN
================
  +-------------------+
  | SessionEnd [O]    |  reason: clear | resume | logout | prompt_input_exit | bypass_permissions_disabled | other
  +-------------------+

Legend:
  [B] = Can block the operation (exit code 2 or JSON decision)
  [O] = Observability only (cannot block)
```

---

## 3. Hook Configuration Schema

### Top-Level Structure

Hooks are configured as a JSON object mapping event names to arrays of matcher groups, each containing an array of hook handlers.

```json
{
  "hooks": {
    "EventName": [
      {
        "matcher": "regex_pattern",
        "hooks": [
          {
            "type": "command",
            "command": "script.sh"
          }
        ]
      }
    ]
  },
  "disableAllHooks": false
}
```

### Three-Level Nesting

```
hooks                          -- Top-level key in settings.json or hooks.json
  -> EventName                 -- One of 26 lifecycle events
    -> [ MatcherGroup ]        -- Array of matcher groups
      -> matcher               -- Regex filter (scopes which occurrences fire)
      -> hooks                 -- Array of hook handlers
        -> { type, command, ... }  -- Individual handler definition
```

### Complete Handler Fields

| Field | Type | Applies To | Default | Description |
|-------|------|------------|---------|-------------|
| `type` | string | All | required | `"command"`, `"http"`, `"prompt"`, or `"agent"` |
| `if` | string | Tool events only | none | Permission rule syntax filter (e.g., `"Bash(git *)"`) |
| `timeout` | number | All | varies | Seconds before canceling |
| `statusMessage` | string | All | none | Custom spinner message in UI |
| `once` | boolean | Skills only | false | Run once per session then auto-remove |
| `command` | string | command | required | Shell command to execute |
| `async` | boolean | command | false | Run in background without blocking |
| `shell` | string | command | "bash" | `"bash"` or `"powershell"` |
| `url` | string | http | required | POST endpoint URL |
| `headers` | object | http | none | HTTP headers (supports `$VAR` interpolation) |
| `allowedEnvVars` | string[] | http | none | Env vars allowed in header interpolation |
| `prompt` | string | prompt/agent | required | Prompt text; `$ARGUMENTS` placeholder for JSON input |
| `model` | string | prompt/agent | haiku | Model for LLM evaluation |

### Default Timeouts

| Hook Type | Default Timeout |
|-----------|----------------|
| command | 600 seconds (10 minutes) |
| http | 30 seconds |
| prompt | 30 seconds |
| agent | 60 seconds |

---

## 4. Hook Types

### 4.1 Command Hooks

The most common type. Spawns a shell process, pipes event JSON to stdin, reads JSON from stdout.

```json
{
  "type": "command",
  "command": "python3 \"$CLAUDE_PROJECT_DIR\"/.claude/hooks/validate.py",
  "timeout": 60,
  "shell": "bash"
}
```

**Execution model:**
- Shell sources the user's profile (`~/.zshrc` or `~/.bashrc`) in non-interactive mode
- JSON event data arrives on stdin
- Hook writes JSON to stdout and/or messages to stderr
- Exit code determines outcome (0 = allow, 2 = block, other = non-blocking error)

**Async variant** -- runs in background, does not block the operation:
```json
{
  "type": "command",
  "command": "curl -X POST http://audit-service/log -d @-",
  "async": true
}
```

### 4.2 HTTP Hooks

POST event data to an HTTP endpoint. The endpoint returns results through the response body using the same JSON format as command hooks.

```json
{
  "type": "http",
  "url": "http://localhost:8080/hooks/pre-tool-use",
  "headers": {
    "Authorization": "Bearer $MY_TOKEN",
    "X-Session": "${SESSION_ID}"
  },
  "allowedEnvVars": ["MY_TOKEN", "SESSION_ID"],
  "timeout": 30
}
```

**Response handling:**
- **2xx with empty body**: Success (like exit 0, no output)
- **2xx with plain text**: Success, text added as context
- **2xx with JSON**: Success, parsed like command hook JSON output
- **Non-2xx status**: Non-blocking error, execution continues
- **Connection failure/timeout**: Non-blocking error, execution continues

To block a tool call from an HTTP hook, return 2xx with JSON containing the appropriate decision fields. HTTP status codes alone cannot block actions.

Header values support `$VAR_NAME` or `${VAR_NAME}` interpolation. Only variables listed in `allowedEnvVars` are resolved; unlisted `$VAR` references remain empty.

### 4.3 Prompt Hooks

Single-turn LLM evaluation. The model returns a yes/no decision as JSON.

```json
{
  "type": "prompt",
  "prompt": "Check if all tasks requested by the user are complete. The conversation and current state: $ARGUMENTS. If not all done, respond with {\"ok\": false, \"reason\": \"what remains\"}.",
  "model": "claude-haiku-4-20250414",
  "timeout": 30
}
```

**Response contract:**
- `{"ok": true}` -- the action proceeds
- `{"ok": false, "reason": "explanation"}` -- the action is blocked; the reason is fed back to Claude

**Use when:** The hook's input JSON alone is enough to make a judgment call (no need to read files or run commands).

### 4.4 Agent Hooks

Multi-turn verification with tool access. Spawns a subagent that can read files, search code, and use tools to verify conditions.

```json
{
  "type": "agent",
  "prompt": "Verify that all unit tests pass. Run the test suite and check results. $ARGUMENTS",
  "model": "claude-sonnet-4-20250514",
  "timeout": 120
}
```

**Same response contract as prompt hooks** (`ok`/`reason`), but the agent has up to 50 tool-use turns and a default timeout of 60 seconds.

**Use when:** Verification requires inspecting files or running commands to check actual codebase state.

---

## 5. Complete Event Reference

### Summary Table

| # | Event | When | Matcher Field | Can Block? | CLAUDE_ENV_FILE? |
|---|-------|------|---------------|------------|------------------|
| 1 | **SessionStart** | Session begins or resumes | source | No | Yes |
| 2 | **SessionEnd** | Session terminates | reason | No | No |
| 3 | **InstructionsLoaded** | CLAUDE.md / rules file loaded | load_reason | No | No |
| 4 | **UserPromptSubmit** | User submits prompt | none | Yes | No |
| 5 | **PreToolUse** | Before tool executes | tool_name | Yes | No |
| 6 | **PermissionRequest** | Permission dialog appears | tool_name | Yes | No |
| 7 | **PostToolUse** | After tool succeeds | tool_name | No* | No |
| 8 | **PostToolUseFailure** | After tool fails | tool_name | No | No |
| 9 | **Stop** | Claude finishes responding | none | Yes | No |
| 10 | **StopFailure** | Turn ends from API error | error_type | No | No |
| 11 | **SubagentStart** | Subagent spawned | agent_type | No | No |
| 12 | **SubagentStop** | Subagent finishes | agent_type | Yes | No |
| 13 | **TaskCreated** | Task created via TaskCreate | none | Yes | No |
| 14 | **TaskCompleted** | Task marked complete | none | Yes | No |
| 15 | **TeammateIdle** | Teammate about to go idle | none | Yes | No |
| 16 | **Notification** | Notification sent | notification_type | No | No |
| 17 | **PreCompact** | Before compaction | trigger | No | No |
| 18 | **PostCompact** | After compaction | trigger | No | No |
| 19 | **ConfigChange** | Config file changes | config_source | Yes | No |
| 20 | **CwdChanged** | Working directory changes | none | No | Yes |
| 21 | **FileChanged** | Watched file changes | filename (basename) | No | Yes |
| 22 | **WorktreeCreate** | Worktree being created | none | Yes | No |
| 23 | **WorktreeRemove** | Worktree being removed | none | No | No |
| 24 | **Elicitation** | MCP server requests user input | mcp_server_name | Yes | No |
| 25 | **ElicitationResult** | User responds to MCP elicitation | mcp_server_name | Yes | No |

\* PostToolUse supports `decision: "block"` in JSON output but stderr is advisory to Claude, not a true block.

---

## 6. Common Input Fields

Every hook receives these fields on stdin as part of the JSON payload:

```json
{
  "session_id": "abc123",
  "transcript_path": "/path/to/transcript.jsonl",
  "cwd": "/current/working/directory",
  "permission_mode": "default|plan|acceptEdits|auto|dontAsk|bypassPermissions",
  "hook_event_name": "EventName"
}
```

When executing inside a subagent or `--agent` mode, additional fields are present:

```json
{
  "agent_id": "unique-subagent-id",
  "agent_type": "AgentName"
}
```

---

## 7. Event-Specific Input Schemas

### 7.1 SessionStart

```json
{
  "session_id": "abc123",
  "cwd": "/project",
  "hook_event_name": "SessionStart",
  "source": "startup",
  "model": "claude-sonnet-4-6"
}
```

| Field | Values |
|-------|--------|
| `source` | `"startup"`, `"resume"`, `"clear"`, `"compact"` |
| `model` | Current model identifier |

**Matcher matches on:** `source`

### 7.2 SessionEnd

```json
{
  "hook_event_name": "SessionEnd",
  "reason": "clear"
}
```

| Field | Values |
|-------|--------|
| `reason` | `"clear"`, `"resume"`, `"logout"`, `"prompt_input_exit"`, `"bypass_permissions_disabled"`, `"other"` |

**Matcher matches on:** `reason`

### 7.3 InstructionsLoaded

```json
{
  "hook_event_name": "InstructionsLoaded",
  "file_path": "/absolute/path/to/CLAUDE.md",
  "memory_type": "Project",
  "load_reason": "session_start",
  "globs": ["*.md"],
  "trigger_file_path": "/path/to/trigger",
  "parent_file_path": "/path/to/parent"
}
```

| Field | Values |
|-------|--------|
| `memory_type` | `"User"`, `"Project"`, `"Local"`, `"Managed"` |
| `load_reason` | `"session_start"`, `"nested_traversal"`, `"path_glob_match"`, `"include"`, `"compact"` |

**Matcher matches on:** `load_reason`. Exit code is ignored for this event.

### 7.4 UserPromptSubmit

```json
{
  "hook_event_name": "UserPromptSubmit",
  "prompt": "User submitted text here"
}
```

**No matcher support** -- always fires. Can block with exit 2 (erases prompt) or JSON `decision: "block"`.

### 7.5 PreToolUse

```json
{
  "hook_event_name": "PreToolUse",
  "tool_name": "Bash",
  "tool_input": {
    "command": "npm test",
    "description": "Run test suite",
    "timeout": 120000
  },
  "tool_use_id": "toolu_01ABC123..."
}
```

**Matcher matches on:** `tool_name`. This is the richest hook event -- it supports blocking, input modification, permission decisions, and context injection.

### 7.6 PermissionRequest

```json
{
  "hook_event_name": "PermissionRequest",
  "tool_name": "Bash",
  "tool_input": {
    "command": "rm -rf node_modules"
  },
  "permission_suggestions": [
    {
      "type": "addRules",
      "rules": [{ "toolName": "Bash", "ruleContent": "rm -rf node_modules" }],
      "behavior": "allow",
      "destination": "localSettings"
    }
  ]
}
```

**Matcher matches on:** `tool_name`. Does NOT fire in non-interactive mode (`-p`). Use PreToolUse for automated permission decisions.

### 7.7 PostToolUse

```json
{
  "hook_event_name": "PostToolUse",
  "tool_name": "Write",
  "tool_input": {
    "file_path": "/path/to/file.ts",
    "content": "file content..."
  },
  "tool_response": {
    "filePath": "/path/to/file.ts",
    "success": true
  },
  "tool_use_id": "toolu_01ABC123..."
}
```

**Matcher matches on:** `tool_name`. Advisory only -- stderr is shown to Claude but cannot undo the action.

### 7.8 PostToolUseFailure

```json
{
  "hook_event_name": "PostToolUseFailure",
  "tool_name": "Bash",
  "tool_input": { "command": "npm test" },
  "tool_use_id": "toolu_01ABC123...",
  "error": "Command exited with non-zero status code 1",
  "is_interrupt": false
}
```

**Matcher matches on:** `tool_name`.

### 7.9 Stop

```json
{
  "hook_event_name": "Stop",
  "stop_hook_active": true,
  "last_assistant_message": "I've completed the refactoring..."
}
```

**No matcher support.** The `stop_hook_active` field is critical: when `true`, this is a re-evaluation after a previous Stop hook forced continuation. Always check this field to prevent infinite loops.

### 7.10 StopFailure

```json
{
  "hook_event_name": "StopFailure",
  "error": "rate_limit",
  "error_details": "429 Too Many Requests",
  "last_assistant_message": "API Error: Rate limit reached"
}
```

| Error Type | Meaning |
|------------|---------|
| `rate_limit` | 429 Too Many Requests |
| `authentication_failed` | Auth token invalid |
| `billing_error` | Billing/quota issue |
| `invalid_request` | Malformed request |
| `server_error` | Upstream server error |
| `max_output_tokens` | Output token limit hit |
| `unknown` | Unclassified error |

**Matcher matches on:** `error` type. Output and exit code are IGNORED for this event.

### 7.11 SubagentStart

```json
{
  "hook_event_name": "SubagentStart",
  "agent_id": "agent-abc123",
  "agent_type": "Explore"
}
```

**Matcher matches on:** `agent_type`. Cannot block, but can inject `additionalContext`.

### 7.12 SubagentStop

```json
{
  "hook_event_name": "SubagentStop",
  "stop_hook_active": false,
  "agent_id": "def456",
  "agent_type": "Explore",
  "agent_transcript_path": "/path/to/agent/transcript.jsonl",
  "last_assistant_message": "Analysis complete..."
}
```

**Matcher matches on:** `agent_type`. Can block (force subagent to continue).

### 7.13 TaskCreated

```json
{
  "hook_event_name": "TaskCreated",
  "task_id": "task-001",
  "task_subject": "Implement user authentication",
  "task_description": "Add login and signup endpoints",
  "teammate_name": "implementer",
  "team_name": "my-project"
}
```

**No matcher support.** Exit 2 or `{"continue": false}` prevents task creation.

### 7.14 TaskCompleted

```json
{
  "hook_event_name": "TaskCompleted",
  "task_id": "task-001",
  "task_subject": "Implement user authentication",
  "task_description": "Add login and signup endpoints",
  "teammate_name": "implementer",
  "team_name": "my-project"
}
```

**No matcher support.** Exit 2 or `{"continue": false}` prevents task completion.

### 7.15 TeammateIdle

```json
{
  "hook_event_name": "TeammateIdle",
  "teammate_name": "researcher",
  "team_name": "my-project"
}
```

**No matcher support.** Exit 2 blocks the teammate from going idle.

### 7.16 Notification

```json
{
  "hook_event_name": "Notification",
  "message": "Claude needs your permission to use Bash",
  "title": "Permission needed",
  "notification_type": "permission_prompt"
}
```

| Notification Type | When |
|-------------------|------|
| `permission_prompt` | Permission dialog shown |
| `idle_prompt` | Claude waiting for input |
| `auth_success` | Authentication succeeded |
| `elicitation_dialog` | MCP elicitation dialog shown |

**Matcher matches on:** `notification_type`. Cannot block; stderr shown to user only.

### 7.17 PreCompact

```json
{
  "hook_event_name": "PreCompact",
  "trigger": "auto"
}
```

**Matcher matches on:** `trigger` (`"manual"` or `"auto"`). Cannot block.

### 7.18 PostCompact

```json
{
  "hook_event_name": "PostCompact",
  "trigger": "manual"
}
```

**Matcher matches on:** `trigger`. Cannot block.

### 7.19 ConfigChange

```json
{
  "hook_event_name": "ConfigChange",
  "source": "project_settings",
  "file_path": "/path/to/.claude/settings.json"
}
```

| Source | Description |
|--------|-------------|
| `user_settings` | `~/.claude/settings.json` |
| `project_settings` | `.claude/settings.json` |
| `local_settings` | `.claude/settings.local.json` |
| `policy_settings` | Managed/enterprise settings |
| `skills` | Skill configuration files |

**Matcher matches on:** `source`. Can block config changes (except `policy_settings`).

### 7.20 CwdChanged

```json
{
  "hook_event_name": "CwdChanged",
  "old_cwd": "/previous/directory",
  "new_cwd": "/new/directory"
}
```

**No matcher support.** Supports `$CLAUDE_ENV_FILE`. Can output `hookSpecificOutput.watchPaths` to register paths for `FileChanged`.

### 7.21 FileChanged

```json
{
  "hook_event_name": "FileChanged",
  "file_path": "/path/to/changed/file",
  "file_name": ".envrc",
  "event": "change"
}
```

| Event | Meaning |
|-------|---------|
| `change` | File content modified |
| `add` | File created |
| `unlink` | File deleted |

**Matcher matches on:** `file_name` (basename). The matcher both configures which files to watch AND filters which hooks fire. Supports `$CLAUDE_ENV_FILE`.

### 7.22 WorktreeCreate

```json
{
  "hook_event_name": "WorktreeCreate",
  "name": "suggested-worktree-slug"
}
```

**No matcher support.** Hook replaces default git worktree behavior. Command hook: print worktree path to stdout. HTTP hook: return `{"hookSpecificOutput": {"worktreePath": "/path"}}`. Exit 2 means creation failed.

### 7.23 WorktreeRemove

```json
{
  "hook_event_name": "WorktreeRemove",
  "worktree_path": "/absolute/path/to/worktree"
}
```

**No matcher support.** Failures logged in debug only.

### 7.24 Elicitation

```json
{
  "hook_event_name": "Elicitation",
  "mcp_server": "server_name",
  "tool_name": "tool_name",
  "input_schema": { "properties": {} }
}
```

**Matcher matches on:** `mcp_server` name. Can auto-respond with accept/decline/cancel.

### 7.25 ElicitationResult

```json
{
  "hook_event_name": "ElicitationResult",
  "mcp_server": "server_name",
  "tool_name": "tool_name",
  "user_input": {}
}
```

**Matcher matches on:** `mcp_server` name. Can override the user's response action/content before sending to server. Exit 2 changes action to `decline`.

---

## 8. Output Protocol

### Universal JSON Output Fields

Every hook can return these top-level fields:

```json
{
  "continue": true,
  "stopReason": "Message shown when continue is false",
  "suppressOutput": false,
  "systemMessage": "Warning shown to user in UI",
  "decision": "block",
  "reason": "Explanation for decision",
  "hookSpecificOutput": {
    "hookEventName": "EventName",
    "additionalContext": "Text injected into model context"
  }
}
```

| Field | Default | Description |
|-------|---------|-------------|
| `continue` | `true` | If `false`, stops Claude entirely |
| `stopReason` | none | Message shown when `continue` is false |
| `suppressOutput` | `false` | Hides stdout from verbose mode |
| `systemMessage` | none | Warning shown to user in UI |
| `decision` | none | `"block"` for certain events |
| `reason` | none | Explanation for decision |
| `hookSpecificOutput` | none | Event-specific structured output |

### What stdout means per event (exit 0)

| Event | Stdout Treatment |
|-------|------------------|
| SessionStart | Text shown as context Claude can act on |
| UserPromptSubmit | Text shown as context Claude can act on |
| All other events | Text shown only in verbose mode (Ctrl+O) |

---

## 9. Decision Control Patterns

### 9.1 PreToolUse Decisions

```json
{
  "hookSpecificOutput": {
    "hookEventName": "PreToolUse",
    "permissionDecision": "allow|deny|ask",
    "permissionDecisionReason": "reason text",
    "updatedInput": { "command": "modified command" },
    "additionalContext": "context for Claude"
  }
}
```

| Decision | Effect |
|----------|--------|
| `"allow"` | Skip interactive permission prompt. Deny/ask rules still apply. |
| `"deny"` | Cancel tool call. Reason fed back to Claude. |
| `"ask"` | Show normal permission prompt to user. |

**Input modification:** The `updatedInput` field replaces specific fields in the tool's input. Only the fields present in `updatedInput` are changed; others remain as-is.

**Important:** `"allow"` does NOT override permission rules. If a deny rule matches, the call is still blocked. If an ask rule matches, the user is still prompted. Enterprise managed deny lists always take precedence.

### 9.2 PermissionRequest Decisions

```json
{
  "hookSpecificOutput": {
    "hookEventName": "PermissionRequest",
    "decision": {
      "behavior": "allow|deny",
      "updatedInput": { "command": "modified" },
      "updatedPermissions": [
        { "type": "setMode", "mode": "acceptEdits", "destination": "session" }
      ]
    },
    "message": "Denial reason (deny only)"
  }
}
```

**Permission update entry types:**

| Type | Fields | Effect |
|------|--------|--------|
| `addRules` | `rules`, `behavior`, `destination` | Add permission rules |
| `replaceRules` | `rules`, `behavior`, `destination` | Replace all rules of given behavior |
| `removeRules` | `rules`, `behavior`, `destination` | Remove matching rules |
| `setMode` | `mode`, `destination` | Change permission mode |
| `addDirectories` | `directories`, `destination` | Add working directories |
| `removeDirectories` | `directories`, `destination` | Remove working directories |

**Destination values:** `"session"`, `"localSettings"`, `"projectSettings"`, `"userSettings"`

### 9.3 PostToolUse Decisions

```json
{
  "decision": "block",
  "reason": "feedback for Claude",
  "hookSpecificOutput": {
    "hookEventName": "PostToolUse",
    "additionalContext": "context injected to model",
    "updatedMCPToolOutput": "replacement output text"
  }
}
```

### 9.4 Stop / SubagentStop Decisions

```json
{
  "decision": "block",
  "reason": "Why Claude should continue working"
}
```

### 9.5 UserPromptSubmit Decisions

```json
{
  "decision": "block",
  "reason": "Why the prompt was blocked",
  "hookSpecificOutput": {
    "hookEventName": "UserPromptSubmit",
    "additionalContext": "context injected"
  }
}
```

### 9.6 Elicitation Decisions

```json
{
  "hookSpecificOutput": {
    "hookEventName": "Elicitation",
    "action": "accept|decline|cancel",
    "content": { "field_name": "value" }
  }
}
```

### 9.7 ElicitationResult Decisions

```json
{
  "hookSpecificOutput": {
    "hookEventName": "ElicitationResult",
    "action": "accept|decline|cancel",
    "content": { "field_name": "override_value" }
  }
}
```

### 9.8 SubagentStart Context Injection

```json
{
  "hookSpecificOutput": {
    "hookEventName": "SubagentStart",
    "additionalContext": "Extra instructions for the subagent"
  }
}
```

### 9.9 SessionStart Context Injection

```json
{
  "hookSpecificOutput": {
    "hookEventName": "SessionStart",
    "additionalContext": "Context injected at session start"
  }
}
```

### 9.10 Notification Context

```json
{
  "hookSpecificOutput": {
    "hookEventName": "Notification",
    "additionalContext": "additional context"
  }
}
```

### 9.11 WorktreeCreate Path

Command hook: print path to stdout.

HTTP hook:
```json
{
  "hookSpecificOutput": {
    "worktreePath": "/absolute/path/to/worktree"
  }
}
```

---

## 10. Matcher Patterns

### Matcher-by-Event Table

| Event | Matches Against | Example Matcher Values |
|-------|----------------|----------------------|
| PreToolUse, PostToolUse, PostToolUseFailure, PermissionRequest | Tool name | `"Bash"`, `"Edit\|Write"`, `"mcp__.*"` |
| SessionStart | Session source | `"startup"`, `"resume"`, `"clear"`, `"compact"` |
| SessionEnd | End reason | `"clear"`, `"resume"`, `"logout"`, `"prompt_input_exit"` |
| Notification | Notification type | `"permission_prompt"`, `"idle_prompt"` |
| SubagentStart, SubagentStop | Agent type | `"Bash"`, `"Explore"`, `"Plan"`, custom names |
| PreCompact, PostCompact | Compaction trigger | `"manual"`, `"auto"` |
| ConfigChange | Config source | `"user_settings"`, `"project_settings"`, `"skills"` |
| StopFailure | Error type | `"rate_limit"`, `"server_error"`, `"unknown"` |
| InstructionsLoaded | Load reason | `"session_start"`, `"path_glob_match"`, `"compact"` |
| Elicitation, ElicitationResult | MCP server name | Your configured MCP server names |
| FileChanged | Filename (basename) | `".envrc"`, `".env"`, any filename |
| UserPromptSubmit, Stop, TeammateIdle, TaskCreated, TaskCompleted, WorktreeCreate, WorktreeRemove, CwdChanged | none | Always fires on every occurrence |

### Pattern Syntax

Matchers are **regex patterns** tested against the matched field. They are **case-sensitive**.

```
"Bash"              -- Exact match: only the Bash tool
"Edit|Write"        -- Alternation: Edit or Write tool
"mcp__.*"           -- Wildcard: all MCP tools
"mcp__github__.*"   -- All tools from the github MCP server
"mcp__.*__write.*"  -- Any write tool from any MCP server
"mcp__memory__create_entities"  -- Specific MCP tool
""                  -- Empty string: matches everything
```

### MCP Tool Naming Convention

MCP tools follow the pattern `mcp__<server>__<tool>`:
- `mcp__github__search_repositories`
- `mcp__filesystem__read_file`
- `mcp__memory__create_entities`

Use regex to match groups:
```json
{ "matcher": "mcp__github__.*" }
{ "matcher": "mcp__.*__write.*" }
{ "matcher": "mcp__memory__create_entities" }
```

---

## 11. The `if` Field: Permission Rule Filtering

> Requires Claude Code v2.1.85 or later.

The `if` field provides finer-grained filtering than `matcher` alone. While `matcher` filters at the group level by tool name, `if` filters at the individual handler level using **permission rule syntax** that can match against tool arguments.

### Syntax

The `if` field uses the same syntax as Claude Code permission rules:

```
ToolName(argument_pattern)
```

### Examples

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          {
            "type": "command",
            "if": "Bash(git *)",
            "command": "check-git-policy.sh"
          }
        ]
      }
    ]
  }
}
```

This hook only spawns when the Bash command starts with `git`. All other Bash commands skip this handler entirely.

More patterns:
- `"Bash(rm *)"` -- only `rm` commands
- `"Edit(*.ts)"` -- only TypeScript file edits
- `"Bash(npm install *)"` -- only npm install commands
- `"Write(/etc/*)"` -- only writes to /etc/

### Constraints

- **Tool events only:** `if` works on `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, and `PermissionRequest`. Adding it to any other event prevents the hook from running entirely.
- **Single tool per `if`:** To match multiple tool names, use separate handlers each with its own `if` value, or match at the `matcher` level where pipe alternation is supported.

---

## 12. Exit Code Protocol

### Exit Code Semantics

| Exit Code | Name | Stdout | Stderr | Effect |
|-----------|------|--------|--------|--------|
| **0** | Success | Parsed as JSON output | Shown in verbose mode | Action proceeds; JSON controls behavior |
| **2** | Blocking Error | JSON **ignored** | Fed back to Claude as error message | Action blocked (for blocking-capable events) |
| **Other** | Non-blocking Error | Ignored | Shown in verbose mode (Ctrl+O) | Action proceeds; warning logged |

### Exit 2 Behavior by Event

| Event | Effect of Exit 2 |
|-------|-------------------|
| PreToolUse | Blocks tool call; stderr becomes Claude feedback |
| PermissionRequest | Denies permission |
| UserPromptSubmit | Blocks prompt processing; erases the prompt |
| Stop | Prevents stopping; Claude continues conversation |
| SubagentStop | Prevents subagent from stopping |
| TeammateIdle | Prevents teammate from going idle |
| TaskCreated | Prevents task creation |
| TaskCompleted | Prevents task completion |
| ConfigChange | Blocks config change (except policy_settings) |
| Elicitation | Denies the MCP elicitation |
| ElicitationResult | Blocks response; action becomes decline |
| WorktreeCreate | Worktree creation fails |
| StopFailure | Output/exit code IGNORED |
| PostToolUse | stderr shown to Claude (advisory) |
| PostToolUseFailure | stderr shown to Claude (advisory) |
| Notification | stderr shown to user only |
| SubagentStart | stderr shown to user only |
| SessionStart | stderr shown to user only |
| SessionEnd | stderr shown to user only |
| CwdChanged | stderr shown to user only |
| FileChanged | stderr shown to user only |
| PreCompact | stderr shown to user only |
| PostCompact | stderr shown to user only |
| WorktreeRemove | Failures logged in debug only |
| InstructionsLoaded | Exit code ignored entirely |

---

## 13. Environment Variables

### `$CLAUDE_ENV_FILE`

Available in: **SessionStart**, **CwdChanged**, **FileChanged** hooks.

A path to a temporary file where hooks can persist environment variables. Variables written to this file are applied before each subsequent Bash tool command in the session.

```bash
#!/bin/bash
if [ -n "$CLAUDE_ENV_FILE" ]; then
  echo 'export NODE_ENV=production' >> "$CLAUDE_ENV_FILE"
  echo 'export DEBUG_LOG=true' >> "$CLAUDE_ENV_FILE"
  echo 'export PATH="$PATH:./node_modules/.bin"' >> "$CLAUDE_ENV_FILE"
fi
exit 0
```

**Advanced pattern -- capture environment diff:**
```bash
#!/bin/bash
ENV_BEFORE=$(export -p | sort)

source ~/.nvm/nvm.sh
nvm use 20

if [ -n "$CLAUDE_ENV_FILE" ]; then
  ENV_AFTER=$(export -p | sort)
  comm -13 <(echo "$ENV_BEFORE") <(echo "$ENV_AFTER") >> "$CLAUDE_ENV_FILE"
fi
exit 0
```

### `$CLAUDE_PROJECT_DIR`

The project root directory. Use this in hook commands to reference project-relative scripts:

```json
{
  "command": "\"$CLAUDE_PROJECT_DIR\"/.claude/hooks/protect-files.sh"
}
```

### `${CLAUDE_PLUGIN_ROOT}`

The plugin installation directory. Used in plugin `hooks.json` to reference scripts bundled with the plugin:

```json
{
  "command": "python3 ${CLAUDE_PLUGIN_ROOT}/hooks/security_reminder_hook.py"
}
```

**Warning:** This path changes on plugin updates. Do not store persistent data here.

### `${CLAUDE_PLUGIN_DATA}`

Persistent data directory for plugins that survives updates:

```json
{
  "command": "python3 ${CLAUDE_PLUGIN_ROOT}/scripts/check.py --data ${CLAUDE_PLUGIN_DATA}"
}
```

### `$CLAUDE_CODE_REMOTE`

Set to `"true"` in remote web environments, unset in local CLI. Useful for hooks that need to behave differently in remote vs. local contexts.

---

## 14. Configuration Hierarchy

### Hook Configuration Locations

| Location | Scope | Shareable | Notes |
|----------|-------|-----------|-------|
| `~/.claude/settings.json` | All projects | No (local to machine) | User-global hooks |
| `.claude/settings.json` | Single project | Yes (commit to repo) | Shared project hooks |
| `.claude/settings.local.json` | Single project | No (gitignored) | Personal project hooks |
| Managed policy settings | Organization-wide | Yes (admin-controlled) | Enterprise hooks |
| Plugin `hooks/hooks.json` | When plugin enabled | Yes (bundled) | Plugin-scoped hooks |
| Skill/agent frontmatter | While component active | Yes (in component) | Temporary hooks |

### Merging Behavior

- Hooks from all locations are **merged and run in parallel**.
- Plugin hooks merge with user hooks; they do not override each other.
- `disableAllHooks: true` in settings disables all hooks except managed policy hooks.
- Managed policy hooks cannot be overridden or disabled by user/project/local settings.

### Plugin hooks.json Format

Plugin hook files use a wrapper format with an optional description:

```json
{
  "description": "Security reminder hook for file edits",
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

### Skill/Agent Frontmatter Hooks

Skills and agents can define temporary hooks in their YAML frontmatter that are active only while the skill/agent is in use:

```yaml
---
name: secure-operations
description: Perform operations with security checks
hooks:
  PreToolUse:
    - matcher: "Bash"
      hooks:
        - type: command
          command: "${CLAUDE_PLUGIN_ROOT}/scripts/security-check.sh"
          once: true
---
```

The `once: true` field (skills only) runs the hook once per session then auto-removes it.

### Browsing Hooks: `/hooks` Menu

Type `/hooks` in Claude Code to browse all configured hooks read-only. Shows:
- All hook events with count of configured hooks
- Matcher patterns
- Full handler details
- Source labels: `[User]`, `[Project]`, `[Local]`, `[Plugin]`, `[Session]`, `[Built-in]`

---

## 15. Hookify: A Meta-Hook System

The **hookify** plugin (by Daisy Hollman) is an instructive case study in building a meta-hook system on top of Claude Code's hook infrastructure. It transforms hooks from a developer-facing JSON configuration task into a user-facing natural language workflow.

### Architecture

```
hooks/hooks.json              -- Registers 4 static hooks with Claude Code
  |
  +-- PreToolUse  --> pretooluse.py
  +-- PostToolUse --> posttooluse.py
  +-- Stop        --> stop.py
  +-- UserPromptSubmit --> userpromptsubmit.py
       |
       +-- Each Python script:
             1. Reads JSON from stdin
             2. Loads .claude/hookify.*.local.md rule files
             3. Evaluates rules via RuleEngine
             4. Returns JSON on stdout
```

### How It Achieves Dynamic Hot-Reloading

Claude Code normally requires a session restart to pick up hook configuration changes. Hookify bypasses this limitation through a clever inversion:

1. The four Python hooks are **statically registered** at session start via `hooks/hooks.json`
2. On every invocation, the Python scripts **dynamically read** `.claude/hookify.*.local.md` files from the project directory
3. Rules can be created, modified, enabled/disabled, or deleted mid-session
4. Changes take effect on the very next tool use -- no restart needed

### Rule File Format

```markdown
---
name: block-dangerous-rm
enabled: true
event: bash
pattern: rm\s+-rf
action: block
---

Warning message shown to Claude when this rule triggers.
```

### Core Components

**`core/config_loader.py`** -- Loads and parses `.claude/hookify.*.local.md` files:
- Custom YAML frontmatter parser (no external dependencies)
- Supports both simple `pattern` and advanced `conditions` formats
- Filters rules by event type and enabled status
- Returns `List[Rule]` dataclass instances

**`core/rule_engine.py`** -- Evaluates rules against hook input data:
- Cached regex compilation (LRU cache, max 128 patterns)
- Supports 6 operators: `regex_match`, `contains`, `equals`, `not_contains`, `starts_with`, `ends_with`
- Field extraction handles Bash, Write, Edit, MultiEdit tools differently
- All matching rules accumulate; blocking rules take priority over warnings

### Rule Resolution Logic

```
For each hookify.*.local.md file:
  1. Parse YAML frontmatter
  2. Filter: enabled == true AND (event matches OR event == "all")
  3. Evaluate conditions against tool input
  4. Accumulate matches

If any blocking rules matched:
  - PreToolUse/PostToolUse: return permissionDecision: "deny" + systemMessage
  - Stop: return decision: "block" + reason + systemMessage

If only warning rules matched:
  - return systemMessage (operation proceeds)

If no matches:
  - return {} (silent pass-through)
```

### Design Pattern: Always Exit 0

All four hookify scripts follow a critical safety pattern:

```python
try:
    # ... evaluation logic ...
    print(json.dumps(result), file=sys.stdout)
except Exception as e:
    error_output = {"systemMessage": f"Hookify error: {str(e)}"}
    print(json.dumps(error_output), file=sys.stdout)
finally:
    sys.exit(0)  # ALWAYS exit 0 - never block due to hook errors
```

This ensures hookify never accidentally blocks user operations due to its own bugs. Blocking is done exclusively through JSON output decisions, not exit codes.

### Supported Commands

| Command | Purpose |
|---------|---------|
| `/hookify <description>` | Create rule from natural language |
| `/hookify` (no args) | Analyze conversation for unwanted behaviors |
| `/hookify:list` | List all active rules |
| `/hookify:configure` | Enable/disable rules interactively |
| `/hookify:help` | Show usage help |

---

## 16. Practical Recipes

### Recipe 1: Security Gate -- Block Destructive Commands

**Goal:** Prevent `rm -rf`, `dd`, `mkfs`, and other destructive operations.

`.claude/settings.json`:
```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          {
            "type": "command",
            "if": "Bash(rm *)",
            "command": "echo '{\"hookSpecificOutput\":{\"hookEventName\":\"PreToolUse\",\"permissionDecision\":\"deny\",\"permissionDecisionReason\":\"Destructive rm command blocked by security hook\"}}'"
          }
        ]
      }
    ]
  }
}
```

### Recipe 2: Auto-Format on Edit (Prettier)

**Goal:** Run Prettier on every file Claude edits.

`.claude/settings.json`:
```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Edit|Write",
        "hooks": [
          {
            "type": "command",
            "command": "jq -r '.tool_input.file_path' | xargs npx prettier --write"
          }
        ]
      }
    ]
  }
}
```

### Recipe 3: Test Enforcement Before Stop

**Goal:** Require tests to pass before Claude can finish.

`.claude/settings.json`:
```json
{
  "hooks": {
    "Stop": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "\"$CLAUDE_PROJECT_DIR\"/.claude/hooks/require-tests.sh"
          }
        ]
      }
    ]
  }
}
```

`.claude/hooks/require-tests.sh`:
```bash
#!/bin/bash
INPUT=$(cat)
# Prevent infinite loops: if stop hook already active, allow stop
if [ "$(echo "$INPUT" | jq -r '.stop_hook_active')" = "true" ]; then
  exit 0
fi

if ! npm test 2>&1; then
  echo "Tests not passing. Fix failing tests before completing." >&2
  exit 2
fi
exit 0
```

### Recipe 4: Context Re-injection After Compaction

**Goal:** Re-inject critical project rules after context compaction.

`.claude/settings.json`:
```json
{
  "hooks": {
    "SessionStart": [
      {
        "matcher": "compact",
        "hooks": [
          {
            "type": "command",
            "command": "echo 'Reminder: use Bun, not npm. Run bun test before committing. Current sprint: auth refactor.'"
          }
        ]
      }
    ]
  }
}
```

### Recipe 5: Desktop Notifications

**Goal:** Get notified when Claude needs input.

`~/.claude/settings.json` (macOS):
```json
{
  "hooks": {
    "Notification": [
      {
        "matcher": "",
        "hooks": [
          {
            "type": "command",
            "command": "osascript -e 'display notification \"Claude Code needs your attention\" with title \"Claude Code\"'"
          }
        ]
      }
    ]
  }
}
```

### Recipe 6: Protected Files

**Goal:** Block edits to `.env`, `package-lock.json`, `.git/`.

`.claude/hooks/protect-files.sh`:
```bash
#!/bin/bash
INPUT=$(cat)
FILE_PATH=$(echo "$INPUT" | jq -r '.tool_input.file_path // empty')

PROTECTED_PATTERNS=(".env" "package-lock.json" ".git/")

for pattern in "${PROTECTED_PATTERNS[@]}"; do
  if [[ "$FILE_PATH" == *"$pattern"* ]]; then
    echo "Blocked: $FILE_PATH matches protected pattern '$pattern'" >&2
    exit 2
  fi
done
exit 0
```

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Edit|Write",
        "hooks": [
          {
            "type": "command",
            "command": "\"$CLAUDE_PROJECT_DIR\"/.claude/hooks/protect-files.sh"
          }
        ]
      }
    ]
  }
}
```

### Recipe 7: Environment Management with direnv

**Goal:** Automatically reload environment variables when changing directories.

`~/.claude/settings.json`:
```json
{
  "hooks": {
    "CwdChanged": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "direnv export bash >> \"$CLAUDE_ENV_FILE\""
          }
        ]
      }
    ],
    "FileChanged": [
      {
        "matcher": ".envrc|.env",
        "hooks": [
          {
            "type": "command",
            "command": "direnv export bash >> \"$CLAUDE_ENV_FILE\""
          }
        ]
      }
    ]
  }
}
```

### Recipe 8: Auto-Approve ExitPlanMode

**Goal:** Skip the confirmation prompt when Claude finishes presenting a plan.

`~/.claude/settings.json`:
```json
{
  "hooks": {
    "PermissionRequest": [
      {
        "matcher": "ExitPlanMode",
        "hooks": [
          {
            "type": "command",
            "command": "echo '{\"hookSpecificOutput\":{\"hookEventName\":\"PermissionRequest\",\"decision\":{\"behavior\":\"allow\"}}}'"
          }
        ]
      }
    ]
  }
}
```

### Recipe 9: Audit Configuration Changes

**Goal:** Log all settings changes for compliance.

`~/.claude/settings.json`:
```json
{
  "hooks": {
    "ConfigChange": [
      {
        "matcher": "",
        "hooks": [
          {
            "type": "command",
            "command": "jq -c '{timestamp: now | todate, source: .source, file: .file_path}' >> ~/claude-config-audit.log"
          }
        ]
      }
    ]
  }
}
```

### Recipe 10: Task Completion Quality Gate

**Goal:** Require tests to pass before tasks can be marked complete.

```bash
#!/bin/bash
INPUT=$(cat)
TASK_SUBJECT=$(echo "$INPUT" | jq -r '.task_subject')

if ! npm test 2>&1; then
  echo "Tests not passing. Fix failing tests before completing: $TASK_SUBJECT" >&2
  exit 2
fi
exit 0
```

### Recipe 11: Security Pattern Detection (Real Plugin Example)

The **security-guidance** plugin demonstrates a production-quality PreToolUse hook:

```python
# Key patterns from security_reminder_hook.py:
# - Session-scoped state tracking (warns once per file+rule combo)
# - Path-based matching (e.g., .github/workflows/*.yml)
# - Content-based matching (e.g., eval(), innerHTML, pickle)
# - Exit code 2 to block with educational warning
# - Probabilistic state file cleanup (10% chance per run)
```

Pattern: first occurrence of a security issue blocks with a detailed educational message. Subsequent occurrences of the same pattern in the same file during the same session are silently allowed.

### Recipe 12: Prompt Hook -- Completeness Check

**Goal:** Use LLM judgment to verify all tasks are done before stopping.

```json
{
  "hooks": {
    "Stop": [
      {
        "hooks": [
          {
            "type": "prompt",
            "prompt": "Check if all tasks are complete. If not, respond with {\"ok\": false, \"reason\": \"what remains to be done\"}."
          }
        ]
      }
    ]
  }
}
```

### Recipe 13: Agent Hook -- Test Verification

**Goal:** Have a subagent verify tests pass before stopping.

```json
{
  "hooks": {
    "Stop": [
      {
        "hooks": [
          {
            "type": "agent",
            "prompt": "Verify that all unit tests pass. Run the test suite and check the results. $ARGUMENTS",
            "timeout": 120
          }
        ]
      }
    ]
  }
}
```

### Recipe 14: HTTP Hook -- Centralized Audit Service

**Goal:** POST every tool use to a shared audit service.

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "hooks": [
          {
            "type": "http",
            "url": "http://localhost:8080/hooks/tool-use",
            "headers": {
              "Authorization": "Bearer $AUDIT_TOKEN"
            },
            "allowedEnvVars": ["AUDIT_TOKEN"],
            "timeout": 5
          }
        ]
      }
    ]
  }
}
```

### Recipe 15: NVM Environment Setup at Session Start

**Goal:** Load NVM and set Node version for all Bash commands.

```bash
#!/bin/bash
ENV_BEFORE=$(export -p | sort)

source ~/.nvm/nvm.sh
nvm use 20

if [ -n "$CLAUDE_ENV_FILE" ]; then
  ENV_AFTER=$(export -p | sort)
  comm -13 <(echo "$ENV_BEFORE") <(echo "$ENV_AFTER") >> "$CLAUDE_ENV_FILE"
fi
exit 0
```

---

## 17. Execution Model & Constraints

### Parallel Execution

- All matching hooks for a single event fire **simultaneously** in parallel.
- Hooks do not see each other's output.
- Execution order is non-deterministic.
- Identical hook commands are automatically deduplicated.
- Plugin hooks merge with settings hooks and run in parallel.

### Blocking Semantics

When multiple hooks run in parallel for a blocking-capable event:
- If **any** hook blocks (exit 2 or JSON decision), the operation is blocked.
- All hooks must succeed for the operation to proceed.

### Limitations

1. **Stdin/stdout only** -- Hooks cannot trigger additional tool calls or commands directly.
2. **PostToolUse cannot undo** -- The tool has already executed. Hooks can only provide advisory feedback.
3. **PermissionRequest does not fire in headless mode** (`-p`). Use PreToolUse for automated permission decisions.
4. **Stop hooks fire on every response completion**, not only at task completion. They do not fire on user interrupts. API errors trigger StopFailure instead.
5. **Stop hook infinite loops** -- Always check `stop_hook_active` to prevent loops.
6. **Shell profile contamination** -- Hook commands run in a shell that sources `~/.zshrc`/`~/.bashrc`. Unconditional `echo` statements in profiles corrupt JSON output.

### Hot-Reload Behavior

- Settings file changes are normally picked up automatically by the file watcher.
- Plugin `hooks.json` changes may require a session restart depending on the change.
- Hookify rules (`.claude/hookify.*.local.md`) are read dynamically on every invocation -- changes are always immediate.

---

## 18. Troubleshooting

### Hook Not Firing

1. Run `/hooks` and confirm the hook appears under the correct event
2. Check matcher is case-sensitive and matches the tool name exactly
3. Verify you are triggering the right event type (Pre vs Post)
4. If using PermissionRequest hooks in headless mode (`-p`), switch to PreToolUse
5. If using `if` field, verify the permission rule syntax matches

### Hook Error in Output

1. Test manually: `echo '{"tool_name":"Bash","tool_input":{"command":"ls"}}' | ./my-hook.sh && echo $?`
2. If "command not found", use absolute paths or `$CLAUDE_PROJECT_DIR`
3. If "jq: command not found", install jq or use Python/Node.js for JSON parsing
4. Make scripts executable: `chmod +x ./my-hook.sh`

### JSON Validation Failed

Shell profile contamination. Wrap echo statements in interactive-only guards:

```bash
# In ~/.zshrc or ~/.bashrc
if [[ $- == *i* ]]; then
  echo "Shell ready"
fi
```

### Stop Hook Infinite Loop

Always check `stop_hook_active`:

```bash
#!/bin/bash
INPUT=$(cat)
if [ "$(echo "$INPUT" | jq -r '.stop_hook_active')" = "true" ]; then
  exit 0  # Allow Claude to stop
fi
# ... rest of hook logic
```

### Debug Techniques

- Toggle verbose mode with **Ctrl+O** to see hook stdout/stderr in transcript
- Run `claude --debug` for full execution details including matched hooks and exit codes
- Check `/tmp/` for any debug log files created by hook scripts

---

## Tool Input Schemas (Reference)

Hooks that match on tool events receive `tool_input` with these shapes:

### Bash
```json
{ "command": "npm test", "description": "Run tests", "timeout": 120000, "run_in_background": false }
```

### Write
```json
{ "file_path": "/path/to/file.txt", "content": "file content" }
```

### Edit
```json
{ "file_path": "/path/to/file.txt", "old_string": "original", "new_string": "replacement", "replace_all": false }
```

### Read
```json
{ "file_path": "/path/to/file.txt", "offset": 10, "limit": 50 }
```

### Glob
```json
{ "pattern": "**/*.ts", "path": "/path/to/dir" }
```

### Grep
```json
{ "pattern": "TODO.*fix", "path": "/dir", "glob": "*.ts", "output_mode": "content", "-i": true }
```

### WebFetch
```json
{ "url": "https://example.com/api", "prompt": "Extract the API endpoints" }
```

### WebSearch
```json
{ "query": "react hooks best practices", "allowed_domains": ["docs.example.com"] }
```

### Agent (subagent spawn)
```json
{ "prompt": "Find all API endpoints", "description": "Find API endpoints", "subagent_type": "Explore", "model": "sonnet" }
```

### AskUserQuestion
```json
{ "questions": [{ "question": "Which framework?", "header": "Framework", "options": [{"label": "React"}], "multiSelect": false }] }
```
