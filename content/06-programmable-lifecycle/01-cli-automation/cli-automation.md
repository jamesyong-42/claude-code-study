# CLI Automation & SDK Mode

> Comprehensive reference for programmatically controlling Claude Code via the CLI (`-p` mode),
> the Agent SDK (TypeScript/Python), and composable Unix patterns.
>
> Based on `@anthropic-ai/claude-code` v2.1.83 (built 2026-03-24) and the `claude-agent-sdk` packages.

---

## Table of Contents

1. [Overview](#1-overview)
2. [Print Mode (`-p`)](#2-print-mode--p)
3. [Bare Mode (`--bare`)](#3-bare-mode---bare)
4. [Output Formats](#4-output-formats)
5. [Structured Output with `--json-schema`](#5-structured-output-with---json-schema)
6. [Stream-JSON Event Types](#6-stream-json-event-types)
7. [Streaming Input (`--input-format stream-json`)](#7-streaming-input---input-format-stream-json)
8. [Piping & Composability](#8-piping--composability)
9. [Session Management in SDK Mode](#9-session-management-in-sdk-mode)
10. [System Prompt Customization](#10-system-prompt-customization)
11. [Tool Restriction & Permission Control](#11-tool-restriction--permission-control)
12. [Budget & Limit Controls](#12-budget--limit-controls)
13. [The Agent SDK (TypeScript & Python)](#13-the-agent-sdk-typescript--python)
14. [Practical Automation Recipes](#14-practical-automation-recipes)
15. [Complete Flag Reference Table](#15-complete-flag-reference-table)
16. [Environment Variables](#16-environment-variables)

---

## 1. Overview

Claude Code provides three tiers of programmatic access, each building on the one below:

| Tier | Interface | Best For |
|:-----|:----------|:---------|
| **CLI SDK mode** | `claude -p "prompt"` | Shell scripts, CI one-liners, Unix pipes |
| **Agent SDK (TS/Python)** | `query({ prompt, options })` | Production applications, custom UIs, multi-turn agents |
| **Full interactive** | `claude` (no `-p`) | Human-in-the-loop development sessions |

All three share the same underlying engine: the same tools, the same agent loop, the same context
management. The difference is the I/O surface. SDK mode replaces the React/Ink TUI with direct
stdout/stdin streaming, while the Agent SDK packages wrap the CLI process and expose native objects.

### Architecture in SDK Mode

When `-p` is passed, the CLI takes a fundamentally different code path:

```
CLI entry (mhz)
  |
  +-- Skip subcommand registration (mcp, auth, plugin, etc.)
  +-- Skip React/Ink rendering entirely
  +-- Import runHeadless module
  +-- Call runHeadless() with all configuration
  \-- Stream results directly to stdout
```

This optimization means SDK mode starts faster than interactive mode. Adding `--bare` makes it
faster still by skipping hook/plugin/CLAUDE.md discovery.

---

## 2. Print Mode (`-p`)

The `-p` (or `--print`) flag is the gateway to all non-interactive usage. It runs Claude Code as a
single-shot or multi-turn pipeline that reads from stdin/arguments and writes to stdout.

### Basic Usage

```bash
# Simple question
claude -p "What does the auth module do?"

# With piped input
cat auth.py | claude -p "Explain this code"

# Prompt argument + piped context (concatenated)
cat error.log | claude -p "Why is this failing?"
```

### How It Works Internally

1. The CLI detects `-p` and sets `isNonInteractive = true`
2. Subcommand registration is **skipped** (saves ~50ms startup)
3. React/Ink rendering is **never imported**
4. The `runHeadless` module is dynamically imported
5. stdin is read (with a 3-second timeout warning if a TTY is not detected)
6. The headless runner (`Fc4` class) drives the API conversation loop
7. Output is written to stdout according to `--output-format`
8. Process exits with code 0 on success, 1 on error

### Exit Codes

| Code | Meaning |
|:-----|:--------|
| `0` | Success (or non-error result subtypes like `error_max_turns`) |
| `1` | Error during execution, invalid arguments, or `is_error: true` in result |

### SIGINT Behavior

In print mode, `SIGINT` handling is special. The process does not immediately exit on Ctrl+C in
the same way interactive mode does. Instead, it signals the abort controller, which cleanly
terminates the current API call and flushes output.

---

## 3. Bare Mode (`--bare`)

`--bare` is a startup optimization that strips Claude Code down to its essential tools. It is
the **recommended mode** for all scripted and SDK calls, and will become the default for `-p` in
a future release.

### What Bare Mode Skips

| Feature | Normal `-p` | `--bare -p` |
|:--------|:------------|:------------|
| Hooks (PreToolUse, PostToolUse, etc.) | Loaded | **Skipped** |
| LSP/IDE integration | Loaded | **Skipped** |
| Plugins | Loaded | **Skipped** |
| MCP servers (from `.mcp.json`, `~/.claude.json`) | Loaded | **Skipped** |
| Auto memory (CLAUDE.md discovery) | Loaded | **Skipped** |
| CLAUDE.md files | Loaded | **Skipped** |
| OAuth/keychain reads | Attempted | **Skipped** |
| Skills and slash commands | Loaded | **Skipped** |

### What Bare Mode Keeps

- **Bash**, **Read**, and **Edit** tools are always available
- Any context passed explicitly via flags takes effect
- `ANTHROPIC_API_KEY` or `apiKeyHelper` in `--settings` for authentication

### Internally

When `--bare` is detected (even before the main module import), the environment variable
`CLAUDE_CODE_SIMPLE=1` is set. This propagates through the initialization chain:

```js
// In mhz() bootstrap, before dynamic import:
if (args.includes("--bare")) {
  process.env.CLAUDE_CODE_SIMPLE = "1";
}
```

### Explicit Context Loading in Bare Mode

Since auto-discovery is disabled, you pass everything explicitly:

| To load | Flag |
|:--------|:-----|
| System prompt additions | `--append-system-prompt`, `--append-system-prompt-file` |
| Settings | `--settings <file-or-json>` |
| MCP servers | `--mcp-config <file-or-json>` |
| Custom agents | `--agents <json>` |
| A plugin directory | `--plugin-dir <path>` |

```bash
# Bare mode with explicit MCP and system prompt
claude --bare -p "Analyze the database" \
  --mcp-config ./mcp-servers.json \
  --append-system-prompt "Focus on query performance" \
  --allowedTools "Read,Grep,mcp__postgres__query"
```

---

## 4. Output Formats

The `--output-format` flag controls how results are serialized to stdout. Three formats are
available:

### 4.1 `text` (Default)

Plain text output. Only the final result text is emitted, with a trailing newline.

```bash
claude -p "Summarize this project"
# Output: plain text summary to stdout
```

Error subtypes produce short error messages:

| Subtype | Text Output |
|:--------|:------------|
| `success` | The result text |
| `error_during_execution` | `"Execution error"` |
| `error_max_turns` | `"Error: Reached max turns (N)"` |
| `error_max_budget_usd` | `"Error: Exceeded USD budget (N)"` |
| `error_max_structured_output_retries` | `"Error: Failed to provide valid structured output after maximum retries"` |

### 4.2 `json`

Structured JSON output. Emits a single JSON object after the run completes.

```bash
claude -p "Summarize this project" --output-format json
```

**Result message schema:**

```jsonc
{
  "type": "result",
  "subtype": "success",           // or "error_max_turns", "error_max_budget_usd", etc.
  "is_error": false,
  "duration_ms": 12345,
  "duration_api_ms": 11000,
  "num_turns": 3,
  "result": "The project is...",   // Final text output
  "stop_reason": "end_turn",       // API stop reason
  "session_id": "abc-123-...",
  "total_cost_usd": 0.0234,
  "usage": {
    "input_tokens": 5000,
    "output_tokens": 1200,
    "cache_creation_input_tokens": 0,
    "cache_read_input_tokens": 3000
  },
  "modelUsage": { /* per-model breakdown */ },
  "permission_denials": [],
  "structured_output": null,       // populated when --json-schema is used
  "fast_mode_state": null,
  "uuid": "uuid-..."
}
```

**With `--verbose`:** emits a JSON array containing ALL messages from the session (system, user,
assistant, tool use, etc.), not just the final result.

```bash
# Verbose JSON: array of all messages
claude -p "Fix the bug" --output-format json --verbose
```

### 4.3 `stream-json`

Newline-delimited JSON (NDJSON) for real-time streaming. Each line is a complete JSON object
representing one event.

**Requires `--verbose`** (enforced at startup; will error without it).

```bash
claude -p "Explain recursion" \
  --output-format stream-json \
  --verbose \
  --include-partial-messages
```

Each line is one of the event types documented in [Section 6](#6-stream-json-event-types).

**Processing with jq:**

```bash
# Extract just the streaming text deltas
claude -p "Write a poem" \
  --output-format stream-json \
  --verbose \
  --include-partial-messages | \
  jq -rj 'select(.type == "stream_event" and .event.delta.type? == "text_delta") | .event.delta.text'
```

### Comparison Matrix

| Feature | `text` | `json` | `stream-json` |
|:--------|:-------|:-------|:--------------|
| Output timing | After completion | After completion | Real-time |
| Metadata included | No | Yes | Yes |
| Session ID accessible | No | Yes | Yes |
| Cost/usage info | No | Yes | Yes |
| Requires `--verbose` | No | Optional | **Yes** |
| Partial messages | N/A | N/A | With `--include-partial-messages` |
| Unix pipe friendly | Yes | Yes (single JSON blob) | Yes (NDJSON) |

---

## 5. Structured Output with `--json-schema`

`--json-schema` lets you define the exact shape of data you want back. Claude completes its normal
agentic workflow (reading files, running commands, etc.) and then produces validated JSON matching
your schema.

### Basic Usage

```bash
claude -p "Extract the main function names from auth.py" \
  --output-format json \
  --json-schema '{"type":"object","properties":{"functions":{"type":"array","items":{"type":"string"}}},"required":["functions"]}'
```

The structured output appears in the `structured_output` field of the result JSON:

```jsonc
{
  "type": "result",
  "subtype": "success",
  "result": "I found the following functions...",
  "structured_output": {
    "functions": ["authenticate", "validate_token", "refresh_session"]
  },
  "session_id": "...",
  // ... other metadata
}
```

### How Validation Works

1. The JSON schema is passed to the headless runner via `--json-schema`
2. After the agent completes its work, a structured output tool (`IP`) is injected
3. Claude generates JSON matching the schema
4. The SDK validates the output against the schema
5. If validation fails, Claude retries (up to `MAX_STRUCTURED_OUTPUT_RETRIES`, default 5)
6. If all retries fail, the result subtype is `error_max_structured_output_retries`

### Error Handling

```bash
result=$(claude -p "Extract data" \
  --output-format json \
  --json-schema '{"type":"object","properties":{"items":{"type":"array"}},"required":["items"]}')

subtype=$(echo "$result" | jq -r '.subtype')
if [ "$subtype" = "success" ]; then
  echo "$result" | jq '.structured_output'
elif [ "$subtype" = "error_max_structured_output_retries" ]; then
  echo "Failed to produce valid structured output" >&2
fi
```

### Supported JSON Schema Features

- All basic types: `object`, `array`, `string`, `number`, `boolean`, `null`
- `enum` and `const`
- `required` fields
- Nested objects and arrays
- `$ref` definitions

### Known Limitations

- Structured output appears only in the final result message, not in streaming deltas
- Extended thinking mode is incompatible with streaming when structured outputs are used
- Deeply nested schemas with many required fields are harder to satisfy

---

## 6. Stream-JSON Event Types

When using `--output-format stream-json --verbose`, each line of output is a JSON object. Here is
the complete catalog of event types emitted by the headless runner.

### 6.1 System Init Message

Emitted at the start of a session. Contains tool/model/agent information.

```jsonc
{
  "type": "system",
  "subtype": "init",
  "session_id": "abc-123-...",
  "tools": ["Bash", "Read", "Edit", "Glob", "Grep"],
  "mcp_clients": { /* connected MCP servers */ },
  "model": "claude-sonnet-4-6",
  "permission_mode": "default",
  "commands": [],
  "agents": [],
  "skills": [],
  "plugins": [],
  "fast_mode": null
}
```

### 6.2 Assistant Message

A complete assistant response (after the full turn is generated).

```jsonc
{
  "type": "assistant",
  "message": {
    "role": "assistant",
    "content": [
      { "type": "text", "text": "I'll analyze the code..." },
      { "type": "tool_use", "id": "toolu_...", "name": "Read", "input": { "file_path": "/path" } }
    ],
    "stop_reason": "tool_use",
    "usage": { "input_tokens": 500, "output_tokens": 200 }
  },
  "session_id": "abc-123-...",
  "parent_tool_use_id": null,
  "uuid": "uuid-..."
}
```

### 6.3 User Message (Tool Results)

The tool execution results sent back to the model.

```jsonc
{
  "type": "user",
  "message": {
    "role": "user",
    "content": [
      { "type": "tool_result", "tool_use_id": "toolu_...", "content": "file contents..." }
    ]
  },
  "session_id": "abc-123-...",
  "parent_tool_use_id": null,
  "uuid": "uuid-...",
  "timestamp": "2026-03-24T22:15:20Z"
}
```

### 6.4 Stream Event (Partial Messages)

Only emitted when `--include-partial-messages` is set. Wraps raw Claude API streaming events.

```jsonc
{
  "type": "stream_event",
  "event": {
    "type": "content_block_delta",
    "index": 0,
    "delta": { "type": "text_delta", "text": "Hello" }
  },
  "session_id": "abc-123-...",
  "parent_tool_use_id": null,
  "uuid": "uuid-..."
}
```

**Raw API event types within `event`:**

| Event Type | Description |
|:-----------|:------------|
| `message_start` | Start of a new API message (contains usage info) |
| `content_block_start` | Start of a content block (text or tool_use) |
| `content_block_delta` | Incremental update: `text_delta` or `input_json_delta` |
| `content_block_stop` | End of a content block |
| `message_delta` | Message-level updates (stop_reason, usage) |
| `message_stop` | End of the message |

### 6.5 API Retry Event

Emitted when an API request fails with a retryable error, before the retry attempt.

```jsonc
{
  "type": "system",
  "subtype": "api_retry",
  "attempt": 1,
  "max_retries": 5,
  "retry_delay_ms": 2000,
  "error_status": 529,
  "error": "rate_limit",
  "uuid": "uuid-...",
  "session_id": "abc-123-..."
}
```

| Field | Type | Description |
|:------|:-----|:------------|
| `attempt` | integer | Current attempt number (starting at 1) |
| `max_retries` | integer | Total retries permitted |
| `retry_delay_ms` | integer | Milliseconds until next attempt |
| `error_status` | integer or null | HTTP status code (null for connection errors) |
| `error` | string | Error category (see table below) |

**Error categories:**

| Value | Meaning |
|:------|:--------|
| `authentication_failed` | Invalid API key or auth failure |
| `billing_error` | Billing/quota issue |
| `rate_limit` | Rate limited |
| `invalid_request` | Malformed request |
| `server_error` | 5xx server error |
| `max_output_tokens` | Output token limit hit |
| `unknown` | Unclassified error |

### 6.6 Hook Events

When `--output-format stream-json --verbose` is active, hook lifecycle events are emitted.

```jsonc
// Hook started
{
  "type": "system",
  "subtype": "hook_started",
  "hook_id": "...",
  "hook_name": "my-validator",
  "hook_event": "PreToolUse",
  "uuid": "...",
  "session_id": "..."
}

// Hook progress
{
  "type": "system",
  "subtype": "hook_progress",
  "hook_id": "...",
  "hook_name": "my-validator",
  "hook_event": "PreToolUse",
  "stdout": "validating...",
  "stderr": "",
  "output": "validating...",
  "uuid": "...",
  "session_id": "..."
}

// Hook response
{
  "type": "system",
  "subtype": "hook_response",
  "hook_id": "...",
  "hook_name": "my-validator",
  "hook_event": "PreToolUse",
  "output": "approved",
  "stdout": "approved",
  "stderr": "",
  "exit_code": 0,
  "outcome": "approved",
  "uuid": "...",
  "session_id": "..."
}
```

### 6.7 Compact Boundary

Emitted when the conversation history is compacted (summarized to fit context).

```jsonc
{
  "type": "system",
  "subtype": "compact_boundary",
  "session_id": "abc-123-...",
  "uuid": "uuid-...",
  "compact_metadata": { /* compaction details */ }
}
```

### 6.8 Status Event

Emitted when the SDK status or permission mode changes.

```jsonc
{
  "type": "system",
  "subtype": "status",
  "status": "running",       // or null
  "permissionMode": "acceptEdits",
  "uuid": "...",
  "session_id": "..."
}
```

### 6.9 Tool Use Summary

A condensed summary of tool operations.

```jsonc
{
  "type": "tool_use_summary",
  "summary": "Read 3 files, edited 1 file",
  "preceding_tool_use_ids": ["toolu_1", "toolu_2", "toolu_3"],
  "session_id": "...",
  "uuid": "..."
}
```

### 6.10 Result Message

The final message in any session. Always the last event emitted.

```jsonc
{
  "type": "result",
  "subtype": "success",
  "is_error": false,
  "duration_ms": 15234,
  "duration_api_ms": 14100,
  "num_turns": 5,
  "result": "I've fixed the bug by...",
  "stop_reason": "end_turn",
  "session_id": "abc-123-...",
  "total_cost_usd": 0.0456,
  "usage": {
    "input_tokens": 12000,
    "output_tokens": 3500,
    "cache_creation_input_tokens": 0,
    "cache_read_input_tokens": 8000
  },
  "modelUsage": {},
  "permission_denials": [],
  "structured_output": null,
  "fast_mode_state": null,
  "uuid": "uuid-..."
}
```

**Result subtypes:**

| Subtype | Meaning | `is_error` |
|:--------|:--------|:-----------|
| `success` | Normal completion | `false` (usually) |
| `error_max_turns` | Hit `--max-turns` limit | `false` |
| `error_max_budget_usd` | Hit `--max-budget-usd` limit | `false` |
| `error_max_structured_output_retries` | Failed to validate structured output | `true` |
| `error_during_execution` | Unexpected error during execution | varies |

### 6.11 Other Event Types

| Type | Description |
|:-----|:------------|
| `rate_limit_event` | Rate limit info from the API |
| `auth_status` | Authentication status changes (with `--enable-auth-status`) |
| `prompt_suggestion` | AI-generated follow-up prompt suggestion |
| `elicitation_complete` | MCP elicitation completed |
| `task_notification` | Background task status update |

---

## 7. Streaming Input (`--input-format stream-json`)

The `--input-format` flag controls how the CLI reads input. Two modes are available:

| Mode | Behavior |
|:-----|:---------|
| `text` (default) | Read stdin as plain text, concatenate with prompt argument |
| `stream-json` | Read stdin as a stream of JSON messages |

### stream-json Input Mode

When `--input-format stream-json` is used, stdin is treated as a readable stream of
newline-delimited JSON objects. This enables **multi-turn conversations** and **dynamic control**
from an external process.

```bash
claude -p --input-format stream-json --output-format json
```

The input stream accepts message objects that can:
- Send follow-up prompts to the running session
- Respond to permission prompts (`--permission-prompt-tool`)
- Send control signals (abort, permission mode changes)

This is the transport mechanism used by the Agent SDK packages (TypeScript and Python) to
communicate with the CLI subprocess.

### SDK URL Mode (`--sdk-url`)

For the TypeScript and Python SDKs, the CLI supports `--sdk-url <url>` which connects to a
WebSocket or SSE endpoint for bidirectional communication instead of using stdin/stdout.
This is an internal implementation detail of the Agent SDK.

---

## 8. Piping & Composability

Claude Code follows Unix philosophy: it reads from stdin, writes to stdout, and uses stderr for
diagnostics. This makes it composable with standard Unix tools.

### stdin Handling

When stdin is not a TTY (i.e., data is being piped in), the CLI reads it automatically:

```bash
# Pipe file contents
cat auth.py | claude -p "Review this code"

# Pipe command output
git diff HEAD~3 | claude -p "Summarize these changes"

# Pipe from process substitution
claude -p "Compare these configs" < <(diff config.dev.json config.prod.json)
```

If both a prompt argument and stdin data are provided, they are concatenated:

```bash
# stdin + argument: "Contents of auth.py\n\nReview this code for security issues"
cat auth.py | claude -p "Review this code for security issues"
```

### stdout/stderr Separation

| Stream | Content |
|:-------|:--------|
| stdout | Response output (text, JSON, or stream-JSON) |
| stderr | Errors, warnings, sandbox messages, debug output |

```bash
# Capture output, let errors show
result=$(claude -p "Fix the bug" --output-format json 2>/dev/null)

# Log errors to file
claude -p "Deploy the app" 2>errors.log
```

### Pipeline Patterns

```bash
# Chain with jq for JSON processing
claude -p "List all APIs" --output-format json | jq -r '.result'

# Feed output into another command
claude -p "Generate a SQL migration" --allowedTools "Read" | psql mydb

# Multi-stage pipeline
find . -name "*.py" -exec cat {} \; | \
  claude --bare -p "Find security vulnerabilities" \
    --output-format json | \
  jq -r '.result' | \
  claude --bare -p "Prioritize these vulnerabilities by severity" \
    --output-format json | \
  jq '.result'
```

### Parallel Execution

```bash
# Run reviews in parallel with GNU parallel
find . -name "*.py" | parallel -j4 \
  'claude --bare -p "Review {}" --allowedTools "Read" --output-format json'

# Process multiple files concurrently
for file in src/*.ts; do
  claude --bare -p "Add JSDoc comments to $file" \
    --allowedTools "Read,Edit" \
    --output-format json &
done
wait
```

### Here Documents

```bash
claude -p "$(cat <<'EOF'
Review the following architectural decision:

We're considering migrating from REST to GraphQL for our public API.
Current stack: Node.js, PostgreSQL, Redis.

Please analyze trade-offs and give a recommendation.
EOF
)" --output-format json
```

---

## 9. Session Management in SDK Mode

Sessions persist conversation history so you can return to a prior run. In SDK mode, sessions
work identically to interactive mode -- they are stored as `.jsonl` files on disk under
`~/.claude/projects/<encoded-cwd>/`.

### 9.1 Continue Most Recent (`--continue` / `-c`)

Loads the most recent conversation for the current working directory.

```bash
# First request
claude -p "Review this codebase for performance issues"

# Continue the same conversation
claude -p "Now focus on the database queries" --continue

# Keep building on context
claude -p "Generate a summary of all issues found" --continue
```

### 9.2 Resume Specific Session (`--resume` / `-r`)

Resume a specific session by session ID.

```bash
# Capture session ID from JSON output
session_id=$(claude -p "Start a review" --output-format json | jq -r '.session_id')

# Resume that specific session
claude -p "Continue the review" --resume "$session_id"
```

You can also resume by session name:

```bash
# Name a session
claude -p "Analyze auth module" --name "auth-review" --output-format json

# Resume by name
claude -p "Continue analysis" --resume "auth-review"
```

Or resume from a `.jsonl` file path directly:

```bash
claude -p "Continue" --resume "/path/to/session.jsonl"
```

### 9.3 Fork Session (`--fork-session`)

Creates a new session ID while keeping the conversation history of the resumed session. The
original session remains unchanged.

```bash
# Original analysis
session_id=$(claude -p "Analyze the auth module" --output-format json | jq -r '.session_id')

# Fork to explore different approach (original untouched)
claude -p "Try implementing with OAuth2 instead" --resume "$session_id" --fork-session

# Original session is still at its original state
claude -p "Continue with the JWT approach" --resume "$session_id"
```

### 9.4 Explicit Session ID (`--session-id`)

Use a specific UUID as the session ID. Useful for deterministic session management in automation.

```bash
claude -p "Start task" --session-id "550e8400-e29b-41d4-a716-446655440000"
```

### 9.5 Ephemeral Sessions (`--no-session-persistence`)

Disables session persistence entirely. The session is not saved to disk and cannot be resumed.

```bash
# Ephemeral one-shot query -- no trace left on disk
claude -p "What is 2+2?" --no-session-persistence
```

This is useful for:
- CI/CD pipelines where sessions should not accumulate
- Stateless Lambda/container invocations
- Privacy-sensitive operations

### 9.6 Session Storage Details

Sessions are stored as JSONL files at:
```
~/.claude/projects/<encoded-cwd>/<session-id>.jsonl
```

Where `<encoded-cwd>` is the absolute working directory with every non-alphanumeric character
replaced by `-` (e.g., `/Users/me/proj` becomes `-Users-me-proj`).

To resume across hosts (CI workers, containers), you must:
1. Copy the `.jsonl` file to the same path on the new host
2. Ensure the `cwd` matches

Alternatively, capture results as application state and pass them into a fresh session's prompt.

---

## 10. System Prompt Customization

Four flags control the system prompt. All work in both interactive and SDK modes.

### 10.1 Replace the Entire System Prompt

```bash
# Inline replacement
claude -p "Review code" --system-prompt "You are a security auditor. Only report vulnerabilities."

# From file
claude -p "Review code" --system-prompt-file ./prompts/security-review.txt
```

`--system-prompt` and `--system-prompt-file` are **mutually exclusive**.

When the system prompt is fully replaced, Claude Code's built-in capabilities (tool descriptions,
context management instructions, etc.) are removed. Use this only when you need complete control.

### 10.2 Append to the Default System Prompt

```bash
# Inline append
claude -p "Fix the tests" --append-system-prompt "Always use TypeScript. Never modify test fixtures."

# From file
claude -p "Review PR" --append-system-prompt-file ./style-rules.txt
```

Append flags can be combined with replacement flags. For most use cases, **use append** -- it
preserves Claude Code's built-in capabilities while adding your requirements.

### 10.3 Combining Flags

```bash
# Replace base + append additional rules
claude -p "Analyze" \
  --system-prompt "You are a database expert." \
  --append-system-prompt-file ./additional-rules.txt
```

### 10.4 Piped Context as Pseudo-System-Prompt

```bash
# Use stdin to provide context that acts like additional system prompt
cat CONTRIBUTING.md | claude -p "Review my PR against these guidelines" \
  --append-system-prompt "Strictly enforce the contributing guidelines provided in the user message."
```

---

## 11. Tool Restriction & Permission Control

Three complementary mechanisms control what tools Claude can use and how.

### 11.1 `--allowedTools`: Auto-Approve Specific Tools

Pre-approves tools so they execute without permission prompts. Does **not** restrict which tools
are available -- unlisted tools still exist but require approval.

```bash
# Allow reading and searching without prompts
claude -p "Find all TODO comments" --allowedTools "Read,Glob,Grep"

# Allow specific git operations
claude -p "Create a commit" \
  --allowedTools "Bash(git diff *),Bash(git log *),Bash(git status *),Bash(git commit *)"
```

### 11.2 `--disallowedTools`: Block Specific Tools

Removes tools entirely from Claude's context. They cannot be used even if explicitly requested.
Deny rules are checked **first** and hold in every permission mode, including `bypassPermissions`.

```bash
# Block web access and bash
claude -p "Review code" --disallowedTools "WebFetch,WebSearch,Bash"
```

### 11.3 `--tools`: Restrict Available Built-in Tools

Controls which built-in tools are available at all. Unlike `--allowedTools` (which auto-approves),
`--tools` determines the tool surface.

```bash
# Only provide read-only tools
claude -p "Analyze the codebase" --tools "Read,Glob,Grep"

# Disable all built-in tools (e.g., only use MCP tools)
claude -p "Query the database" --tools ""

# Default: all built-in tools
claude -p "Fix the bug" --tools "default"
```

### 11.4 Permission Rule Syntax

`--allowedTools` and `--disallowedTools` use the same pattern syntax as `settings.json` permission
rules:

| Pattern | Matches |
|:--------|:--------|
| `Bash` | All Bash commands |
| `Bash(npm run *)` | Commands starting with `npm run ` (note the space before `*`) |
| `Bash(git diff *)` | Commands starting with `git diff ` |
| `Read` | All file reads |
| `Read(./.env)` | Reading the `.env` file specifically |
| `Read(./secrets/**)` | Reading anything under `secrets/` |
| `Edit` | All file edits |
| `Edit(./src/**)` | Editing files under `src/` |
| `WebFetch` | All web fetches |
| `WebFetch(domain:example.com)` | Fetches to example.com only |
| `mcp__server__tool` | A specific MCP tool |

**Important:** The space before `*` in `Bash(git diff *)` is significant. Without it,
`Bash(git diff*)` would also match `git diff-index`.

### 11.5 Permission Modes

The `--permission-mode` flag sets the global permission strategy:

| Mode | Description |
|:-----|:------------|
| `default` | Standard: tools require approval unless in allowedTools |
| `acceptEdits` | Auto-approve file edits (`Edit`, `Write`, `mkdir`, `rm`, `mv`, `cp`) |
| `plan` | No tool execution; Claude plans without making changes |
| `bypassPermissions` | All tools auto-approved (use with extreme caution) |
| `dontAsk` | Deny anything not pre-approved (TypeScript SDK only) |
| `auto` | AI-classified permission decisions (requires Team plan + specific models) |

```bash
# Read-only analysis
claude -p "Review the codebase" --permission-mode plan --allowedTools "Read,Glob,Grep"

# Full automation (dangerous!)
claude -p "Fix all linting errors" --dangerously-skip-permissions
```

### 11.6 `--permission-prompt-tool`

For SDK integrations that need custom approval flows, this flag specifies an MCP tool that handles
permission prompts instead of the default interactive prompt.

```bash
claude -p "Deploy the app" \
  --permission-prompt-tool mcp_auth_service_approve \
  --mcp-config ./auth-mcp.json
```

### 11.7 Permission Evaluation Order

When Claude requests a tool, permissions are evaluated in this order:

1. **Hooks** (PreToolUse) -- can allow, deny, or pass through
2. **Deny rules** (`--disallowedTools`, settings.json `deny`) -- blocks if matched
3. **Permission mode** -- `bypassPermissions` approves, `acceptEdits` approves file ops, etc.
4. **Allow rules** (`--allowedTools`, settings.json `allow`) -- approves if matched
5. **canUseTool callback** / **permission-prompt-tool** -- fallback decision

---

## 12. Budget & Limit Controls

### 12.1 `--max-turns`

Limits the number of agentic turns (API round-trips). When the limit is reached, the session ends
with `error_max_turns` subtype.

```bash
# Quick analysis: stop after 3 turns
claude -p "Explain this function" --max-turns 3 --output-format json
```

There is no default limit -- without this flag, Claude will take as many turns as needed.

### 12.2 `--max-budget-usd`

Sets a maximum dollar amount for API calls. When exceeded, the session ends with
`error_max_budget_usd` subtype.

```bash
# Cap spending at $5
claude -p "Refactor the entire codebase" --max-budget-usd 5.00
```

The budget is checked after each tool use cycle. The actual spend may slightly exceed the limit
if the final API call pushes it over.

### 12.3 `--fallback-model`

Specifies a fallback model to use when the primary model is overloaded. Print mode only.

```bash
# Use Sonnet as fallback when Opus is overloaded
claude -p "Complex analysis" --model opus --fallback-model sonnet
```

Model aliases (`sonnet`, `opus`) are expanded to full model names at runtime.

### 12.4 `--effort`

Sets the effort level for the session. Affects how thoroughly Claude approaches the task.

```bash
# Quick answer
claude -p "What does this function do?" --effort low

# Deep analysis
claude -p "Find all edge case bugs" --effort max  # Opus only
```

| Level | Behavior |
|:------|:---------|
| `low` | Quick, surface-level responses |
| `medium` | Standard depth |
| `high` | Thorough analysis |
| `max` | Maximum depth (Opus 4.6 only) |

### 12.5 `--thinking`

Controls extended thinking (chain-of-thought) behavior.

```bash
claude -p "Solve this complex problem" --thinking enabled
```

| Mode | Behavior |
|:-----|:---------|
| `enabled` | Always use extended thinking |
| `adaptive` | Let the model decide (default when thinking is on) |
| `disabled` | No extended thinking |

---

## 13. The Agent SDK (TypeScript & Python)

The Agent SDK packages wrap the Claude Code CLI and expose native programming interfaces.

### 13.1 Installation

```bash
# TypeScript
npm install @anthropic-ai/claude-agent-sdk

# Python
pip install claude-agent-sdk
```

Authentication:
```bash
export ANTHROPIC_API_KEY=your-api-key

# Or for cloud providers:
export CLAUDE_CODE_USE_BEDROCK=1    # Amazon Bedrock
export CLAUDE_CODE_USE_VERTEX=1     # Google Vertex AI
export CLAUDE_CODE_USE_FOUNDRY=1    # Microsoft Azure
```

### 13.2 Basic Usage

**TypeScript:**

```typescript
import { query } from "@anthropic-ai/claude-agent-sdk";

for await (const message of query({
  prompt: "Find and fix the bug in auth.py",
  options: { allowedTools: ["Read", "Edit", "Bash"] }
})) {
  if (message.type === "result" && message.subtype === "success") {
    console.log(message.result);
  }
}
```

**Python:**

```python
import asyncio
from claude_agent_sdk import query, ClaudeAgentOptions

async def main():
    async for message in query(
        prompt="Find and fix the bug in auth.py",
        options=ClaudeAgentOptions(allowed_tools=["Read", "Edit", "Bash"]),
    ):
        if hasattr(message, "result"):
            print(message.result)

asyncio.run(main())
```

### 13.3 Streaming with Partial Messages

**TypeScript:**

```typescript
import { query } from "@anthropic-ai/claude-agent-sdk";

for await (const message of query({
  prompt: "Explain how databases work",
  options: { includePartialMessages: true }
})) {
  if (message.type === "stream_event") {
    const event = message.event;
    if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
      process.stdout.write(event.delta.text);
    }
  }
}
```

**Python:**

```python
from claude_agent_sdk import query, ClaudeAgentOptions
from claude_agent_sdk.types import StreamEvent

async def stream_text():
    options = ClaudeAgentOptions(include_partial_messages=True)
    async for message in query(prompt="Explain how databases work", options=options):
        if isinstance(message, StreamEvent):
            event = message.event
            if event.get("type") == "content_block_delta":
                delta = event.get("delta", {})
                if delta.get("type") == "text_delta":
                    print(delta.get("text", ""), end="", flush=True)
```

### 13.4 Structured Outputs

**TypeScript (with Zod):**

```typescript
import { z } from "zod";
import { query } from "@anthropic-ai/claude-agent-sdk";

const schema = z.object({
  bugs: z.array(z.object({
    file: z.string(),
    line: z.number(),
    severity: z.enum(["low", "medium", "high", "critical"]),
    description: z.string()
  })),
  total: z.number()
});

for await (const message of query({
  prompt: "Find all bugs in the auth module",
  options: {
    outputFormat: { type: "json_schema", schema: z.toJSONSchema(schema) }
  }
})) {
  if (message.type === "result" && message.structured_output) {
    const parsed = schema.safeParse(message.structured_output);
    if (parsed.success) {
      console.log(`Found ${parsed.data.total} bugs`);
    }
  }
}
```

**Python (with Pydantic):**

```python
from pydantic import BaseModel
from claude_agent_sdk import query, ClaudeAgentOptions, ResultMessage

class Bug(BaseModel):
    file: str
    line: int
    severity: str
    description: str

class BugReport(BaseModel):
    bugs: list[Bug]
    total: int

async def main():
    async for message in query(
        prompt="Find all bugs in the auth module",
        options=ClaudeAgentOptions(
            output_format={"type": "json_schema", "schema": BugReport.model_json_schema()}
        ),
    ):
        if isinstance(message, ResultMessage) and message.structured_output:
            report = BugReport.model_validate(message.structured_output)
            print(f"Found {report.total} bugs")
```

### 13.5 Session Management in SDK

**TypeScript:**

```typescript
import { query } from "@anthropic-ai/claude-agent-sdk";

// First query
let sessionId: string | undefined;
for await (const message of query({
  prompt: "Analyze the auth module",
  options: { allowedTools: ["Read", "Glob"] }
})) {
  if (message.type === "system" && message.subtype === "init") {
    sessionId = message.session_id;
  }
}

// Resume with full context
for await (const message of query({
  prompt: "Now refactor it",
  options: { resume: sessionId, allowedTools: ["Read", "Edit"] }
})) {
  if (message.type === "result") console.log(message.result);
}
```

**Python (with ClaudeSDKClient):**

```python
from claude_agent_sdk import ClaudeSDKClient, ClaudeAgentOptions

async with ClaudeSDKClient(options=ClaudeAgentOptions(
    allowed_tools=["Read", "Edit", "Glob"]
)) as client:
    # First query -- client tracks session automatically
    await client.query("Analyze the auth module")
    async for message in client.receive_response():
        pass  # process messages

    # Second query -- automatically continues same session
    await client.query("Now refactor it to use JWT")
    async for message in client.receive_response():
        pass  # process messages
```

### 13.6 Subagents

```typescript
import { query } from "@anthropic-ai/claude-agent-sdk";

for await (const message of query({
  prompt: "Use the code-reviewer agent to review this codebase",
  options: {
    allowedTools: ["Read", "Glob", "Grep", "Agent"],
    agents: {
      "code-reviewer": {
        description: "Expert code reviewer for quality and security reviews.",
        prompt: "Analyze code quality and suggest improvements.",
        tools: ["Read", "Glob", "Grep"]
      }
    }
  }
})) {
  if ("result" in message) console.log(message.result);
}
```

### 13.7 Hooks (Programmatic)

```typescript
import { query, HookCallback } from "@anthropic-ai/claude-agent-sdk";
import { appendFile } from "fs/promises";

const logFileChange: HookCallback = async (input) => {
  const filePath = (input as any).tool_input?.file_path ?? "unknown";
  await appendFile("./audit.log", `${new Date().toISOString()}: modified ${filePath}\n`);
  return {};
};

for await (const message of query({
  prompt: "Refactor utils.py",
  options: {
    permissionMode: "acceptEdits",
    hooks: {
      PostToolUse: [{ matcher: "Edit|Write", hooks: [logFileChange] }]
    }
  }
})) {
  if ("result" in message) console.log(message.result);
}
```

### 13.8 MCP Server Integration

```python
async for message in query(
    prompt="Open example.com and describe what you see",
    options=ClaudeAgentOptions(
        mcp_servers={
            "playwright": {"command": "npx", "args": ["@playwright/mcp@latest"]}
        }
    ),
):
    if hasattr(message, "result"):
        print(message.result)
```

---

## 14. Practical Automation Recipes

### 14.1 Commit Automation

```bash
#!/bin/bash
# auto-commit.sh: Review staged changes and create a commit

claude --bare -p "Look at my staged changes and create an appropriate commit. \
  Use conventional commit format (feat/fix/docs/refactor/test/chore)." \
  --allowedTools "Bash(git diff *),Bash(git log *),Bash(git status *),Bash(git commit *)" \
  --output-format json | jq -r '.result'
```

### 14.2 Code Review Pipeline

```bash
#!/bin/bash
# review-pr.sh: Review a pull request

PR_NUMBER="${1:?Usage: review-pr.sh <pr-number>}"

gh pr diff "$PR_NUMBER" | claude --bare -p \
  --append-system-prompt "You are a senior engineer. Review for:
1. Security vulnerabilities
2. Performance issues
3. Logic errors
4. Missing error handling
Rate each issue as critical/major/minor." \
  --output-format json \
  --allowedTools "Read,Glob,Grep" | \
  jq -r '.result'
```

### 14.3 Bulk File Processing

```bash
#!/bin/bash
# add-jsdoc.sh: Add JSDoc comments to all TypeScript files

find src -name "*.ts" -not -name "*.test.ts" | while read -r file; do
  echo "Processing: $file"
  claude --bare -p "Add comprehensive JSDoc comments to all exported functions in $file. \
    Include @param, @returns, and @example tags." \
    --allowedTools "Read,Edit" \
    --max-turns 5 \
    --max-budget-usd 0.50 \
    --output-format json 2>/dev/null | jq -r '.subtype'
done
```

### 14.4 CI Integration (GitHub Actions)

```yaml
# .github/workflows/claude-review.yml
name: Claude Code Review
on:
  pull_request:
    types: [opened, synchronize]

jobs:
  review:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - name: Install Claude Code
        run: npm install -g @anthropic-ai/claude-code

      - name: Run review
        env:
          ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
        run: |
          git diff origin/main...HEAD | claude --bare -p \
            "Review this diff for bugs and suggest improvements. \
             Output a markdown summary." \
            --output-format json \
            --no-session-persistence \
            --max-budget-usd 2.00 | \
            jq -r '.result' > review.md

      - name: Post review comment
        uses: actions/github-script@v7
        with:
          script: |
            const fs = require('fs');
            const review = fs.readFileSync('review.md', 'utf8');
            github.rest.issues.createComment({
              issue_number: context.issue.number,
              owner: context.repo.owner,
              repo: context.repo.repo,
              body: review
            });
```

### 14.5 Structured Data Extraction

```bash
#!/bin/bash
# extract-api-info.sh: Extract API endpoint information

claude --bare -p "Analyze this codebase and extract all REST API endpoints." \
  --output-format json \
  --json-schema '{
    "type": "object",
    "properties": {
      "endpoints": {
        "type": "array",
        "items": {
          "type": "object",
          "properties": {
            "method": { "type": "string", "enum": ["GET","POST","PUT","PATCH","DELETE"] },
            "path": { "type": "string" },
            "description": { "type": "string" },
            "auth_required": { "type": "boolean" }
          },
          "required": ["method", "path", "description"]
        }
      },
      "total_count": { "type": "number" }
    },
    "required": ["endpoints", "total_count"]
  }' \
  --allowedTools "Read,Glob,Grep" \
  --max-budget-usd 1.00 | jq '.structured_output'
```

### 14.6 Multi-Session Workflow

```bash
#!/bin/bash
# multi-stage-refactor.sh: Multi-stage refactoring with session continuity

# Stage 1: Analysis
echo "Stage 1: Analyzing..."
session_id=$(claude --bare -p "Analyze src/ for code duplication and suggest refactoring targets. \
  List the top 5 most impactful refactoring opportunities." \
  --allowedTools "Read,Glob,Grep" \
  --output-format json \
  --name "refactor-analysis" | jq -r '.session_id')

echo "Session: $session_id"

# Stage 2: Implementation (resume with full context)
echo "Stage 2: Implementing refactoring #1..."
claude --bare -p "Implement the first refactoring from your analysis. \
  Start with the highest-impact change." \
  --resume "$session_id" \
  --allowedTools "Read,Edit,Glob,Grep,Bash(npm test *)" \
  --output-format json | jq -r '.result'

# Stage 3: Verification (resume again)
echo "Stage 3: Verifying..."
claude --bare -p "Run the test suite and verify the refactoring didn't break anything. \
  If tests fail, fix them." \
  --resume "$session_id" \
  --allowedTools "Read,Edit,Bash(npm test *),Bash(npx tsc *)" \
  --output-format json | jq -r '.result'
```

### 14.7 Streaming Progress Monitor

```bash
#!/bin/bash
# monitor.sh: Real-time progress monitoring of a Claude task

claude -p "Refactor the authentication module to use JWT" \
  --output-format stream-json \
  --verbose \
  --include-partial-messages \
  --allowedTools "Read,Edit,Glob,Grep" | \
  while IFS= read -r line; do
    type=$(echo "$line" | jq -r '.type // empty')
    case "$type" in
      system)
        subtype=$(echo "$line" | jq -r '.subtype // empty')
        case "$subtype" in
          init)
            echo "[INIT] Session started: $(echo "$line" | jq -r '.session_id')"
            ;;
          api_retry)
            attempt=$(echo "$line" | jq -r '.attempt')
            delay=$(echo "$line" | jq -r '.retry_delay_ms')
            echo "[RETRY] Attempt $attempt, waiting ${delay}ms"
            ;;
        esac
        ;;
      assistant)
        echo "[ASSISTANT] Response received"
        ;;
      stream_event)
        delta_type=$(echo "$line" | jq -r '.event.delta.type? // empty')
        if [ "$delta_type" = "text_delta" ]; then
          echo -n "$(echo "$line" | jq -rj '.event.delta.text')"
        fi
        ;;
      result)
        subtype=$(echo "$line" | jq -r '.subtype')
        cost=$(echo "$line" | jq -r '.total_cost_usd')
        turns=$(echo "$line" | jq -r '.num_turns')
        echo ""
        echo "[DONE] $subtype | Cost: \$$cost | Turns: $turns"
        ;;
    esac
  done
```

### 14.8 Ephemeral CI Linter

```bash
#!/bin/bash
# ci-lint.sh: Lightweight code quality check for CI

result=$(claude --bare -p "Check this file for common issues: type errors, \
  unused variables, missing error handling, and potential null pointer exceptions. \
  Return JSON with an 'issues' array and 'passed' boolean." \
  --no-session-persistence \
  --output-format json \
  --json-schema '{
    "type": "object",
    "properties": {
      "passed": { "type": "boolean" },
      "issues": {
        "type": "array",
        "items": {
          "type": "object",
          "properties": {
            "line": { "type": "number" },
            "severity": { "type": "string" },
            "message": { "type": "string" }
          },
          "required": ["severity", "message"]
        }
      }
    },
    "required": ["passed", "issues"]
  }' \
  --allowedTools "Read" \
  --max-turns 3 \
  --max-budget-usd 0.25 < "$1")

passed=$(echo "$result" | jq -r '.structured_output.passed')
if [ "$passed" = "true" ]; then
  echo "PASS: No issues found"
  exit 0
else
  echo "FAIL: Issues found:"
  echo "$result" | jq -r '.structured_output.issues[] | "  [\(.severity)] \(.message)"'
  exit 1
fi
```

### 14.9 Agent SDK CI Pipeline (TypeScript)

```typescript
// ci-review.ts
import { query } from "@anthropic-ai/claude-agent-sdk";

const diff = process.argv[2]; // Pass diff as argument

let issues: string[] = [];

for await (const message of query({
  prompt: `Review this code diff and list any issues:\n\n${diff}`,
  options: {
    allowedTools: ["Read", "Glob", "Grep"],
    permissionMode: "dontAsk",  // Never prompt in CI
    maxTurns: 10,
    maxBudgetUsd: 2.0,
    outputFormat: {
      type: "json_schema",
      schema: {
        type: "object",
        properties: {
          issues: {
            type: "array",
            items: {
              type: "object",
              properties: {
                file: { type: "string" },
                line: { type: "number" },
                severity: { type: "string", enum: ["info", "warning", "error"] },
                message: { type: "string" }
              },
              required: ["severity", "message"]
            }
          },
          summary: { type: "string" }
        },
        required: ["issues", "summary"]
      }
    }
  }
})) {
  if (message.type === "result") {
    if (message.subtype === "success" && message.structured_output) {
      const report = message.structured_output as any;
      console.log(`Review Summary: ${report.summary}`);
      const errors = report.issues.filter((i: any) => i.severity === "error");
      if (errors.length > 0) {
        console.error(`Found ${errors.length} error(s)`);
        process.exit(1);
      }
    }
  }
}
```

---

## 15. Complete Flag Reference Table

All flags relevant to SDK/automation mode, organized by category.

### Core Mode Flags

| Flag | Type | Description |
|:-----|:-----|:------------|
| `-p, --print` | boolean | Enable SDK mode (non-interactive) |
| `--bare` | boolean | Skip auto-discovery of hooks, plugins, MCP, CLAUDE.md |
| `--output-format <fmt>` | `text\|json\|stream-json` | Output serialization format |
| `--input-format <fmt>` | `text\|stream-json` | Input parsing format |
| `--include-partial-messages` | boolean | Emit stream events (requires `-p` + `stream-json`) |
| `--verbose` | boolean | Full turn-by-turn output (required for `stream-json`) |
| `--replay-user-messages` | boolean | Re-emit user messages on stdout |

### Session Flags

| Flag | Type | Description |
|:-----|:-----|:------------|
| `-c, --continue` | boolean | Continue most recent conversation |
| `-r, --resume [value]` | string/boolean | Resume by session ID, name, or open picker |
| `--fork-session` | boolean | New session ID when resuming |
| `--session-id <uuid>` | UUID | Use specific session ID |
| `--no-session-persistence` | boolean | Do not save session to disk |
| `-n, --name <name>` | string | Display name for session |
| `--from-pr [value]` | string | Resume sessions linked to a PR |

### System Prompt Flags

| Flag | Type | Description |
|:-----|:-----|:------------|
| `--system-prompt <text>` | string | Replace entire system prompt |
| `--system-prompt-file <path>` | path | Replace system prompt from file |
| `--append-system-prompt <text>` | string | Append to default system prompt |
| `--append-system-prompt-file <path>` | path | Append to system prompt from file |

### Tool & Permission Flags

| Flag | Type | Description |
|:-----|:-----|:------------|
| `--allowedTools <tools...>` | string[] | Auto-approve specific tools |
| `--disallowedTools <tools...>` | string[] | Block specific tools entirely |
| `--tools <tools...>` | string[] | Set available built-in tools |
| `--permission-mode <mode>` | string | Permission strategy |
| `--dangerously-skip-permissions` | boolean | Bypass all permission checks |
| `--allow-dangerously-skip-permissions` | boolean | Enable bypass as an option |
| `--permission-prompt-tool <tool>` | string | MCP tool for permission prompts |

### Budget & Limit Flags

| Flag | Type | Description |
|:-----|:-----|:------------|
| `--max-turns <n>` | integer | Maximum agentic turns |
| `--max-budget-usd <amount>` | float | Maximum API spend in USD |
| `--fallback-model <model>` | string | Fallback model when primary is overloaded |
| `--effort <level>` | `low\|medium\|high\|max` | Effort level |
| `--thinking <mode>` | `enabled\|adaptive\|disabled` | Extended thinking control |

### Model & Agent Flags

| Flag | Type | Description |
|:-----|:-----|:------------|
| `--model <model>` | string | Model alias or full name |
| `--agent <agent>` | string | Override agent setting |
| `--agents <json>` | JSON | Define custom subagents dynamically |
| `--betas <betas...>` | string[] | Beta headers for API requests |

### Context Flags

| Flag | Type | Description |
|:-----|:-----|:------------|
| `--add-dir <dirs...>` | path[] | Additional working directories |
| `--mcp-config <configs...>` | path/JSON[] | Load MCP servers from config |
| `--strict-mcp-config` | boolean | Only use `--mcp-config` servers |
| `--settings <file-or-json>` | path/JSON | Additional settings source |
| `--setting-sources <sources>` | comma-separated | Which settings scopes to load |
| `--plugin-dir <path>` | path (repeatable) | Load plugins from directory |
| `--file <specs...>` | string[] | File resources to download at startup |
| `--json-schema <schema>` | JSON | JSON Schema for structured output |

### Advanced/Internal Flags

| Flag | Type | Description |
|:-----|:-----|:------------|
| `--sdk-url <url>` | URL | Remote WebSocket for SDK I/O |
| `--enable-auth-status` | boolean | Auth status messages in SDK mode |
| `--init-only` | boolean | Run Setup/SessionStart hooks, then exit |
| `--workload <tag>` | string | Billing workload tag |
| `--debug [filter]` | string | Debug mode with category filter |
| `--debug-file <path>` | path | Write debug logs to file |
| `--debug-to-stderr` | boolean | Debug output to stderr |
| `-w, --worktree [name]` | string | Create git worktree for session |
| `--tmux` | boolean | Create tmux session (requires `--worktree`) |
| `--disable-slash-commands` | boolean | Disable all skills |

---

## 16. Environment Variables

Key environment variables for SDK/automation usage:

| Variable | Description |
|:---------|:------------|
| `ANTHROPIC_API_KEY` | API key for authentication |
| `CLAUDE_CODE_USE_BEDROCK=1` | Use Amazon Bedrock |
| `CLAUDE_CODE_USE_VERTEX=1` | Use Google Vertex AI |
| `CLAUDE_CODE_USE_FOUNDRY=1` | Use Microsoft Azure AI Foundry |
| `CLAUDE_CODE_SIMPLE=1` | Set automatically by `--bare` |
| `CLAUDE_CODE_REMOTE=true` | Increase heap size for remote environments |
| `CLAUDE_CODE_PROFILE_STARTUP=1` | Enable startup performance profiling |
| `CLAUDE_CODE_ENTRYPOINT` | Client type: `sdk-ts`, `sdk-py`, `sdk-cli`, etc. |
| `CLAUDE_CODE_EXIT_AFTER_STOP_DELAY` | Auto-exit idle timeout in ms |
| `CLAUDE_CODE_RESUME_INTERRUPTED_TURN` | Auto-resume interrupted turns |
| `CLAUDE_CODE_EAGER_FLUSH` | Eagerly flush session to disk |
| `CLAUDE_CODE_SYNC_PLUGIN_INSTALL` | Synchronous plugin install in headless mode |
| `CLAUDE_CODE_DISABLE_TERMINAL_TITLE` | Do not set process.title |
| `MAX_STRUCTURED_OUTPUT_RETRIES` | Override retry limit for structured output (default: 5) |
| `GITHUB_ACTIONS=true` | Detected as `github-action` client type |
| `VERCEL_TOKEN` | Vercel platform token |

### Client Type Detection

The CLI auto-detects its execution context via `CLAUDE_CODE_ENTRYPOINT`:

| Value | Client Type |
|:------|:------------|
| `sdk-ts` | TypeScript Agent SDK |
| `sdk-py` | Python Agent SDK |
| `sdk-cli` | CLI SDK mode |
| `claude-vscode` | VS Code extension |
| `local-agent` | Local agent process |
| `claude-desktop` | Claude Desktop app |
| `remote` | Remote session |
| *(unset)* | `cli` (interactive) |

---

## Summary

Claude Code's CLI automation surface is designed around three principles:

1. **Unix composability**: stdin/stdout/stderr separation, NDJSON streaming, exit codes
2. **Progressive disclosure**: `text` for simple scripts, `json` for metadata, `stream-json` for real-time UIs
3. **Defense in depth**: `--allowedTools` for auto-approval, `--disallowedTools` for hard blocks, `--tools` for surface control, permission modes for global policy

The `--bare` flag is the key to predictable, fast automation. It ensures your script produces the
same result on every machine by disabling all auto-discovered context. Combined with explicit
flags for anything you need (`--mcp-config`, `--append-system-prompt`, `--settings`), it provides
hermetic builds for CI/CD pipelines.

For production applications, the Agent SDK (TypeScript/Python) provides native objects, type safety,
programmatic hooks, and session management without shell scripting overhead. Under the hood, it
spawns the same CLI binary with the same flags documented here.
