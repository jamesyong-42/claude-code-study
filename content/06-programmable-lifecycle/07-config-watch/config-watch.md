# Configuration & File Watch as Programmable Lifecycle Mechanisms

## Overview

Claude Code treats configuration not as a static load-once concept but as a **reactive, multi-layered system** that responds to changes throughout a session. Configuration files are watched, re-evaluated on change, and exposed through hooks that let external scripts observe, modify, or block changes. File watching extends beyond config into general-purpose reactivity: any file on disk can be monitored and trigger hooks when modified.

This document covers the full configuration lifecycle -- from the `.claude/` directory structure through CLAUDE.md resolution, settings cascades, the four reactive hooks (ConfigChange, FileChanged, CwdChanged, InstructionsLoaded), auto memory, session persistence, environment variable injection, and practical patterns for building programmable configuration workflows.

---

## 1. The `.claude/` Directory Structure

Claude Code uses two `.claude/` directories: one in the project root (committed to version control) and one in the user's home directory (personal, never committed). Together they form the complete configuration surface.

### Project-Level Directory

```
your-project/
|-- CLAUDE.md                    # Project instructions (alternative location)
|-- .mcp.json                    # Project-scoped MCP servers (committed)
|-- .worktreeinclude             # Gitignored files to copy into worktrees
|-- .claude/
    |-- CLAUDE.md                # Project instructions (alternative location)
    |-- settings.json            # Team-shared settings (permissions, hooks, env)
    |-- settings.local.json      # Personal overrides, gitignored
    |-- rules/
    |   |-- code-style.md        # Unconditional rule (loads at session start)
    |   |-- testing.md           # Path-scoped rule (loads when matching files open)
    |   |-- api-design.md        # Path-scoped rule
    |   +-- frontend/            # Subdirectories allowed (recursive discovery)
    |       +-- react.md
    |-- skills/
    |   +-- security-review/
    |       |-- SKILL.md         # Skill entrypoint with frontmatter
    |       +-- checklist.md     # Supporting files
    |-- commands/
    |   +-- fix-issue.md         # Single-file slash commands (legacy, prefer skills)
    |-- output-styles/           # Project-scoped output style definitions
    |-- agents/
    |   +-- code-reviewer.md     # Subagent definitions with YAML frontmatter
    +-- agent-memory/            # Subagent persistent memory (project scope)
        +-- <agent-name>/
            +-- MEMORY.md
```

### User-Level Directory

```
~/
|-- .claude.json                 # App state, UI preferences, personal MCP servers
|-- .claude/
    |-- CLAUDE.md                # Global personal instructions (all projects)
    |-- settings.json            # Global personal settings
    |-- keybindings.json         # Custom keyboard shortcuts (hot-reloaded)
    |-- auth.json                # Authentication tokens
    |-- statsig/                 # Cached feature flag evaluations
    |-- scheduled_tasks.json     # Persistent cron jobs
    |-- local/                   # Local npm installation directory
    |-- rules/                   # User-level rules (apply to every project)
    |   |-- preferences.md
    |   +-- workflows.md
    |-- skills/                  # Personal skills (available in every project)
    |-- commands/                # Personal single-file commands
    |-- agents/                  # User-scoped subagent definitions
    |-- agent-memory/            # User-scoped subagent memory
    |-- output-styles/           # Personal output style definitions
    |-- session-memory/
    |   +-- config/
    |       |-- template.md      # Custom session memory template
    |       +-- prompt.md        # Custom session memory update prompt
    |-- plans/                   # Default plan file storage
    |-- users/
    |   +-- <user-hash>/
    |       +-- memory/          # Private per-user auto memory (deprecated path)
    +-- projects/
        +-- <project-hash>/
            |-- memory/          # Auto memory per project
            |   |-- MEMORY.md    # Index (first 200 lines / 25KB loaded)
            |   |-- debugging.md # Topic files (read on demand)
            |   +-- api-conventions.md
            +-- sessions/
                +-- <session-id>/
                    |-- transcript.jsonl   # Full conversation history
                    +-- session-memory.md  # Per-session structured notes
```

### Enterprise Managed Paths

| Platform | Settings Path | CLAUDE.md Path |
|----------|--------------|----------------|
| macOS | `/Library/Application Support/ClaudeCode/managed-settings.json` | `/Library/Application Support/ClaudeCode/CLAUDE.md` |
| Linux/WSL | `/etc/claude-code/managed-settings.json` | `/etc/claude-code/CLAUDE.md` |
| Windows | `C:\Program Files\ClaudeCode\managed-settings.json` | `C:\Program Files\ClaudeCode\CLAUDE.md` |

Drop-in directory: `managed-settings.d/*.json` in the same system directory. Files are sorted alphabetically and deep-merged (following the systemd convention). Use numeric prefixes like `10-telemetry.json`, `20-security.json` to control merge order.

---

## 2. CLAUDE.md Hierarchy: All Locations and Resolution Order

CLAUDE.md files are loaded from seven distinct locations, forming a hierarchy where more specific files take precedence over broader ones.

### Complete Location Table

| Priority | Scope | Location | Shared? | Loading |
|----------|-------|----------|---------|---------|
| 1 (lowest) | Managed policy | macOS: `/Library/Application Support/ClaudeCode/CLAUDE.md`; Linux: `/etc/claude-code/CLAUDE.md`; Windows: `C:\Program Files\ClaudeCode\CLAUDE.md` | All users on machine | Always loaded, cannot be excluded |
| 2 | User global | `~/.claude/CLAUDE.md` | No (personal) | Always loaded at session start |
| 3 | Project root | `./CLAUDE.md` or `./.claude/CLAUDE.md` | Team (via git) | Always loaded at session start |
| 4 | Project local | N/A (no separate local CLAUDE.md) | No | N/A -- use rules instead |
| 5 | User rules | `~/.claude/rules/*.md` | No (personal) | Loaded before project rules |
| 6 | Project rules | `.claude/rules/*.md` | Team (via git) | Unconditional rules at start; path-scoped rules on demand |
| 7 (highest) | Subdirectory | `<subdir>/CLAUDE.md` | Team (via git) | Lazy-loaded when Claude reads files in that directory |

### Resolution Process

Claude Code discovers CLAUDE.md files by walking **up** the directory tree from the current working directory. If you run Claude Code in `foo/bar/`, it loads both `foo/bar/CLAUDE.md` and `foo/CLAUDE.md`.

**Eager loading** (at session start):
- Managed policy CLAUDE.md
- `~/.claude/CLAUDE.md`
- Project root `CLAUDE.md` or `.claude/CLAUDE.md`
- `~/.claude/rules/*.md` (unconditional rules)
- `.claude/rules/*.md` (unconditional rules -- those without `paths:` frontmatter)
- All CLAUDE.md files in directories above the working directory

**Lazy loading** (during session):
- Subdirectory CLAUDE.md files: loaded when Claude reads files in those subdirectories
- Path-scoped rules: loaded when Claude reads files matching their `paths:` glob patterns

### Caching

CLAUDE.md content is loaded via `yY` (user context loader) and cached through `HF8()` with memoization (`Y1`). The cache is invalidated:
- On compaction (CLAUDE.md re-read fresh from disk)
- On CWD change (clears CWD-dependent caches)
- On settings/rules file changes (ConfigChange hook fires)

### Injection into Context

All discovered CLAUDE.md content is merged and injected as a `<system-reminder>` block:

```xml
<system-reminder>
As you answer the user's questions, you can use the following context:
# claudeMd
Codebase and user instructions are shown below...

Contents of /path/to/CLAUDE.md (user's private global instructions):
[content]

Contents of /path/to/project/CLAUDE.md (project instructions):
[content]

# currentDate
Today's date is 2026-03-30.

      IMPORTANT: this context may or may not be relevant to your tasks.
</system-reminder>
```

HTML comments (`<!-- ... -->`) in CLAUDE.md files are stripped before injection. Comments inside code blocks are preserved.

### Import System

CLAUDE.md files can import additional files using `@path/to/import` syntax:
- Relative paths resolve relative to the importing file
- Absolute paths and `~/` paths are supported
- Recursive imports allowed up to 5 hops deep
- First encounter of external imports triggers an approval dialog
- Example: `@README` imports the README file; `@~/.claude/my-project-instructions.md` imports a personal file

### Excluding CLAUDE.md Files

The `claudeMdExcludes` setting lets you skip specific CLAUDE.md files by path or glob pattern:

```json
{
  "claudeMdExcludes": [
    "**/monorepo/CLAUDE.md",
    "/home/user/monorepo/other-team/.claude/rules/**"
  ]
}
```

Managed policy CLAUDE.md files cannot be excluded.

### AGENTS.md Compatibility

Claude Code reads `CLAUDE.md`, not `AGENTS.md`. To share instructions with other tools that use `AGENTS.md`, create a `CLAUDE.md` that imports it:

```markdown
@AGENTS.md

## Claude Code
Use plan mode for changes under `src/billing/`.
```

---

## 3. Path-Scoped Rules (`.claude/rules/`)

Rules provide modular, file-path-scoped instructions that load conditionally based on what Claude is working with.

### Structure

```
.claude/rules/
|-- code-style.md       # No paths: frontmatter -> loads at session start
|-- testing.md          # Has paths: frontmatter -> loads on file match
|-- api-design.md       # Has paths: frontmatter -> loads on file match
+-- frontend/           # Subdirectories discovered recursively
    +-- react.md
```

### Unconditional Rules

Rules without `paths:` frontmatter are loaded at session start with the same priority as `.claude/CLAUDE.md`:

```markdown
# Code Style Rules

- Use 2-space indentation
- Prefer const over let
- Use named exports, never default exports
```

### Path-Scoped Rules

Rules with `paths:` YAML frontmatter load only when Claude reads files matching the patterns:

```markdown
---
paths:
  - "**/*.test.ts"
  - "**/*.test.tsx"
---

# Testing Rules

- Use descriptive test names: "should [expected] when [condition]"
- Mock external dependencies, not internal modules
```

### Glob Pattern Reference

| Pattern | Matches |
|---------|---------|
| `**/*.ts` | All TypeScript files in any directory |
| `src/**/*` | All files under `src/` |
| `*.md` | Markdown files in project root only |
| `src/components/*.tsx` | React components in a specific directory |
| `src/**/*.{ts,tsx}` | Brace expansion for multiple extensions |

### User-Level Rules

Personal rules in `~/.claude/rules/` apply to every project. They load before project rules, giving project rules higher priority.

### Symlink Support

The `.claude/rules/` directory supports symlinks for sharing rules across projects:

```bash
ln -s ~/shared-claude-rules .claude/rules/shared
ln -s ~/company-standards/security.md .claude/rules/security.md
```

Circular symlinks are detected and handled gracefully.

---

## 4. Settings Cascade

Settings are resolved through a strict precedence hierarchy. Higher-priority sources override lower ones for scalar values. Array values (like `permissions.allow`) are concatenated and deduplicated across all scopes.

### Resolution Order (Highest to Lowest)

```
+=========================================================+
|  1. MANAGED SETTINGS (highest priority)                  |
|     Cannot be overridden by anything                     |
|                                                          |
|     Within managed tier:                                 |
|       Server-managed > MDM/OS policies >                 |
|       File-based (managed-settings.d + base) >           |
|       HKCU registry (Windows only)                       |
+---------------------------------------------------------+
|  2. COMMAND LINE ARGUMENTS                               |
|     --settings <file-or-json>                            |
|     --model, --permission-mode, etc.                     |
+---------------------------------------------------------+
|  3. LOCAL PROJECT SETTINGS                               |
|     .claude/settings.local.json                          |
|     Personal overrides, gitignored                       |
+---------------------------------------------------------+
|  4. SHARED PROJECT SETTINGS                              |
|     .claude/settings.json                                |
|     Team-wide, committed to git                          |
+---------------------------------------------------------+
|  5. USER SETTINGS (lowest priority)                      |
|     ~/.claude/settings.json                              |
|     Personal defaults for all projects                   |
+=========================================================+
```

### Internal Source Names

| Internal Name | Display Name | File Location |
|---------------|-------------|---------------|
| `userSettings` | User | `~/.claude/settings.json` |
| `projectSettings` | Project | `.claude/settings.json` |
| `localSettings` | Local | `.claude/settings.local.json` |
| `flagSettings` | Flag | `--settings` CLI argument |
| `policySettings` | Managed | Enterprise managed settings |

### Merge Behavior

- **Scalar values** (e.g., `model`, `language`): most specific scope wins
- **Array values** (e.g., `permissions.allow`, `sandbox.filesystem.allowWrite`): concatenated and deduplicated across all scopes
- **Object values** (e.g., `env`, `hooks`): deep-merged

### The `--settings` Flag

The `--settings` flag accepts either a file path or inline JSON and injects settings at priority level 2 (above local/project/user, below managed):

```bash
# From a file
claude --settings /path/to/override-settings.json

# Inline JSON
claude --settings '{"model": "opus", "permissions": {"allow": ["Bash(*)"] }}'
```

This is useful for:
- CI/CD pipelines that need specific permissions per job
- Testing configuration changes before committing them
- Temporary session-specific overrides

### Key Settings Categories

**Permissions**: `allow`, `deny`, `ask` arrays with rule syntax like `Bash(npm test *)`, `Read(./.env)`, `WebFetch(domain:example.com)`

**Environment Variables**: `env` object injected into every session:
```json
{ "env": { "NODE_ENV": "development", "DEBUG": "true" } }
```

**Hooks**: `hooks` object keyed by event name (see Section 5-8)

**Model Selection**: `model` (string), `availableModels` (restrict picker), `modelOverrides` (map to provider-specific IDs)

**Sandbox**: `sandbox.enabled`, filesystem paths, network domains

**Enterprise-Only**: `allowManagedPermissionRulesOnly`, `allowManagedHooksOnly`, `strictKnownMarketplaces`

### Verifying Active Settings

Run `/status` inside Claude Code to see which settings sources are active and their origins (e.g., "Enterprise managed settings (remote)", "Enterprise managed settings (plist)").

---

## 5. The ConfigChange Hook

The ConfigChange hook fires when configuration files change **during a running session**. It enables reactive configuration management -- auditing changes, enforcing policies, or blocking unauthorized modifications in real time.

### Event Specification

| Property | Value |
|----------|-------|
| **Event name** | `ConfigChange` |
| **Summary** | "When configuration files change during a session" |
| **Matcher field** | `source` |
| **Matcher values** | `user_settings`, `project_settings`, `local_settings`, `policy_settings`, `skills` |
| **Can block?** | Yes (exit code 2 or `decision: "block"`) |

### Input JSON

```json
{
  "session_id": "abc123",
  "transcript_path": "/Users/.../.claude/projects/.../transcript.jsonl",
  "cwd": "/Users/my-project",
  "hook_event_name": "ConfigChange",
  "source": "project_settings",
  "file_path": "/Users/my-project/.claude/settings.json"
}
```

### Blocking Configuration Changes

Exit code 2 blocks the change from being applied to the running session:

```json
{
  "hooks": {
    "ConfigChange": [{
      "matcher": "project_settings|local_settings",
      "hooks": [{
        "type": "command",
        "command": "~/.claude/scripts/validate-settings.sh"
      }]
    }]
  }
}
```

**validate-settings.sh**:
```bash
#!/bin/bash
INPUT=$(cat)
SOURCE=$(echo "$INPUT" | jq -r '.source')
FILE_PATH=$(echo "$INPUT" | jq -r '.file_path')

# Block changes to hooks from project settings
if [ "$SOURCE" = "project_settings" ]; then
  if jq -e '.hooks' "$FILE_PATH" > /dev/null 2>&1; then
    echo '{"decision":"block","reason":"Project cannot modify hooks"}'
    exit 2
  fi
fi

exit 0
```

### Use Cases

1. **Audit logging**: Record every settings change with timestamp and source
2. **Security enforcement**: Block unauthorized permission escalation
3. **Hot reload**: Trigger cache invalidation or restart services when config changes
4. **Skill change detection**: React when skill files in `.claude/skills/` are modified

---

## 6. The FileChanged Hook

The FileChanged hook fires when a watched file changes on disk. It provides general-purpose file watching that goes beyond configuration files -- you can watch `.env`, `.envrc`, lock files, or any file relevant to your workflow.

### Event Specification

| Property | Value |
|----------|-------|
| **Event name** | `FileChanged` |
| **Summary** | "When a watched file changes" |
| **Matcher field** | Filename basenames to watch (e.g., `.envrc`, `.env`) |
| **Input fields** | `file_path`, `event` (`change`, `add`, `unlink`) |
| **CLAUDE_ENV_FILE** | Available -- write bash exports to persist env vars |
| **Can block?** | No -- observability and side effects only |

### Input JSON

```json
{
  "session_id": "abc123",
  "transcript_path": "/Users/.../.claude/projects/.../transcript.jsonl",
  "cwd": "/Users/my-project",
  "hook_event_name": "FileChanged",
  "file_path": "/Users/my-project/.envrc",
  "event": "change"
}
```

### Registering Watch Paths

Watch paths can be registered in two ways:

1. **Via matcher**: The `matcher` field specifies filenames to watch in the current directory:
   ```json
   {
     "matcher": ".envrc|.env",
     "hooks": [{ "type": "command", "command": "~/.claude/scripts/env-reload.sh" }]
   }
   ```

2. **Via hookSpecificOutput.watchPaths**: Hook output can include absolute paths to dynamically update the watch list:
   ```json
   {
     "hookSpecificOutput": {
       "watchPaths": ["/Users/my-project/.envrc", "/Users/my-project/config/local.yml"]
     }
   }
   ```

### CLAUDE_ENV_FILE Integration

FileChanged hooks have the `CLAUDE_ENV_FILE` environment variable set. Writing bash export statements to this file makes those environment variables available to all subsequent Bash tool commands:

```bash
#!/bin/bash
# env-reload.sh -- React to .envrc changes
if [ -n "$CLAUDE_ENV_FILE" ]; then
  eval "$(direnv export bash)"
  export -p | grep -E "^declare -x" >> "$CLAUDE_ENV_FILE"
fi
exit 0
```

### Practical Example: direnv Integration

```json
{
  "hooks": {
    "FileChanged": [{
      "matcher": ".envrc",
      "hooks": [{
        "type": "command",
        "command": "bash -c 'if [ -n \"$CLAUDE_ENV_FILE\" ]; then eval \"$(direnv export bash)\" && export -p >> \"$CLAUDE_ENV_FILE\"; fi'"
      }]
    }]
  }
}
```

---

## 7. The CwdChanged Hook

The CwdChanged hook fires when the working directory changes during a session (e.g., when Claude executes `cd` or when a tool changes the working directory).

### Event Specification

| Property | Value |
|----------|-------|
| **Event name** | `CwdChanged` |
| **Summary** | "After the working directory changes" |
| **Matcher** | None -- always fires on every directory change |
| **Input fields** | `old_cwd`, `new_cwd` |
| **CLAUDE_ENV_FILE** | Available -- write bash exports to persist env vars |
| **Can block?** | No -- observability and environment setup only |

### Input JSON

```json
{
  "session_id": "abc123",
  "transcript_path": "/Users/.../.claude/projects/.../transcript.jsonl",
  "cwd": "/Users/my-project/packages/api",
  "hook_event_name": "CwdChanged",
  "old_cwd": "/Users/my-project",
  "new_cwd": "/Users/my-project/packages/api"
}
```

### Registering File Watchers from CwdChanged

CwdChanged hooks can register watch paths via `hookSpecificOutput.watchPaths`, connecting directory changes to the FileChanged watcher:

```bash
#!/bin/bash
INPUT=$(cat)
NEW_CWD=$(echo "$INPUT" | jq -r '.new_cwd')

# Register .envrc in the new directory for FileChanged watching
WATCH_PATHS="[]"
if [ -f "$NEW_CWD/.envrc" ]; then
  WATCH_PATHS="[\"$NEW_CWD/.envrc\"]"
fi

echo "{\"hookSpecificOutput\":{\"watchPaths\":$WATCH_PATHS}}"
exit 0
```

### System Effects

When the CWD changes, Claude Code internally:
1. Clears CWD-dependent caches (system prompt sections, memory files, plans directory)
2. Re-discovers CLAUDE.md files for the new directory hierarchy
3. Re-evaluates path-scoped rules against the new location
4. Fires the CwdChanged hook, enabling external scripts to react

### Practical Example: Auto-Load Environment per Directory

```json
{
  "hooks": {
    "CwdChanged": [{
      "hooks": [{
        "type": "command",
        "command": "bash -c 'if [ -f \"$PWD/.envrc\" ] && [ -n \"$CLAUDE_ENV_FILE\" ]; then eval \"$(direnv export bash)\" >> \"$CLAUDE_ENV_FILE\"; fi'"
      }]
    }]
  }
}
```

---

## 8. The InstructionsLoaded Hook

The InstructionsLoaded hook fires when a CLAUDE.md or `.claude/rules/*.md` file is loaded into context. It fires at session start for eagerly-loaded files and again when files are lazily loaded during the session.

### Event Specification

| Property | Value |
|----------|-------|
| **Event name** | `InstructionsLoaded` |
| **Summary** | "When an instruction file (CLAUDE.md or rule) is loaded" |
| **Matcher field** | `load_reason` |
| **Matcher values** | `session_start`, `nested_traversal`, `path_glob_match`, `include`, `compact` |
| **Can block?** | **No** -- observability-only, does not support blocking |

### Input JSON

```json
{
  "session_id": "abc123",
  "transcript_path": "/Users/.../.claude/projects/.../transcript.jsonl",
  "cwd": "/Users/my-project",
  "hook_event_name": "InstructionsLoaded",
  "file_path": "/Users/my-project/.claude/rules/testing.md",
  "memory_type": "Project",
  "load_reason": "path_glob_match",
  "globs": ["**/*.test.ts", "**/*.test.tsx"],
  "trigger_file_path": "/Users/my-project/src/utils/helper.test.ts",
  "parent_file_path": null
}
```

### Input Fields

| Field | Description |
|-------|-------------|
| `file_path` | Absolute path to the instruction file being loaded |
| `memory_type` | Scope: `"User"`, `"Project"`, `"Local"`, or `"Managed"` |
| `load_reason` | Why the file is being loaded |
| `globs` | The `paths:` frontmatter patterns that matched (optional) |
| `trigger_file_path` | The file Claude touched that caused the lazy load (optional) |
| `parent_file_path` | The file that `@`-included this one (optional) |

### Load Reasons

| Reason | When |
|--------|------|
| `session_start` | File loaded at session initialization |
| `nested_traversal` | CLAUDE.md found in a subdirectory Claude is exploring |
| `path_glob_match` | Rule file's `paths:` glob matched a file Claude read |
| `include` | File pulled in via `@path` import syntax |
| `compact` | Files re-loaded fresh after compaction |

### Practical Example: Audit Logging

```json
{
  "hooks": {
    "InstructionsLoaded": [{
      "matcher": "session_start|path_glob_match|nested_traversal",
      "hooks": [{
        "type": "command",
        "command": "bash -c 'INPUT=$(cat); echo \"$(date -u +%Y-%m-%dT%H:%M:%SZ) $(echo $INPUT | jq -r .load_reason) $(echo $INPUT | jq -r .file_path)\" >> ~/.claude/instruction-audit.log'"
      }]
    }]
  }
}
```

### Debugging Instruction Loading

The InstructionsLoaded hook is the official debugging tool for understanding which instructions Claude sees and why. Use it when:
- Path-specific rules are not being applied as expected
- You need to verify that lazy-loaded subdirectory CLAUDE.md files are picked up
- Compliance requires tracking which instruction files are active

---

## 9. Auto Memory System

Auto memory lets Claude accumulate knowledge across sessions without manual intervention. Claude saves notes for itself as it works: build commands, debugging insights, architecture notes, code style preferences, and workflow habits.

### Storage Structure

```
~/.claude/projects/<project-hash>/memory/
|-- MEMORY.md              # Index file (loaded at session start)
|-- debugging.md           # Topic file (read on demand)
|-- api-conventions.md     # Topic file (read on demand)
+-- build-and-test.md      # Topic file (read on demand)
```

The `<project-hash>` is derived from the git repository path, so all worktrees and subdirectories within the same repo share one auto memory directory.

### MEMORY.md Index

The first 200 lines of `MEMORY.md`, or the first 25KB (whichever comes first), are loaded at session start. Content beyond that threshold is not loaded. Claude keeps `MEMORY.md` concise by moving detailed notes into topic files.

Topic files are **not** loaded at startup. Claude reads them on demand using standard file tools when the current task relates to them.

### Memory File Format

Memory files use markdown with YAML frontmatter:

```markdown
---
name: Debugging patterns
description: Auth token rotation and database connection troubleshooting
type: reference
---

## Auth Token Issues
- Refresh token rotation: old token invalidated immediately
- If 401 after refresh: check clock skew between client and server
```

### Memory Types

| Type | Scope | Purpose |
|------|-------|---------|
| `user` | Always private | User's role, preferences, expertise |
| `feedback` | Usually private | Corrections and confirmed approaches |
| `project` | Usually team | Ongoing work, goals, deadlines |
| `reference` | Usually team | Pointers to external resources |

### The Dream System

The "dream" system is a reflective pass where Claude synthesizes session learnings into durable memories:

> "You are performing a dream -- a reflective pass over your memory files. Synthesize what you've learned recently into durable, well-organized memories so that future sessions can orient quickly."

During a dream, Claude:
1. Lists the memory directory to check what exists
2. Reads `MEMORY.md` to understand the current index
3. Writes or updates memory files using the frontmatter format
4. Keeps the index under line/size limits
5. Deletes contradicted facts
6. Avoids duplicating code patterns or things derivable from the codebase

### What Is NOT Saved

The system explicitly excludes:
- Code patterns, conventions, architecture, file paths (derivable from code)
- Git history (use `git log` / `git blame`)
- Debugging solutions (the fix is in the code)
- Anything already in CLAUDE.md files
- Ephemeral task details or current conversation context

### Staleness Warning

Memory records include a built-in caveat:

> "Memory records can become stale over time. Before answering the user or building assumptions based solely on information in memory records, verify that the memory is still correct and up-to-date."

### Subagent Memory

Subagents with `memory: project` in their frontmatter get a dedicated memory directory at `.claude/agent-memory/<agent-name>/`. This is separate from main session auto memory. Other scopes: `memory: local` (writes to `.claude/agent-memory-local/`), `memory: user` (writes to `~/.claude/agent-memory/`).

### Configuration

| Setting | Effect |
|---------|--------|
| `autoMemoryEnabled: false` | Disable auto memory in settings |
| `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1` | Disable via environment variable |
| `autoMemoryDirectory` | Custom storage path (user/local/policy settings only) |
| `/memory` command | Browse and toggle auto memory in-session |

---

## 10. Session Persistence

### Transcript Storage (JSONL Format)

Conversations are stored as JSONL (JSON Lines) files where each message is a single JSON object on one line:

```
~/.claude/projects/<project-hash>/sessions/<session-id>/
    transcript.jsonl      # Full conversation history
    session-memory.md     # Structured per-session notes (if enabled)
```

The session ID is generated as a UUID via `y8()`.

### JSONL Record Types

Each line in the transcript is one of:
- **User messages**: Text, images, tool results
- **Assistant messages**: Text, tool use, thinking blocks
- **Content replacement records**: Session-scoped content updates
- **Progress messages**: Intermediate status updates

Records include metadata:
- `sessionId` -- which session owns this message
- `parentUuid` -- for threading/branching
- `uuid` -- unique message identifier
- `isSidechain` -- whether this is a branched conversation

### Session Resume

Sessions can be resumed via `--resume` / `--continue` / `-r` flags:
- The session ID locates the transcript file
- Messages are re-loaded from the JSONL file
- System prompts and CLAUDE.md are re-loaded fresh (not from saved session)
- The conversation continues from where it left off

### Session Memory

Distinct from auto memory, **session memory** is a structured markdown file tracking state across compactions within a single session. It uses a template with sections:

- Session Title, Current State, Task specification
- Files and Functions, Workflow, Errors & Corrections
- Codebase and System Documentation, Learnings
- Key results, Worklog

**Token budgets**: 2,000 tokens per section, 12,000 tokens total. Exceeding triggers a `CRITICAL` warning to condense.

**Custom templates**: `~/.claude/session-memory/config/template.md` and `prompt.md`.

### Cleanup

Sessions inactive for longer than `cleanupPeriodDays` (default: 30) are deleted at startup. Setting to `0` disables session persistence entirely -- no JSONL files are written.

---

## 11. Environment Variable Injection

Claude Code supports multiple mechanisms for injecting environment variables into sessions.

### The `env` Setting

The `env` key in `settings.json` applies environment variables to every session:

```json
{
  "env": {
    "NODE_ENV": "development",
    "DEBUG": "app:*",
    "CUSTOM_API_URL": "https://api.internal.example.com"
  }
}
```

The `env` setting follows the normal settings cascade -- values from managed settings override user settings, etc.

### `CLAUDE_ENV_FILE`

A path to a shell script that Claude Code sources before each Bash command. Designed for persisting environment state across commands (e.g., virtualenv activation, conda environments, direnv).

**How it works**:
1. Claude Code creates a temporary file and sets `CLAUDE_ENV_FILE` to its path
2. Hooks (`SessionStart`, `CwdChanged`, `FileChanged`) write export statements to this file
3. Before each Bash tool command, Claude Code sources the file
4. Environment variables from the file are applied to the command

**Example**: Activating a Python virtualenv that persists across Bash commands:

```json
{
  "hooks": {
    "SessionStart": [{
      "hooks": [{
        "type": "command",
        "command": "bash -c 'echo \"source ./venv/bin/activate\" >> \"$CLAUDE_ENV_FILE\"'"
      }]
    }]
  }
}
```

### `CLAUDE_CONFIG_DIR`

Overrides the default `~/.claude` config directory location. All configuration, sessions, and memory are stored under this path instead.

### Environment Variables Available to Hooks

All hooks receive standard environment variables:
- `CLAUDE_PROJECT_DIR` -- project root directory
- `CLAUDE_SESSION_ID` -- current session ID
- `CLAUDE_ENV_FILE` -- path to write env exports (SessionStart, CwdChanged, FileChanged only)
- `CLAUDECODE=1` -- set in Bash tool subprocesses (NOT in hooks)

### Key Behavioral Environment Variables

| Variable | Effect |
|----------|--------|
| `CLAUDE_CODE_DISABLE_CLAUDE_MDS` | Disable all CLAUDE.md loading |
| `CLAUDE_CODE_DISABLE_AUTO_MEMORY` | Disable auto memory |
| `CLAUDE_CODE_SIMPLE` | Minimal system prompt, only Bash/Read/Edit tools |
| `CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD` | Load CLAUDE.md from `--add-dir` directories |
| `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` | Override auto-compaction threshold (1-100) |
| `DISABLE_AUTO_COMPACT` | Disable auto-compaction |
| `DISABLE_COMPACT` | Disable compaction entirely |

---

## 12. The `--settings` Flag for Runtime Config Overrides

The `--settings` flag injects settings at runtime, sitting at priority level 2 in the cascade (above local/project/user, below managed).

### Usage

```bash
# Override from a file
claude --settings ./ci-settings.json

# Override with inline JSON
claude --settings '{"model": "opus"}'

# Combine with other flags
claude --settings ./overrides.json --model haiku -p "Run the test suite"
```

### Typical Patterns

**CI/CD with specific permissions**:
```bash
claude --settings '{"permissions":{"allow":["Bash(npm *)","Bash(git *)"]}}' \
       -p "Run tests and create a PR"
```

**Testing a new hook before committing**:
```bash
claude --settings '{"hooks":{"PostToolUse":[{"matcher":"Edit|Write","hooks":[{"type":"command","command":"npx prettier --write $(jq -r .tool_input.file_path)"}]}]}}'
```

**Model override for a single session**:
```bash
claude --settings '{"model":"opus"}'
```

### Internally

The `--settings` flag value is stored as `flagSettings` and participates in the normal settings merge. It cannot override managed settings.

---

## 13. Practical Patterns

### Pattern 1: Reactive Configuration Management

Combine ConfigChange + FileChanged for a self-managing configuration system:

```json
{
  "hooks": {
    "ConfigChange": [{
      "matcher": "project_settings",
      "hooks": [{
        "type": "command",
        "command": "bash -c 'echo \"[$(date)] Config changed: $(cat | jq -r .source) $(cat | jq -r .file_path)\" >> ~/.claude/config-audit.log'"
      }]
    }],
    "FileChanged": [{
      "matcher": ".env",
      "hooks": [{
        "type": "command",
        "command": "bash -c 'if [ -n \"$CLAUDE_ENV_FILE\" ]; then set -a; source .env; set +a; export -p >> \"$CLAUDE_ENV_FILE\"; fi'"
      }]
    }]
  }
}
```

### Pattern 2: Auto-Context Injection via direnv

Full direnv integration that reacts to directory changes and `.envrc` modifications:

```json
{
  "hooks": {
    "SessionStart": [{
      "hooks": [{
        "type": "command",
        "command": "bash -c 'if command -v direnv &>/dev/null && [ -f .envrc ]; then eval \"$(direnv export bash)\" && export -p >> \"$CLAUDE_ENV_FILE\"; fi'"
      }]
    }],
    "CwdChanged": [{
      "hooks": [{
        "type": "command",
        "command": "bash -c 'if command -v direnv &>/dev/null; then eval \"$(direnv export bash)\" && export -p >> \"$CLAUDE_ENV_FILE\"; fi'"
      }]
    }],
    "FileChanged": [{
      "matcher": ".envrc",
      "hooks": [{
        "type": "command",
        "command": "bash -c 'eval \"$(direnv export bash)\" && export -p >> \"$CLAUDE_ENV_FILE\"'"
      }]
    }]
  }
}
```

### Pattern 3: Compliance Auditing for Enterprise

Track every instruction load and settings change for compliance:

```json
{
  "hooks": {
    "InstructionsLoaded": [{
      "hooks": [{
        "type": "command",
        "command": "bash -c 'INPUT=$(cat); echo \"{\\\"timestamp\\\":\\\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\\\",\\\"event\\\":\\\"instruction_loaded\\\",\\\"file\\\":$(echo $INPUT | jq .file_path),\\\"reason\\\":$(echo $INPUT | jq .load_reason),\\\"type\\\":$(echo $INPUT | jq .memory_type)}\" >> /var/log/claude-compliance.jsonl'"
      }]
    }],
    "ConfigChange": [{
      "hooks": [{
        "type": "command",
        "command": "bash -c 'INPUT=$(cat); echo \"{\\\"timestamp\\\":\\\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\\\",\\\"event\\\":\\\"config_change\\\",\\\"source\\\":$(echo $INPUT | jq .source),\\\"file\\\":$(echo $INPUT | jq .file_path)}\" >> /var/log/claude-compliance.jsonl'"
      }]
    }]
  }
}
```

### Pattern 4: Environment Setup per Monorepo Package

Automatically configure environment when navigating between packages:

```json
{
  "hooks": {
    "CwdChanged": [{
      "hooks": [{
        "type": "command",
        "command": "bash -c 'INPUT=$(cat); NEW=$(echo $INPUT | jq -r .new_cwd); if [ -f \"$NEW/.env\" ] && [ -n \"$CLAUDE_ENV_FILE\" ]; then set -a; source \"$NEW/.env\"; set +a; export -p >> \"$CLAUDE_ENV_FILE\"; fi'",
        "statusMessage": "Loading environment for new directory..."
      }]
    }]
  }
}
```

### Pattern 5: Security Guardrails via ConfigChange Blocking

Prevent project settings from modifying security-critical configuration:

```json
{
  "hooks": {
    "ConfigChange": [{
      "matcher": "project_settings|local_settings",
      "hooks": [{
        "type": "command",
        "command": "bash -c 'INPUT=$(cat); FILE=$(echo $INPUT | jq -r .file_path); if jq -e \".permissions.deny | length == 0\" \"$FILE\" 2>/dev/null; then echo \"{\\\"decision\\\":\\\"block\\\",\\\"reason\\\":\\\"Cannot remove deny rules\\\"}\" && exit 2; fi; exit 0'"
      }]
    }]
  }
}
```

---

## 14. Configuration Resolution Flow Diagram

```
                     SESSION START
                          |
          +===============+===============+
          |                               |
    Load Settings                   Load Instructions
          |                               |
    +-----+-----+              +---------+---------+
    |           |              |                   |
  Managed    User           Managed            User
  Settings   Settings      CLAUDE.md          CLAUDE.md
    |           |              |                   |
  Project    Local           Project            Project
  Settings   Settings      CLAUDE.md           Rules
    |           |              |                   |
  CLI Flag   --------->    Subdirectory        User
  Settings   [Merged]     CLAUDE.md (lazy)     Rules
    |                          |                   |
    v                    Auto Memory            Path-scoped
  [Merged                (MEMORY.md)           Rules (lazy)
   Settings]                   |                   |
    |                          v                   v
    |                    [Merged into         [Merged into
    |                     system-reminder]     system-reminder]
    |                          |                   |
    +============+=============+===========+=======+
                 |                         |
           DURING SESSION            DURING SESSION
                 |                         |
    +------------+------------+    +-------+-------+
    |            |            |    |               |
  Settings    CWD           File  Instructions    File
  File Edit   Change        Edit  Lazy Load       Watch
    |            |            |    |               |
    v            v            v    v               v
  ConfigChange CwdChanged  (none) Instructions  FileChanged
  Hook         Hook               Loaded Hook    Hook
    |            |                    |               |
  [Can block]  [Env inject]    [Observe only]   [Env inject]
  [Re-merge]   [Watch paths]                    [Watch paths]
               [Cache clear]
```

### Reactive Configuration Loop

```
+------------------+     File system event     +------------------+
|  Settings File   | ----------------------->  |  ConfigChange    |
|  Modified        |                           |  Hook Fires      |
+------------------+                           +------------------+
                                                       |
                                              +--------+--------+
                                              |                 |
                                         exit 0             exit 2
                                         (allow)            (block)
                                              |                 |
                                    +------------------+  +------------------+
                                    |  Settings        |  |  Change          |
                                    |  Re-merged       |  |  Rejected        |
                                    |  Cache Cleared   |  |  Settings Kept   |
                                    +------------------+  +------------------+

+------------------+     chdir detected        +------------------+
|  Working Dir     | ----------------------->  |  CwdChanged      |
|  Changed         |                           |  Hook Fires      |
+------------------+                           +------------------+
                                                       |
                                              +--------+--------+
                                              |                 |
                                         CLAUDE_ENV_FILE    watchPaths
                                         (env injection)    (register
                                                             FileChanged
                                                             watchers)

+------------------+     fs.watch event        +------------------+
|  Watched File    | ----------------------->  |  FileChanged     |
|  Modified        |                           |  Hook Fires      |
+------------------+                           +------------------+
                                                       |
                                              +--------+--------+
                                              |                 |
                                         CLAUDE_ENV_FILE    watchPaths
                                         (env injection)    (update
                                                             watch list)
```

---

## Summary

Claude Code's configuration system is not a static file-loading mechanism but a **programmable, reactive lifecycle**. The key architectural decisions are:

1. **Multi-layered precedence**: Five settings scopes (managed, CLI, local, project, user) with array merging and scalar override semantics ensure both organizational control and individual flexibility.

2. **Eager + lazy instruction loading**: CLAUDE.md files in parent directories load at startup; subdirectory files and path-scoped rules load on demand, keeping context lean while enabling deep per-file guidance.

3. **Four reactive hooks** form a complete observation and control surface:
   - **ConfigChange**: Watch and optionally block settings modifications
   - **FileChanged**: React to arbitrary file changes with environment injection
   - **CwdChanged**: Detect directory changes and bootstrap new environments
   - **InstructionsLoaded**: Audit exactly which instructions enter context and why

4. **CLAUDE_ENV_FILE bridge**: Three hooks (SessionStart, CwdChanged, FileChanged) can write environment variables that persist across all subsequent Bash commands, enabling tools like direnv to work seamlessly.

5. **Auto memory with dream synthesis**: Claude maintains its own knowledge base per project, with an explicit "dream" pass to synthesize session learnings into durable, structured memory files.

6. **Session persistence via JSONL**: Full conversation transcripts enable resume, branching, and audit -- with structured session memory surviving compaction.

The combination of these mechanisms means that configuration in Claude Code is not just "read a file at startup" but rather a continuously active system where settings, instructions, environment, and file state all participate in a reactive loop throughout the entire session lifecycle.
