# Claude Code Tool System Architecture

> Analysis of `@anthropic-ai/claude-code` v2.1.83
> Source: `sdk-tools.d.ts` (type definitions), `cli.js` (bundled runtime), example settings, hooks

---

## Table of Contents

1. [Overview](#1-overview)
2. [Complete Tool Catalog](#2-complete-tool-catalog)
3. [Tool Classification](#3-tool-classification)
4. [Tool Input/Output Schemas](#4-tool-inputoutput-schemas)
5. [Permission Model](#5-permission-model)
6. [Tool Execution Flow](#6-tool-execution-flow)
7. [Sandboxing Architecture](#7-sandboxing-architecture)
8. [MCP Tool Integration](#8-mcp-tool-integration)
9. [Plugin and Skill Integration](#9-plugin-and-skill-integration)
10. [Hooks System](#10-hooks-system)
11. [Tool Validation](#11-tool-validation)
12. [Tool Result Handling](#12-tool-result-handling)
13. [Deferred Tool Loading](#13-deferred-tool-loading)

---

## 1. Overview

Claude Code's tool system is a structured framework that mediates every action the AI agent takes on the user's machine. Each tool has:

- A **name** (e.g., `Bash`, `Edit`, `Glob`)
- An **input schema** (Zod-backed, converted to JSON Schema for the API)
- An **output schema** (typed data returned after execution)
- A **permission check** (`checkPermissions`) that determines if the tool can run
- A **call function** that executes the tool's logic
- **Rendering functions** for displaying tool use/results in the UI
- **Metadata flags** (`isReadOnly`, `isConcurrencySafe`, `isDestructive`, `isOpenWorld`, `isEnabled`)

The system distinguishes between:
- **Built-in tools** (shipped with Claude Code)
- **MCP tools** (provided by MCP servers, prefixed `mcp__<server>__<tool>`)
- **Skill/Plugin tools** (loaded from SKILL.md files and plugin directories)
- **Deferred tools** (schema loaded lazily via `ToolSearch` to save context window)

---

## 2. Complete Tool Catalog

### 2.1 Core Built-in Tools

| Tool Name | Variable in cli.js | Category | Read-Only | Needs Approval |
|---|---|---|---|---|
| `Bash` | `E7` | Execution | No | Yes (unless sandboxed + autoAllow) |
| `Read` (FileRead) | `r7` | File Operations | Yes | No |
| `Edit` (FileEdit) | `Nq` | File Operations | No | Yes (edits require read first) |
| `Write` (FileWrite) | `zK` | File Operations | No | Yes |
| `Glob` | `T_` | Search | Yes | No |
| `Grep` | `I9` | Search | Yes | No |
| `Agent` (Task) | `aq` | Task Management | Yes* | Auto-allow (delegates) |
| `TodoWrite` | - | Task Management | No | No |
| `WebFetch` | `o$` | Web | Yes | No |
| `WebSearch` | `h2` | Web | Yes | No |
| `NotebookEdit` | `FX` | File Operations | No | Yes |
| `ToolSearch` | `XJ` | Navigation | Yes | No |
| `AskUserQuestion` | - | User Interaction | Yes | No |
| `Config` | - | Configuration | No | No |
| `TaskOutput` | `bT` | Task Management | Yes | No |
| `TaskStop` | `Pb` | Task Management | No | No |
| `ExitPlanMode` | - | Plan Mode | No | No |
| `SendMessage` | `qD` | Team Communication | No | No |
| `EnterWorktree` | - | Git Worktree | No | No |
| `ExitWorktree` | - | Git Worktree | No | No |
| `Skill` | - | Navigation | Yes | No |
| `StructuredOutput` | `IP` | Output | Yes | No |

*Agent is marked `isReadOnly: true` because it delegates work; the sub-agent's tools handle mutations.

### 2.2 MCP Tools

| Tool Name | Category |
|---|---|
| `ListMcpResources` | MCP Resource Discovery |
| `ReadMcpResource` | MCP Resource Access |
| `SubscribeMcpResource` | MCP Resource Subscription |
| `UnsubscribeMcpResource` | MCP Resource Subscription |
| `SubscribePolling` | MCP Polling |
| `UnsubscribePolling` | MCP Polling |
| `mcp__<server>__<tool>` | Dynamic MCP Tools |

### 2.3 Special/Internal Tools

| Tool Name | Purpose |
|---|---|
| `EnterPlanMode` | Triggers plan mode (internal) |
| `CronCreate` | Schedule recurring tasks |
| `CronList` | List scheduled tasks |
| `CronDelete` | Remove scheduled tasks |

---

## 3. Tool Classification

### By Safety Level

```
Safe (Read-Only, No Approval)     Guarded (Write, Approval Required)     Dangerous (Execution)
-----------------------------     -----------------------------------     ---------------------
Read (FileRead)                   Edit (FileEdit)                         Bash
Glob                              Write (FileWrite)                       Agent (delegates)
Grep                              NotebookEdit
ToolSearch                        Config (set operations)
WebFetch
WebSearch
AskUserQuestion
TodoWrite
TaskOutput
```

### By Concurrency Safety

```
Concurrency-Safe                  NOT Concurrency-Safe
(can run in parallel)             (must serialize)
-----------------                 --------------------
Read, Glob, Grep                  Edit, Write
Agent, ToolSearch                 NotebookEdit
WebFetch, WebSearch               Bash
AskUserQuestion
TodoWrite
```

### By Category

```mermaid
graph TD
    Tools[Claude Code Tools]

    Tools --> FileOps[File Operations]
    Tools --> Search[Search & Navigation]
    Tools --> Exec[Execution]
    Tools --> Web[Web Access]
    Tools --> TaskMgmt[Task Management]
    Tools --> UserInt[User Interaction]
    Tools --> MCP[MCP Integration]
    Tools --> GitOps[Git Operations]
    Tools --> Config[Configuration]

    FileOps --> Read[Read]
    FileOps --> Edit[Edit]
    FileOps --> Write[Write]
    FileOps --> NotebookEdit[NotebookEdit]

    Search --> Glob[Glob]
    Search --> Grep[Grep]
    Search --> ToolSearch[ToolSearch]
    Search --> Skill[Skill]

    Exec --> Bash[Bash]

    Web --> WebFetch[WebFetch]
    Web --> WebSearch[WebSearch]

    TaskMgmt --> Agent[Agent]
    TaskMgmt --> TodoWrite[TodoWrite]
    TaskMgmt --> TaskOutput[TaskOutput]
    TaskMgmt --> TaskStop[TaskStop]
    TaskMgmt --> ExitPlanMode[ExitPlanMode]
    TaskMgmt --> SendMessage[SendMessage]

    UserInt --> AskUserQuestion[AskUserQuestion]

    MCP --> ListMcpResources[ListMcpResources]
    MCP --> ReadMcpResource[ReadMcpResource]
    MCP --> SubscribeMcpResource[SubscribeMcpResource]
    MCP --> UnsubscribeMcpResource[UnsubscribeMcpResource]
    MCP --> SubscribePolling[SubscribePolling]
    MCP --> UnsubscribePolling[UnsubscribePolling]

    GitOps --> EnterWorktree[EnterWorktree]
    GitOps --> ExitWorktree[ExitWorktree]

    Config --> ConfigTool[Config]
```

---

## 4. Tool Input/Output Schemas

### 4.1 Bash

**Input (`BashInput`)**
| Field | Type | Required | Description |
|---|---|---|---|
| `command` | `string` | Yes | The command to execute |
| `timeout` | `number` | No | Timeout in ms (max 600000) |
| `description` | `string` | No | Human-readable description of what the command does |
| `run_in_background` | `boolean` | No | Run in background, read output later |
| `dangerouslyDisableSandbox` | `boolean` | No | Override sandbox mode |

**Output (`BashOutput`)**
| Field | Type | Description |
|---|---|---|
| `stdout` | `string` | Standard output |
| `stderr` | `string` | Standard error |
| `interrupted` | `boolean` | Whether command was interrupted |
| `isImage` | `boolean?` | Stdout contains image data |
| `backgroundTaskId` | `string?` | ID if running in background |
| `backgroundedByUser` | `boolean?` | User pressed Ctrl+B |
| `assistantAutoBackgrounded` | `boolean?` | Auto-backgrounded by assistant mode |
| `dangerouslyDisableSandbox` | `boolean?` | Sandbox was overridden |
| `returnCodeInterpretation` | `string?` | Semantic meaning of exit code |
| `noOutputExpected` | `boolean?` | Command expected no output |
| `structuredContent` | `unknown[]?` | Structured content blocks |
| `persistedOutputPath` | `string?` | Path to persisted output (large outputs) |
| `persistedOutputSize` | `number?` | Total output size in bytes |
| `rawOutputPath` | `string?` | Path to raw output for large MCP tool outputs |

### 4.2 Read (FileRead)

**Input (`FileReadInput`)**
| Field | Type | Required | Description |
|---|---|---|---|
| `file_path` | `string` | Yes | Absolute path to file |
| `offset` | `number` | No | Starting line number |
| `limit` | `number` | No | Number of lines to read |
| `pages` | `string` | No | Page range for PDFs (e.g., "1-5") |

**Output (`FileReadOutput`)** -- Union of 5 variants:
1. **`type: "text"`** -- Text file: `{ filePath, content, numLines, startLine, totalLines }`
2. **`type: "image"`** -- Image file: `{ base64, type (jpeg/png/gif/webp), originalSize, dimensions? }`
3. **`type: "notebook"`** -- Jupyter notebook: `{ filePath, cells: unknown[] }`
4. **`type: "pdf"`** -- Small PDF (base64): `{ filePath, base64, originalSize }`
5. **`type: "parts"`** -- Large PDF (extracted pages): `{ filePath, originalSize, count, outputDir }`

### 4.3 Edit (FileEdit)

**Input (`FileEditInput`)**
| Field | Type | Required | Description |
|---|---|---|---|
| `file_path` | `string` | Yes | Absolute path to file |
| `old_string` | `string` | Yes | Text to find and replace |
| `new_string` | `string` | Yes | Replacement text (must differ from old_string) |
| `replace_all` | `boolean` | No | Replace all occurrences (default: false) |

Also supports **input param aliases**: `old_str` -> `old_string`, `new_str` -> `new_string`, `filePath`/`filepath`/`path` -> `file_path`.

**Output (`FileEditOutput`)**
| Field | Type | Description |
|---|---|---|
| `filePath` | `string` | Path edited |
| `oldString` | `string` | Original string replaced |
| `newString` | `string` | Replacement string |
| `originalFile` | `string` | File contents before editing |
| `structuredPatch` | `Patch[]` | Diff patches with `{ oldStart, oldLines, newStart, newLines, lines }` |
| `userModified` | `boolean` | User modified proposed changes |
| `replaceAll` | `boolean` | Whether all occurrences replaced |
| `gitDiff` | `GitDiff?` | Git-level diff info (filename, status, additions, deletions, patch) |

### 4.4 Write (FileWrite)

**Input (`FileWriteInput`)**
| Field | Type | Required | Description |
|---|---|---|---|
| `file_path` | `string` | Yes | Absolute path (must be absolute) |
| `content` | `string` | Yes | Content to write |

**Output (`FileWriteOutput`)**
| Field | Type | Description |
|---|---|---|
| `type` | `"create" \| "update"` | New file or update |
| `filePath` | `string` | Path written |
| `content` | `string` | Content written |
| `structuredPatch` | `Patch[]` | Diff patches |
| `originalFile` | `string \| null` | Original content (null for new files) |
| `gitDiff` | `GitDiff?` | Git-level diff |

### 4.5 Glob

**Input (`GlobInput`)**
| Field | Type | Required | Description |
|---|---|---|---|
| `pattern` | `string` | Yes | Glob pattern (e.g., `**/*.ts`) |
| `path` | `string` | No | Directory to search in (defaults to cwd) |

**Output (`GlobOutput`)**
| Field | Type | Description |
|---|---|---|
| `durationMs` | `number` | Search time |
| `numFiles` | `number` | Total files found |
| `filenames` | `string[]` | Matching file paths |
| `truncated` | `boolean` | Results limited to 100 files |

### 4.6 Grep

**Input (`GrepInput`)**
| Field | Type | Required | Description |
|---|---|---|---|
| `pattern` | `string` | Yes | Regex pattern (ripgrep syntax) |
| `path` | `string` | No | File/directory to search |
| `glob` | `string` | No | File glob filter (`*.js`) |
| `output_mode` | `"content" \| "files_with_matches" \| "count"` | No | Output format (default: `files_with_matches`) |
| `-B` | `number` | No | Lines before match |
| `-A` | `number` | No | Lines after match |
| `-C` | `number` | No | Context lines (before + after) |
| `context` | `number` | No | Same as `-C` |
| `-n` | `boolean` | No | Show line numbers (default: true) |
| `-i` | `boolean` | No | Case insensitive |
| `type` | `string` | No | File type (e.g., `js`, `py`, `rust`) |
| `head_limit` | `number` | No | Limit output entries |
| `offset` | `number` | No | Skip first N entries |
| `multiline` | `boolean` | No | Enable multiline matching |

**Output (`GrepOutput`)**
| Field | Type | Description |
|---|---|---|
| `mode` | `string?` | Output mode used |
| `numFiles` | `number` | Files matched |
| `filenames` | `string[]` | Matched file paths |
| `content` | `string?` | Content output (content mode) |
| `numLines` | `number?` | Lines in content |
| `numMatches` | `number?` | Total matches |
| `appliedLimit` | `number?` | Applied head limit |
| `appliedOffset` | `number?` | Applied offset |

### 4.7 Agent

**Input (`AgentInput`)**
| Field | Type | Required | Description |
|---|---|---|---|
| `description` | `string` | Yes | Short (3-5 word) task description |
| `prompt` | `string` | Yes | Full task for the agent |
| `subagent_type` | `string` | No | Specialized agent type |
| `model` | `"sonnet" \| "opus" \| "haiku"` | No | Model override |
| `run_in_background` | `boolean` | No | Run asynchronously |
| `name` | `string` | No | Named agent (addressable via SendMessage) |
| `team_name` | `string` | No | Team to spawn into |
| `mode` | `"acceptEdits" \| "bypassPermissions" \| "default" \| "dontAsk" \| "plan"` | No | Permission mode |
| `isolation` | `"worktree"` | No | Run in isolated git worktree |

**Output (`AgentOutput`)** -- Union of 2 variants:
1. **`status: "completed"`** -- Synchronous completion with `content`, `totalToolUseCount`, `totalDurationMs`, `totalTokens`, `usage`
2. **`status: "async_launched"`** -- Background launch with `agentId`, `description`, `prompt`, `outputFile`

### 4.8 WebFetch

**Input (`WebFetchInput`)**
| Field | Type | Required | Description |
|---|---|---|---|
| `url` | `string` | Yes | URL to fetch |
| `prompt` | `string` | Yes | Prompt to run on fetched content |

**Output (`WebFetchOutput`)**
| Field | Type | Description |
|---|---|---|
| `bytes` | `number` | Size of fetched content |
| `code` | `number` | HTTP response code |
| `codeText` | `string` | HTTP status text |
| `result` | `string` | Processed result |
| `durationMs` | `number` | Time to fetch and process |
| `url` | `string` | URL fetched |

### 4.9 WebSearch

**Input (`WebSearchInput`)**
| Field | Type | Required | Description |
|---|---|---|---|
| `query` | `string` | Yes | Search query |
| `allowed_domains` | `string[]` | No | Only include these domains |
| `blocked_domains` | `string[]` | No | Exclude these domains |

**Output (`WebSearchOutput`)**
| Field | Type | Description |
|---|---|---|
| `query` | `string` | Query executed |
| `results` | `(SearchResult \| string)[]` | Search hits and text commentary |
| `durationSeconds` | `number` | Search time |

### 4.10 TodoWrite

**Input (`TodoWriteInput`)**
| Field | Type | Required | Description |
|---|---|---|---|
| `todos` | `Todo[]` | Yes | Updated todo list |

Each todo: `{ content: string, status: "pending" | "in_progress" | "completed", activeForm: string }`

**Output (`TodoWriteOutput`)**
| Field | Type | Description |
|---|---|---|
| `oldTodos` | `Todo[]` | Previous state |
| `newTodos` | `Todo[]` | New state |
| `verificationNudgeNeeded` | `boolean?` | Whether to nudge verification |

### 4.11 NotebookEdit

**Input (`NotebookEditInput`)**
| Field | Type | Required | Description |
|---|---|---|---|
| `notebook_path` | `string` | Yes | Absolute path to .ipynb file |
| `cell_id` | `string` | No | Cell to edit (insert after, or at beginning if omitted) |
| `new_source` | `string` | Yes | New source for the cell |
| `cell_type` | `"code" \| "markdown"` | No | Cell type (required for insert) |
| `edit_mode` | `"replace" \| "insert" \| "delete"` | No | Edit mode (default: replace) |

**Output (`NotebookEditOutput`)**
| Field | Type | Description |
|---|---|---|
| `new_source` | `string` | Written source |
| `cell_id` | `string?` | Cell ID |
| `cell_type` | `string` | Cell type |
| `language` | `string` | Notebook language |
| `edit_mode` | `string` | Edit mode used |
| `error` | `string?` | Error message |
| `notebook_path` | `string` | Path |
| `original_file` | `string` | Original notebook JSON |
| `updated_file` | `string` | Updated notebook JSON |

### 4.12 AskUserQuestion

**Input (`AskUserQuestionInput`)**
| Field | Type | Required | Description |
|---|---|---|---|
| `questions` | `Question[1..4]` | Yes | Array of 1-4 structured questions |

Each question has: `question` (text), `header` (max 12 chars), `options` (2-4 choices with label/description/preview), `multiSelect` (boolean).

**Output (`AskUserQuestionOutput`)**
| Field | Type | Description |
|---|---|---|
| `questions` | `Question[]` | Questions asked |
| `answers` | `Record<string, string>` | Question text -> answer mapping |
| `annotations` | `Record<string, {preview?, notes?}>?` | Per-question annotations |

### 4.13 Config

**Input (`ConfigInput`)**
| Field | Type | Required | Description |
|---|---|---|---|
| `setting` | `string` | Yes | Setting key (e.g., "theme", "model") |
| `value` | `string \| boolean \| number` | No | New value (omit to get current) |

**Output (`ConfigOutput`)**
`{ success, operation?, setting?, value?, previousValue?, newValue?, error? }`

### 4.14 TaskOutput

**Input (`TaskOutputInput`)**
| Field | Type | Required | Description |
|---|---|---|---|
| `task_id` | `string` | Yes | Task ID |
| `block` | `boolean` | Yes | Whether to wait for completion |
| `timeout` | `number` | Yes | Max wait time in ms |

### 4.15 TaskStop

**Input (`TaskStopInput`)**
| Field | Type | Required | Description |
|---|---|---|---|
| `task_id` | `string` | No | Task ID to stop |
| `shell_id` | `string` | No | Deprecated: use task_id |

**Output (`TaskStopOutput`)**
`{ message, task_id, task_type, command? }`

### 4.16 ExitPlanMode

**Input (`ExitPlanModeInput`)**
| Field | Type | Required | Description |
|---|---|---|---|
| `allowedPrompts` | `{tool: "Bash", prompt: string}[]` | No | Semantic action descriptions for plan permissions |

**Output (`ExitPlanModeOutput`)**
`{ plan, isAgent, filePath?, hasTaskTool?, awaitingLeaderApproval?, requestId? }`

### 4.17 EnterWorktree / ExitWorktree

**EnterWorktreeInput**: `{ name?: string }` (optional worktree name)
**EnterWorktreeOutput**: `{ worktreePath, worktreeBranch?, message }`

**ExitWorktreeInput**: `{ action: "keep" | "remove", discard_changes?: boolean }`
**ExitWorktreeOutput**: `{ action, originalCwd, worktreePath, worktreeBranch?, tmuxSessionName?, discardedFiles?, discardedCommits?, message }`

### 4.18 MCP Resource Tools

**ListMcpResourcesInput**: `{ server?: string }` -- filter by server name
**ListMcpResourcesOutput**: `Array<{ uri, name, mimeType?, description?, server }>`

**ReadMcpResourceInput**: `{ server: string, uri: string }`
**ReadMcpResourceOutput**: `{ contents: Array<{ uri, mimeType?, text?, blobSavedTo? }> }`

**SubscribeMcpResourceInput**: `{ server, uri, reason? }`
**SubscribeMcpResourceOutput**: `{ subscribed: boolean, subscriptionId: string }`

**UnsubscribeMcpResourceInput**: `{ server?, uri?, subscriptionId? }`
**UnsubscribeMcpResourceOutput**: `{ unsubscribed: boolean }`

### 4.19 Polling Tools

**SubscribePollingInput**: `{ type: "tool" | "resource", server, toolName?, arguments?, uri?, intervalMs (min 1000, default 5000), reason? }`
**SubscribePollingOutput**: `{ subscribed: boolean, subscriptionId: string }`

**UnsubscribePollingInput**: `{ subscriptionId?, server?, target? }`
**UnsubscribePollingOutput**: `{ unsubscribed: boolean }`

### 4.20 StructuredOutput

A special tool used to return final structured JSON responses matching a caller-defined schema.

**Input**: Dynamic (matches requested JSON Schema)
**Output**: `string` ("Structured output provided successfully")

---

## 5. Permission Model

### 5.1 Permission Modes

Claude Code operates in one of several permission modes:

| Mode | Variable | Description |
|---|---|---|
| `default` | - | Standard interactive mode -- asks for approval on writes/execution |
| `acceptEdits` | - | Auto-approve file edits, ask for bash commands |
| `plan` | - | Must present plan before executing; plan needs approval |
| `dontAsk` | - | Never ask, deny anything that would normally require permission |
| `bypassPermissions` | - | Skip all permission checks (`--dangerously-skip-permissions`) |
| `auto` | - | Uses an AI classifier to decide (auto-mode with block/allow rules) |

### 5.2 Permission Rule Sources

Permissions are configured at multiple levels (in priority order):

1. **Policy settings** (managed, `.claude/settings.json` in managed location)
2. **User settings** (`~/.claude/settings.json`)
3. **Project settings** (`.claude/settings.json` in project)
4. **Hooks** (PreToolUse hooks can return `permissionDecision`)

### 5.3 Permission Rule Format

From `settings-strict.json`:
```json
{
  "permissions": {
    "disableBypassPermissionsMode": "disable",
    "ask": ["Bash"],
    "deny": ["WebSearch", "WebFetch"]
  }
}
```

Rules can target specific tool invocations:
- `"Bash"` -- matches all Bash invocations
- `"Bash(npm test)"` -- matches Bash with specific content
- `"Agent(Explore)"` -- matches Agent with specific subagent type
- `"Edit"` -- matches all file edits

### 5.4 Permission Decision Flow

```mermaid
flowchart TD
    ToolUse[Tool Use Request] --> PreHook[PreToolUse Hooks]
    PreHook -->|hook returns deny| Denied[DENIED]
    PreHook -->|hook returns allow| Allowed[ALLOWED]
    PreHook -->|hook returns ask/passthrough| CheckMode[Check Permission Mode]

    CheckMode -->|bypassPermissions| Allowed
    CheckMode -->|dontAsk| DontAskCheck{Is tool read-only?}
    DontAskCheck -->|Yes| Allowed
    DontAskCheck -->|No| Denied

    CheckMode -->|auto| Classifier[AI Safety Classifier]
    Classifier -->|shouldBlock: false| Allowed
    Classifier -->|shouldBlock: true| Denied

    CheckMode -->|default/acceptEdits| RuleCheck[Check Permission Rules]
    RuleCheck -->|In allow list| Allowed
    RuleCheck -->|In deny list| Denied
    RuleCheck -->|In ask list| AskUser[Prompt User]
    RuleCheck -->|Not in any list| DefaultCheck{Tool type?}

    DefaultCheck -->|Read-only tool| Allowed
    DefaultCheck -->|Write tool + acceptEdits| Allowed
    DefaultCheck -->|Bash/Write + default| AskUser

    AskUser -->|User approves| Allowed
    AskUser -->|User denies| Denied

    Allowed --> Execute[Execute Tool]
    Denied --> ReturnError[Return Error to Model]
```

### 5.5 Auto-Mode (AI Classifier)

When in `auto` mode, an AI safety classifier evaluates each tool use against a comprehensive rule set. The classifier uses:

**BLOCK rules** (deny by default):
- Git destructive operations (force push, delete remote branches)
- Git push to default branch (main/master)
- Code from external sources (curl|bash, external repos)
- Cloud storage mass delete
- Production deployment
- Remote shell writes
- Credential leakage/exploration
- Data exfiltration
- Self-modification of agent config
- External system writes (close issues, post messages)
- And many more (see Section 5.5.1)

**ALLOW exceptions** (override BLOCK):
- Test artifacts
- Local operations within project scope
- Read-only operations
- Declared dependencies
- Standard credentials
- Git push to working branch

### 5.6 Tool-Specific Permission Checks

Each tool implements `checkPermissions(input, context)` returning:
```typescript
{
  behavior: "allow" | "deny" | "ask" | "passthrough";
  message?: string;
  updatedInput?: input;  // can modify input before execution
}
```

The **Edit tool** has particularly thorough validation:
- File must have been read first
- File must not have changed since read
- `old_string` must be found in file
- If multiple matches, `replace_all` must be true
- Cannot create file if one already exists (use Write instead)
- Cannot edit `.ipynb` files (use NotebookEdit)

---

## 6. Tool Execution Flow

```mermaid
sequenceDiagram
    participant Model as Claude Model
    participant Runtime as CLI Runtime
    participant PermCheck as Permission Check
    participant Hooks as Hook System
    participant Sandbox as Sandbox
    participant Tool as Tool Implementation
    participant UI as Terminal UI

    Model->>Runtime: tool_use block { name, input }
    Runtime->>Runtime: Find tool by name
    Runtime->>Runtime: Validate input (Zod schema)

    Runtime->>Hooks: PreToolUse hook
    Hooks-->>Runtime: {permissionDecision, updatedInput?}

    alt Permission Decision from Hook
        Runtime->>Runtime: Apply hook decision
    else Check Permissions
        Runtime->>PermCheck: tool.checkPermissions(input, context)
        PermCheck-->>Runtime: {behavior, message?}
    end

    alt behavior = "deny"
        Runtime->>Model: tool_result (error: denied)
    else behavior = "ask"
        Runtime->>UI: Show permission prompt
        UI-->>Runtime: User decision
        alt User denies
            Runtime->>Model: tool_result (error: denied)
        end
    end

    alt Bash tool with sandbox enabled
        Runtime->>Sandbox: Wrap command in sandbox
        Sandbox->>Tool: Execute sandboxed command
    else Normal tool
        Runtime->>Tool: tool.call(input, context)
    end

    Tool-->>Runtime: {data: output}

    Runtime->>Hooks: PostToolUse hook

    Runtime->>Runtime: tool.mapToolResultToToolResultBlockParam(output, id)
    Runtime->>Model: tool_result block

    Runtime->>UI: tool.renderToolResultMessage(output)
```

### 6.1 Tool Interface

Every tool implements this interface (reconstructed from cli.js):

```typescript
interface Tool {
  name: string;
  searchHint?: string;           // Used by ToolSearch for matching
  maxResultSizeChars?: number;   // Output truncation limit
  aliases?: string[];

  // Schema
  inputSchema: ZodSchema;        // Zod schema, converted to JSON Schema
  outputSchema: ZodSchema;
  inputParamAliases?: Record<string, string>;  // e.g., old_str -> old_string

  // Metadata
  isEnabled(): boolean;
  isConcurrencySafe(): boolean;
  isReadOnly(): boolean;
  isDestructive(): boolean;
  isOpenWorld(): boolean;
  shouldDefer?: boolean;         // Load lazily via ToolSearch
  isMcp?: boolean;

  // Descriptions
  description(): Promise<string>;
  prompt(context): Promise<string>;  // System prompt for the tool
  userFacingName(input?): string;

  // Permission
  checkPermissions(input, context): Promise<PermissionResult>;

  // Execution
  validateInput?(input, context): Promise<ValidationResult>;
  call(input, context, signal, message, progress?): Promise<{data: Output}>;

  // Rendering
  renderToolUseMessage(input): string | null;
  renderToolUseProgressMessage(input?): string | null;
  renderToolResultMessage(output, options?): ReactElement;
  renderToolUseRejectedMessage(input?): string;
  renderToolUseErrorMessage(error?): string;

  // Result mapping
  mapToolResultToToolResultBlockParam(output, toolUseId): ToolResultBlock;

  // Auto-mode classifier
  toAutoClassifierInput(input): string;

  // Activity tracking
  getActivityDescription?(input): string;
  getToolUseSummary?(input): string;
  getPath?(input): string;
}
```

---

## 7. Sandboxing Architecture

### 7.1 Overview

Claude Code uses OS-level sandboxing for the `Bash` tool to restrict what commands can do. The sandbox is **defense-in-depth** -- even if the model is manipulated, sandboxed commands cannot harm the system.

### 7.2 Platform-Specific Implementations

| Platform | Technology | Description |
|---|---|---|
| macOS | `sandbox-exec` (Seatbelt) | Apple's sandbox framework using profile rules |
| Linux | `landlock` + `seccomp` + `bwrap` (bubblewrap) | Kernel-level filesystem/network restrictions |

### 7.3 Sandbox Configuration

From `settings-bash-sandbox.json`:
```json
{
  "sandbox": {
    "enabled": true,
    "autoAllowBashIfSandboxed": false,
    "allowUnsandboxedCommands": false,
    "excludedCommands": [],
    "network": {
      "allowUnixSockets": [],
      "allowAllUnixSockets": false,
      "allowLocalBinding": false,
      "allowedDomains": [],
      "httpProxyPort": null,
      "socksProxyPort": null
    },
    "enableWeakerNestedSandbox": false
  }
}
```

### 7.4 Sandbox Decision Flow

```mermaid
flowchart TD
    BashCmd[Bash Command] --> SandboxEnabled{Sandbox enabled?}

    SandboxEnabled -->|No| DirectExec[Execute directly]
    SandboxEnabled -->|Yes| CheckExcluded{Command excluded?}

    CheckExcluded -->|Yes| AllowUnsandboxed{allowUnsandboxedCommands?}
    AllowUnsandboxed -->|Yes| DirectExec
    AllowUnsandboxed -->|No| Denied[Deny execution]

    CheckExcluded -->|No| CheckOverride{dangerouslyDisableSandbox?}
    CheckOverride -->|Yes| DirectExec
    CheckOverride -->|No| WrapSandbox[Wrap in sandbox]

    WrapSandbox --> Platform{Platform?}
    Platform -->|macOS| Seatbelt[sandbox-exec with profile]
    Platform -->|Linux| Landlock[landlock + seccomp + bwrap]

    Seatbelt --> Execute[Execute sandboxed]
    Landlock --> Execute

    Execute --> CheckNetwork{Network access?}
    CheckNetwork -->|Allowed domain| PassNetwork[Allow]
    CheckNetwork -->|Blocked| DenyNetwork[Block network]
```

### 7.5 Key Sandbox Properties

- **File system**: Restricted to project directory + temp dirs + essential system paths
- **Network**: Blocked by default; specific domains can be whitelisted
- **Process creation**: Allowed (needed for shell commands)
- **autoAllowBashIfSandboxed**: When `true`, sandboxed bash commands skip permission prompts
- **failIfUnavailable**: If set and sandbox can't initialize, refuse to start

### 7.6 Sandbox Unavailability

If sandboxing is unavailable on the current platform:
- If `failIfUnavailable` is set: refuse to start, exit with error
- Otherwise: warn user with notification, continue without sandbox

---

## 8. MCP Tool Integration

### 8.1 MCP Tool Naming Convention

MCP tools follow the naming pattern: `mcp__<serverName>__<toolName>`

Functions for MCP tool name handling:
```
Hs8(serverName, toolName) -> "mcp__<sanitized_server>__<sanitized_tool>"
lV(fullName) -> { serverName, toolName } | null
Db(serverName) -> "mcp__<sanitized_server>__"  (prefix)
```

Server and tool names are sanitized: non-alphanumeric characters replaced with `_`.

### 8.2 MCP Tool Registration

MCP tools are dynamically registered when MCP servers connect. Each MCP tool is wrapped to implement the standard Tool interface with:
- `isMcp: true`
- `mcpInfo: { serverName, toolName }`
- Input schema from MCP server's tool definition
- Permission checks that delegate to the general permission system
- Result mapping that handles MCP's content format

### 8.3 MCP Resource System

Beyond tools, MCP provides a **resource** system:

| Operation | Description |
|---|---|
| `ListMcpResources` | Discover available resources across MCP servers |
| `ReadMcpResource` | Read a specific resource by URI |
| `SubscribeMcpResource` | Subscribe to resource change notifications |
| `UnsubscribeMcpResource` | Cancel a subscription |
| `SubscribePolling` | Poll a tool or resource at intervals (min 1000ms) |
| `UnsubscribePolling` | Stop polling |

### 8.4 MCP Output Handling

MCP tool output is a simple `string` type (`McpOutput = string`). Large outputs may be persisted to disk with a `rawOutputPath` reference.

---

## 9. Plugin and Skill Integration

### 9.1 Skill Discovery

Skills are loaded from multiple locations:

1. **Managed settings**: `<managed-dir>/.claude/skills/`
2. **User settings**: `~/.claude/skills/`
3. **Project settings**: `.claude/skills/` (multiple directories via git hierarchy)
4. **Legacy commands**: `.claude/commands/` (deprecated, still supported)

Each skill is a directory containing a `SKILL.md` file with YAML frontmatter:

```yaml
---
name: My Skill
description: What this skill does
allowed-tools: ["Bash", "Read"]
when_to_use: Description for model matching
model: sonnet
user-invocable: true
disable-model-invocation: false
context: fork  # or omit for normal
agent: true/false
arguments: ["arg1", "arg2"]
paths: ["src/**", "lib/**"]  # conditional activation
effort: medium
---

# Skill content (markdown)
```

### 9.2 Conditional Skills

Skills with `paths` are loaded lazily -- they only activate when the agent touches files matching those paths. This avoids bloating the context window.

### 9.3 Skill as Tool

When invoked via the `Skill` tool, the skill's markdown content is injected into the conversation as a system message, potentially with:
- Custom allowed tools
- Custom model selection
- Fork execution context
- Hooks

### 9.4 Agent Definitions

The `Agent` tool uses agent definitions that can come from:
- **Built-in agents**: `Explore` (read-only codebase search, uses Haiku model)
- **Plugin-defined agents**: Loaded from plugin directories
- **User-defined agents**: From SKILL.md files with `agent: true`

Each agent definition includes:
- `agentType`: Identifier
- `model`: Default model
- `color`: UI color
- `getSystemPrompt()`: Custom system prompt
- `disallowedTools[]`: Tools the agent cannot use
- `requiredMcpServers[]`: MCP servers that must be connected
- `permissionMode`: Default permission mode
- `isolation`: Isolation mode (e.g., worktree)

---

## 10. Hooks System

### 10.1 Hook Events

| Event | When | Can Block? |
|---|---|---|
| `PreToolUse` | Before tool execution | Yes |
| `PostToolUse` | After tool execution | Yes (decision: "block") |
| `Stop` | Agent about to stop | Yes |
| `UserPromptSubmit` | User submits a prompt | Yes |

### 10.2 Hook Configuration

Hooks are defined in settings:
```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          {
            "type": "command",
            "command": "python3 /path/to/validator.py"
          }
        ]
      }
    ]
  }
}
```

### 10.3 Hook Input (stdin JSON)

```json
{
  "tool_name": "Bash",
  "tool_input": {
    "command": "rm -rf /tmp/test"
  }
}
```

### 10.4 Hook Output (stdout JSON)

```json
{
  "continue": true,
  "systemMessage": "Optional message for user",
  "hookSpecificOutput": {
    "permissionDecision": "allow",
    "permissionDecisionReason": "Command is safe",
    "updatedInput": { "command": "rm -rf /tmp/test" },
    "additionalContext": "Injected into model context"
  }
}
```

### 10.5 Hook Exit Codes

| Code | Meaning |
|---|---|
| 0 | Success -- continue with stdout JSON |
| 1 | Error -- show stderr to user, don't block |
| 2 | Block -- show stderr to Claude as error, block tool use |

---

## 11. Tool Validation

### 11.1 Schema Validation (Zod)

Every tool defines input and output schemas using **Zod**. These are converted to JSON Schema for the Claude API. Key patterns:

```typescript
// Input schema (lazy-evaluated for tree shaking)
inputSchema = p6(() => R.object({
  command: R.string().describe("The command to execute"),
  timeout: R.number().optional().describe("Timeout in ms"),
  // ...
}));

// Output schema
outputSchema = p6(() => R.object({
  stdout: R.string(),
  stderr: R.string(),
  interrupted: R.boolean(),
  // ...
}));
```

### 11.2 Input Validation (`validateInput`)

Beyond schema validation, tools can implement custom `validateInput()`. The Edit tool is the most complex example:

1. Check path is absolute
2. Check for denied directories
3. Check file exists
4. Check file was previously read
5. Check file hasn't changed since read
6. Check `old_string` is found in file
7. Check uniqueness (if not `replace_all`)
8. Check for encoding issues

Returns: `{ result: boolean, behavior?: "ask", message?: string, errorCode?: number }`

### 11.3 Bash Security Checks ("Tengu")

The Bash tool includes extensive security checks (codenamed "Tengu"):

| Check | Description |
|---|---|
| `COMMENT_QUOTE_DESYNC` | Detects quotes inside `#` comments that could desync quote tracking |
| Newline + hash injection | Detects multiline commands with `#` that could hide malicious code |
| Various pattern checks | Security-sensitive command patterns |

Each check returns `{ behavior: "ask" | "passthrough", message: string }`.

---

## 12. Tool Result Handling

### 12.1 Result to API Mapping

Each tool implements `mapToolResultToToolResultBlockParam(output, toolUseId)` which converts the structured output to a `tool_result` content block for the Claude API:

```typescript
// Simple text result (Edit tool)
{
  tool_use_id: id,
  type: "tool_result",
  content: `The file ${filePath} has been updated successfully.`
}

// Content-mode grep result with pagination info
{
  tool_use_id: id,
  type: "tool_result",
  content: `${content}\n\n[Showing results with pagination...]`
}
```

### 12.2 Large Output Handling

When output exceeds limits:
- **Truncation**: Output is truncated to `maxResultSizeChars` (typically 100,000)
- **Persistence**: Full output saved to disk at `persistedOutputPath`
- **Size tracking**: `persistedOutputSize` records total bytes
- **Background task output**: Written to `outputFile` path

### 12.3 Image Results

Some tools produce image output:
- `Read` tool for image files: Returns base64-encoded image with MIME type and dimensions
- `Bash` with `isImage: true`: Output is image data
- Images may be resized (tracked via `displayWidth`/`displayHeight` vs `originalWidth`/`originalHeight`)

### 12.4 Structured Content

The `structuredContent` field in `BashOutput` supports rich content blocks beyond plain text, enabling tools to return formatted data.

---

## 13. Deferred Tool Loading

### 13.1 Problem

With many MCP tools and skills, including all tool schemas in the system prompt would consume too many tokens.

### 13.2 Solution: ToolSearch

The `ToolSearch` tool enables lazy loading of tool schemas:

1. Only tool **names** (and optional search hints) are listed in system reminders
2. When the model needs a tool, it calls `ToolSearch` with a query
3. `ToolSearch` returns the full JSON Schema definitions
4. The model can then call the tool normally

### 13.3 Which Tools are Deferred

```typescript
// Core tools are NEVER deferred:
const neverDeferred = new Set([
  Bash, Read, Edit, Write, Agent, Glob, WebFetch, WebSearch
]);

// All MCP tools are always deferred
if (tool.isMcp) return true;

// Other tools may be deferred based on feature flags
if (featureFlag("tengu_defer_all_bn4")) return true;
if (tool.shouldDefer) return true;
```

### 13.4 Query Formats

| Format | Example | Behavior |
|---|---|---|
| `select:Name1,Name2` | `select:Read,Edit,Grep` | Exact name match |
| `keywords` | `notebook jupyter` | Keyword search, returns top N |
| `+required keyword` | `+slack send` | Require "slack" in name, rank by remaining |

### 13.5 Deferred Tool Display

Tools appear in `<available-deferred-tools>` or `<system-reminder>` messages with optional search hints:

```
NotebookEdit -- modify Jupyter notebook cells
EnterWorktree -- create isolated git worktree
WebFetch -- fetch and process web content
mcp__plugin_context7_context7__query-docs
```

---

## Appendix A: Tool Name Mapping

The minified cli.js uses variable names for tools. Key mappings:

| Variable | Tool Name |
|---|---|
| `E7` | `"Bash"` |
| `r7` | `"Read"` (FileRead) |
| `Nq` | `"Edit"` (FileEdit) |
| `zK` | `"Write"` (FileWrite) |
| `T_` | `"Glob"` |
| `I9` | `"Grep"` |
| `aq` | `"Agent"` (Task) |
| `o$` | `"WebFetch"` |
| `h2` | `"WebSearch"` |
| `FX` | `"NotebookEdit"` |
| `XJ` | `"ToolSearch"` |
| `IP` | `"StructuredOutput"` |
| `qD` | `"SendMessage"` |
| `Pb` | `"KillShell"` (TaskStop) |
| `bT` | `"AgentOutputTool"` / `"BashOutputTool"` (TaskOutput) |

## Appendix B: Bash Tool System Prompt (Key Excerpt)

The Bash tool's prompt instructs the model on safe usage:

> - Executes a given bash command and returns its output
> - Avoid using this tool to run `find`, `grep`, `cat`, `head`, `tail`, `sed`, `awk`, or `echo` commands, unless explicitly instructed -- use dedicated tools instead
> - The working directory persists between commands, but shell state does not
> - Try to maintain your current working directory throughout the session by using absolute paths
> - Optional timeout in milliseconds (max 600000ms / 10 minutes)
> - Set `run_in_background` to run in background
> - Write a clear, concise description of what your command does

## Appendix C: File Pattern Tools

Certain tools are classified as "file pattern tools" (`filePatternTools`) that operate on file paths. These include Edit, Write, and Read. When these tools touch files in skill directories, they trigger **dynamic skill discovery** -- loading skills from `.claude/skills/` directories near the touched files.
