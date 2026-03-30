# Memory & Context Management in Claude Code

## Overview

Claude Code employs a sophisticated multi-layered system for managing memory and context. This includes: CLAUDE.md configuration files for project-level instructions, a context window management system with automatic compaction, persistent memory via file-based storage, session persistence via JSONL transcripts, session memory for within-conversation state, system reminders injected alongside user messages, and an environment detection system that gathers platform/git/project context.

---

## 1. CLAUDE.md System

### Discovery & Resolution Hierarchy

CLAUDE.md files are discovered and loaded from multiple locations, forming a hierarchy. The loading is handled lazily (via `Y1` memoization) and cached. The key function `yY` (user context loader) is responsible for collecting CLAUDE.md content.

**Locations checked (in priority order):**

```
~/.claude/CLAUDE.md           (User-level, global instructions)
<project-root>/CLAUDE.md      (Project-level, committed to repo)
<project-root>/CLAUDE.local.md (Project-level, gitignored, personal)
~/.claude/<managed>/CLAUDE.md  (Managed/organization config)
.claude/rules/*.md             (Rule files, glob-matched by path)
<subdirectory>/CLAUDE.md       (Subdirectory-specific instructions)
```

**Key identifiers from the code:**

| Config Source | Function | Description |
|---|---|---|
| `"User"` | `G96("User")` | `~/.claude/CLAUDE.md` - user's global instructions |
| `"Local"` | `G96("Local")` | `<project>/CLAUDE.local.md` - personal, gitignored |
| `"Project"` | `G96("Project")` | `<project>/CLAUDE.md` - team-shared |
| `"Managed"` | `G96("Managed")` | Organization-managed CLAUDE.md |
| `"AutoMem"` | `G96("AutoMem")` via `lK8()` | Auto-memory entrypoint |

### Rules System (`.claude/rules/`)

Rules files live in `.claude/rules/` and are loaded automatically alongside CLAUDE.md. They can be:
- Scoped to specific file paths using `paths` frontmatter
- Loaded on session start, during nested directory traversal, on path glob match, via `include` directives, or after compaction
- Tracked via the `ConfigChange` hook (fires when settings/rules change during a session)

### Loading into Context

CLAUDE.md content is loaded during startup via `yY` (user context), which:
1. Checks if CLAUDE.md loading is disabled (`CLAUDE_CODE_DISABLE_CLAUDE_MDS` or SDK config)
2. Calls `Vj()` to discover all CLAUDE.md/rules files
3. Calls `Mh1(ad6(...))` to process and merge them
4. Caches the result via `HF8()`
5. Reports telemetry: `tengu_context_size` with `claude_md_size`

The loaded content is injected as a `<system-reminder>` block in the conversation:

```
<system-reminder>
As you answer the user's questions, you can use the following context:
# claudeMd
Codebase and user instructions are shown below...

Contents of /path/to/CLAUDE.md:
[content]

# currentDate
Today's date is YYYY-MM-DD.
</system-reminder>
```

### CLAUDE.md Resolution Diagram

```
                    +---------------------------+
                    |   ~/.claude/CLAUDE.md      |  (User global)
                    +---------------------------+
                                |
                    +---------------------------+
                    |  <managed>/CLAUDE.md       |  (Organization)
                    +---------------------------+
                                |
                    +---------------------------+
                    |  <project>/CLAUDE.md       |  (Project, committed)
                    +---------------------------+
                                |
                    +---------------------------+
                    |  <project>/CLAUDE.local.md |  (Personal, gitignored)
                    +---------------------------+
                                |
                    +---------------------------+
                    |  .claude/rules/*.md        |  (Path-scoped rules)
                    +---------------------------+
                                |
                    +---------------------------+
                    |  <subdir>/CLAUDE.md        |  (Subdirectory overrides)
                    +---------------------------+
                                |
                    +---------------------------+
                    |  Auto-memory (MEMORY.md)   |  (Persistent memory index)
                    +---------------------------+
                                |
                         [Merged into single
                          system-reminder block]
```

---

## 2. Context Window Management

### Token Tracking

The system tracks token usage at multiple levels:

**Per-message tracking via API response `usage` field:**
- `input_tokens` - tokens sent to model
- `output_tokens` - tokens generated
- `cache_creation_input_tokens` - tokens written to cache
- `cache_read_input_tokens` - tokens read from cache

**Key functions:**
- `Yy(messages)` - Gets total token count from last API response in message array
- `JZ(messages)` - Gets context window token count, handling message deduplication (same `message.id`)
- `Vv6(messages)` - Estimates token count for a set of messages (character-based: `Math.ceil(chars * 1.333)`)
- `DZ8(messages)` - Gets detailed breakdown of last usage
- `Ac6(usage)` - Sums all token categories: `input + cache_creation + cache_read + output`
- `G5(text)` - Simple token estimate (character count / ~4)

**Context window state (exposed via SDK/hooks):**

```json
{
  "context_window": {
    "total_input_tokens": 45000,
    "total_output_tokens": 12000,
    "context_window_size": 200000,
    "current_usage": {
      "input_tokens": 38000,
      "output_tokens": 5000,
      "cache_creation_input_tokens": 2000,
      "cache_read_input_tokens": 15000
    },
    "used_percentage": 30,
    "remaining_percentage": 70
  }
}
```

### Threshold System

The auto-compact system uses several threshold values:

| Constant | Value | Purpose |
|---|---|---|
| `j1_` (output reserve) | 20,000 | Tokens reserved for model output |
| `IC1` (compact buffer) | 13,000 | Buffer below effective window for auto-compact |
| `H1_` (warning threshold) | 20,000 | Warning shown when this close to limit |
| `J1_` (error threshold) | 20,000 | Error shown when this close to limit |
| `xC1` (blocking limit) | 3,000 | Hard block when this close to the edge |

**Effective window calculation:**
```
og(model) = min(contextWindowSize(model), 200k) - outputReserve(20k)
   Example: 200,000 - 20,000 = 180,000 effective input tokens

autoCompactThreshold = effectiveWindow - compactBuffer(13k)
   Example: 180,000 - 13,000 = 167,000

blockingLimit = effectiveWindow - blockingReserve(3k)
   Example: 180,000 - 3,000 = 177,000
```

**The `XY6` function returns:**
- `percentLeft` - percentage of effective window remaining
- `isAboveWarningThreshold` - close to limit (20k buffer)
- `isAboveErrorThreshold` - very close to limit (20k buffer)
- `isAboveAutoCompactThreshold` - triggers auto-compact
- `isAtBlockingLimit` - hard stop, blocking further messages

### Context Window Layout Diagram

```
+================================================================+
|                    Context Window (200K tokens)                  |
+================================================================+
|                                                                  |
|  +----------------------------------------------------------+   |
|  | System Prompt (~5-15K tokens)                             |   |
|  |  - Billing header (optional)                              |   |
|  |  - Org-scoped prompt (cacheable)                          |   |
|  |  - Static instructions (tools, behavior, safety)          |   |
|  |  - Dynamic sections (output style, plan mode, etc.)       |   |
|  +----------------------------------------------------------+   |
|                                                                  |
|  +----------------------------------------------------------+   |
|  | Tool Definitions (~2-8K tokens)                           |   |
|  |  - Built-in tools (Bash, Read, Write, Edit, Grep, etc.)  |   |
|  |  - MCP tools (deferred or loaded)                         |   |
|  |  - Agent tools (subagents)                                |   |
|  +----------------------------------------------------------+   |
|                                                                  |
|  +----------------------------------------------------------+   |
|  | System Reminders (injected per-turn)                      |   |
|  |  - CLAUDE.md content                                      |   |
|  |  - Current date                                           |   |
|  |  - Memory indexes                                         |   |
|  |  - Plugin context (Vercel, etc.)                          |   |
|  |  - Deferred tool listings                                 |   |
|  +----------------------------------------------------------+   |
|                                                                  |
|  +----------------------------------------------------------+   |
|  | Conversation Messages                                     |   |
|  |  [Compaction summary if compacted]                        |   |
|  |  [Retained recent messages]                               |   |
|  |  - User messages                                          |   |
|  |  - Assistant messages                                     |   |
|  |  - Tool use / tool results                                |   |
|  +----------------------------------------------------------+   |
|                                                                  |
|  +----------------------------------------------------------+   |
|  | Autocompact Buffer (13K reserved)                         |   |
|  +----------------------------------------------------------+   |
|                                                                  |
|  +----------------------------------------------------------+   |
|  | Output Reserve (20K reserved for model generation)        |   |
|  +----------------------------------------------------------+   |
|                                                                  |
+================================================================+
```

---

## 3. Compaction Algorithm

### Overview

Compaction is the process of summarizing older conversation messages to free context window space. There are two compaction strategies: **full compaction** (API-based summarization) and **session-memory compaction** (using the session memory file as the summary).

### When Compaction Triggers

1. **Auto-compact** (`M1_`): Triggers when `tokenCount >= autoCompactThreshold` (effective window minus 13K buffer)
2. **Manual compact**: User types `/compact` command
3. **Circuit breaker**: After 3 consecutive failures (`YTq=3`), auto-compact stops attempting

Controlled by:
- `DISABLE_COMPACT` env var - disables all compaction
- `DISABLE_AUTO_COMPACT` env var - disables automatic only
- `autoCompactEnabled` in user settings (default `true`)

### Full Compaction Strategy

The function `fv6` handles full compaction via API call:

1. **Pre-compact hook** (`PreCompact`): Runs before compaction. Can append custom compact instructions or block compaction entirely (exit code 2)
2. **Generate summary**: Sends conversation to API with a compaction prompt
3. **Post-compact hook** (`PostCompact`): Runs after compaction with the summary

**The compaction prompt** (`M8_` / `P8_`) instructs the model to create a 9-section summary:

```
1. Primary Request and Intent
2. Key Technical Concepts
3. Files and Code Sections (with code snippets)
4. Errors and fixes
5. Problem Solving
6. All user messages (verbatim non-tool-result messages)
7. Pending Tasks
8. Current Work (most recent state)
9. Optional Next Step
```

**Two prompt variants exist:**
- `M8_` - Full compaction (summarizes entire conversation)
- `P8_` - Partial/re-compaction (only summarizes recent messages after a previous compaction)

The summary output is wrapped in `<analysis>` (thinking scratchpad, discarded) and `<summary>` (kept) tags. The `X8_` function strips the analysis and extracts only the summary.

### Session-Memory Compaction Strategy

An alternative compaction path (`sv8`) uses the session memory file as the compaction summary instead of generating one via API:

1. Checks if session memory feature is enabled (`av8()`)
2. Reads the current session memory file (`lv8()`)
3. If the session memory is not just the empty template, uses it as the summary
4. Determines how many recent messages to keep (`w1_`)
5. Builds a boundary marker and summary messages

**Message retention heuristic (`w1_`):**
- Keeps recent messages based on configurable thresholds:
  - `minTokens`: 10,000 tokens minimum to keep
  - `minTextBlockMessages`: 5 text-containing messages minimum
  - `maxTokens`: 40,000 tokens maximum to keep
- Adjusts boundary to avoid splitting tool_use/tool_result pairs (`LC1`)
- Ensures boundary respects message ID continuity

### What Gets Preserved vs Summarized

**Preserved:**
- Recent messages after the compaction boundary
- Tool use / tool result pairs (never split)
- System prompts and CLAUDE.md (re-loaded fresh)
- Session memory file content
- Pinned edits from the conversation

**Summarized (in the compaction summary):**
- Older user messages and assistant responses
- File reads and their content
- Command executions and their output
- Earlier errors and debugging steps

### Time-Based Micro-Compaction

A separate mechanism (`A1_`) handles "stale" conversations. When a session has been idle for longer than a configurable threshold (`gapThresholdMinutes`, default 60 minutes):
- Old tool results are replaced with `"[Old tool result content cleared]"`
- Only the most recent N tool results are kept (`keepRecent`, default 5)
- This saves tokens without needing a full compaction

### Compaction Flow Diagram

```
                    +------------------+
                    | Turn Completes   |
                    +------------------+
                            |
                    +------------------+
                    | Check Token Count|
                    | via M1_()        |
                    +------------------+
                            |
                  +---------+---------+
                  |                   |
          Below Threshold     Above Threshold
                  |                   |
          [Continue]          +------------------+
                              | Check Circuit    |
                              | Breaker (3 fails)|
                              +------------------+
                                      |
                              +------------------+
                              | Try SM Compact   |
                              | (sv8)            |
                              +------------------+
                                      |
                            +---------+---------+
                            |                   |
                    SM Available        SM Not Available
                            |                   |
                    +----------+        +------------------+
                    | Use SM   |        | Run PreCompact   |
                    | as       |        | Hook             |
                    | Summary  |        +------------------+
                    +----------+                |
                            |           +------------------+
                            |           | API Call to      |
                            |           | Generate Summary |
                            |           | (M8_ / P8_)     |
                            |           +------------------+
                            |                   |
                            +---+---+-----------+
                                |
                        +------------------+
                        | Build Boundary   |
                        | Marker (Xl6)     |
                        +------------------+
                                |
                        +------------------+
                        | Replace Old Msgs |
                        | with Summary     |
                        +------------------+
                                |
                        +------------------+
                        | Reset Caches     |
                        | (bi function)    |
                        +------------------+
                                |
                        +------------------+
                        | Run PostCompact  |
                        | Hook             |
                        +------------------+
```

---

## 4. Session Persistence

### Transcript Storage

Conversations are stored as JSONL (JSON Lines) files. Each message is a single JSON object on one line.

**Storage location:**
```
~/.claude/projects/<project-hash>/sessions/<session-id>/
    transcript.jsonl      (Full conversation history)
    session-memory.md     (Session memory file, if enabled)
```

The `session-id` is generated via `y8()` (UUID-based).

**Transcript path** is exposed via:
- `Pz()` / `Tv6()` - returns the transcript file path
- SDK state object: `transcript_path` field
- Compaction summary includes path reference for full history access

### Session Resume

Sessions can be resumed via `--resume` / `--continue` flags:
- The session ID is used to locate the transcript
- Messages are re-loaded from the JSONL file
- The conversation continues from where it left off
- System prompts and CLAUDE.md are re-loaded fresh (not from the saved session)

### Session Metadata

Each session tracks:
- `session_id` - unique identifier
- `cwd` - working directory
- `model` - model being used
- `version` - Claude Code version
- `workspace` - current/project/added directories
- `context_window` - token usage statistics
- `rate_limits` - subscription usage limits (if applicable)

---

## 5. Memory System

Claude Code has a sophisticated persistent memory system that goes well beyond sessions.

### Auto-Memory (File-Based Persistent Memory)

The auto-memory system uses two directories:
- **Private memory**: `~/.claude/users/<user-hash>/memory/` - per-user, personal memories
- **Team memory**: `<project>/.claude/memory/` - shared team memories, synced across users

Functions:
- `VO()` - returns private memory directory path
- `wR()` - returns team memory directory path
- `lK8()` - returns auto-memory entrypoint path

**Memory file format** uses markdown frontmatter:
```markdown
---
name: Memory Title
description: One-line description for relevance matching
type: user | feedback | project | reference
---

Memory content here...
```

**Memory types:**
| Type | Scope | Purpose |
|---|---|---|
| `user` | Always private | User's role, preferences, expertise |
| `feedback` | Usually private | Corrections and confirmed approaches |
| `project` | Usually team | Ongoing work, goals, deadlines |
| `reference` | Usually team | Pointers to external resources |

**MEMORY.md index:**
- Each memory directory has a `MEMORY.md` index file
- Lines are capped at a configurable limit (`Pg` lines, ~25KB)
- Each entry should be one line under ~150 characters
- The index is loaded into conversation context (in system reminders)
- Truncation: if index exceeds limits, content is truncated with a warning

**Memory index loading** (`uYq` function):
- Reads the MEMORY.md index
- Truncates if over line limit (`Pg`) or byte limit (`ld6`)
- Reports truncation status
- Team memories are wrapped in `<team-memory-content>` tags

### Dream System

The "dream" system (`4019` region) is a reflective pass that synthesizes session learnings into durable memories:

```
You are performing a dream -- a reflective pass over your memory files.
Synthesize what you've learned recently into durable, well-organized memories
so that future sessions can orient quickly.
```

Dreams:
- `ls` the memory directory to check what exists
- Read `MEMORY.md` to understand the current index
- Write or update memory files using the frontmatter format
- Keep the index under line/size limits
- Delete contradicted facts
- Avoid duplicating code patterns or things derivable from codebase

### What NOT to Save

The system explicitly excludes:
- Code patterns, conventions, architecture, file paths (derivable from code)
- Git history (use `git log`/`git blame`)
- Debugging solutions (the fix is in the code)
- Anything already in CLAUDE.md files
- Ephemeral task details or current conversation context

### Memory Staleness Warning

The system includes a staleness warning:
> "Memory records can become stale over time. Before answering the user or building assumptions based solely on information in memory records, verify that the memory is still correct and up-to-date by reading the current state of the files or resources."

---

## 6. Session Memory

Distinct from the persistent auto-memory, **session memory** is a structured markdown file that tracks state across compactions within a single session.

### Template

The default session memory template (`Lvq`):

```markdown
# Session Title
_A short and distinctive 5-10 word descriptive title for the session_

# Current State
_What is actively being worked on right now? Pending tasks._

# Task specification
_What did the user ask to build? Design decisions._

# Files and Functions
_Important files, what they contain, why relevant._

# Workflow
_Bash commands run and their order._

# Errors & Corrections
_Errors encountered and fixes. User corrections._

# Codebase and System Documentation
_Important system components and how they fit together._

# Learnings
_What worked, what didn't, what to avoid._

# Key results
_If the user asked for specific output, repeat it here._

# Worklog
_Step-by-step, what was attempted and done._
```

### Token Budgets

- Per-section limit: `iv8 = 2,000` tokens
- Total file limit: `yvq = 12,000` tokens
- When exceeded, the system issues a `CRITICAL` warning instructing the model to condense

### Session Memory Update Process

The session memory is updated via a specialized prompt (`hvq` / custom prompt):
1. The current session memory content is provided
2. The model uses the `Edit` tool to update sections
3. Updates are made in parallel (multiple edits per message)
4. Section headers and italic descriptions are preserved (template structure)
5. Only content below the description lines is modified

### Custom Templates

Users can customize the session memory template and update prompt:
- Template: `~/.claude/session-memory/config/template.md`
- Prompt: `~/.claude/session-memory/config/prompt.md`

---

## 7. Conversation History Management

### Message Types

The internal message store tracks these types:
- `user` - user messages (text, images, tool results)
- `assistant` - model responses (text, tool use, thinking)
- `attachment` - queued commands, file attachments

### Boundary Markers

When compaction occurs, a boundary marker (`Xl6`) is inserted:
- Contains metadata about the compaction (token counts, timestamp)
- Records `preCompactTokenCount` and `postCompactTokenCount`
- Used to identify where compaction occurred for re-compaction
- Contains `compactMetadata.preCompactDiscoveredTools` - tools known before compaction

### Message Normalization

Before sending to the API, messages go through normalization (`bP`):
- Tool use and tool result blocks are paired
- Messages with the same ID are coalesced
- Cache control breakpoints are placed on the last content block
- Images/documents beyond limits are stripped (`FHz`)

---

## 8. File State Tracking

### Read/Write Caching

The system uses an LRU cache (`LYq`) for file content:
- `Ax(max, maxSize)` - creates a path-normalized LRU cache
- Default max size: `AB9 = 26,214,400` (25MB)
- Default max entries: `Mg = 100`
- Paths are normalized via `path.normalize()`
- Cache supports dump/load for serialization

### File Checkpointing

When `fileCheckpointingEnabled` is true (default):
- File state is tracked before modifications
- Enables undo/revert of changes
- Checkpoints are stored per-session

### File Reading

The `ca` function handles file reads:
- Detects encoding via `ma8` (binary detection)
- Normalizes line endings (CRLF to LF)
- Tracks symlinks and resolves them
- Reports file state via the sandbox system

---

## 9. System Prompt Caching

### Cache Architecture

System prompt caching uses Anthropic's prompt caching feature with `cache_control` breakpoints:

**Cache scopes:**
- `"global"` - shared across all sessions (for static prompt content)
- `"org"` - shared across an organization
- Default (no scope) - per-session caching

**Breakpoint placement (`sg` function):**
```javascript
function sg({scope, querySource} = {}) {
    return {
        type: "ephemeral",
        ...isOneHourTTL(querySource) ? {ttl: "1h"} : {},
        ...scope === "global" ? {scope} : {}
    };
}
```

**TTL values:**
- Default: 5 minutes (standard ephemeral cache)
- Extended: 1 hour (for first-party on allowlisted query sources)
- 1-hour TTL enabled for: Bedrock with `ENABLE_PROMPT_CACHING_1H_BEDROCK`, or first-party with specific query source allowlist

### System Prompt Block Structure

The `l6A` function splits the system prompt into cacheable blocks:

1. **Billing header** (optional, no cache scope)
2. **Org-scoped block** (e.g., model access header, cached at org level)
3. **Static content** (tools, behavior instructions, safety rules - cached globally if supported)
4. **Dynamic content** (output style, plan mode state, etc. - not globally cached)

**Boundary marker (`sz6`)** separates static from dynamic content:
- Content before the marker is cached with `"global"` scope
- Content after the marker uses per-request caching
- This ensures stable prefixes maximize cache hits

### Cache Invalidation

Cache is invalidated when:
- System prompt content changes (prefix match - any byte change invalidates everything after it)
- CWD changes (clears "CWD-dependent caches: system prompt sections, memory files, plans directory")
- Compaction occurs (`bi` function resets caches)
- Rules/settings change (triggers `ConfigChange` hook)

---

## 10. Task/Todo System

### TodoWrite Tool

The task tracking system provides a `TodoWrite` tool for managing task lists within sessions:

- Tasks are tracked per-session
- Visible in the UI as a progress indicator
- The system sends periodic reminders if TodoWrite hasn't been used recently:
  > "The TodoWrite tool hasn't been used recently. If you're working on tasks that would benefit from tracking progress, consider using the TodoWrite tool to track progress."
- Reminders are never mentioned to the user (internal hint only)

### Related Task Tools

| Tool | Purpose |
|---|---|
| `TodoWrite` / `TaskCreate` | Create/update tasks |
| `TaskGet` (`W86`) | Get a specific task |
| `TaskList` (`Z86`) | List all tasks |
| `TaskUpdate` (`rk`) | Update task status |

### Task Configuration

- `todoFeatureEnabled` in settings (default `true`)
- `showExpandedTodos` in settings (default `false`)
- `hasSeenTasksHint` - tracks if the hint has been shown
- Tasks vs memory distinction: tasks are for current-session progress tracking, memory is for future conversations

---

## 11. Environment Detection

### Information Gathered

The system collects environment information at startup and includes it in the system context:

**Platform detection:**
- `process.platform` - OS type (darwin, linux, win32)
- `os.release()` - OS version
- `process.arch` - CPU architecture

**Shell detection:**
- Parent process analysis to detect shell (bash, zsh, fish, PowerShell)
- Shell path via `$SHELL` environment variable
- Process tree walking to find the invoking shell

**Working directory:**
- `cwd` - current working directory
- `project_dir` - project root (git root or explicit)
- `added_dirs` - directories added via `/add-dir`

**Git status** (loaded via `KO`):
- Current branch
- Modified/staged/untracked files
- Truncated if over 40K characters
- Snapshot at session start (noted as "will not update during the conversation")
- Remote URL
- Recent commits

**Version info:**
- Claude Code version
- Model ID and display name

### Context Loading Pipeline

```
Startup
  |
  +-- KO (system context) [parallel]
  |     +-- git status
  |     +-- system environment
  |
  +-- yY (user context) [parallel]
  |     +-- CLAUDE.md files
  |     +-- Current date
  |
  +-- SD (tool definitions)
  |
  +-- Ji6 (tool schemas)
```

These are loaded in parallel via `Promise.all` and reported via `tengu_context_size` telemetry.

---

## 12. System Reminders

### Injection Mechanism

System reminders are injected as user-role messages prepended to the conversation. The `CS8` function handles this:

```javascript
function CS8(messages, context) {
    if (Object.entries(context).length === 0) return messages;
    return [
        userMessage({
            content: `<system-reminder>
As you answer the user's questions, you can use the following context:
${Object.entries(context).map(([key, value]) => `# ${key}\n${value}`).join('\n')}

IMPORTANT: this context may or may not be relevant to your tasks.
You should not respond to this context unless it is highly relevant to your task.
</system-reminder>`,
            isMeta: true
        }),
        ...messages
    ];
}
```

### Reminder Sources

System reminders are accumulated from multiple sources:
1. **CLAUDE.md content** - merged from all discovered files
2. **Current date** - `"Today's date is YYYY-MM-DD."`
3. **Memory indexes** - MEMORY.md content from private and team directories
4. **Plugin context** - injected by plugins (e.g., Vercel plugin context)
5. **Deferred tool listings** - `<available-deferred-tools>` block listing tools not yet loaded
6. **Skills** - skill-specific instructions loaded on demand

### Injection Timing

System reminders are injected:
- At the start of each turn (prepended to messages before API call)
- After compaction (fresh context reload)
- When CWD changes (refreshed with new directory context)
- The `isMeta: true` flag marks them as non-user content

---

## 13. Plan Mode & Context

### Plan Mode Architecture

Plan mode uses a specialized flow:

1. **Enter plan mode** via `EnterPlanMode` (`f86`) tool
2. **Ultraplan** system generates plans via a separate API call with dedicated prompt
3. **Plan approval** via `ExitPlanMode` (`wy` / `AD`) tool
4. Plan content is tracked in `planFilePath` and `plan` fields
5. Plan mode adds specific system prompt instructions

### Plan Mode Context Integration

- Plans stored in `.claude/plans/` directory
- Plan context is injected into the system prompt when active
- The `AskUserQuestion` tool has plan-specific behavior:
  > "In plan mode, use this tool to clarify requirements or choose between approaches BEFORE finalizing your plan."
- Plans interact with compaction: plan state must survive compaction
- CWD change clears plan directory cache

### Ultraplan

The Ultraplan system (`U76` class, `SC4=3000`, `vfz=5`) is a polling-based plan generation:
- Sends the conversation to a planning endpoint
- Polls for results with timeout (3000ms intervals, max 5 retries)
- Handles empty-plan and isAgent branch cases
- Errors throw `UltraplanPollError` with reason and reject count

---

## Summary of Key Constants

| Constant | Value | Purpose |
|---|---|---|
| Context window | 200,000 | Maximum input tokens |
| Output reserve (`j1_`) | 20,000 | Reserved for model output |
| Compact buffer (`IC1`) | 13,000 | Auto-compact trigger buffer |
| Warning threshold (`H1_`) | 20,000 | Context warning display |
| Blocking limit (`xC1`) | 3,000 | Hard stop on message submission |
| Circuit breaker (`YTq`) | 3 | Consecutive compact failures before stop |
| SM section limit (`iv8`) | 2,000 | Per-section token limit in session memory |
| SM total limit (`yvq`) | 12,000 | Total session memory token limit |
| SM min tokens to keep | 10,000 | Minimum recent tokens after SM compact |
| SM max tokens to keep | 40,000 | Maximum recent tokens after SM compact |
| SM min text messages | 5 | Minimum text-containing messages to keep |
| File cache max entries (`Mg`) | 100 | LRU cache max file count |
| File cache max size (`AB9`) | 25 MB | LRU cache max total size |
| MEMORY.md line limit (`Pg`) | ~150 | Max lines in memory index |
| Time-gap micro-compact | 60 min | Idle time before clearing old tool results |
| Keep-recent tool results | 5 | Tool results preserved in time-gap compact |
