# Claude Agent SDK -- Comprehensive Reference

> **Note:** The Claude Code SDK was renamed to the **Claude Agent SDK** in early 2026.
> The `@anthropic-ai/claude-code` npm package (v2.1.83 at time of study) ships the CLI
> binary and `sdk-tools.d.ts` type definitions. The **Agent SDK** is distributed as
> separate packages: `@anthropic-ai/claude-agent-sdk` (TypeScript) and `claude-agent-sdk`
> (Python).

---

## Table of Contents

1. [Overview -- What the Agent SDK Is](#1-overview)
2. [Architecture -- How It Relates to the CLI](#2-architecture)
3. [TypeScript SDK](#3-typescript-sdk)
4. [Python SDK](#4-python-sdk)
5. [Streaming Output](#5-streaming-output)
6. [Structured Outputs](#6-structured-outputs)
7. [Tool Approval Callbacks -- Programmatic Permissions](#7-tool-approval-callbacks)
8. [sdk-tools.d.ts -- Built-in Tool Type Definitions](#8-sdk-tools-dts)
9. [Session Management](#9-session-management)
10. [Custom Tool Definitions and Restrictions](#10-custom-tool-definitions-and-restrictions)
11. [Hooks -- Lifecycle Event Callbacks](#11-hooks)
12. [Error Handling and Retry Patterns](#12-error-handling-and-retry-patterns)
13. [CLI SDK Mode vs Python/TypeScript SDK Packages](#13-cli-sdk-mode-vs-sdk-packages)
14. [Practical Examples](#14-practical-examples)

---

## 1. Overview

The Claude Agent SDK gives programmatic access to the same agentic loop, built-in tools, and context management that power Claude Code. Instead of interacting through the terminal, you call `query()` from Python or TypeScript and receive a stream of messages as the agent reads files, runs commands, edits code, searches the web, and more -- all autonomously.

### Key characteristics

| Property | Detail |
|----------|--------|
| **Package (TS)** | `@anthropic-ai/claude-agent-sdk` |
| **Package (Python)** | `claude-agent-sdk` |
| **Runtime requirements** | Node.js 18+ (TS) / Python 3.10+ (Python) |
| **Authentication** | `ANTHROPIC_API_KEY` env var, or Bedrock / Vertex AI / Azure credentials |
| **Primary entry point** | `query()` -- async generator yielding messages |
| **Built-in tools** | Read, Write, Edit, Bash, Glob, Grep, WebSearch, WebFetch, AskUserQuestion, Agent, NotebookEdit, TodoWrite, and more |
| **Tool execution** | Handled by the SDK internally -- no user-side tool loop required |
| **MCP support** | stdio, SSE, HTTP, and in-process SDK servers |
| **Session persistence** | Automatic JSONL-based session files; resume/fork supported |

### What makes it different from the Anthropic Client SDK

The Anthropic Client SDK (`anthropic` / `@anthropic-ai/sdk`) gives raw API access where
**you implement the tool execution loop**. The Agent SDK wraps that with autonomous tool
execution:

```python
# Client SDK: YOU implement the tool loop
response = client.messages.create(...)
while response.stop_reason == "tool_use":
    result = your_tool_executor(response.tool_use)
    response = client.messages.create(tool_result=result, **params)

# Agent SDK: Claude handles tools autonomously
async for message in query(prompt="Fix the bug in auth.py"):
    print(message)
```

```typescript
// Client SDK: YOU implement the tool loop
let response = await client.messages.create({ ...params });
while (response.stop_reason === "tool_use") {
  const result = yourToolExecutor(response.tool_use);
  response = await client.messages.create({ tool_result: result, ...params });
}

// Agent SDK: Claude handles tools autonomously
for await (const message of query({ prompt: "Fix the bug in auth.py" })) {
  console.log(message);
}
```

### Third-party API provider authentication

| Provider | Env var | Additional requirements |
|----------|---------|------------------------|
| **Amazon Bedrock** | `CLAUDE_CODE_USE_BEDROCK=1` | AWS credentials configured |
| **Google Vertex AI** | `CLAUDE_CODE_USE_VERTEX=1` | Google Cloud credentials configured |
| **Microsoft Azure** | `CLAUDE_CODE_USE_FOUNDRY=1` | Azure credentials configured |

---

## 2. Architecture

```
+------------------------------------------------------+
|  Your Application (Python or TypeScript)              |
|                                                       |
|   query(prompt, options) --> AsyncGenerator<Message>   |
+-------------------------------+-----------------------+
                                |
                    stdio JSON-line protocol
                                |
+-------------------------------v-----------------------+
|  Claude Code CLI Process (Node.js)                    |
|                                                       |
|  +------------------+  +---------------------------+  |
|  | Agent Loop       |  | Built-in Tools            |  |
|  | (orchestrator)   |  | Read, Write, Edit, Bash,  |  |
|  |                  |  | Glob, Grep, WebSearch,    |  |
|  | Prompt -> API    |  | WebFetch, Agent, etc.     |  |
|  | API -> Tool Use  |  +---------------------------+  |
|  | Tool -> Result   |                                 |
|  | Result -> API    |  +---------------------------+  |
|  | (repeat)         |  | MCP Servers               |  |
|  +------------------+  | (stdio/SSE/HTTP/SDK)      |  |
|                        +---------------------------+  |
+-------------------------------+-----------------------+
                                |
                        Claude API / Bedrock / Vertex
```

**Key insight:** The SDK spawns a Claude Code CLI child process and communicates over
stdin/stdout using a JSON-line protocol. The SDK packages are thin wrappers around
this process communication -- the heavy lifting (tool execution, context management,
session persistence) happens inside the same Claude Code binary that powers the
interactive CLI.

The `spawnClaudeCodeProcess` option (TypeScript) allows overriding this to run the
CLI in containers, VMs, or remote environments.

---

## 3. TypeScript SDK

### Installation

```bash
npm install @anthropic-ai/claude-agent-sdk
```

### Core Functions

#### `query()`

The primary entry point. Returns an async generator that streams messages.

```typescript
function query({
  prompt,
  options
}: {
  prompt: string | AsyncIterable<SDKUserMessage>;
  options?: Options;
}): Query;
```

**Returns** a `Query` object extending `AsyncGenerator<SDKMessage, void>` with additional
control methods.

##### Basic usage

```typescript
import { query } from "@anthropic-ai/claude-agent-sdk";

for await (const message of query({
  prompt: "Find and fix the bug in auth.py",
  options: { allowedTools: ["Read", "Edit", "Bash"] }
})) {
  console.log(message);
}
```

##### The `Query` object

The returned `Query` extends `AsyncGenerator` with these methods:

| Method | Description |
|--------|-------------|
| `interrupt()` | Interrupt the running query (streaming input mode) |
| `rewindFiles(userMessageId, opts?)` | Restore files to state at a message (requires `enableFileCheckpointing: true`) |
| `setPermissionMode(mode)` | Change permission mode mid-session |
| `setModel(model?)` | Change model mid-session |
| `setMaxThinkingTokens(n)` | *(Deprecated)* Use `thinking` option instead |
| `initializationResult()` | Get full init data (commands, models, account) |
| `supportedCommands()` | List available slash commands |
| `supportedModels()` | List available models |
| `supportedAgents()` | List available subagents |
| `mcpServerStatus()` | Get MCP server connection status |
| `accountInfo()` | Get account information |
| `reconnectMcpServer(name)` | Reconnect a failed MCP server |
| `toggleMcpServer(name, enabled)` | Enable/disable MCP server |
| `setMcpServers(servers)` | Dynamically replace MCP servers for the session |
| `streamInput(stream)` | Stream input messages for multi-turn conversations |
| `stopTask(taskId)` | Stop a background task |
| `close()` | Terminate the process and clean up |

#### `tool()`

Creates a type-safe MCP tool definition for use with in-process SDK MCP servers.

```typescript
import { tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";

const searchTool = tool(
  "search",
  "Search the web",
  { query: z.string() },
  async ({ query }) => {
    return { content: [{ type: "text", text: `Results for: ${query}` }] };
  },
  { annotations: { readOnlyHint: true, openWorldHint: true } }
);
```

| Parameter | Type | Description |
|-----------|------|-------------|
| `name` | `string` | Tool identifier |
| `description` | `string` | Human-readable description |
| `inputSchema` | `AnyZodRawShape` | Zod schema for inputs (Zod 3 and 4 supported) |
| `handler` | `(args, extra) => Promise<CallToolResult>` | Async handler |
| `extras` | `{ annotations?: ToolAnnotations }` | Optional MCP annotations |

#### `createSdkMcpServer()`

Creates an in-process MCP server.

```typescript
import { createSdkMcpServer, tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";

const addTool = tool("add", "Add numbers", { a: z.number(), b: z.number() },
  async ({ a, b }) => ({ content: [{ type: "text", text: `${a + b}` }] })
);

const calculator = createSdkMcpServer({
  name: "calculator",
  version: "1.0.0",
  tools: [addTool],
});

// Use in query options
for await (const msg of query({
  prompt: "What is 2 + 3?",
  options: {
    mcpServers: { calc: calculator },
    allowedTools: ["mcp__calc__add"],
  }
})) { /* ... */ }
```

#### Session management functions

| Function | Description | Return type |
|----------|-------------|-------------|
| `listSessions(options?)` | List past sessions with metadata | `Promise<SDKSessionInfo[]>` |
| `getSessionMessages(sessionId, options?)` | Read messages from a session | `Promise<SessionMessage[]>` |
| `getSessionInfo(sessionId, options?)` | Get metadata for a single session | `Promise<SDKSessionInfo \| undefined>` |
| `renameSession(sessionId, title, options?)` | Rename a session | `Promise<void>` |
| `tagSession(sessionId, tag, options?)` | Tag or untag a session | `Promise<void>` |

### Options Reference

The full `Options` type for `query()`:

| Property | Type | Default | Description |
|----------|------|---------|-------------|
| `abortController` | `AbortController` | auto | Controller for cancellation |
| `additionalDirectories` | `string[]` | `[]` | Extra directories Claude can access |
| `agent` | `string` | -- | Agent name for the main thread |
| `agents` | `Record<string, AgentDefinition>` | -- | Programmatic subagent definitions |
| `allowDangerouslySkipPermissions` | `boolean` | `false` | Required when using `bypassPermissions` |
| `allowedTools` | `string[]` | `[]` | Tools to auto-approve (does NOT restrict to only these) |
| `betas` | `SdkBeta[]` | `[]` | Enable beta features (e.g., `['context-1m-2025-08-07']`) |
| `canUseTool` | `CanUseTool` | -- | Custom permission callback |
| `continue` | `boolean` | `false` | Continue most recent conversation |
| `cwd` | `string` | `process.cwd()` | Working directory |
| `debug` | `boolean` | `false` | Enable debug mode |
| `debugFile` | `string` | -- | Write debug logs to file |
| `disallowedTools` | `string[]` | `[]` | Tools to always deny (overrides everything) |
| `effort` | `'low'\|'medium'\|'high'\|'max'` | `'high'` | Thinking effort level |
| `enableFileCheckpointing` | `boolean` | `false` | Enable file change tracking for rewind |
| `env` | `Record<string, string>` | `process.env` | Environment variables |
| `executable` | `'bun'\|'deno'\|'node'` | auto | JS runtime |
| `fallbackModel` | `string` | -- | Fallback model |
| `forkSession` | `boolean` | `false` | Fork when resuming |
| `hooks` | `Partial<Record<HookEvent, HookCallbackMatcher[]>>` | `{}` | Lifecycle hooks |
| `includePartialMessages` | `boolean` | `false` | Enable streaming output |
| `maxBudgetUsd` | `number` | -- | Cost budget cap |
| `maxTurns` | `number` | -- | Maximum tool-use round trips |
| `mcpServers` | `Record<string, McpServerConfig>` | `{}` | MCP server configs |
| `model` | `string` | CLI default | Model to use |
| `outputFormat` | `{ type: 'json_schema', schema: JSONSchema }` | -- | Structured output schema |
| `permissionMode` | `PermissionMode` | `'default'` | Permission handling mode |
| `persistSession` | `boolean` | `true` | Persist session to disk |
| `plugins` | `SdkPluginConfig[]` | `[]` | Local plugins to load |
| `promptSuggestions` | `boolean` | `false` | Emit predicted next-prompt messages |
| `resume` | `string` | -- | Session ID to resume |
| `resumeSessionAt` | `string` | -- | Resume at specific message UUID |
| `sandbox` | `SandboxSettings` | -- | Sandbox configuration |
| `sessionId` | `string` | auto | Use specific UUID for session |
| `settingSources` | `SettingSource[]` | `[]` | Which filesystem settings to load |
| `spawnClaudeCodeProcess` | function | -- | Custom process spawner |
| `stderr` | `(data: string) => void` | -- | Stderr callback |
| `systemPrompt` | `string \| SystemPromptPreset` | -- | System prompt or preset |
| `thinking` | `ThinkingConfig` | `{ type: 'adaptive' }` | Thinking/reasoning config |
| `toolConfig` | `ToolConfig` | -- | Built-in tool behavior config |
| `tools` | `string[] \| ToolsPreset` | -- | Tool set configuration |

### Message Types

The `SDKMessage` union:

```typescript
type SDKMessage =
  | SDKAssistantMessage      // Claude's response with content blocks
  | SDKUserMessage           // User input
  | SDKUserMessageReplay     // Replayed user message (on resume)
  | SDKResultMessage         // Final result with cost/usage
  | SDKSystemMessage         // Session initialization (subtype: "init")
  | SDKPartialAssistantMessage // Streaming token events
  | SDKCompactBoundaryMessage  // Conversation compaction boundary
  | SDKStatusMessage         // Status updates
  | SDKHookStartedMessage    // Hook execution started
  | SDKHookProgressMessage   // Hook execution progress
  | SDKHookResponseMessage   // Hook execution response
  | SDKToolProgressMessage   // Tool execution progress
  | SDKAuthStatusMessage     // Authentication status
  | SDKTaskNotificationMessage // Background task notification
  | SDKTaskStartedMessage    // Background task started
  | SDKTaskProgressMessage   // Background task progress
  | SDKFilesPersistedEvent   // Files written to disk
  | SDKToolUseSummaryMessage // Tool use summary
  | SDKRateLimitEvent        // Rate limit status change
  | SDKPromptSuggestionMessage; // Suggested next prompt
```

#### `SDKResultMessage` (success variant)

```typescript
{
  type: "result";
  subtype: "success";
  uuid: UUID;
  session_id: string;
  duration_ms: number;
  duration_api_ms: number;
  is_error: boolean;
  num_turns: number;
  result: string;
  stop_reason: string | null;
  total_cost_usd: number;
  usage: NonNullableUsage;
  modelUsage: { [modelName: string]: ModelUsage };
  permission_denials: SDKPermissionDenial[];
  structured_output?: unknown;  // Present when outputFormat is set
}
```

#### Error subtypes on `SDKResultMessage`

| Subtype | Meaning |
|---------|---------|
| `success` | Completed normally |
| `error_max_turns` | Hit maxTurns limit |
| `error_during_execution` | Error or interruption during execution |
| `error_max_budget_usd` | Hit budget limit |
| `error_max_structured_output_retries` | Could not produce valid structured output |

#### `SDKSystemMessage` (init)

Emitted once at session start with session metadata:

```typescript
{
  type: "system";
  subtype: "init";
  session_id: string;
  tools: string[];
  model: string;
  permissionMode: PermissionMode;
  cwd: string;
  claude_code_version: string;
  mcp_servers: { name: string; status: string }[];
  agents?: string[];
  betas?: string[];
  slash_commands: string[];
  skills: string[];
  plugins: { name: string; path: string }[];
}
```

---

## 4. Python SDK

### Installation

```bash
pip install claude-agent-sdk
# or with uv:
uv add claude-agent-sdk
```

### Core Functions

#### `query()`

```python
async def query(
    *,
    prompt: str | AsyncIterable[dict[str, Any]],
    options: ClaudeAgentOptions | None = None,
    transport: Transport | None = None
) -> AsyncIterator[Message]
```

##### Basic usage

```python
import asyncio
from claude_agent_sdk import query, ClaudeAgentOptions

async def main():
    async for message in query(
        prompt="Find and fix the bug in auth.py",
        options=ClaudeAgentOptions(
            allowed_tools=["Read", "Edit", "Bash"],
            permission_mode="acceptEdits",
        ),
    ):
        print(message)

asyncio.run(main())
```

#### `tool()`

Decorator for defining MCP tools with type safety.

```python
from claude_agent_sdk import tool
from typing import Any

@tool("greet", "Greet a user", {"name": str})
async def greet(args: dict[str, Any]) -> dict[str, Any]:
    return {"content": [{"type": "text", "text": f"Hello, {args['name']}!"}]}
```

**Input schema options:**

1. Simple type mapping (recommended): `{"text": str, "count": int, "enabled": bool}`
2. JSON Schema format: `{"type": "object", "properties": {...}, "required": [...]}`

#### `create_sdk_mcp_server()`

```python
from claude_agent_sdk import tool, create_sdk_mcp_server

@tool("add", "Add two numbers", {"a": float, "b": float})
async def add(args):
    return {"content": [{"type": "text", "text": f"Sum: {args['a'] + args['b']}"}]}

calculator = create_sdk_mcp_server(
    name="calculator",
    version="2.0.0",
    tools=[add],
)

options = ClaudeAgentOptions(
    mcp_servers={"calc": calculator},
    allowed_tools=["mcp__calc__add"],
)
```

#### Session management functions

| Function | Description |
|----------|-------------|
| `list_sessions(directory?, limit?, include_worktrees?)` | List past sessions |
| `get_session_messages(session_id, directory?, limit?, offset?)` | Read messages from a session |
| `get_session_info(session_id, directory?)` | Get single session metadata |
| `rename_session(session_id, title, directory?)` | Rename a session |
| `tag_session(session_id, tag, directory?)` | Tag/untag a session |

All session functions are **synchronous** (no `await` needed).

### `ClaudeSDKClient` -- Stateful Multi-turn Client

The `ClaudeSDKClient` class maintains a conversation session across multiple exchanges with
interrupt support and explicit lifecycle control.

```python
async with ClaudeSDKClient(options=ClaudeAgentOptions(...)) as client:
    # First question
    await client.query("What's the capital of France?")
    async for message in client.receive_response():
        if isinstance(message, AssistantMessage):
            for block in message.content:
                if isinstance(block, TextBlock):
                    print(block.text)

    # Follow-up -- session retains context
    await client.query("What's the population of that city?")
    async for message in client.receive_response():
        ...
```

#### `ClaudeSDKClient` methods

| Method | Description |
|--------|-------------|
| `connect(prompt?)` | Connect with optional initial prompt |
| `query(prompt, session_id?)` | Send a new request |
| `receive_messages()` | Async iterator for all messages |
| `receive_response()` | Receive until `ResultMessage` |
| `interrupt()` | Send interrupt signal |
| `set_permission_mode(mode)` | Change permission mode |
| `set_model(model?)` | Change model; `None` resets to default |
| `rewind_files(user_message_id)` | Restore files to earlier state |
| `get_mcp_status()` | Get MCP server status |
| `reconnect_mcp_server(name)` | Retry failed MCP connection |
| `toggle_mcp_server(name, enabled)` | Enable/disable MCP server |
| `stop_task(task_id)` | Stop background task |
| `get_server_info()` | Get server info and capabilities |
| `disconnect()` | Disconnect from Claude |

### `ClaudeAgentOptions` Reference

```python
@dataclass
class ClaudeAgentOptions:
    tools: list[str] | ToolsPreset | None = None
    allowed_tools: list[str] = []
    system_prompt: str | SystemPromptPreset | None = None
    mcp_servers: dict[str, McpServerConfig] | str | Path = {}
    permission_mode: PermissionMode | None = None
    continue_conversation: bool = False
    resume: str | None = None
    max_turns: int | None = None
    max_budget_usd: float | None = None
    disallowed_tools: list[str] = []
    model: str | None = None
    fallback_model: str | None = None
    betas: list[SdkBeta] = []
    output_format: dict[str, Any] | None = None
    permission_prompt_tool_name: str | None = None
    cwd: str | Path | None = None
    cli_path: str | Path | None = None
    settings: str | None = None
    add_dirs: list[str | Path] = []
    env: dict[str, str] = {}
    extra_args: dict[str, str | None] = {}
    max_buffer_size: int | None = None
    stderr: Callable[[str], None] | None = None
    can_use_tool: CanUseTool | None = None
    hooks: dict[HookEvent, list[HookMatcher]] | None = None
    user: str | None = None
    include_partial_messages: bool = False
    fork_session: bool = False
    agents: dict[str, AgentDefinition] | None = None
    setting_sources: list[SettingSource] | None = None
    sandbox: SandboxSettings | None = None
    plugins: list[SdkPluginConfig] = []
    thinking: ThinkingConfig | None = None
    effort: Literal["low", "medium", "high", "max"] | None = None
    enable_file_checkpointing: bool = False
```

### Python Message Types

```python
Message = (
    UserMessage
    | AssistantMessage
    | SystemMessage
    | ResultMessage
    | StreamEvent
    | RateLimitEvent
)
```

| Type | Key fields |
|------|------------|
| `UserMessage` | `content`, `uuid`, `parent_tool_use_id`, `tool_use_result` |
| `AssistantMessage` | `content: list[ContentBlock]`, `model`, `error`, `usage` |
| `SystemMessage` | `subtype`, `data` |
| `ResultMessage` | `subtype`, `duration_ms`, `duration_api_ms`, `is_error`, `num_turns`, `session_id`, `total_cost_usd`, `usage`, `result`, `structured_output` |
| `StreamEvent` | `uuid`, `session_id`, `event: dict`, `parent_tool_use_id` |
| `RateLimitEvent` | `rate_limit_info`, `uuid`, `session_id` |

### Python Content Block Types

```python
ContentBlock = TextBlock | ThinkingBlock | ToolUseBlock | ToolResultBlock
```

| Type | Key fields |
|------|------------|
| `TextBlock` | `text: str` |
| `ThinkingBlock` | `thinking: str`, `signature: str` |
| `ToolUseBlock` | `id: str`, `name: str`, `input: dict` |
| `ToolResultBlock` | `tool_use_id: str`, `content`, `is_error` |

### Python Error Hierarchy

```
ClaudeSDKError (base)
  +-- CLIConnectionError
  |     +-- CLINotFoundError
  +-- ProcessError              (exit_code, stderr)
  +-- CLIJSONDecodeError        (line, original_error)
```

---

## 5. Streaming Output

By default the SDK yields complete `AssistantMessage` objects after Claude finishes each
response. For real-time token-by-token output, enable partial message streaming.

### Enabling streaming

```python
# Python
options = ClaudeAgentOptions(
    include_partial_messages=True,
    allowed_tools=["Bash", "Read"],
)
```

```typescript
// TypeScript
options: {
  includePartialMessages: true,
  allowedTools: ["Bash", "Read"]
}
```

### StreamEvent structure

| SDK | Type name |
|-----|-----------|
| Python | `StreamEvent` (from `claude_agent_sdk.types`) |
| TypeScript | `SDKPartialAssistantMessage` with `type: 'stream_event'` |

Both wrap raw Claude API streaming events. Key event types within the `event` field:

| Event type | Description |
|------------|-------------|
| `message_start` | New message begins |
| `content_block_start` | New content block (text or tool_use) |
| `content_block_delta` | Incremental update (text chunk or tool input chunk) |
| `content_block_stop` | Content block complete |
| `message_delta` | Message-level update (stop_reason, usage) |
| `message_stop` | Message complete |

### Message flow with streaming enabled

```
StreamEvent (message_start)
StreamEvent (content_block_start)  -- text block
StreamEvent (content_block_delta)  -- text chunks...
StreamEvent (content_block_stop)
StreamEvent (content_block_start)  -- tool_use block
StreamEvent (content_block_delta)  -- tool input chunks...
StreamEvent (content_block_stop)
StreamEvent (message_delta)
StreamEvent (message_stop)
AssistantMessage                   -- complete message
... tool executes ...
... more streaming for next turn ...
ResultMessage                      -- final result
```

### Stream text responses

```python
# Python
from claude_agent_sdk import query, ClaudeAgentOptions
from claude_agent_sdk.types import StreamEvent

async def stream_text():
    options = ClaudeAgentOptions(include_partial_messages=True)
    async for message in query(prompt="Explain databases", options=options):
        if isinstance(message, StreamEvent):
            event = message.event
            if event.get("type") == "content_block_delta":
                delta = event.get("delta", {})
                if delta.get("type") == "text_delta":
                    print(delta.get("text", ""), end="", flush=True)
    print()
```

```typescript
// TypeScript
import { query } from "@anthropic-ai/claude-agent-sdk";

for await (const message of query({
  prompt: "Explain databases",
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

### Stream tool calls

Track `content_block_start` (tool begins), `content_block_delta` with
`input_json_delta` (input chunks), and `content_block_stop` (tool complete):

```typescript
let currentTool: string | null = null;
let toolInput = "";

for await (const message of query({
  prompt: "Read the README.md file",
  options: { includePartialMessages: true, allowedTools: ["Read", "Bash"] }
})) {
  if (message.type === "stream_event") {
    const event = message.event;
    if (event.type === "content_block_start" && event.content_block.type === "tool_use") {
      currentTool = event.content_block.name;
      toolInput = "";
    } else if (event.type === "content_block_delta" && event.delta.type === "input_json_delta") {
      toolInput += event.delta.partial_json;
    } else if (event.type === "content_block_stop" && currentTool) {
      console.log(`Tool ${currentTool} called with: ${toolInput}`);
      currentTool = null;
    }
  }
}
```

### Streaming limitations

- **Extended thinking**: When `thinking` is explicitly enabled with `budget_tokens`,
  `StreamEvent` messages are not emitted -- only complete messages.
- **Structured output**: JSON result appears only in the final `ResultMessage.structured_output`,
  not as streaming deltas.

---

## 6. Structured Outputs

Structured outputs let you define a JSON Schema for the agent's final response. The agent
uses tools autonomously, then returns validated JSON matching your schema.

### Quick start

```typescript
// TypeScript
const schema = {
  type: "object",
  properties: {
    company_name: { type: "string" },
    founded_year: { type: "number" },
    headquarters: { type: "string" }
  },
  required: ["company_name"]
};

for await (const message of query({
  prompt: "Research Anthropic and provide key company information",
  options: {
    outputFormat: { type: "json_schema", schema: schema }
  }
})) {
  if (message.type === "result" && message.structured_output) {
    console.log(message.structured_output);
    // { company_name: "Anthropic", founded_year: 2021, headquarters: "San Francisco, CA" }
  }
}
```

```python
# Python
schema = {
    "type": "object",
    "properties": {
        "company_name": {"type": "string"},
        "founded_year": {"type": "number"},
        "headquarters": {"type": "string"},
    },
    "required": ["company_name"],
}

async for message in query(
    prompt="Research Anthropic and provide key company information",
    options=ClaudeAgentOptions(
        output_format={"type": "json_schema", "schema": schema}
    ),
):
    if isinstance(message, ResultMessage) and message.structured_output:
        print(message.structured_output)
```

### Type-safe schemas with Zod (TS) and Pydantic (Python)

```typescript
// TypeScript with Zod
import { z } from "zod";

const FeaturePlan = z.object({
  feature_name: z.string(),
  summary: z.string(),
  steps: z.array(z.object({
    step_number: z.number(),
    description: z.string(),
    estimated_complexity: z.enum(["low", "medium", "high"])
  })),
  risks: z.array(z.string())
});

type FeaturePlan = z.infer<typeof FeaturePlan>;
const schema = z.toJSONSchema(FeaturePlan);

for await (const message of query({
  prompt: "Plan dark mode for a React app",
  options: { outputFormat: { type: "json_schema", schema } }
})) {
  if (message.type === "result" && message.structured_output) {
    const parsed = FeaturePlan.safeParse(message.structured_output);
    if (parsed.success) {
      const plan: FeaturePlan = parsed.data;
      // Fully typed access to plan.feature_name, plan.steps, etc.
    }
  }
}
```

```python
# Python with Pydantic
from pydantic import BaseModel

class Step(BaseModel):
    step_number: int
    description: str
    estimated_complexity: str

class FeaturePlan(BaseModel):
    feature_name: str
    summary: str
    steps: list[Step]
    risks: list[str]

async for message in query(
    prompt="Plan dark mode for a React app",
    options=ClaudeAgentOptions(
        output_format={
            "type": "json_schema",
            "schema": FeaturePlan.model_json_schema(),
        }
    ),
):
    if isinstance(message, ResultMessage) and message.structured_output:
        plan = FeaturePlan.model_validate(message.structured_output)
        # Fully typed access
```

### Error handling for structured outputs

| Subtype | Meaning |
|---------|---------|
| `success` | Output generated and validated |
| `error_max_structured_output_retries` | Could not produce valid output after retries |

```typescript
if (msg.type === "result") {
  if (msg.subtype === "success" && msg.structured_output) {
    console.log(msg.structured_output);
  } else if (msg.subtype === "error_max_structured_output_retries") {
    console.error("Could not produce valid output");
  }
}
```

---

## 7. Tool Approval Callbacks

The `canUseTool` / `can_use_tool` callback gives you programmatic control over every
tool invocation. This replaces interactive permission prompts with custom logic.

### Permission modes

| Mode | Behavior | Use case |
|------|----------|----------|
| `default` | Falls through to `canUseTool` callback | Custom approval flows |
| `acceptEdits` | Auto-approves file edits, asks for others | Trusted dev workflows |
| `dontAsk` (TS only) | Denies anything not in `allowedTools` | Locked-down headless agents |
| `bypassPermissions` | Runs every tool without prompts | Sandboxed CI, fully trusted |
| `plan` | Planning mode -- no execution | Analysis-only |

### TypeScript `canUseTool`

```typescript
type CanUseTool = (
  toolName: string,
  input: Record<string, unknown>,
  options: {
    signal: AbortSignal;
    suggestions?: PermissionUpdate[];
    blockedPath?: string;
    decisionReason?: string;
    toolUseID: string;
    agentID?: string;
  }
) => Promise<PermissionResult>;

// PermissionResult:
type PermissionResult =
  | { behavior: "allow"; updatedInput?: Record<string, unknown>; updatedPermissions?: PermissionUpdate[] }
  | { behavior: "deny"; message: string; interrupt?: boolean };
```

### Python `can_use_tool`

```python
CanUseTool = Callable[
    [str, dict[str, Any], ToolPermissionContext],
    Awaitable[PermissionResult]
]

# PermissionResult = PermissionResultAllow | PermissionResultDeny

@dataclass
class PermissionResultAllow:
    behavior: Literal["allow"] = "allow"
    updated_input: dict[str, Any] | None = None
    updated_permissions: list[PermissionUpdate] | None = None

@dataclass
class PermissionResultDeny:
    behavior: Literal["deny"] = "deny"
    message: str = ""
    interrupt: bool = False
```

### Example: Path-based approval with input rewriting

```python
async def custom_permission_handler(
    tool_name: str, input_data: dict, context: ToolPermissionContext
) -> PermissionResultAllow | PermissionResultDeny:
    # Block writes to system directories
    if tool_name == "Write" and input_data.get("file_path", "").startswith("/system/"):
        return PermissionResultDeny(
            message="System directory write not allowed", interrupt=True
        )

    # Redirect sensitive file operations to sandbox
    if tool_name in ["Write", "Edit"] and "config" in input_data.get("file_path", ""):
        safe_path = f"./sandbox/{input_data['file_path']}"
        return PermissionResultAllow(
            updated_input={**input_data, "file_path": safe_path}
        )

    # Allow everything else
    return PermissionResultAllow(updated_input=input_data)

options = ClaudeAgentOptions(
    can_use_tool=custom_permission_handler,
    allowed_tools=["Read", "Write", "Edit"],
)
```

### `PermissionUpdate` -- dynamically modifying rules

```python
@dataclass
class PermissionUpdate:
    type: Literal[
        "addRules", "replaceRules", "removeRules",
        "setMode", "addDirectories", "removeDirectories",
    ]
    rules: list[PermissionRuleValue] | None = None
    behavior: Literal["allow", "deny", "ask"] | None = None
    mode: PermissionMode | None = None
    directories: list[str] | None = None
    destination: Literal[
        "userSettings", "projectSettings", "localSettings", "session"
    ] | None = None
```

---

## 8. sdk-tools.d.ts -- Built-in Tool Type Definitions

The `sdk-tools.d.ts` file shipped with `@anthropic-ai/claude-code` (v2.1.83) provides
TypeScript type definitions for **every built-in tool's input and output schemas**. These
types are auto-generated from JSON Schema source files.

### Top-level union types

```typescript
export type ToolInputSchemas =
  | AgentInput | BashInput | TaskOutputInput | ExitPlanModeInput
  | FileEditInput | FileReadInput | FileWriteInput | GlobInput
  | GrepInput | TaskStopInput | ListMcpResourcesInput | McpInput
  | NotebookEditInput | ReadMcpResourceInput | SubscribeMcpResourceInput
  | UnsubscribeMcpResourceInput | SubscribePollingInput
  | UnsubscribePollingInput | TodoWriteInput | WebFetchInput
  | WebSearchInput | AskUserQuestionInput | ConfigInput
  | EnterWorktreeInput | ExitWorktreeInput | ToolOutputSchemas;

export type ToolOutputSchemas =
  | AgentOutput | BashOutput | ExitPlanModeOutput | FileEditOutput
  | FileReadOutput | FileWriteOutput | GlobOutput | GrepOutput
  | TaskStopOutput | ListMcpResourcesOutput | McpOutput
  | NotebookEditOutput | ReadMcpResourceOutput | ...
```

### Key tool input types

#### `AgentInput`

```typescript
interface AgentInput {
  description: string;         // Short (3-5 word) task description
  prompt: string;              // Full task for the agent
  subagent_type?: string;      // Specialized agent type
  model?: "sonnet" | "opus" | "haiku";
  run_in_background?: boolean; // Background execution
  name?: string;               // Addressable name for SendMessage
  team_name?: string;          // Team context
  mode?: "acceptEdits" | "bypassPermissions" | "default" | "dontAsk" | "plan";
  isolation?: "worktree";      // Git worktree isolation
}
```

#### `BashInput`

```typescript
interface BashInput {
  command: string;
  timeout?: number;                    // ms, max 600000
  description?: string;                // Human-readable description
  run_in_background?: boolean;
  dangerouslyDisableSandbox?: boolean;
}
```

#### `FileEditInput`

```typescript
interface FileEditInput {
  file_path: string;     // Absolute path
  old_string: string;    // Text to find
  new_string: string;    // Replacement text
  replace_all?: boolean; // Replace all occurrences
}
```

#### `FileReadInput`

```typescript
interface FileReadInput {
  file_path: string;
  offset?: number;    // Starting line
  limit?: number;     // Number of lines
  pages?: string;     // PDF page range ("1-5")
}
```

#### `GrepInput`

```typescript
interface GrepInput {
  pattern: string;
  path?: string;
  glob?: string;
  output_mode?: "content" | "files_with_matches" | "count";
  "-B"?: number;      // Lines before match
  "-A"?: number;      // Lines after match
  "-C"?: number;      // Context lines
  context?: number;
  "-n"?: boolean;     // Line numbers
  "-i"?: boolean;     // Case insensitive
  type?: string;      // File type filter
  head_limit?: number;
  offset?: number;
  multiline?: boolean;
}
```

#### `AskUserQuestionInput`

Rich multi-choice question format with 1-4 questions, each with 2-4 options:

```typescript
interface AskUserQuestionInput {
  questions: Array<{
    question: string;       // The question text
    header: string;         // Short chip label (max 12 chars)
    options: Array<{
      label: string;        // Option display text (1-5 words)
      description: string;  // Explanation of the option
      preview?: string;     // Preview content (code snippets, mockups)
    }>;                     // 2-4 options
    multiSelect: boolean;   // Allow multiple selections
  }>;                       // 1-4 questions
}
```

### Key tool output types

#### `AgentOutput`

Discriminated union with two variants:

```typescript
type AgentOutput =
  | {
      status: "completed";
      agentId: string;
      content: { type: "text"; text: string }[];
      totalToolUseCount: number;
      totalDurationMs: number;
      totalTokens: number;
      usage: { input_tokens: number; output_tokens: number; ... };
      prompt: string;
    }
  | {
      status: "async_launched";
      agentId: string;
      description: string;
      prompt: string;
      outputFile: string;
      canReadOutputFile?: boolean;
    };
```

#### `FileReadOutput`

Discriminated union supporting text, image, notebook, and PDF:

```typescript
type FileReadOutput =
  | { type: "text"; file: { filePath: string; content: string; numLines: number; startLine: number; totalLines: number } }
  | { type: "image"; file: { base64: string; type: "image/jpeg" | "image/png" | "image/gif" | "image/webp"; originalSize: number; dimensions?: {...} } }
  | { type: "notebook"; file: { filePath: string; cells: unknown[] } }
  | { type: "pdf"; file: { filePath: string; base64: string; originalSize: number } }
  | { type: "parts"; file: { filePath: string; originalSize: number; count: number; outputDir: string } };
```

### MCP-related input types

| Type | Purpose |
|------|---------|
| `ListMcpResourcesInput` | List resources from MCP servers (optional server filter) |
| `ReadMcpResourceInput` | Read a specific resource (server + URI) |
| `SubscribeMcpResourceInput` | Subscribe to resource changes |
| `UnsubscribeMcpResourceInput` | Unsubscribe from resource |
| `SubscribePollingInput` | Poll a tool or resource at intervals (min 1000ms) |
| `UnsubscribePollingInput` | Stop polling |
| `McpInput` | Generic MCP tool execution (`[k: string]: unknown`) |

---

## 9. Session Management

Sessions persist conversation history and context. The SDK provides full session lifecycle
management.

### Creating sessions

Every `query()` call creates a new session automatically. To use a specific ID:

```typescript
for await (const msg of query({
  prompt: "Start working",
  options: { sessionId: "my-custom-uuid" }
})) { /* ... */ }
```

### Capturing session ID from init message

```typescript
let sessionId: string | undefined;

for await (const message of query({
  prompt: "Read the authentication module",
  options: { allowedTools: ["Read", "Glob"] }
})) {
  if (message.type === "system" && message.subtype === "init") {
    sessionId = message.session_id;
  }
}
```

```python
session_id = None

async for message in query(
    prompt="Read the authentication module",
    options=ClaudeAgentOptions(allowed_tools=["Read", "Glob"]),
):
    if hasattr(message, "subtype") and message.subtype == "init":
        session_id = message.session_id
```

### Resuming sessions

```typescript
for await (const message of query({
  prompt: "Now find all places that call it",
  options: { resume: sessionId }
})) {
  if ("result" in message) console.log(message.result);
}
```

```python
async for message in query(
    prompt="Now find all places that call it",
    options=ClaudeAgentOptions(resume=session_id),
):
    if hasattr(message, "result"):
        print(message.result)
```

### Forking sessions

Fork creates a new session branching from an existing one, preserving context but
allowing divergent paths:

```typescript
options: { resume: sessionId, forkSession: true }
```

```python
options=ClaudeAgentOptions(resume=session_id, fork_session=True)
```

### Resuming at a specific message

```typescript
options: { resume: sessionId, resumeSessionAt: "message-uuid" }
```

### Continuing the most recent session

```typescript
options: { continue: true }
```

```python
options=ClaudeAgentOptions(continue_conversation=True)
```

### Disabling persistence

```typescript
options: { persistSession: false }  // Session cannot be resumed later
```

### Listing and querying sessions

```typescript
import { listSessions, getSessionMessages, getSessionInfo, renameSession, tagSession }
  from "@anthropic-ai/claude-agent-sdk";

// List recent sessions for a project
const sessions = await listSessions({ dir: "/path/to/project", limit: 10 });

// Read messages
const messages = await getSessionMessages(sessions[0].sessionId, {
  dir: "/path/to/project",
  limit: 20
});

// Get info for a specific session
const info = await getSessionInfo("session-uuid");

// Rename and tag
await renameSession("session-uuid", "Refactor auth module");
await tagSession("session-uuid", "needs-review");
await tagSession("session-uuid", null);  // Clear tag
```

```python
from claude_agent_sdk import list_sessions, get_session_messages, rename_session, tag_session

sessions = list_sessions(directory="/path/to/project", limit=10)

for session in sessions:
    print(f"{session.summary} ({session.session_id})")

messages = get_session_messages(sessions[0].session_id)

rename_session(sessions[0].session_id, "Refactor auth module")
tag_session("session-uuid", "needs-review")
```

### `SDKSessionInfo` fields

| Field | Type | Description |
|-------|------|-------------|
| `sessionId` / `session_id` | `string` | Unique session UUID |
| `summary` | `string` | Display title |
| `lastModified` / `last_modified` | `number` | Last modified (ms epoch) |
| `fileSize` / `file_size` | `number?` | Session file size (bytes) |
| `customTitle` / `custom_title` | `string?` | User-set title |
| `firstPrompt` / `first_prompt` | `string?` | First user prompt |
| `gitBranch` / `git_branch` | `string?` | Git branch at session end |
| `cwd` | `string?` | Working directory |
| `tag` | `string?` | User-set tag |
| `createdAt` / `created_at` | `number?` | Creation time (ms epoch) |

---

## 10. Custom Tool Definitions and Restrictions

### Defining custom tools with MCP

The SDK supports custom tools through the MCP (Model Context Protocol) server system.
Define tools using the `tool()` helper and serve them via `createSdkMcpServer()`.

```typescript
import { tool, createSdkMcpServer, query } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";

// Define tools with Zod schemas
const fetchUser = tool(
  "fetch_user",
  "Fetch user details from the database",
  { userId: z.string().describe("The user ID to look up") },
  async ({ userId }) => {
    const user = await db.users.find(userId);
    return { content: [{ type: "text", text: JSON.stringify(user) }] };
  },
  { annotations: { readOnlyHint: true } }
);

const updateUser = tool(
  "update_user",
  "Update user fields",
  { userId: z.string(), fields: z.record(z.string()) },
  async ({ userId, fields }) => {
    await db.users.update(userId, fields);
    return { content: [{ type: "text", text: "Updated" }] };
  },
  { annotations: { destructiveHint: true } }
);

// Create in-process server
const userServer = createSdkMcpServer({
  name: "users",
  tools: [fetchUser, updateUser],
});

// Use in query
for await (const msg of query({
  prompt: "Look up user 123 and update their name to Alice",
  options: {
    mcpServers: { users: userServer },
    allowedTools: ["mcp__users__fetch_user", "mcp__users__update_user"],
  }
})) { /* ... */ }
```

### Tool annotations (`ToolAnnotations`)

| Field | Type | Default | Meaning |
|-------|------|---------|---------|
| `title` | `string?` | -- | Human-readable title |
| `readOnlyHint` | `boolean?` | `false` | Does not modify environment |
| `destructiveHint` | `boolean?` | `true` | May perform destructive updates |
| `idempotentHint` | `boolean?` | `false` | Repeated calls have no extra effect |
| `openWorldHint` | `boolean?` | `true` | Interacts with external entities |

### External MCP servers

```typescript
options: {
  mcpServers: {
    // stdio transport
    playwright: { command: "npx", args: ["@playwright/mcp@latest"] },

    // SSE transport
    remote: { type: "sse", url: "https://mcp.example.com/events", headers: { "Authorization": "Bearer ..." } },

    // HTTP transport
    api: { type: "http", url: "https://mcp.example.com/api", headers: {} },
  }
}
```

### Tool restrictions

**`allowedTools`** -- Pre-approve tools (does NOT restrict to only these; unlisted tools
fall through to `permissionMode` and `canUseTool`):

```typescript
options: { allowedTools: ["Read", "Glob", "Grep"] }
```

**`disallowedTools`** -- Always deny. Checked first, overrides everything including
`bypassPermissions`:

```typescript
options: { disallowedTools: ["Bash", "Write"] }
```

**MCP tool naming convention:** `mcp__<serverName>__<toolName>`

```typescript
allowedTools: ["mcp__calc__add", "mcp__calc__multiply"]
```

### Tools preset

Load the full Claude Code default tool set:

```typescript
options: { tools: { type: "preset", preset: "claude_code" } }
```

```python
options = ClaudeAgentOptions(tools={"type": "preset", "preset": "claude_code"})
```

---

## 11. Hooks -- Lifecycle Event Callbacks

Hooks let you run custom code at key points in the agent lifecycle. Unlike CLI hooks
(which run shell commands), SDK hooks are **native callback functions**.

### Available hook events

| Event | When it fires |
|-------|---------------|
| `PreToolUse` | Before a tool executes |
| `PostToolUse` | After a tool executes successfully |
| `PostToolUseFailure` | After a tool fails |
| `Notification` | On notification events |
| `UserPromptSubmit` | When user submits a prompt |
| `SessionStart` | Session begins (startup, resume, clear, compact) |
| `SessionEnd` | Session ends |
| `Stop` | Agent stops execution |
| `SubagentStart` | Subagent begins |
| `SubagentStop` | Subagent completes |
| `PreCompact` | Before conversation compaction |
| `PermissionRequest` | When permission is needed |
| `Setup` | On init or maintenance |
| `TeammateIdle` | When a teammate becomes idle |
| `TaskCompleted` | When a background task completes |
| `ConfigChange` | When settings change |
| `WorktreeCreate` | When a worktree is created |
| `WorktreeRemove` | When a worktree is removed |

### Hook configuration

Hooks are configured as arrays of matchers, each with an optional pattern and callbacks:

```typescript
// TypeScript
interface HookCallbackMatcher {
  matcher?: string;         // Tool name or pattern ("Edit|Write", "Bash")
  hooks: HookCallback[];    // Callback functions
  timeout?: number;         // Timeout in seconds
}
```

```python
# Python
@dataclass
class HookMatcher:
    matcher: str | None = None    # Tool name/pattern
    hooks: list[HookCallback] = []
    timeout: float | None = None  # Timeout in seconds (default: 60)
```

### Hook callback signatures

```typescript
// TypeScript
type HookCallback = (
  input: HookInput,
  toolUseID: string | undefined,
  options: { signal: AbortSignal }
) => Promise<HookJSONOutput>;
```

```python
# Python
HookCallback = Callable[
    [HookInput, str | None, HookContext],
    Awaitable[HookJSONOutput]
]
```

### Hook output options

The return value can control agent behavior:

```typescript
type SyncHookJSONOutput = {
  continue?: boolean;              // Continue execution
  suppressOutput?: boolean;        // Suppress tool output
  stopReason?: string;             // Stop with reason
  decision?: "approve" | "block";  // Approve or block
  systemMessage?: string;          // Inject system message
  reason?: string;                 // Reason for decision
  hookSpecificOutput?: {           // Event-specific outputs
    hookEventName: "PreToolUse";
    permissionDecision?: "allow" | "deny" | "ask";
    updatedInput?: Record<string, unknown>;
    additionalContext?: string;
  } | { /* other event types */ };
};
```

### Example: Audit logging hook

```python
from claude_agent_sdk import query, ClaudeAgentOptions, HookMatcher
from datetime import datetime

async def log_file_change(input_data, tool_use_id, context):
    file_path = input_data.get("tool_input", {}).get("file_path", "unknown")
    with open("./audit.log", "a") as f:
        f.write(f"{datetime.now()}: modified {file_path}\n")
    return {}

async for message in query(
    prompt="Refactor utils.py to improve readability",
    options=ClaudeAgentOptions(
        permission_mode="acceptEdits",
        hooks={
            "PostToolUse": [
                HookMatcher(matcher="Edit|Write", hooks=[log_file_change])
            ]
        },
    ),
):
    ...
```

```typescript
import { query, HookCallback } from "@anthropic-ai/claude-agent-sdk";
import { appendFile } from "fs/promises";

const logFileChange: HookCallback = async (input) => {
  const filePath = (input as any).tool_input?.file_path ?? "unknown";
  await appendFile("./audit.log", `${new Date().toISOString()}: modified ${filePath}\n`);
  return {};
};

for await (const message of query({
  prompt: "Refactor utils.py to improve readability",
  options: {
    permissionMode: "acceptEdits",
    hooks: {
      PostToolUse: [{ matcher: "Edit|Write", hooks: [logFileChange] }]
    }
  }
})) { /* ... */ }
```

---

## 12. Error Handling and Retry Patterns

### Python error hierarchy

```
ClaudeSDKError (base)
  +-- CLIConnectionError       -- Connection to CLI process failed
  |     +-- CLINotFoundError   -- CLI binary not found
  +-- ProcessError             -- CLI process exited with error (exit_code, stderr)
  +-- CLIJSONDecodeError       -- JSON parsing failed (line, original_error)
```

### TypeScript error types on assistant messages

The `SDKAssistantMessage.error` field can be:

| Error | Meaning |
|-------|---------|
| `authentication_failed` | Invalid or missing API key |
| `billing_error` | Billing/payment issue |
| `rate_limit` | Rate limited |
| `invalid_request` | Malformed request |
| `server_error` | API server error |
| `max_output_tokens` | Output too long |
| `unknown` | Unclassified error |

### Result message error subtypes

| Subtype | Meaning |
|---------|---------|
| `success` | Completed normally |
| `error_max_turns` | Hit `maxTurns` limit |
| `error_during_execution` | Error or interruption |
| `error_max_budget_usd` | Hit budget limit |
| `error_max_structured_output_retries` | Structured output validation failed |

### Rate limit events

Both SDKs emit `RateLimitEvent` messages with status and timing:

```python
@dataclass
class RateLimitInfo:
    status: Literal["allowed", "allowed_warning", "rejected"]
    resets_at: int | None = None
    rate_limit_type: Literal["five_hour", "seven_day", ...] | None = None
    utilization: float | None = None  # 0.0-1.0
```

### Retry patterns

#### Budget and turn limits as safety rails

```typescript
for await (const msg of query({
  prompt: "Fix the bug",
  options: {
    maxTurns: 20,             // Prevent infinite loops
    maxBudgetUsd: 5.0,        // Cost cap
    allowedTools: ["Read", "Edit", "Bash"],
  }
})) {
  if (msg.type === "result") {
    if (msg.subtype === "error_max_turns") {
      console.log("Hit turn limit -- retrying with more turns");
      // Re-run with higher maxTurns or resume the session
    }
  }
}
```

#### Fallback models

```typescript
options: {
  model: "claude-opus-4-6-20250430",
  fallbackModel: "claude-sonnet-4-20250514",
}
```

#### Abort controller for timeouts

```typescript
const controller = new AbortController();
setTimeout(() => controller.abort(), 60000); // 60s timeout

for await (const msg of query({
  prompt: "Quick analysis",
  options: { abortController: controller }
})) { /* ... */ }
```

#### Interrupting long-running tasks

```python
async with ClaudeSDKClient(options=options) as client:
    await client.query("Count from 1 to 100 slowly")
    await asyncio.sleep(2)
    await client.interrupt()

    # MUST drain interrupted task's messages before sending new query
    async for message in client.receive_response():
        if isinstance(message, ResultMessage):
            print(f"Interrupted: {message.subtype}")  # "error_during_execution"

    # Now safe to send new query
    await client.query("Just say hello instead")
```

---

## 13. CLI SDK Mode vs SDK Packages

### Comparison table

| Feature | CLI `--sdk-mode` / `--print` | Python SDK | TypeScript SDK |
|---------|------------------------------|------------|----------------|
| **Package** | `@anthropic-ai/claude-code` (npm) | `claude-agent-sdk` (pip) | `@anthropic-ai/claude-agent-sdk` (npm) |
| **Language** | Shell / any (stdin/stdout) | Python 3.10+ | Node.js 18+ |
| **Entry point** | `claude --print` or `claude --sdk-mode` | `query()` / `ClaudeSDKClient()` | `query()` |
| **Communication** | Direct stdio JSON lines | Wraps stdio process | Wraps stdio process |
| **Tool approval** | `--allowedTools` flag, `--dangerously-skip-permissions` | `can_use_tool` callback | `canUseTool` callback |
| **Streaming** | JSON lines on stdout | `include_partial_messages=True` | `includePartialMessages: true` |
| **Structured output** | `--output-format` flag | `output_format` option | `outputFormat` option |
| **Session resume** | `--resume` flag | `resume` option | `resume` option |
| **Multi-turn** | Repeated invocations with `--resume` | `ClaudeSDKClient` class | `streamInput()` method |
| **Custom tools** | MCP servers in config | `tool()` + `create_sdk_mcp_server()` | `tool()` + `createSdkMcpServer()` |
| **Hooks** | Shell commands in `settings.json` | Native async callbacks | Native async callbacks |
| **Custom process spawning** | N/A | Custom `Transport` class | `spawnClaudeCodeProcess` option |
| **Type safety** | None (JSON) | Dataclasses + TypedDicts | Full TypeScript types |
| **Best for** | Shell scripts, CI pipelines | Python applications, ML pipelines | TS/JS applications, web backends |

### When to use which

| Scenario | Recommendation |
|----------|---------------|
| CI/CD pipeline (GitHub Actions, etc.) | CLI `--print` mode for simplicity |
| Quick one-off automation | CLI with `--print` |
| Python backend / data pipeline | Python SDK |
| TypeScript/Node.js backend | TypeScript SDK |
| Interactive development | CLI (terminal) |
| Custom approval UI | SDK with `canUseTool` callback |
| Production agent service | SDK (either language) |
| Jupyter notebook integration | Python SDK |
| Remote/container execution | TypeScript SDK with `spawnClaudeCodeProcess` |

### Architecture note

Both SDK packages spawn the same Claude Code CLI binary under the hood. The SDK packages
are convenience wrappers that handle:

1. Process lifecycle (spawn, communicate, cleanup)
2. JSON-line parsing and message typing
3. Permission callback routing
4. Hook callback execution
5. Session management helpers

The actual agent loop, tool execution, and API communication all happen inside the
Claude Code CLI process.

---

## 14. Practical Examples

### Example 1: Code Review Bot

An agent that reviews code for best practices and outputs structured findings.

```typescript
import { query } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";

const ReviewResult = z.object({
  files_reviewed: z.number(),
  issues: z.array(z.object({
    severity: z.enum(["critical", "warning", "info"]),
    file: z.string(),
    line: z.number().optional(),
    message: z.string(),
    suggestion: z.string().optional(),
  })),
  summary: z.string(),
});

type ReviewResult = z.infer<typeof ReviewResult>;

async function reviewCode(directory: string): Promise<ReviewResult | null> {
  for await (const message of query({
    prompt: `Review all TypeScript files in the codebase for:
      - Security vulnerabilities
      - Performance issues
      - Code quality problems
      - Missing error handling
      Provide actionable suggestions for each issue found.`,
    options: {
      cwd: directory,
      allowedTools: ["Read", "Glob", "Grep"],
      permissionMode: "bypassPermissions",
      allowDangerouslySkipPermissions: true,
      maxTurns: 30,
      maxBudgetUsd: 2.0,
      outputFormat: {
        type: "json_schema",
        schema: z.toJSONSchema(ReviewResult),
      },
    },
  })) {
    if (message.type === "result" && message.subtype === "success") {
      const parsed = ReviewResult.safeParse(message.structured_output);
      if (parsed.success) return parsed.data;
    }
  }
  return null;
}

// Usage
const result = await reviewCode("/path/to/project");
if (result) {
  console.log(`Reviewed ${result.files_reviewed} files`);
  console.log(`Found ${result.issues.length} issues`);
  for (const issue of result.issues) {
    console.log(`[${issue.severity}] ${issue.file}:${issue.line} - ${issue.message}`);
  }
}
```

### Example 2: Automated Refactoring Agent

An agent that refactors code with audit logging and safety constraints.

```python
import asyncio
from datetime import datetime
from claude_agent_sdk import query, ClaudeAgentOptions, HookMatcher, ResultMessage
from claude_agent_sdk.types import PermissionResultAllow, PermissionResultDeny

# Audit log hook
async def audit_hook(input_data, tool_use_id, context):
    tool_name = input_data.get("tool_name", "unknown")
    tool_input = input_data.get("tool_input", {})
    file_path = tool_input.get("file_path", "N/A")
    with open("./refactor-audit.log", "a") as f:
        f.write(f"{datetime.now()} | {tool_name} | {file_path}\n")
    return {}

# Safety: block modifications outside project
async def permission_guard(tool_name, input_data, context):
    if tool_name in ["Write", "Edit"]:
        file_path = input_data.get("file_path", "")
        if not file_path.startswith("/home/user/project/"):
            return PermissionResultDeny(
                message=f"Refusing to modify file outside project: {file_path}",
                interrupt=False,
            )
    return PermissionResultAllow(updated_input=input_data)


async def refactor(target: str, instructions: str):
    async for message in query(
        prompt=f"Refactor {target}: {instructions}",
        options=ClaudeAgentOptions(
            allowed_tools=["Read", "Edit", "Glob", "Grep", "Bash"],
            permission_mode="acceptEdits",
            can_use_tool=permission_guard,
            max_turns=50,
            max_budget_usd=3.0,
            hooks={
                "PostToolUse": [
                    HookMatcher(matcher="Edit|Write", hooks=[audit_hook])
                ],
            },
        ),
    ):
        if isinstance(message, ResultMessage):
            if message.subtype == "success":
                print(f"Refactoring complete. Cost: ${message.total_cost_usd:.4f}")
                print(f"Turns: {message.num_turns}, Duration: {message.duration_ms}ms")
            else:
                print(f"Refactoring ended: {message.subtype}")


asyncio.run(refactor(
    "src/auth/",
    "Extract common validation logic into a shared module. Ensure all tests still pass."
))
```

### Example 3: CI Pipeline Agent

A headless agent for continuous integration that runs tests, fixes failures, and reports.

```typescript
import { query } from "@anthropic-ai/claude-agent-sdk";

async function ciAgent(repoDir: string): Promise<{
  success: boolean;
  summary: string;
  cost: number;
}> {
  let lastResult: string = "";
  let totalCost = 0;

  for await (const message of query({
    prompt: `Run the test suite. If any tests fail:
      1. Analyze the failure
      2. Fix the code (not the tests)
      3. Re-run the failing tests to verify
      Report what you found and fixed.`,
    options: {
      cwd: repoDir,
      allowedTools: ["Read", "Edit", "Bash", "Glob", "Grep"],
      permissionMode: "bypassPermissions",
      allowDangerouslySkipPermissions: true,
      maxTurns: 40,
      maxBudgetUsd: 5.0,
      systemPrompt: `You are a CI agent. Be methodical:
        - Run tests first to see what fails
        - Read relevant code to understand the bug
        - Make minimal, targeted fixes
        - Re-run tests to verify
        Do NOT modify test files unless they have obvious bugs.`,
    },
  })) {
    if (message.type === "result") {
      totalCost = message.total_cost_usd;
      lastResult = "result" in message ? (message as any).result ?? "" : "";

      return {
        success: message.subtype === "success" && !message.is_error,
        summary: lastResult,
        cost: totalCost,
      };
    }
  }

  return { success: false, summary: "No result received", cost: totalCost };
}

// Usage in CI
const result = await ciAgent("/workspace/my-project");
console.log(`CI ${result.success ? "PASSED" : "FAILED"}`);
console.log(`Summary: ${result.summary}`);
console.log(`Cost: $${result.cost.toFixed(4)}`);
process.exit(result.success ? 0 : 1);
```

### Example 4: Multi-turn Research Agent with Session Resume

```python
import asyncio
from claude_agent_sdk import query, ClaudeAgentOptions, ResultMessage

async def research_with_followup():
    session_id = None

    # Phase 1: Initial research
    async for message in query(
        prompt="Analyze the authentication module in this codebase. "
               "Document all auth flows, dependencies, and potential issues.",
        options=ClaudeAgentOptions(
            allowed_tools=["Read", "Glob", "Grep"],
        ),
    ):
        if hasattr(message, "subtype") and message.subtype == "init":
            session_id = message.session_id
            print(f"Session: {session_id}")
        if isinstance(message, ResultMessage):
            print(f"Phase 1 complete. Turns: {message.num_turns}")

    # Phase 2: Follow-up with full context
    async for message in query(
        prompt="Based on your analysis, create a security improvement plan. "
               "Prioritize the changes by risk level.",
        options=ClaudeAgentOptions(resume=session_id),
    ):
        if isinstance(message, ResultMessage):
            print(f"Phase 2 complete: {message.result}")

    # Phase 3: Fork to explore alternative approach
    async for message in query(
        prompt="Now propose an alternative approach using OAuth2 instead.",
        options=ClaudeAgentOptions(
            resume=session_id,
            fork_session=True,  # Don't modify original session
        ),
    ):
        if isinstance(message, ResultMessage):
            print(f"Alternative analysis: {message.result}")

asyncio.run(research_with_followup())
```

### Example 5: Subagent Delegation

```typescript
import { query } from "@anthropic-ai/claude-agent-sdk";

for await (const message of query({
  prompt: "Use the security-auditor to check for vulnerabilities, "
    + "then use the doc-writer to create a security report.",
  options: {
    allowedTools: ["Read", "Glob", "Grep", "Write", "Agent"],
    agents: {
      "security-auditor": {
        description: "Security expert that audits code for vulnerabilities",
        prompt: "You are a security auditor. Analyze code for SQL injection, "
          + "XSS, CSRF, auth bypass, and other OWASP Top 10 vulnerabilities. "
          + "Be thorough and specific about line numbers and fix suggestions.",
        tools: ["Read", "Glob", "Grep"],
      },
      "doc-writer": {
        description: "Technical writer that creates clear documentation",
        prompt: "You are a technical documentation writer. Create clear, "
          + "actionable reports with severity ratings and remediation steps.",
        tools: ["Read", "Write", "Glob"],
      },
    },
  },
})) {
  if (message.type === "assistant" && message.message?.content) {
    for (const block of message.message.content) {
      if ("text" in block) console.log(block.text);
    }
  }
}
```

---

## Appendix A: Setting Sources and CLAUDE.md

By default, the SDK loads **no** filesystem settings. To load project instructions
(`CLAUDE.md`) and settings files, you must explicitly opt in:

```typescript
options: {
  systemPrompt: { type: "preset", preset: "claude_code" },  // Required for CLAUDE.md
  settingSources: ["project"],  // Loads .claude/settings.json and CLAUDE.md
}
```

| Value | File loaded | Location |
|-------|-------------|----------|
| `"user"` | Global settings | `~/.claude/settings.json` |
| `"project"` | Project settings + CLAUDE.md | `.claude/settings.json` |
| `"local"` | Local overrides (gitignored) | `.claude/settings.local.json` |

Precedence: Local > Project > User. Programmatic options always override filesystem settings.

## Appendix B: ThinkingConfig

```typescript
type ThinkingConfig =
  | { type: "adaptive" }                          // Claude decides when to think (default)
  | { type: "enabled"; budget_tokens: number }    // Force thinking with token budget
  | { type: "disabled" };                          // No thinking
```

## Appendix C: SdkBeta Features

```typescript
type SdkBeta = "context-1m-2025-08-07";
```

Use with Sonnet 4.5 and Sonnet 4 to enable 1M token context. Opus 4.6 and Sonnet 4.6
have 1M context natively.

## Appendix D: Sandbox Settings

```typescript
type SandboxSettings = {
  type: "none" | "docker" | "macos";
  // Additional settings depend on type
};
```

## Appendix E: Plugin Configuration

```typescript
type SdkPluginConfig = {
  type: "local";
  path: string;  // Absolute or relative path to plugin directory
};
```

```python
plugins = [
    {"type": "local", "path": "./my-plugin"},
    {"type": "local", "path": "/absolute/path/to/plugin"},
]
```

## Appendix F: Branding Guidelines

For partners integrating the Claude Agent SDK:

- **Allowed:** "Claude Agent", "Claude" (in agent menus), "{YourName} Powered by Claude"
- **Not permitted:** "Claude Code", "Claude Code Agent", ASCII art mimicking Claude Code

---

*Document generated from official documentation at platform.claude.com/docs/en/agent-sdk/*
*and local npm package @anthropic-ai/claude-code v2.1.83 sdk-tools.d.ts type definitions.*
