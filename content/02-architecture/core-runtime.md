# Core Runtime & Agent Loop

> Analysis of Claude Code's core runtime architecture based on the bundled `cli.js` (v2.1.83, ~16,369 lines of minified code, ~353K tokens).

## Table of Contents

1. [Architecture Overview](#architecture-overview)
2. [The Conversation Loop](#the-conversation-loop)
3. [Message Handling](#message-handling)
4. [Streaming Architecture](#streaming-architecture)
5. [Tool Dispatch & Permission System](#tool-dispatch--permission-system)
6. [Multi-turn Flow](#multi-turn-flow)
7. [Context Window Management](#context-window-management)
8. [Sub-agent System](#sub-agent-system)
9. [Abort & Cancellation](#abort--cancellation)
10. [State Management](#state-management)
11. [The React Component Tree (Ink)](#the-react-component-tree-ink)
12. [Hook Lifecycle](#hook-lifecycle)

---

## Architecture Overview

Claude Code is a terminal application built on **React + Ink** for rendering, with a sophisticated agentic loop that manages multi-turn conversations with the Claude API. The architecture follows this high-level flow:

```mermaid
graph TD
    A[User Input / REPL] --> B[Input Processing - $B8]
    B --> C{Slash Command?}
    C -->|Yes| D[Command Processor]
    C -->|No| E[Message Construction]
    D --> E
    E --> F[Hook Execution - UserPromptSubmit]
    F --> G[Query Guard - Concurrency Control]
    G --> H[onQuery / ZL Callback]
    H --> I[Build toolUseContext - dH]
    I --> J[System Prompt Assembly - rS]
    J --> K[Main Agent Loop - lS]
    K --> L{Stream Events}
    L -->|content_block_start| M[Update UI Mode]
    L -->|content_block_delta| N[Stream Text/Tool Input]
    L -->|message_stop| O[Process Tool Uses]
    O --> P{Has Tool Uses?}
    P -->|Yes| Q[Execute Tools]
    Q --> R[Append Tool Results]
    R --> K
    P -->|No / end_turn| S[Display Final Response]
    S --> T[Prompt Suggestion Generation]
    T --> A

    style K fill:#f9f,stroke:#333,stroke-width:2px
    style Q fill:#bbf,stroke:#333,stroke-width:2px
```

### Key Architectural Layers

| Layer | Responsibility | Key Identifiers (minified) |
|-------|---------------|---------------------------|
| **REPL / UI** | React + Ink rendering, user input handling | Main component at line ~7645 |
| **Input Processing** | Parse commands, expand pastes, process images | `$B8`, `Um4`, `wB8` |
| **Agent Loop** | Multi-turn conversation orchestration | `lS` (main loop generator) |
| **API Client** | Streaming calls to Claude Messages API | `Zv6`, `Hr`, `oL4` |
| **Tool System** | Tool definitions, permission checks, execution | `BA6()` (tool registry), `canUseTool` |
| **Context Management** | Compaction, token counting, message normalization | `wvq` (compact), `bP` (normalize) |
| **Sub-agents** | Forked/spawned child agent conversations | `GZ` (fork), `MN` (agent generator) |
| **Hooks** | Lifecycle event system | `qC`, hook event handlers |
| **State** | Zustand-like store for app state | `l.getState()`, `c` (setState) |

---

## The Conversation Loop

### The Main Loop: `lS`

The heart of Claude Code is an **async generator function** named `lS` (minified). It takes a configuration object and yields a stream of events (messages, stream events, attachments):

```
lS({
  messages,           // Conversation history (mutable array)
  systemPrompt,       // Rendered system prompt string
  userContext,         // User context (claude.md, git status, etc.)
  systemContext,       // System context
  canUseTool,         // Permission checking function
  toolUseContext,     // Tool execution context object
  querySource,        // Source identifier ("repl_main_thread", "agent:...", etc.)
  maxTurns,           // Optional turn limit
  maxOutputTokensOverride,  // Optional token limit override
  skipCacheWrite      // Optional cache control
})
```

The loop follows this pattern:

```mermaid
sequenceDiagram
    participant UI as React UI
    participant Loop as lS (Agent Loop)
    participant API as Zv6 (API Stream)
    participant Tools as Tool Executor
    participant Hooks as Hook System

    UI->>Loop: for await (msg of lS({...}))
    Loop->>API: Zv6({messages, systemPrompt, tools, ...})
    API-->>Loop: yield stream_event (content_block_start)
    Loop-->>UI: yield stream_event
    API-->>Loop: yield stream_event (content_block_delta)
    Loop-->>UI: yield stream_event (text/tool input)
    API-->>Loop: yield assistant message

    alt Has tool_use blocks
        Loop->>Hooks: PreToolUse hooks
        Loop->>Tools: Execute tool
        Tools-->>Loop: Tool result
        Loop->>Hooks: PostToolUse hooks
        Loop->>Loop: Append tool_result to messages
        Loop->>API: Zv6({messages + tool_results, ...})
        Note over Loop,API: Continue loop
    else end_turn (no tool use)
        Loop-->>UI: yield final assistant message
        Note over Loop: Loop ends
    end
```

### The Streaming API Call: `Zv6`

`Zv6` is the async generator that wraps the actual Claude Messages API call with streaming. It:

1. Builds the API request parameters (model, tools, system prompt, messages)
2. Applies prompt caching with `cache_control: { type: "ephemeral" }` breakpoints
3. Normalizes messages via `bP()` (converting internal format to API format)
4. Handles model-specific betas and features (tool search, advisor tools, global cache)
5. Yields `stream_event` items for each SSE event from the API
6. Yields a final `assistant` message when the response is complete

```
// Simplified flow inside Zv6
async function* Zv6({messages, systemPrompt, thinkingConfig, tools, signal, options}) {
    // Delegates to UL1 which wraps the actual streaming call
    return yield* UL1(messages, async function*() {
        yield* oL4(messages, systemPrompt, thinkingConfig, tools, signal, options);
    });
}
```

### Non-streaming fallback: `Hr`

For cases where streaming isn't needed (e.g., certain fork/compact operations), `Hr` provides a non-streaming wrapper that calls the same `oL4` pipeline but collects the result into a single assistant message.

---

## Message Handling

### Internal Message Types

Claude Code uses a rich internal message format that extends beyond the API's simple `user`/`assistant` roles:

| Type | Description | Created By |
|------|-------------|-----------|
| `user` | User messages (text, images, tool results) | `U8()` factory |
| `assistant` | Model responses | `RZ()`, `$9()` (error), `bL4()` |
| `system` | System messages (compact boundaries) | Internal |
| `progress` | Tool progress updates | Tool execution |
| `attachment` | Metadata attachments (structured output, max_turns) | Internal |
| `tombstone` | Removed/replaced messages | Message editing |
| `tool_use_summary` | Collapsed tool use summaries | Compact system |

### Message Factory Functions

**User messages** - `U8()`:
```javascript
U8({
    content,                    // string or ContentBlock[]
    isMeta,                     // boolean - meta messages not shown to user
    isVisibleInTranscriptOnly,  // boolean
    isCompactSummary,           // boolean - marks compact summaries
    summarizeMetadata,          // metadata about summarization
    toolUseResult,              // tool result metadata
    uuid,                       // optional UUID
    permissionMode,             // permission state at time of message
    origin                      // where message came from
})
```

**Assistant messages** - `RZ()` for normal, `$9()` for errors:
```javascript
RZ({ content, usage })  // Normal response
$9({ content, apiError, error, errorDetails })  // Error response
```

**Attachment messages** - `hq()`:
```javascript
hq({
    type,     // "command_permissions", "hook_additional_context",
              // "plan_file_reference", "task_status", etc.
    ...data
})
```

### Message Normalization: `bP()`

Before sending to the API, internal messages are normalized via `bP()`:
- Filters out meta-only messages
- Converts internal types to API-compatible `{role, content}` format
- Handles tool_result formatting
- Applies tool-specific transformations via `FL4()` (e.g., Bash command reformatting)
- Strips image/document blocks that exceed limits

### Prompt Caching Strategy

Cache breakpoints (`cache_control: { type: "ephemeral" }`) are applied via the `sg()` helper:
- System prompt gets cache control
- User context (claude.md) gets cache control
- Strategic message positions get cache breakpoints
- Supports both 5-minute (default) and 1-hour TTL (`ttl: "1h"`) for eligible accounts
- Per-query-source configuration via feature flags

---

## Streaming Architecture

### SSE Event Processing: `gV6()`

The `gV6()` function is the central event dispatcher that processes streaming events and updates the UI state:

```javascript
function gV6(event, addMessage, updateResponseLength, setStreamMode,
             setToolUseBlocks, removeMessage, setThinkingState,
             pushApiMetrics, setSDKStatus) {

    // Non-stream events (full messages)
    if (event.type !== "stream_event" && event.type !== "stream_request_start") {
        if (event.type === "tombstone") { removeMessage(event.message); return; }
        if (event.type === "assistant") { /* handle thinking blocks */ }
        addMessage(event);
        return;
    }

    // Stream lifecycle
    if (event.type === "stream_request_start") { setStreamMode("requesting"); return; }
    if (event.event.type === "message_start") { /* record TTFT metrics */ }
    if (event.event.type === "message_stop") { setStreamMode("tool-use"); return; }

    // Content block events
    switch (event.event.type) {
        case "content_block_start":
            // Set UI mode based on block type:
            // "thinking" | "responding" | "tool-input"
            // For tool_use: track the block in toolUseBlocks state
            break;

        case "content_block_delta":
            // text_delta -> update response display
            // input_json_delta -> accumulate tool input JSON
            // thinking_delta -> update thinking display
            break;

        case "message_delta":
            setStreamMode("responding");
            break;
    }
}
```

### Stream Modes

The UI tracks stream mode to show appropriate indicators:

| Mode | Meaning |
|------|---------|
| `"requesting"` | Waiting for API response |
| `"thinking"` | Model is in extended thinking |
| `"responding"` | Model is generating text |
| `"tool-input"` | Model is generating tool call input |
| `"tool-use"` | Processing tool calls |

### Streaming Wrapper: `pa6` (AsyncIterableStream)

A custom async iterable class that allows enqueuing values from producers and consuming via `for await`:

```javascript
class AsyncIterableStream {
    queue = [];
    readResolve;
    isDone = false;

    enqueue(value)  // Push a value (resolves pending read or buffers)
    done()          // Signal completion
    error(err)      // Signal error

    async next()    // Consume next value (waits if queue empty)
    [Symbol.asyncIterator]()  // Can only be iterated once
}
```

---

## Tool Dispatch & Permission System

### Tool Registry

Tools are registered via `BA6()` which returns the full list of available tools:

```javascript
// Core built-in tools (identified by minified names):
Lv6   // Read tool (FileRead)
zS8   // Glob tool
Vq    // Bash tool
rF    // FileEdit tool
Ju    // FileWrite (MultiEdit)
RD    // Grep tool
F9    // Agent tool (sub-agent spawning)
VD    // Edit tool
ED    // Write tool
tn    // NotebookEdit
hD    // WebFetch
$u    // TodoWrite
YS8   // WebSearch (server-side tool)
KS8   // Config tool
$V6   // AskUserQuestion
vA6   // TaskOutput
gi    // EnterWorktree
Ui    // ExitWorktree
dl1   // ToolSearch (deferred tool loading)
jl6   // Brief tool (plan mode)
```

### Tool Interface

Each tool implements this interface:

```javascript
{
    name: string,
    searchHint: string,
    maxResultSizeChars: number,
    userFacingName(): string,
    isEnabled(): boolean,
    isConcurrencySafe(input): boolean,
    isReadOnly(input): boolean,
    get inputSchema(): ZodSchema,

    // Permission system
    checkPermissions(input, context): Promise<PermissionResult>,
    validateInput(input, context): Promise<ValidationResult>,

    // Execution
    call(input, toolUseContext, canUseTool, signal, onProgress): Promise<Result>,

    // UI rendering
    renderToolUseMessage(input): JSX,
    renderToolResultMessage(result, input, options): JSX,
    renderToolUseProgressMessage(progressEvents): JSX,
    renderToolUseRejectedMessage(): JSX,
    renderToolUseErrorMessage(result, options): JSX,

    // API mapping
    mapToolResultToToolResultBlockParam(result, toolUseId): ToolResultBlock,
    toAutoClassifierInput(input): string,
}
```

### Permission Modes

The system supports multiple permission modes, tracked in `toolPermissionContext`:

| Mode | Behavior |
|------|----------|
| `"default"` | Ask user for each tool use |
| `"acceptEdits"` | Auto-allow file edits |
| `"auto"` | Auto-allow based on safety classifier |
| `"bypassPermissions"` | Skip all permission checks |
| `"dontAsk"` | Deny anything that would require asking |
| `"plan"` | Plan mode - tools restricted to read-only |
| `"bubble"` | Bubble up to parent (sub-agents) |

### Permission Rules

Always-allow rules can be set at multiple levels:
- **CLI args** (`--allowedTools`)
- **Session rules** (accumulated during session)
- **Settings** (persisted in config)

Rules support exact match, prefix match (`command:*`), and wildcard patterns.

### Tool Dispatch Flow

```mermaid
graph TD
    A[Model returns tool_use block] --> B[Validate Input]
    B -->|Invalid| C[Return error to model]
    B -->|Valid| D[Check Permissions]
    D --> E{Permission Result}
    E -->|allow| F[Execute Tool]
    E -->|ask| G[Show Permission Dialog]
    E -->|deny| H[Return denial message]
    E -->|passthrough| I[Check next rule layer]
    G -->|User approves| F
    G -->|User denies| H
    F --> J[Run PreToolUse hooks]
    J --> K[Tool.call()]
    K --> L[Run PostToolUse hooks]
    L --> M[Format result as tool_result]
    M --> N[Append to messages]
```

### Bash Tool Path Validation

The Bash tool has extensive path validation (`sG8()`, `ge9()`, `Fe9()`) that:
- Parses commands to extract file paths
- Validates paths against allowed working directories
- Checks for dangerous operations (`rm` on critical paths, etc.)
- Handles output redirections
- Supports compound commands with `cd`

---

## Multi-turn Flow

### The `UL1` Wrapper

The `UL1` function wraps the streaming API call and handles the multi-turn conversation loop. When the model's response contains `tool_use` blocks:

1. The tool use blocks are extracted from the assistant message
2. Each tool is dispatched (potentially concurrently for `isConcurrencySafe` tools)
3. Tool results are formatted as `tool_result` content blocks
4. A new user message containing the tool results is appended
5. The loop continues with another API call

### Turn Counting

- `maxTurns` limits the number of API round-trips
- When exceeded, yields an `attachment` with `type: "max_turns_reached"`
- Agents have configurable `maxTurns` in their definition
- Hook agents are limited to 50 turns

### Concurrent Tool Execution

Tools marked as `isConcurrencySafe` can run in parallel. The system batches concurrent-safe tools together for execution while serial tools run one at a time.

---

## Context Window Management

### Compaction System

When the conversation grows too large, Claude Code "compacts" it by summarizing older messages:

```mermaid
graph LR
    A[Token Count Exceeds Threshold] --> B[Select Messages to Summarize]
    B --> C[Run PreCompact Hooks]
    C --> D[Call API with Summary Request]
    D --> E[Generate Compact Summary]
    E --> F[Replace Old Messages with Summary]
    F --> G[Re-attach File State]
    G --> H[Run PostCompact Hooks]
    H --> I[Run SessionStart Hooks]
```

**Key compaction function: `wvq()`** which:
1. Takes the messages to summarize and a summary request
2. Calls the API with a specialized compaction prompt
3. Supports cache-sharing optimization for the compact request
4. Has retry logic for streaming failures
5. Returns the summarized assistant message

**Compact summary is wrapped by `Ol6()`:**
```
This session is being continued from a previous conversation that ran out of
context. The summary below covers the earlier portion of the conversation.

[summary content]
```

### Partial Compaction

The system supports partial compaction where only older messages are summarized while recent messages are kept:

- `preCompactTokenCount` / `postCompactTokenCount` tracked for telemetry
- Messages are split into "to summarize" and "to keep" groups
- File read state is restored after compaction via `$vq()` (re-reads recently accessed files)
- Plan files, invoked skills, and task statuses are re-attached as attachments

### Session Memory

A background system (`vv6` module) manages session memory:
- `minimumMessageTokensToInit`: 10,000 tokens before first memory update
- `minimumTokensBetweenUpdate`: 5,000 tokens between updates
- `toolCallsBetweenUpdates`: 3 tool calls between updates
- Memory is persisted to disk and loaded on session resume

### Token Counting

Token counts are estimated via `G5()` (likely using a character-based heuristic) and tracked in `mainLoopTokens`. The system monitors:
- Input tokens, output tokens
- Cache creation tokens, cache read tokens
- Service tier information
- Per-query usage aggregation

---

## Sub-agent System

### Architecture

Claude Code supports two types of sub-agents:

1. **Forked agents** (`GZ`) - inherit the parent's conversation context
2. **Typed agents** (`MN`) - start fresh with a specific agent definition

### Fork Agent: `GZ()`

```javascript
async function GZ({
    promptMessages,      // Messages for the fork
    cacheSafeParams,     // System/user/tool context
    canUseTool,          // Permission function
    querySource,         // e.g., "prompt_suggestion", "compact"
    forkLabel,           // Label for telemetry ("compact", "prompt_suggestion")
    overrides,           // Context overrides
    maxOutputTokens,     // Token limit
    maxTurns,            // Turn limit
    onMessage,           // Message callback
    skipTranscript,      // Don't record to transcript
    skipCacheWrite       // Don't write to cache
}) {
    // Creates a child toolUseContext via fo6()
    // Runs the main loop lS() and collects messages
    // Records to a forked transcript
    // Returns { messages, totalUsage }
}
```

Used for: compaction, prompt suggestions, web search, auto-mode classification.

### Agent Generator: `MN()`

The `MN` async generator creates a full sub-agent from an agent definition:

```javascript
async function* MN({
    agentDefinition,         // Agent config (type, model, tools, etc.)
    promptMessages,          // Initial messages
    toolUseContext,          // Parent context
    canUseTool,             // Permission function
    isAsync,                // Run in background?
    canShowPermissionPrompts,
    forkContextMessages,    // Context from parent conversation
    querySource,            // Source tracking
    override,               // Model/system prompt overrides
    model,                  // Model override
    maxTurns,               // Turn limit
    preserveToolUseResults, // Keep tool results in context
    availableTools,         // Tool set
    allowedTools,           // Permission rules
    contentReplacementState,
    useExactTools,          // Use exact tool set (no filtering)
    worktreePath,           // Git worktree path
    description,            // Task description
    transcriptSubdir,       // Transcript storage location
    onQueryProgress         // Progress callback
}) {
    // 1. Resolve model (agent.model ?? parent model)
    // 2. Create agent ID
    // 3. Connect MCP servers specified by agent
    // 4. Preload skills specified by agent
    // 5. Apply permission mode (bubble, plan, etc.)
    // 6. Run SubagentStart hooks
    // 7. Build tool set from agent definition
    // 8. Create child toolUseContext via fo6()
    // 9. Run lS() loop
    // 10. Yield messages to parent
    // 11. Cleanup MCP connections
}
```

### Agent Context Isolation: `fo6()`

Sub-agents get an isolated context via `fo6()`:

```javascript
function fo6(parentContext, overrides) {
    return {
        readFileState: new Map(),           // Fresh file state
        nestedMemoryAttachmentTriggers: new Set(),
        dynamicSkillDirTriggers: new Set(),
        discoveredSkillNames: new Set(),
        abortController: childAbortController, // Linked to parent
        getAppState: isolatedGetAppState,      // May suppress permission prompts
        setAppState: () => {},                 // No-op for async agents
        setInProgressToolUseIDs: () => {},
        // ... other isolated state
        options: overrides.options ?? parentContext.options,
        agentId: overrides.agentId ?? generateId(),
        agentType: overrides.agentType,
        queryTracking: { chainId, depth: parent.depth + 1 }
    };
}
```

### Background Tasks

Background agents (`Tz4`) run asynchronously via the task system:
- Tracked in `appState.tasks[agentId]`
- Status: `"pending"` | `"running"` | `"completed"` | `"error"`
- Progress tracked: token count, tool use count, recent activities
- Can be resumed via `tl1()` if stopped

### Agent Tool Prompt Guidance

The system prompt includes detailed instructions for when to use forked agents vs typed agents:

> "Fork yourself (omit `subagent_type`) when the intermediate tool output isn't worth keeping in your context."
> "When you specify `subagent_type` -- the agent starts fresh with that type's configuration. It has zero context."

---

## Abort & Cancellation

### AbortController Hierarchy

```mermaid
graph TD
    A[Root AbortController] --> B[Main Loop AbortController]
    B --> C[Tool Execution AbortController]
    B --> D[Sub-agent AbortController via sp]
    D --> E[Sub-agent Tool AbortController]
    A --> F[Background Task AbortController]
```

### Cancellation Sources

| Source | Mechanism |
|--------|-----------|
| **User presses Escape** | `abortController.abort("user-cancel")` |
| **User submits while loading** | `abortController.abort("interrupt")` |
| **Background abort** | `abortController.abort("background")` |
| **Turn limit reached** | Agent loop exits naturally |
| **Hook blocks** | Returns without continuing |

### Child AbortController: `sp()`

Sub-agents get a linked `AbortController` via `sp()` that:
- Aborts when the parent aborts
- Can be aborted independently
- Prevents parent abort from propagating to already-completed children

### Abort Handling in the Loop

When aborted during streaming:
- The API stream is terminated
- `K_` (AbortError) is caught
- Partial assistant messages may be yielded
- Tool execution in progress receives the abort signal
- UI transitions back to input mode

---

## State Management

### App State Store

Claude Code uses a Zustand-compatible store pattern (referenced as `l` in the minified code):

```javascript
// State shape (reconstructed from usage)
{
    // Permission context
    toolPermissionContext: {
        mode: "default" | "acceptEdits" | "auto" | "bypassPermissions" | "plan",
        alwaysAllowRules: { cliArg: [], session: [] },
        additionalWorkingDirectories: Map,
        shouldAvoidPermissionPrompts: boolean,
    },

    // Task tracking
    tasks: { [agentId]: TaskState },

    // Effort/thinking control
    effortValue: "low" | "medium" | "high",
    thinkingEnabled: boolean,

    // Feature flags
    verbose: boolean,
    fastMode: boolean,

    // Plugin system
    plugins: { enabled: [], disabled: [], commands: [], errors: [] },
    mcp: { clients: [], resources: [], tools: [] },

    // UI state
    fileHistory: Map,
    attribution: {},
    promptSuggestion: { text, promptId, shownAt, acceptedAt },

    // Agent definitions
    agentDefinitions: { activeAgents: [], allowedAgentTypes: [] },

    // Team/swarm context
    teamContext: { teamName, teammates },

    // Plan mode
    pendingPlanVerification: { plan, verificationStarted, verificationCompleted },
}
```

### State Access Pattern

- **Read**: `l.getState()` or via `getAppState()` in toolUseContext
- **Write**: `c(updater)` where updater is `(prevState) => newState`
- **Subscribe**: Components use `D8(selector)` (equivalent to `useStore(selector)`)

### Tool Use Context

The `toolUseContext` (built by `dH` callback) is the primary interface for tool execution:

```javascript
{
    abortController,             // Cancellation control
    options: {
        commands,                // Available commands
        tools,                   // Available tools
        debug, verbose,          // Debug flags
        mainLoopModel,           // Current model
        thinkingConfig,          // Thinking mode config
        mcpClients,              // MCP server connections
        mcpResources,            // MCP resources
        isNonInteractiveSession, // Non-interactive flag
        agentDefinitions,        // Agent type registry
        refreshTools,            // Dynamic tool refresh
    },
    getAppState,                 // State reader
    setAppState,                 // State writer
    messages,                    // Conversation messages
    setMessages,                 // Message list updater
    readFileState,               // Tracked file reads
    setToolJSX,                  // UI update for tools
    addNotification,             // Notification system
    sendOSNotification,          // Native OS notifications
    setResponseLength,           // Response length tracker
    setStreamMode,               // Stream mode updater
    onCompactProgress,           // Compaction progress callback
    setInProgressToolUseIDs,     // Active tool tracking
    resume,                      // Resume paused execution
    setConversationId,           // Conversation ID setter
    contentReplacementState,     // Content replacement tracking
    agentId,                     // Current agent ID
    agentType,                   // Current agent type
    queryTracking: { chainId, depth }, // Query chain tracking
}
```

---

## The React Component Tree (Ink)

### Entry Point

The application renders via Ink (`ink.render()`). The main component tree (reconstructed from the minified code around line 7645):

```
<App>
  <PluginLoader />             // OB8 - loads plugins on mount
  <IDESelectionListener />     // YB4 - listens for IDE selection changes
  <RecordingManager />         // Asciicast recording
  <RemoteControlListener />    // rm4 - listens for remote control messages
  <QueueProcessor />           // im4 - processes queued inputs

  <MainView>
    <AgentTaskViewer />        // _B4 - shows sub-agent task status
    <MessageList>              // Renders conversation messages
      <UserMessage />          // User input display
      <AssistantMessage />     // Model response with streaming
      <ToolUseMessage />       // Tool call display
      <ToolResultMessage />    // Tool result display
      <ProgressMessage />      // Progress indicators
      <CompactBoundary />      // Compaction markers
    </MessageList>

    <PermissionDialog />       // Tool permission prompts
    <ElicitationDialog />      // User question dialogs
    <MessageSelector />        // Conversation rewind UI

    <PromptInput>              // User text input
      <ModeIndicator />        // bash/prompt mode
      <PastedContentDisplay /> // Pasted images/text
      <SuggestionDisplay />    // Prompt suggestions
    </PromptInput>

    <StatusBar>                // Bottom status information
      <ModelIndicator />
      <TokenCounter />
      <StreamModeIndicator />
      <NotificationArea />
    </StatusBar>
  </MainView>
</App>
```

### Key UI Hooks and Patterns

**Query Guard** (`GK`): Prevents concurrent queries with a reservation system:
```javascript
const GK = {
    isActive: boolean,        // Is a query running?
    tryStart(): token | null, // Try to start (returns null if busy)
    end(token): boolean,      // End a query
    reserve(): void,          // Reserve for upcoming query
    cancelReservation(): void,
    subscribe(cb): unsubscribe,
    getSnapshot(): boolean
};
```

**Stream Mode Tracking**: The UI uses `setStreamMode` to drive visual indicators:
- Spinner when `"requesting"`
- Thinking indicator when `"thinking"`
- Text streaming when `"responding"`
- Tool input display when `"tool-input"`

**Keyboard Handling**: The main component uses Ink's `useInput` for key handling:
- **Escape**: Abort current operation
- **Double Escape**: Go up messages for rewind
- **Enter**: Submit input
- **Tab**: Autocomplete
- **Ctrl+C**: Exit

### React Compiler Integration

The codebase shows signs of React Compiler usage (React 19+), with the `O6(n)` pattern for memoization:
```javascript
let A = O6(14);  // Allocate 14 memo slots
if (A[0] !== someValue) {
    result = createElement(...);
    A[0] = someValue;
    A[1] = result;
}
```

---

## Hook Lifecycle

### Hook Events

The system supports a comprehensive lifecycle hook system:

| Event | When | Can Block? |
|-------|------|-----------|
| `SessionStart` | Session begins | No |
| `SessionEnd` | Session ends | No |
| `UserPromptSubmit` | Before processing user input | Yes |
| `PreToolUse` | Before tool execution | Yes |
| `PostToolUse` | After tool execution | No |
| `PreCompact` | Before compaction | Yes (code 2) |
| `PostCompact` | After compaction | No |
| `Stop` | Before agent stops | Yes |
| `SubagentStart` | Before sub-agent starts | No (adds context) |
| `FileChanged` | After file modification | No |
| `CwdChanged` | Working directory changed | No |
| `Notification` | Notification triggered | No |
| `TeammateIdle` | Teammate is idle (swarm) | No |
| `TaskCompleted` | Background task done | No |

### Hook Execution

Hooks are executed via `qC()` which:
1. Matches hooks against the event type and optional match query
2. Runs shell command hooks as child processes
3. Runs HTTP hooks via POST requests
4. Runs agent hooks as mini agent loops (up to 50 turns)
5. Returns results including stdout, stderr, exit codes
6. Supports timeout via `CLAUDE_CODE_SESSIONEND_HOOKS_TIMEOUT_MS`

### Hook Input Format

```javascript
{
    session_id,          // Current session ID
    transcript_path,     // Path to transcript file
    cwd,                 // Current working directory
    permission_mode,     // Current permission mode
    agent_id,            // Agent ID (if sub-agent)
    agent_type,          // Agent type
    hook_event_name,     // Event name
    // ... event-specific fields
}
```

---

## Key File Paths

- **Bundled CLI**: `/Users/jamesyong/Projects/project100/research/claude-code-study/npm-package/package/cli.js`
- **SDK Type Definitions**: `/Users/jamesyong/Projects/project100/research/claude-code-study/npm-package/package/sdk-tools.d.ts`
- **Package Manifest**: `/Users/jamesyong/Projects/project100/research/claude-code-study/npm-package/package/package.json`

## Summary of Key Minified Identifiers

| Identifier | Original Name (inferred) | Purpose |
|-----------|-------------------------|---------|
| `lS` | `mainAgentLoop` / `conversationStream` | Main async generator for the agent loop |
| `Zv6` | `streamAPICall` / `createMessageStream` | Streaming API call wrapper |
| `Hr` | `nonStreamingQuery` | Non-streaming API call |
| `oL4` | `rawStreamingCall` | Raw streaming implementation |
| `GZ` | `forkAgent` / `runForkedQuery` | Fork agent (inherits context) |
| `MN` | `spawnAgent` / `createAgentStream` | Typed agent generator |
| `fo6` | `createChildContext` | Child context factory |
| `gV6` | `processStreamEvent` | Stream event dispatcher |
| `U8` | `createUserMessage` | User message factory |
| `RZ` | `createAssistantMessage` | Assistant message factory |
| `hq` | `createAttachment` | Attachment factory |
| `bP` | `normalizeMessages` | Message normalization for API |
| `BA6` | `getAllTools` | Tool registry |
| `SD` | `getDefaultTools` | Default tool set |
| `$B8` | `processInput` | User input processor |
| `wvq` | `runCompaction` | Compaction execution |
| `sp` | `createChildAbortController` | Linked abort controller |
| `sg` | `getCacheControl` | Cache control helper |
| `Q` | `trackEvent` / `telemetry` | Telemetry event tracker |
| `V` | `log` / `debug` | Debug logger |
| `m8` | `getFeatureFlag` | Feature flag reader |
