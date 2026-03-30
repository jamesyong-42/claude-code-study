# Design Patterns & Abstractions in Claude Code

## Executive Summary

Claude Code (v2.1.83) is a 12MB+ TypeScript application compiled via esbuild into a single minified `cli.js`. Despite the obfuscation, clear architectural patterns emerge from string analysis, type definitions, and the open-source plugin system. The codebase employs a layered architecture combining React/Ink terminal UI, an async generator-based conversation loop, a hook-driven plugin system, multi-provider API abstraction, and a defense-in-depth permission model.

---

## 1. Architectural Patterns

### 1.1 Layered Architecture

The application follows a distinct layered architecture:

```
[Terminal UI Layer] - React 19 + Ink (Box, Text, useInput, useApp)
        |
[Command/REPL Layer] - Commander.js CLI, slash commands, interactive prompt
        |
[Conversation Loop Layer] - Async generators, message processing, tool dispatch
        |
[Hook/Plugin Layer] - PreToolUse, PostToolUse, Stop, SessionStart hooks
        |
[Permission Layer] - 6 permission modes, managed settings, sandbox
        |
[API Provider Layer] - Anthropic, Bedrock, Vertex, Foundry abstraction
        |
[Infrastructure] - File I/O, process spawning, MCP protocol, telemetry
```

**Evidence:** The separation is visible in how the code initializes -- `mP()` builds system prompts (conversation layer), React components render the UI, hooks execute independently, and the Anthropic SDK handles HTTP transport.

### 1.2 Event-Driven / Hook Architecture (Primary Pattern)

The dominant architectural pattern is **event-driven with a hook chain**. Nearly every significant action in the system fires a hook event that plugins can intercept:

- `SessionStart` - When a session begins
- `SessionEnd` - When a session ends
- `Setup` - During initial setup
- `PreToolUse` - Before any tool executes (with matcher for tool name)
- `PostToolUse` - After any tool executes
- `PostToolUseFailure` - After a tool fails
- `Stop` / `SubagentStop` - When agent is about to stop
- `StopFailure` - When stop fails
- `Notification` - When a notification fires
- `UserPromptSubmit` - When user submits a prompt
- `PreCompact` / `PostCompact` - Around conversation compaction
- `CwdChanged` - When working directory changes
- `FileChanged` - When a watched file changes
- `InstructionsLoaded` - When CLAUDE.md or memory files load
- `ConfigChange` - When settings change
- `PermissionRequest` - When permission is requested
- `TeammateIdle` - When a teammate becomes idle
- `TaskCompleted` - When a background task finishes
- `Elicitation` / `ElicitationResult` - For MCP elicitation flows
- `StatusLine` - For custom status line updates
- `FileSuggestion` - For file suggestion hooks

**Location in cli.js:** The `Gu()` async generator function (~line 4447) is the central hook dispatcher. Each hook event passes through `IY()` for input construction, then `wr1()` for hook resolution, and finally parallel execution via `Promise.all(M)`.

### 1.3 Async Generator Pipeline

The conversation loop is built on **async generators** (`async function*`), creating a streaming pipeline:

```
User Input -> Async Generator -> API Call -> Stream Response -> Tool Dispatch -> Hook Execution -> UI Render
```

Async generators appear extensively (100+ occurrences of `async function*`, 107+ `for await` loops). This pattern enables:
- Streaming token-by-token output to the terminal
- Interleaving hook execution with tool use
- Cancellation via `AbortSignal` propagation
- Backpressure through generator yield semantics

**Key generators identified:**
- Hook execution (`Gu`, `Ei1`, `wi1`, `$i1`, `ZC1`, `GC1`)
- Conversation loop (main `processMessage`-like function)
- Tool result streaming
- Compact/summarization

---

## 2. React/Ink UI Patterns

### 2.1 React Hooks Usage (116+ occurrences)

The terminal UI uses React 19 with Ink and employs standard hook patterns:

| Hook | Count (approx) | Usage |
|------|----------------|-------|
| `useEffect` | High | Side effects, event listeners, initialization |
| `useState` | High | Local component state (login flow, menus) |
| `useRef` | Medium | Mutable refs for tracking state across renders |
| `useCallback` | Medium | Memoized callbacks for event handlers |
| `useMemo` | Medium | Computed values (message truncation) |
| `useContext` | Medium | Theme, config, queued-message context |
| `useReducer` | Low | Force-update pattern (`useReducer(z => z+1, 0)`) |

### 2.2 React Compiler Memoization (`O6` pattern)

A distinctive pattern found throughout the UI code is the `O6()` hook (React Compiler output):

```javascript
function tk6(A) {
    let q = O6(12);  // allocate 12 memo slots
    let K = yN();
    let _;
    if (q[0] !== K || q[1] !== A)
        _ = () => A.onDone(!1, K), q[0] = K, q[1] = A, q[2] = _;
    else
        _ = q[2];
    // ...
}
```

This is output from the **React Compiler** (formerly React Forget), which automatically memoizes components. The `O6(n)` call allocates an array of `n` memo slots, and each slot is checked with strict equality (`!==`) before recomputing. This replaces manual `useMemo`/`useCallback` usage.

**Prevalence:** This pattern appears in virtually every UI component, confirming React Compiler is applied to the entire codebase.

### 2.3 Context Providers

Multiple React contexts provide cross-cutting concerns:

- **Theme context** (`Uz6`) -- Controls color scheme (e.g., `messageActionsBackground`, `suggestion`)
- **Queued message context** (`Isq`) -- Tracks whether a message is queued with padding info
- **Various UI contexts** for nested component communication

### 2.4 Component Composition

UI components follow standard composition patterns:

- `K1` -- Layout wrapper component (likely a styled Box)
- `m` -- Box component from Ink
- `T` -- Text component from Ink
- `h7` -- Link component for clickable URLs
- `v5` -- Text input component
- `T4` -- Spinner/loading indicator
- `S2` -- "Show more" expander
- `j1` -- Keyboard shortcut hint
- `t8` -- Key binding display

### 2.5 Error Boundary Pattern

Error boundaries exist (20 occurrences of `ErrorBoundary`/`componentDidCatch`), wrapping critical UI sections to prevent crashes from propagating and taking down the entire terminal interface.

---

## 3. State Management

### 3.1 Zustand-Compatible Store

The state is managed through a store accessed via `D8()` (selector hook) and `iA()` (raw setState access), with `k9()` providing direct store access:

```javascript
let A = D8((z) => z.mainLoopModel);       // select specific state
let q = D8((z) => z.toolPermissionContext); // permission context
let _ = iA();                               // get setState function
_.setAppState((z) => ({...z, authVersion: z.authVersion + 1}));
```

### 3.2 State Slices

Identified state properties:

| Slice | Purpose |
|-------|---------|
| `mainLoopModel` | Current model (e.g., `claude-opus-4-6`) |
| `mainLoopModelForSession` | Session-override model |
| `fastMode` | Whether fast/brief mode is active |
| `toolPermissionContext` | Current permission rules and mode |
| `isBriefOnly` | Whether brief output mode is active |
| `viewingAgentTaskId` | Currently viewed background task |
| `notifications` | Notification queue with priority |
| `authVersion` | Auth state version counter |
| `readFileState` | Tracked file read state |

### 3.3 Subscription Pattern

State changes propagate via subscriber callbacks:

```javascript
useEffect(() => {
    let K = (_) => { q({..._}) };
    return p86.add(K), () => { p86.delete(K) };
}, []);
```

This is a Set-based subscription pattern (variable `p86`) where listeners are added/removed, similar to Zustand's `subscribe()`.

---

## 4. Error Handling Patterns

### 4.1 Error Class Hierarchy (Anthropic SDK)

The Anthropic SDK defines a rich error hierarchy:

```
AnthropicError (s7)
  └── APIError (d7) -- HTTP status code errors
       ├── BadRequestError (Vu6) -- 400
       ├── AuthenticationError (I56) -- 401
       ├── PermissionDeniedError (Eu6) -- 403
       ├── NotFoundError (x56) -- 404
       ├── ConflictError (yu6) -- 409
       ├── UnprocessableEntityError (Lu6) -- 422
       ├── RateLimitError (hu6) -- 429
       └── InternalServerError (Ru6) -- 500+
  └── APIConnectionError (b0) -- Network errors
       └── APIConnectionTimeoutError (EB) -- Timeout
  └── APIUserAbortError (K_) -- User cancelled
```

**Location:** Error classes defined around line 313 of cli.js.

### 4.2 Error Sentinels and Classification

Error strings serve as sentinels for different error conditions:

- `Bg` -- Context limit / prompt too long
- `OD` -- Overloaded error
- `Li` -- Cancellation sentinel
- `pG8` -- API timeout
- `uG8` -- Keychain access error
- `mG8` -- Generic API error
- `xG8` -- Credit balance too low
- `_Y6` -- Opus capacity error
- `BG8` -- Generic server error
- `WS1`, `fS1` -- Auth errors

The `Di()` function checks if a string represents a known error condition, and `Mc6()` checks if it should be suppressed.

### 4.3 Retry with Exponential Backoff and Jitter

The API client implements sophisticated retry logic (127 occurrences of retry/backoff patterns):

```javascript
calculateDefaultRetryTimeoutMillis(A, q) {
    let z = q - A;                        // retry index
    let Y = Math.min(0.5 * Math.pow(2, z), 8);  // exponential, cap at 8s
    let w = 1 - Math.random() * 0.25;     // jitter: 75-100%
    return Y * w * 1000;
}
```

Retry decisions honor `Retry-After` headers, `x-should-retry` headers, and automatic retry for status codes 408, 409, 429, and 500+.

### 4.4 Hook Error Handling (3-Tier Exit Code Convention)

Hooks use exit codes as a structured error protocol:
- **Exit 0** -- Success, stdout shown to user
- **Exit 1** -- Non-blocking error, stderr shown to user but not Claude
- **Exit 2** -- Blocking error, stderr shown to Claude, tool call prevented

This creates a clean error taxonomy for the hook system without requiring JSON parsing for simple cases.

### 4.5 SuppressedError Polyfill

The codebase includes a polyfill for the TC39 `SuppressedError` (from the `using` declarations proposal), indicating use of the explicit resource management pattern with `Symbol.dispose` and `Symbol.asyncDispose` (224 occurrences).

---

## 5. Async Patterns

### 5.1 Async Generator Pipeline (Primary)

The core conversation pattern uses async generators that yield messages, progress events, and hook results:

```javascript
async function* Ei1(A, q, K=G$, _=false, z, Y, w, $, O) {
    let j = z ? "SubagentStop" : "Stop";
    // ...
    yield* Gu({hookInput: X, toolUseID: By(), signal: q, ...});
}
```

Generators are composed via `yield*` delegation, creating deep chains:
- `wi1` (PreToolUse) -> `Gu` (generic hook executor) -> `N` (per-hook generators)
- `Ei1` (Stop) -> `Gu` -> hook-specific handlers

### 5.2 Parallel Async Iterator Merging

The `gL8()` function merges multiple async iterators in parallel (similar to `Promise.all` but for iterators):

```javascript
for await (let I of gL8(N)) {
    if (E[I.outcome]++) ...
    if (I.blockingError) yield { blockingError: I.blockingError };
    // ...
}
```

This allows multiple hooks to execute concurrently while results stream through a single iteration point.

### 5.3 AbortController/AbortSignal (108 occurrences)

Cancellation propagates through the entire system via `AbortSignal`:

```javascript
let {signal: d, cleanup: o} = ck(AbortSignal.timeout(U), _);
```

The `ck()` function creates a composite signal that aborts when either a timeout expires or a parent signal aborts, with a cleanup function to prevent leaks.

### 5.4 AsyncLocalStorage for Context Propagation

Node.js `AsyncLocalStorage` (9 occurrences) propagates context without explicit parameter passing:

```javascript
import { AsyncLocalStorage } from "async_hooks";
let $j7 = new AsyncLocalStorage();

function q$8() { return $j7.getStore()?.workload; }
function K$8(A, q) { return $j7.run({ workload: A }, q); }
```

Used for tracking workload context (e.g., "cron") across async boundaries.

### 5.5 Promise.all for Parallel Operations

`Promise.all` appears frequently (110+ occurrences with `map`), used for:
- Parallel hook execution
- Concurrent system prompt section generation
- Parallel file operations
- Batch API calls

```javascript
let [Y, w, $] = await Promise.all([PS(z), zWq(), efq(q, K)]);
```

---

## 6. Type System Patterns

### 6.1 Union Types (Discriminated Unions)

The `sdk-tools.d.ts` type definitions use **discriminated unions** extensively:

**Tool Input/Output Union:**
```typescript
export type ToolInputSchemas =
  | AgentInput | BashInput | FileEditInput | FileReadInput | ...;
export type ToolOutputSchemas =
  | AgentOutput | BashOutput | FileEditOutput | FileReadOutput | ...;
```

**FileReadOutput (Type Discriminated by `type` field):**
```typescript
export type FileReadOutput =
  | { type: "text"; file: { filePath: string; content: string; ... } }
  | { type: "image"; file: { base64: string; type: "image/jpeg" | ...; ... } }
  | { type: "notebook"; file: { filePath: string; cells: unknown[]; } }
  | { type: "pdf"; file: { filePath: string; base64: string; ... } }
  | { type: "parts"; file: { filePath: string; count: number; ... } };
```

**AgentOutput (Status-Discriminated):**
```typescript
export type AgentOutput =
  | { status: "completed"; agentId: string; content: {...}[]; ... }
  | { status: "async_launched"; agentId: string; outputFile: string; ... };
```

### 6.2 Branded Types

The codebase uses branded types (24 occurrences of `branded`/`opaque`/`__brand`) for type safety on primitive values, preventing accidental mixing of IDs, paths, or tokens that share the same underlying type.

### 6.3 Zod Runtime Validation

Zod schemas (14+ occurrences of `z.object`, `z.string`, etc.) validate data at runtime:

```javascript
B1_ = p6(() => R.object({
    thinking: R.string(),
    shouldBlock: R.boolean(),
    reason: R.string()
}));
```

The `p6()` wrapper is a lazy evaluation pattern that defers Zod schema construction until first use.

### 6.4 JSON Schema to TypeScript Pipeline

The `sdk-tools.d.ts` file is auto-generated from JSON Schema definitions via `json-schema-to-typescript`. This means the source of truth for tool interfaces is a JSON Schema file, with TypeScript types derived automatically. This ensures API-level documentation and type safety stay in sync.

### 6.5 Tuple Types with Fixed Length Constraints

For structured inputs like `AskUserQuestionInput`, the type system uses tuple types with `@minItems`/`@maxItems` annotations to constrain array lengths at the type level:

```typescript
questions: [QuestionDef] | [QuestionDef, QuestionDef] | [QuestionDef, QuestionDef, QuestionDef] | [QuestionDef, QuestionDef, QuestionDef, QuestionDef];
options: [OptionDef, OptionDef] | [OptionDef, OptionDef, OptionDef] | [OptionDef, OptionDef, OptionDef, OptionDef];
```

---

## 7. Plugin Architecture Patterns

### 7.1 Plugin Discovery (Component Scanning)

At startup, plugins are discovered through a structured directory scan:

1. Read `.claude-plugin/plugin.json` for each enabled plugin
2. Discover components in default paths (`commands/`, `agents/`, `skills/`, `hooks/`)
3. Parse YAML frontmatter and JSON configurations
4. Register components with the runtime
5. Initialize MCP servers and register hooks

### 7.2 Hook Types (Strategy Pattern)

Hooks support multiple execution strategies, selectable via the `type` field:

| Type | Description |
|------|-------------|
| `command` | Shell command, receives JSON on stdin, outputs JSON on stdout |
| `prompt` | AI-evaluated prompt with access to `$TOOL_INPUT` variables |
| `agent` | Full agent execution as hook |
| `http` | HTTP webhook to external service |
| `callback` | Programmatic callback (internal use) |
| `function` | Function hook (internal, REPL-only) |

Each type is dispatched in the `Gu()` function:

```javascript
if (I.type === "callback") { ... }
if (I.type === "function") { ... }
if (I.type === "prompt") { ... }
if (I.type === "agent") { ... }
if (I.type === "http") { ... }
// default: command type
```

### 7.3 Matcher Pattern (Glob/Regex Filtering)

Hooks are filtered by a `matcher` field that supports glob-like patterns:

```json
{
  "PreToolUse": [
    { "matcher": "Write|Edit", "hooks": [...] },
    { "matcher": "Bash", "hooks": [...] },
    { "matcher": "mcp__.*__delete.*", "hooks": [...] }
  ]
}
```

The `wr1()` function resolves which hooks apply to a given event and context.

### 7.4 Plugin Component Types

Plugins can contain five component types:

1. **Commands** -- Slash commands (`.md` files with YAML frontmatter)
2. **Agents** -- Specialized sub-agents (`.md` files defining system prompts)
3. **Skills** -- Knowledge bases loaded contextually (`SKILL.md` + references)
4. **Hooks** -- Event handlers (`hooks.json` + scripts)
5. **MCP Servers** -- External tool providers (`.mcp.json` configuration)

### 7.5 Hook Return Protocol

Hooks communicate back through a structured JSON protocol:

```javascript
// Possible hook outcomes:
yield { message: ... };                    // System message to display
yield { blockingError: ... };              // Block the tool call
yield { preventContinuation: true };       // Stop the agent
yield { additionalContexts: [...] };       // Inject context
yield { initialUserMessage: ... };         // Modify initial prompt
yield { watchPaths: [...] };               // Register file watchers
yield { updatedMCPToolOutput: ... };       // Replace MCP tool output
yield { permissionBehavior: "allow"|"deny"|"ask"|"passthrough" };
yield { updatedInput: ... };               // Modify tool input
yield { elicitationResponse: ... };        // Handle elicitation
```

Permission decisions use a precedence system: `deny` > `ask` > `allow` > `passthrough`.

---

## 8. Abstraction Layers

### 8.1 Provider Abstraction (Multi-Cloud)

The API layer abstracts across multiple providers:

- **Anthropic API** (primary) -- Direct API with `x-api-key` header
- **Amazon Bedrock** -- AWS credentials-based
- **Google Vertex AI** -- GCP-based
- **Microsoft Foundry** -- Azure-based

The `JH()` function resolves authentication headers, choosing between OAuth tokens and API keys. The user agent string (`Bh()`) identifies the entrypoint and SDK version.

Provider selection is environment-variable driven:
```javascript
function Bh() {
    return `claude-cli/${VERSION} (external, ${process.env.CLAUDE_CODE_ENTRYPOINT ?? "cli"}...)`;
}
```

### 8.2 Tool Abstraction

All tools share a common interface pattern (visible in `sdk-tools.d.ts`):

```
ToolInput -> Tool Execution -> ToolOutput
```

Each tool has:
- A typed `Input` interface (e.g., `BashInput`, `FileReadInput`)
- A typed `Output` interface (e.g., `BashOutput`, `FileReadOutput`)
- Permission requirements
- Hook integration points (PreToolUse, PostToolUse)

The 23 tools identified: Agent, Bash, TaskOutput, ExitPlanMode, FileEdit, FileRead, FileWrite, Glob, Grep, TaskStop, ListMcpResources, Mcp, NotebookEdit, ReadMcpResource, SubscribeMcpResource, UnsubscribeMcpResource, SubscribePolling, UnsubscribePolling, TodoWrite, WebFetch, WebSearch, AskUserQuestion, Config, EnterWorktree, ExitWorktree.

### 8.3 Message Abstraction

Messages use a multi-role structure consistent with the Anthropic API:

- `system` -- System prompts (with dynamic sections)
- `user` -- User input
- `assistant` -- Model responses
- `tool_use` -- Tool invocations
- `tool_result` -- Tool responses

Internal message types extend this with:
- `progress` -- Hook progress updates
- `attachment` -- Hook success/error attachments
- `hook_system_message` -- Hook-injected system messages

### 8.4 Subagent Abstraction

The `AgentInput` interface reveals a sophisticated agent spawning abstraction:

```typescript
interface AgentInput {
    description: string;        // 3-5 word task description
    prompt: string;             // Full task prompt
    subagent_type?: string;     // Specialized agent type
    model?: "sonnet" | "opus" | "haiku";  // Model override
    run_in_background?: boolean; // Async execution
    name?: string;              // Addressable name
    team_name?: string;         // Team context
    mode?: "acceptEdits" | "bypassPermissions" | "default" | "dontAsk" | "plan";
    isolation?: "worktree";     // Git worktree isolation
}
```

Agents can be launched synchronously or in background, with worktree isolation for parallel file modifications.

---

## 9. Caching Patterns

### 9.1 Prompt Caching (Anthropic API-Level)

The Anthropic API supports prompt caching at the protocol level (84 occurrences of cache-related tokens):

```javascript
cache_creation_input_tokens: number | null;
cache_read_input_tokens: number | null;
cache_creation: {
    ephemeral_1h_input_tokens: number;
    ephemeral_5m_input_tokens: number;
} | null;
```

Two cache tiers exist:
- **5-minute ephemeral cache** -- For frequently reused content
- **1-hour ephemeral cache** -- For longer-lived content

The system prompt includes a `__SYSTEM_PROMPT_DYNAMIC_BOUNDARY__` marker to separate cacheable static content from dynamic per-turn content.

### 9.2 Conversation Compaction

When conversations grow too large, a compaction process summarizes them:

```javascript
async function fv6(A, q, K, _, z, Y=false, w) {
    // Pre-compact hooks
    let J = await Wv6({trigger: Y ? "auto" : "manual", ...});
    // API call to summarize
    let f = await wvq({messages: A, summaryRequest: D, ...});
    // Post-compact hooks
    let o = await Uv8({trigger: Y ? "auto" : "manual", ...});
    // Telemetry
    Q("tengu_compact", {preCompactTokenCount, postCompactTokenCount, ...});
}
```

This triggers automatically when token count exceeds a threshold, or manually via `/compact`.

### 9.3 Lazy Evaluation / Memoization

The `p6()` function wraps expensive computations in lazy evaluation:

```javascript
B1_ = p6(() => R.object({ thinking: R.string(), ... }));
```

The React Compiler's `O6()` pattern provides automatic memoization across all UI components.

### 9.4 File Read State Tracking

The `readFileState` in the app state tracks which files have been read, enabling the system to:
- Avoid re-reading unchanged files
- Track file versions across compaction
- Rebuild file context after compaction

---

## 10. Concurrency Patterns

### 10.1 Parallel Hook Execution

Multiple hooks for the same event run in parallel via `Promise.all`:

```javascript
let M = D.map(async function*({hook, pluginRoot, pluginId}, g) {
    // Each hook executes independently
});
// Results merged through gL8() async iterator merger
for await (let I of gL8(N)) { ... }
```

### 10.2 Background Agent Execution

Agents can run in the background with `run_in_background: true`:

```typescript
{ status: "async_launched"; agentId: string; outputFile: string; }
```

Progress is tracked via `fT8()` which emits `task_progress` events with usage stats.

### 10.3 Git Worktree Isolation

For parallel file modifications, agents can use `isolation: "worktree"`:
- Creates a temporary git worktree
- Agent operates on isolated copy
- `EnterWorktree` / `ExitWorktree` tools manage lifecycle
- 106 occurrences of worktree-related code

### 10.4 AbortSignal Composition

Signals are composed for cooperative cancellation:

```javascript
let {signal, cleanup} = ck(AbortSignal.timeout(U), parentSignal);
// ... use signal ...
cleanup?.();
```

### 10.5 Debounce and Throttle (742 occurrences)

Rate limiting prevents excessive operations:
- Status line updates are debounced
- File change notifications are throttled
- Hook execution has configurable timeouts
- API calls respect rate limits

---

## 11. Security Patterns

### 11.1 Defense-in-Depth (Permission Layers)

Security operates at multiple layers:

1. **Permission Modes** (6 modes):
   - `default` -- Standard interactive permission prompts
   - `acceptEdits` -- Auto-approve file edits
   - `dontAsk` -- Skip permission prompts
   - `bypassPermissions` -- Disable all checks (can be disabled via managed settings)
   - `plan` -- Require plan approval before execution
   - Custom per-tool settings

2. **Managed Settings** (Enterprise):
   ```json
   {
     "permissions": { "ask": ["Bash"], "deny": ["WebSearch", "WebFetch"] },
     "allowManagedPermissionRulesOnly": true,
     "allowManagedHooksOnly": true
   }
   ```

3. **Sandbox** (Bash-specific):
   ```json
   {
     "sandbox": {
       "autoAllowBashIfSandboxed": false,
       "network": { "allowedDomains": [], "allowLocalBinding": false }
     }
   }
   ```

4. **Hook-Based Validation** (PreToolUse):
   - Hooks can return `deny` to block tool calls
   - Exit code 2 blocks tool execution
   - Multiple hooks' decisions are merged with `deny > ask > allow > passthrough` precedence

### 11.2 Workspace Trust

The `BC8()` function checks workspace trust before executing hooks:

```javascript
if (BC8()) {
    V("Skipping hook execution - workspace trust not accepted");
    return;
}
```

### 11.3 Token/Credential Safety

- OAuth tokens use bearer auth: `Authorization: Bearer ${token}`
- API keys use custom header: `X-Api-Key: ${apiKey}`
- Tokens validated before use via `Op()` (expiry check)
- Environment variable `CLAUDE_CODE_OAUTH_TOKEN` for CI/CD

### 11.4 Auto-Mode Security Classifier

A separate security classifier model evaluates tool calls in auto-mode:

```javascript
{
    type: "custom", name: "security_classifier",
    input_schema: {
        thinking: { type: "string" },
        shouldBlock: { type: "boolean" },
        reason: { type: "string" }
    }
}
```

Uses `claude-sonnet-4-6` as the classifier model, with instructions to "err on the side of blocking."

### 11.5 `dangerouslyDisableSandbox`

The `BashInput` interface includes a deliberately named escape hatch:

```typescript
dangerouslyDisableSandbox?: boolean;
```

The naming convention follows React's `dangerouslySetInnerHTML` pattern -- making unsafe usage explicit and searchable.

---

## 12. Configuration Patterns

### 12.1 Layered Configuration Hierarchy

Settings are loaded from multiple sources with increasing precedence:

1. **Default settings** -- Built-in defaults
2. **Enterprise managed settings** (`managed-settings.json`) -- Organization-wide
3. **User settings** (`settings.json`) -- Per-user global
4. **Project settings** (`.claude/settings.json`) -- Per-project
5. **Local settings** (`settings.local.json`) -- Per-machine (gitignored)
6. **Environment variables** -- Runtime overrides
7. **CLI flags** -- Highest precedence

### 12.2 Feature Flags (`m8` function, 78 flags)

Feature flags use the `m8("tengu_*", default)` pattern:

```javascript
m8("tengu_tight_weave", true)     // Tight output formatting
m8("tengu_compact_cache_prefix", false)  // Prompt cache sharing for compaction
m8("tengu_lean_cast", false)      // Leaner type casting
m8("tengu_kairos_brief", false)   // Brief mode in Kairos context
m8("tengu_cork_m4q", false)       // Cork M4Q optimization
m8("tengu_system_prompt_global_cache", false)  // Global cache for system prompts
```

All flags use the `tengu_` prefix (internal codename), with boolean defaults. These are likely controlled by a server-side feature flag service.

### 12.3 Environment Variable Configuration

200+ environment variables are checked, including:

- `CLAUDE_CODE_ENTRYPOINT` -- How Claude Code was launched (cli, sdk, extension)
- `CLAUDE_CODE_SIMPLE` -- Simplified mode (no hooks, basic prompts)
- `CLAUDE_AGENT_SDK_VERSION` -- SDK version for agent context
- `CLAUDE_AGENT_SDK_CLIENT_APP` -- Client app identifier
- `ANTHROPIC_LOG` -- Logging level
- `API_TIMEOUT_MS` -- Custom API timeout
- `DISABLE_EXTRA_USAGE_COMMAND` -- Feature toggle

### 12.4 CLAUDE.md Instruction Loading

Project-specific instructions are loaded from multiple CLAUDE.md files:

- `~/.claude/CLAUDE.md` -- Global user instructions
- `{project}/CLAUDE.md` -- Project-level instructions
- Memory files loaded via `InstructionsLoaded` hooks
- Instructions contribute to system prompt sections

### 12.5 Model Configuration

Model selection uses a mapping pattern:

```javascript
lR1 = {
    opus: "claude-opus-4-6",
    sonnet: "claude-sonnet-4-6",
    haiku: "claude-haiku-4-5-20251001"
};
```

Models can be overridden at multiple levels: global default, session override (`mainLoopModelForSession`), per-agent override, and per-request.

---

## 13. Telemetry and Observability Patterns

### 13.1 Event Tracking (`Q` function, 239+ events)

The `Q("tengu_*", {...})` function logs structured telemetry events:

```javascript
Q("tengu_compact", {
    preCompactTokenCount: $,
    postCompactTokenCount: C,
    isAutoCompact: Y,
    querySource: d,
    // ...
});
```

### 13.2 Span Tracking

Hook execution is tracked with spans:

```javascript
let Z = C5q(H, J, D.length, m6(W));  // Start span
// ... execution ...
b5q(Z, {numSuccess, numBlocking, ...});  // End span
```

### 13.3 Structured Logging

The `V()` function provides structured logging with levels:

```javascript
V("executePreToolHooks called for tool: " + A);
V("hook failed: " + k, { level: "error" });
V("hook completed with status " + v.status, { level: "warn" });
```

### 13.4 OpenTelemetry Integration

OpenTelemetry metrics are recorded via `xj6()?.observe()`:

```javascript
xj6()?.observe("hook_duration_ms", x);
```

52 occurrences of telemetry-related patterns confirm comprehensive observability.

---

## 14. Additional Notable Patterns

### 14.1 Explicit Resource Management (`using`)

224 occurrences of `Symbol.dispose`/`Symbol.asyncDispose` indicate widespread use of the TC39 Explicit Resource Management proposal:

```javascript
var Cn4 = Symbol.dispose || Symbol.for("Symbol.dispose");
var bn4 = Symbol.asyncDispose || Symbol.for("Symbol.asyncDispose");
```

This ensures resources (file handles, abort controllers, temp directories) are cleaned up deterministically.

### 14.2 Color Assignment for Subagents

A rotating color assignment pattern tracks subagents:

```javascript
let Ej = ["red", "blue", "green", "yellow", "purple", "orange", "pink", "cyan"];
let yj = {
    red: "red_FOR_SUBAGENTS_ONLY",
    blue: "blue_FOR_SUBAGENTS_ONLY",
    // ...
};
```

### 14.3 Scratchpad Pattern

A session-specific scratchpad directory provides isolated temporary storage:

> "The scratchpad directory is session-specific, isolated from the user's project, and can be used freely without permission prompts."

### 14.4 Dynamic System Prompt Construction

System prompts are assembled from multiple sections, each generated by a tagged function:

```javascript
let H = [
    Gg("memory", () => JZ8()),
    Gg("ant_model_override", () => _s9()),
    Gg("env_info_simple", () => efq(q, K)),
    Gg("language", () => zs9(O.language)),
    Gg("output_style", () => Ys9(w)),
    Gwq("mcp_instructions", () => ws9(_), "MCP servers connect/disconnect between turns"),
    Gg("scratchpad", () => Zs9()),
    Gg("frc", () => Gs9(q)),
    Gg("summarize_tool_results", () => vs9),
    Gg("brief", () => Ts9())
];
```

`Gg()` creates static sections; `Gwq()` creates dynamic sections that may change between turns. This is a **builder pattern** for prompt construction.

### 14.5 Rate Limit Upsell Pattern

The UI includes sophisticated rate-limit handling with contextual upsell messaging:

```javascript
function my_({shouldShowUpsell, isMax20x, isExtraUsageCommandEnabled, ...}) {
    if (isMax20x) {
        if (isExtraUsageCommandEnabled) return "/extra-usage to finish what you're working on.";
        return "/login to switch to an API usage-billed account.";
    }
    // ... more branches
}
```

---

## Summary Table

| Pattern | Category | Occurrences | Key Locations |
|---------|----------|-------------|---------------|
| Async Generators | Async | 100+ | Hook system, conversation loop |
| React Compiler (`O6`) | UI | Pervasive | All UI components |
| Hook Events | Plugin | 20+ event types | `Gu()` dispatcher |
| Discriminated Unions | Types | Core type system | `sdk-tools.d.ts` |
| Retry + Backoff | Error | 127 | Anthropic SDK client |
| AbortSignal | Cancellation | 108 | Cross-cutting |
| Feature Flags | Config | 78 flags | `m8("tengu_*")` |
| Telemetry Events | Observability | 239+ | `Q("tengu_*")` |
| Resource Disposal | Memory | 224 | `Symbol.dispose` pattern |
| Permission Layers | Security | 371 | Multi-layer checking |
| Prompt Caching | Performance | 84 | API-level cache control |
| Parallel Hooks | Concurrency | Core pattern | `Promise.all` + `gL8` merger |
| Worktree Isolation | Concurrency | 106 | `EnterWorktree`/`ExitWorktree` |
| Layered Config | Config | 152 refs | Settings hierarchy |
| Provider Abstraction | API | 177 | Multi-cloud support |
