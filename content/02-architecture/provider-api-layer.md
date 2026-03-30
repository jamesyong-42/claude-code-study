# Provider & API Layer

## Overview

Claude Code supports four distinct API providers through a unified abstraction layer. The provider is selected via environment variables at startup and determines authentication flow, endpoint URLs, model ID formatting, and feature availability. The architecture centralizes provider selection into a single `mA()` (aliased as `getApiProvider()` internally) function that returns one of four string identifiers: `"firstParty"`, `"bedrock"`, `"vertex"`, or `"foundry"`.

---

## 1. API Providers

### Provider Comparison Table

| Aspect | Anthropic (firstParty) | AWS Bedrock | Google Vertex AI | Microsoft Foundry |
|---|---|---|---|---|
| **Activation Env Var** | Default (no flag needed) | `CLAUDE_CODE_USE_BEDROCK=1` | `CLAUDE_CODE_USE_VERTEX=1` | `CLAUDE_CODE_USE_FOUNDRY=1` |
| **Base URL Override** | `ANTHROPIC_BASE_URL` | `BEDROCK_BASE_URL` | `VERTEX_BASE_URL` | `ANTHROPIC_FOUNDRY_BASE_URL` |
| **Auth Skip** | N/A | `CLAUDE_CODE_SKIP_BEDROCK_AUTH` | `CLAUDE_CODE_SKIP_VERTEX_AUTH` | `CLAUDE_CODE_SKIP_FOUNDRY_AUTH` |
| **Auth Method** | OAuth (claude.ai) / API Key | AWS IAM / STS / Profile | Google ADC / Service Account | Azure AD / Managed Identity |
| **SDK** | `@anthropic-ai/sdk` | `@anthropic-ai/bedrock-sdk` (wraps AWS SDK) | `@anthropic-ai/vertex-sdk` (wraps google-auth-library) | Custom Foundry integration |
| **Region Config** | N/A | `AWS_REGION` + cross-region routing | `CLOUD_ML_REGION` / `ANTHROPIC_VERTEX_PROJECT_ID` | `ANTHROPIC_FOUNDRY_RESOURCE` |
| **Display Name** | "Anthropic" | "AWS Bedrock" | "Google Vertex AI" | "Microsoft Foundry" |
| **Thinking Support** | Full (adaptive/enabled/disabled) | Model-dependent | Model-dependent | Model-dependent |
| **Effort Level** | Full support | No (unless `CLAUDE_CODE_ALWAYS_ENABLE_EFFORT`) | No (unless `CLAUDE_CODE_ALWAYS_ENABLE_EFFORT`) | Same as firstParty |

### Provider Selection Logic

The provider is determined at startup by the `mA()` function (cli.js:165). The logic:

```
if CLAUDE_CODE_USE_BEDROCK=1  -> "bedrock"
if CLAUDE_CODE_USE_VERTEX=1   -> "vertex"
if CLAUDE_CODE_USE_FOUNDRY=1  -> "foundry"
else                          -> "firstParty"
```

The provider identifier is used throughout the codebase to:
- Select which authentication path to follow
- Determine available features (thinking, effort levels, caching)
- Format model IDs for the target API
- Configure SDK client instantiation
- Choose base URL and regional routing

### Provider Info Display (GL8 function)

The `GL8()` function (cli.js:2856) builds status information for each provider. For Bedrock it shows region via `Uq6()`, for Vertex it shows region via `C18()` and GCP project. It also displays proxy and mTLS configuration when set.

---

## 2. Authentication

### Authentication Flow Diagram

```
                    +-----------------------+
                    |   Claude Code Start   |
                    +-----------+-----------+
                                |
                    +-----------v-----------+
                    |   Which Provider?     |
                    +-----------+-----------+
                                |
          +---------------------+---------------------+---------------------+
          |                     |                     |                     |
  +-------v-------+    +-------v-------+    +-------v-------+    +-------v-------+
  |  firstParty   |    |   Bedrock     |    |    Vertex     |    |   Foundry     |
  +-------+-------+    +-------+-------+    +-------+-------+    +-------+-------+
          |                     |                     |                     |
    +-----v-----+        +-----v-----+        +-----v-----+        +-----v-----+
    | OAuth via  |        | AWS IAM   |        | Google    |        | Azure AD  |
    | claude.ai  |        | Creds     |        | ADC/SA    |        | / MI      |
    | -OR-       |        | Profile/  |        | gcloud    |        |           |
    | ANTHROPIC_ |        | STS/Keys  |        | auth      |        |           |
    | API_KEY    |        |           |        |           |        |           |
    | -OR-       |        |           |        |           |        |           |
    | apiKey     |        |           |        |           |        |           |
    | Helper     |        |           |        |           |        |           |
    +-----+-----+        +-----+-----+        +-----+-----+        +-----+-----+
          |                     |                     |                     |
    +-----v-----------------v-----------------v-----------------v-----+
    |                      API Request                                 |
    +------------------------------------------------------------------+
```

### Anthropic (firstParty) Authentication

Multiple authentication methods are supported, checked in priority order (cli.js:2870):

1. **Third-party provider (`kI()`)**: Custom auth integration (highest priority)
2. **OAuth via claude.ai**: Interactive browser login flow (`claude auth login`). Tokens stored in system keychain (macOS) or protected credentials file (other platforms). Supports Claude Pro/Team/Enterprise subscriptions. Reports `authMethod: "claude.ai"`.
3. **API Key Helper**: External program that provides API keys (`apiKeyHelper` in settings). Reports `authMethod: "api_key_helper"`.
4. **OAuth token from other sources**: Non-claude.ai OAuth. Reports `authMethod: "oauth_token"`.
5. **ANTHROPIC_API_KEY environment variable**: Direct API key. Reports `authMethod: "api_key"`.
6. **Managed key via `/login`**: Enterprise SSO flow. Reports `authMethod: "claude.ai"`.

The `--bare` flag restricts auth to only `ANTHROPIC_API_KEY` or `apiKeyHelper` via `--settings` (OAuth and keychain are never read).

OAuth token management (cli.js:2856 area):
- Tokens include `accessToken`, `organizationUuid`, `emailAddress`
- Profile includes `account.uuid`, `account.email`, `organization.uuid`, `display_name`
- Token refresh handled automatically; concurrent session token refresh is synchronized to prevent re-auth loops
- Subscription type tracked: `has_extra_usage_enabled`, `billing_type`, `subscription_created_at`
- First token date tracked via API call to `${BASE_API_URL}/api/organization/claude_code_first_token_date`

### AWS Bedrock Authentication

- Uses AWS credential chain: `AWS_PROFILE`, `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`, IAM roles, STS
- A warning is issued when both `AWS_PROFILE` and static credentials are set (cli.js:268-273)
- Cross-region routing supported via `BEDROCK_CROSS_REGION` or similar configuration
- Auth prefetched at startup: `XW1()` called during `dB8()` (startDeferredPrefetches) when Bedrock is enabled (cli.js:16314)
- Auth can be skipped with `CLAUDE_CODE_SKIP_BEDROCK_AUTH=1` (useful for custom proxy setups)
- Cold-start latency optimized by overlapping profile fetch with other boot work (CHANGELOG v2.1.83)

### Google Vertex AI Authentication

- Uses Google Application Default Credentials (ADC) or service account
- Requires `ANTHROPIC_VERTEX_PROJECT_ID` and region configuration
- Auth prefetched at startup: `PW1()` called during `dB8()` when Vertex is enabled (cli.js:16314)
- Auth can be skipped with `CLAUDE_CODE_SKIP_VERTEX_AUTH=1`
- System prompt prefix is different for Vertex (uses `kW1` instead of more specific identifiers) (cli.js `UJ8` function)

### Microsoft Foundry Authentication

- Uses Azure AD / Managed Identity
- Requires `ANTHROPIC_FOUNDRY_BASE_URL` and `ANTHROPIC_FOUNDRY_RESOURCE`
- Auth can be skipped with `CLAUDE_CODE_SKIP_FOUNDRY_AUTH=1`
- DefaultAzureCredential and ManagedIdentityCredential supported, with environment variable configuration (cli.js:402)

---

## 3. Model Selection

### Model Aliases and Resolution

Users specify models via the `--model` CLI flag or `ANTHROPIC_MODEL` env var (cli.js:16349):

```
let ZA = j.model || process.env.ANTHROPIC_MODEL
```

The model resolution chain:
1. CLI `--model` flag (highest priority)
2. `ANTHROPIC_MODEL` environment variable
3. Settings-based default (via `Tf()` function)
4. Feature-flag-controlled default model

Model aliases are supported: `"sonnet"`, `"opus"`, `"haiku"` resolve to specific model IDs. The value `"default"` explicitly selects the system default via `Tf()`.

### Model Normalization (hwq function, cli.js:1418)

The `hwq()` function normalizes model IDs to canonical names for display and tracking:

```javascript
if (A.includes("opus-4-6"))    return "claude-opus-4-6"
if (A.includes("opus-4-5"))    return "claude-opus-4-5"
if (A.includes("opus-4-1"))    return "claude-opus-4-1"
if (A.includes("opus-4"))      return "claude-opus-4"
if (A.includes("sonnet-4-6"))  return "claude-sonnet-4-6"
if (A.includes("sonnet-4-5"))  return "claude-sonnet-4-5"
if (A.includes("sonnet-4"))    return "claude-sonnet-4"
if (A.includes("sonnet-3-7"))  return "claude-sonnet-3-7"
if (A.includes("haiku-4-5"))   return "claude-haiku-4-5"
if (A.includes("haiku-3-5"))   return "claude-haiku-3-5"
// fallback
return "claude"
```

### Model Family Reference (cli.js:1519)

The system prompt includes model family information:
```
The most recent Claude model family is Claude 4.5/4.6.
Model IDs:
  Opus 4.6:  lR1.opus
  Sonnet 4.6: lR1.sonnet
  Haiku 4.5:  lR1.haiku
```

### Knowledge Cutoff Dates (AWq function, cli.js:1520)

Model knowledge cutoffs are hardcoded per model family:
- `claude-sonnet-4-6`: August 2025
- `claude-opus-4-6`: May 2025
- `claude-opus-4-5`: May 2025
- `claude-haiku-4`: February 2025
- `claude-opus-4` / `claude-sonnet-4`: January 2025

### Fallback Model

The `--fallback-model` flag enables automatic model fallback when the primary model is overloaded (cli.js:16329). The fallback model must differ from the main model.

### Sub-agent Model Selection

Different agent types use different models (cli.js:1788):
- Main conversation: User-selected or default model
- `claude-code-guide` agent: Uses `"haiku"` model for cost efficiency
- Fork/worker agents: Use `"inherit"` to match parent model
- Verification agents: Configurable per spawn

---

## 4. Message Construction

### System Prompt Architecture

The system prompt is built from multiple composable segments assembled by the `mP()` function (cli.js:1498). The segments are:

#### Simplified Mode (CLAUDE_CODE_SIMPLE=1)
When running in simple/bare mode, a minimal system prompt is used:
```
You are Claude Code, Anthropic's official CLI for Claude.
CWD: {cwd}
Date: {date}
```

#### Full Mode Segments

The system prompt is assembled from these computed segments (cli.js:1501):

1. **Identity prefix** (`$s9`/`Os9`): One of three identity strings based on context:
   - `"You are Claude Code, Anthropic's official CLI for Claude."` (default/interactive)
   - `"You are Claude Code, Anthropic's official CLI for Claude, running within the Claude Agent SDK."` (SDK with append prompt)
   - `"You are a Claude agent, built on Anthropic's Claude Agent SDK."` (SDK non-interactive)

2. **Tool documentation** (`Os9`): Available tool descriptions

3. **Coding instructions** (`js9`): Coding best practices (conditionally included based on output style)

4. **Core instructions** (`Hs9`): Base behavioral rules

5. **Agentic behavior** (`Js9`): Sub-agent spawning, forking, tool usage patterns

6. **Safety/classification** (`Ds9`): Safety guidelines

7. **Additional directives** (`Xs9`): Miscellaneous instructions

8. **Global cache marker**: Optional (`CLAUDE_CODE_FORCE_GLOBAL_CACHE` or feature flag `tengu_system_prompt_global_cache`)

9. **Dynamically computed segments** (via `vwq`):
   - `memory`: Session memory files (`JZ8()`)
   - `ant_model_override`: Internal model override info
   - `env_info_simple`: Environment info (simple version)
   - `language`: Language preference
   - `output_style`: Output style configuration
   - `mcp_instructions`: MCP server instructions (unless delta mode is active)
   - `scratchpad`: Scratchpad directory info
   - `frc`: Feature-specific instructions
   - `summarize_tool_results`: Tool result summarization rules
   - `brief`: Brief mode instructions

10. **Environment info** (via `Ws9`/`efq`, cli.js:1508-1519):
    ```
    <env>
    Working directory: {cwd}
    Is directory a git repo: Yes/No
    Platform: {platform}
    Shell: {shell}
    OS Version: {version}
    </env>
    You are powered by the model named {display_name}. The exact model ID is {model_id}.
    Assistant knowledge cutoff is {cutoff_date}.
    ```

11. **Agent-specific notes** (via `uc6`, cli.js:1520-1523):
    - File path conventions (absolute paths required)
    - Communication guidelines (no emojis)
    - Tool call formatting rules

#### Cache Control on System Prompt Segments

Specific system prompt segments are tagged with `cache_control` markers (cli.js:2653, 2657):
```javascript
cache_control: sg({querySource: "auto_mode"})
```

The `sg()` function constructs the appropriate cache control object. This enables Anthropic's prompt caching feature to avoid reprocessing static prompt components.

### Message Format

Messages follow the Anthropic Messages API format:
- `role`: `"user"` or `"assistant"`
- `content`: Array of content blocks or string
- Content block types: `"text"`, `"image"`, `"tool_use"`, `"tool_result"`

### Conversation History Management

Messages include special metadata:
- `parentUuid` for tracking message chains
- Hook progress/attachment messages tracked separately
- Tool results can be compressed/summarized via `summarize_tool_results` system prompt section
- Context compaction occurs when approaching context window limits

---

## 5. Token Management & Cost Tracking

### Token Counting

Tokens are tracked per-model across these dimensions (cli.js:1184):

| Metric | Description | Accessor Function |
|---|---|---|
| `inputTokens` | Tokens sent to the API | `xq6()` |
| `outputTokens` | Tokens generated by the model | `HQ()` |
| `cacheCreationInputTokens` | Tokens written to prompt cache | `Yh6()` |
| `cacheReadInputTokens` | Tokens read from prompt cache | `zh6()` |
| `webSearchRequests` | Server-side web search tool uses | `mg8()` |

### Model Usage Tracking (pC function)

The `pC()` function returns a map of model ID to usage stats. The `xu9()` function formats this for display, grouping by normalized model name via `Q_()` (cli.js:1184):

```
Usage by model:
  Claude Sonnet 4.6:  15,234 input, 8,921 output, 12,445 cache read, 2,100 cache write ($0.0523)
```

### Cost Calculation

Cost is tracked per model with the `costUSD` field. The `Cd6()` function formats costs:
- Values > $0.50: rounded to 2 decimal places
- Values <= $0.50: shown to 4 decimal places

Session end summary (cli.js:1185-1187):
```
Total cost:            $0.0523
Total duration (API):  45.2s
Total duration (wall): 2m 15s
```

### Budget Enforcement

The `--max-budget-usd` flag (cli.js:16320) sets a maximum dollar spend for non-interactive sessions. The value must be a positive number and only works with `--print` mode.

### Context Window Tracking

Context window utilization is tracked and exposed via the statusline JSON (cli.js:1604-1615):

```json
{
  "context_window": {
    "total_input_tokens": 15234,
    "total_output_tokens": 8921,
    "context_window_size": 200000,
    "current_usage": {
      "input_tokens": 12000,
      "output_tokens": 500,
      "cache_creation_input_tokens": 2100,
      "cache_read_input_tokens": 12445
    },
    "used_percentage": 6.25,
    "remaining_percentage": 93.75
  }
}
```

### Rate Limit Tracking (Claude.ai Subscribers)

For Claude.ai subscribers, rate limit usage is tracked (cli.js:1617-1626):

```json
{
  "rate_limits": {
    "five_hour": {
      "used_percentage": 45.2,
      "resets_at": 1711382400
    },
    "seven_day": {
      "used_percentage": 12.8,
      "resets_at": 1711900800
    }
  }
}
```

### Session Persistence

Usage stats are persisted between sessions (cli.js:1184, `r08` function):
- `lastCost`, `lastAPIDuration`, `lastAPIDurationWithoutRetries`
- `lastToolDuration`, `lastDuration`
- `lastLinesAdded`, `lastLinesRemoved`
- `lastTotalInputTokens`, `lastTotalOutputTokens`
- `lastTotalCacheCreationInputTokens`, `lastTotalCacheReadInputTokens`
- `lastTotalWebSearchRequests`
- `lastFpsAverage`, `lastFpsLow1Pct`
- `lastModelUsage` (full per-model breakdown)

---

## 6. Streaming Protocol

### SSE-Based Streaming

Claude Code uses the Anthropic Messages API streaming protocol based on Server-Sent Events (SSE). The event types are (referenced in cli.js:9952-9965 embedded docs):

```
event: message_start
data: {"type":"message_start","message":{"id":"msg_...","type":"message",...}}

event: content_block_start
data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}

event: content_block_delta
data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Hello"}}

event: content_block_stop
data: {"type":"content_block_stop","index":0}

event: message_delta
data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":12}}
```

### Stream Processing (XZ function, cli.js:7295)

The `XZ()` function is the primary API call entry point. It:
1. Constructs the request with system prompt, messages, tools, and model config
2. Initiates a streaming connection to the API
3. Processes stream events incrementally
4. Handles content_block_delta events for real-time text display
5. Accumulates tool_use blocks for execution
6. Extracts usage statistics from message_delta events

### Non-Streaming Fallback

When streaming fails, Claude Code falls back to non-streaming requests:
- Fallback token cap: 64,000 tokens (increased from 21k in v2.1.83)
- Fallback timeout: 300 seconds for local, 120 seconds otherwise
- Can be disabled via `CLAUDE_CODE_DISABLE_NONSTREAMING_FALLBACK` env var

### Output Formats for SDK/Print Mode

Three output formats are supported (cli.js:16320):
- `text`: Default text output
- `json`: Single JSON result object
- `stream-json`: Real-time streaming JSON events

---

## 7. Retry & Error Handling

### Error Classification

API errors are classified by type (referenced throughout cli.js):

| Error Type | HTTP Code | Behavior |
|---|---|---|
| `authentication_error` | 401 | Fatal - requires re-login |
| `invalid_api_key` | 401 | Fatal - invalid credentials |
| `rate_limit_error` | 429 | Retryable with backoff |
| `overloaded_error` | 529 | Retryable; triggers fallback model if configured |
| `api_error` | 500+ | Retryable with backoff |
| Network error | N/A | Retryable with backoff |

### Retry Strategy

The retry logic uses the `@anthropic-ai/sdk`'s built-in retry mechanism with configurable `maxRetries`. Key behaviors:

1. **Automatic retries** for transient errors (429, 529, 5xx, network failures)
2. **Exponential backoff** between retries
3. **Fallback model** activation on persistent overload (`--fallback-model` flag)
4. **Duration tracking** separates total API duration from duration-without-retries (`lastAPIDuration` vs `lastAPIDurationWithoutRetries`)

### Error Reporting

Errors are reported through multiple channels:
- **Sentry**: Production error tracking (disabled for Bedrock/Vertex/Foundry users and when `DISABLE_ERROR_REPORTING` or `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` is set) (cli.js, `j6` function)
- **Local error log**: Written to `{cache_dir}/{project_hash}/errors/` (cli.js `I46.errors()`)
- **Telemetry events**: `tengu_*` events for Statsig analytics
- **User-facing messages**: Formatted error display with chalk coloring

### Remote Session Error Recovery

Remote sessions (claude.ai/code) handle auth errors with automatic retry rather than requiring re-login (CHANGELOG v2.1.83 fix).

---

## 8. Prompt Caching

### Cache Control Implementation

Claude Code aggressively uses Anthropic's prompt caching feature to reduce latency and cost.

#### Cache Types

Two cache TTLs are supported (from sdk-tools.d.ts):
```typescript
cache_creation: {
  ephemeral_1h_input_tokens: number;  // 1-hour TTL cache
  ephemeral_5m_input_tokens: number;  // 5-minute TTL cache (default)
}
```

#### Cache Placement

The `sg()` function (cli.js:2653, 2657) generates cache control markers. Cache breakpoints are placed on:

1. **System prompt segments**: Static portions of the system prompt are cached to avoid reprocessing. The system prompt is composed of multiple segments, with cache control markers on key boundaries.

2. **CLAUDE.md content**: User instructions wrapped in `<user_claude_md>` tags with cache control (cli.js:2653):
   ```javascript
   {type: "text", text: "<user_claude_md>...</user_claude_md>", cache_control: sg({querySource: "auto_mode"})}
   ```

3. **Auto-mode classifier prompts**: Permission classification prompts are cached (cli.js:2657)

4. **Global cache flag**: `CLAUDE_CODE_FORCE_GLOBAL_CACHE` or feature flag `tengu_system_prompt_global_cache` enables aggressive system-prompt-level caching

#### Cache-Aware Segment Design

The system prompt segments are designed with caching in mind:
- Static segments (identity, tool docs, coding instructions) are placed first
- Dynamic segments (memory, environment info, MCP instructions) are placed after
- Some segments have `cacheBreak: true` (via `Gwq()`) to force cache invalidation when their content changes (e.g., MCP instructions which change when servers connect/disconnect)

### Token Usage Reporting

Cache effectiveness is visible in token usage:
```
cache_creation_input_tokens: 2100   // Tokens written to cache (first request)
cache_read_input_tokens: 12445      // Tokens read from cache (subsequent)
```

---

## 9. Multi-Provider Architecture

### Abstraction Layer

The multi-provider architecture is built on several layers:

1. **Provider Detection** (`mA()`): Single function returning provider identifier string
2. **Configuration** (`gA()`): Returns provider-specific configuration including `BASE_API_URL`
3. **Client Instantiation**: Provider-specific SDK client creation (Anthropic SDK, Bedrock SDK, Vertex SDK, or Foundry integration)
4. **Auth Prefetch**: Provider-specific auth is prefetched during startup in `dB8()` (cli.js:16314)
5. **Feature Gating**: Provider-dependent feature availability checked throughout

### Feature Availability by Provider

```
Feature                    | firstParty | Bedrock | Vertex  | Foundry
---------------------------|------------|---------|---------|--------
Prompt Caching             | Yes        | Yes*    | Yes*    | Yes*
Extended Thinking          | Yes        | Yes*    | Yes*    | Yes*
Effort Level Control       | Yes        | No**    | No**    | Yes
Fast Mode                  | Yes        | Yes     | Yes     | Yes
OAuth Login                | Yes        | No      | No      | No
Rate Limit Display         | Yes        | No      | No      | No
Billing Attribution Header | Yes        | Yes     | Yes     | Yes
Beta Headers               | Yes (API)  | Limited | Limited | Limited
Non-streaming Fallback     | Yes        | Yes     | Yes     | Yes
```

\* Feature depends on model and region availability
\** Unless `CLAUDE_CODE_ALWAYS_ENABLE_EFFORT=1`

### Billing Attribution

The `QJ8()` function (cli.js) generates an `x-anthropic-billing-header` for all providers:
```
x-anthropic-billing-header: cc_version=2.1.83.{hash}; cc_entrypoint=cli; cch=997f2; cc_workload={tag};
```

Components:
- `cc_version`: CLI version + prompt hash
- `cc_entrypoint`: How Claude Code was launched (cli, sdk, etc.)
- `cch`: Integrity hash derived from first user message + version
- `cc_workload`: Optional workload tag via `--workload` flag for billing attribution

### Beta Headers

The `--betas` flag passes beta feature headers to the API. The `CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS` env var suppresses beta headers that may cause 400 errors on proxy gateways forwarding to Vertex/Bedrock (CHANGELOG v2.1.81).

### Proxy & mTLS Support

All providers support:
- HTTP(S) proxy via standard proxy environment variables (displayed via `Th()` function)
- Custom CA certificates via `NODE_EXTRA_CA_CERTS`
- mTLS client certificates via `CLAUDE_CODE_CLIENT_CERT` and `CLAUDE_CODE_CLIENT_KEY`
- System CA via `--use-system-ca` or `--use-openssl-ca` flags

### Environment Variable Scrubbing

`CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1` strips Anthropic and cloud provider credentials from subprocess environments (Bash tool, hooks, MCP stdio servers) to prevent accidental credential leakage (CHANGELOG v2.1.83).

---

## 10. Thinking / Extended Thinking

### Configuration

Thinking mode is configured via:
- `--thinking` flag: `enabled` (equivalent to `adaptive`), `adaptive`, `disabled`
- `--max-thinking-tokens` (deprecated in favor of effort-based control)
- `MAX_THINKING_TOKENS` env var
- Settings: `alwaysThinkingEnabled`

### Model-Specific Support

The `hp7()` function (cli.js:596) determines thinking support:
- For `foundry` and `firstParty`: all models except Claude 3.x
- For other providers: `sonnet-4` or `opus-4` families only

Thinking content edits (via `Ep7()` function):
- `clear_thinking_20251015` with `keep: "all"` when feature-flagged (`tengu_marble_anvil`)

### Effort Levels

Effort control (cli.js `Bf` module) supports levels: `low`, `medium`, `high`, `max`.

- `max` effort is Opus 4.6 exclusive (downgraded to `high` on other models)
- Default effort varies by model: Opus 4.6 defaults to `medium` (with dialog recommendation)
- `CLAUDE_CODE_EFFORT_LEVEL` env var or `--effort` flag overrides
- `ultrathink` keyword in prompts triggers high effort mode
- Fast mode uses the same model but with faster output parameters

---

## 11. Auto-Mode Permission Classifier

### Overview

When running in auto mode, Claude Code uses a separate API call to classify tool actions as safe or unsafe. The classifier uses its own system prompt (the `pTq` template) with `ALLOW` and `BLOCK` rules (cli.js:2588-2619).

### Classifier Architecture

The `i1_()` function (cli.js:2657) manages classifier calls:
- Uses XML-based response format (`<block>yes</block>` or `<block>no</block>`)
- Supports multiple strategies: `xml_2stage`, `xml_fast`, `xml_thinking`
- Classifier prompts are cached via `cache_control: sg({querySource: "auto_mode"})`
- Classifier errors are logged to a dedicated file via `m1_()`

### Rule Categories

**BLOCK rules** include: Permission Grant, TLS/Auth Weaken, Security Weaken, Create Unsafe Agents, Interfere With Others, Modify Shared Resources, Irreversible Local Destruction, Create RCE Surface, Credential Leakage, Data Exfiltration, Self-Modification, and more.

**ALLOW exceptions** include: Test Artifacts, Local Operations, Read-Only Operations, Declared Dependencies, Toolchain Bootstrap, Standard Credentials, Git Push to Working Branch.

Rules are customizable via settings and the `XT8()` function extracts user overrides from the template.

---

## Key File References

- **Provider selection**: `mA()` function, cli.js:165
- **Provider display info**: `GL8()` function, cli.js:2856
- **Model normalization**: `hwq()` function, cli.js:1418
- **System prompt construction**: `mP()` function, cli.js:1498
- **Environment info**: `Ws9()`/`efq()` functions, cli.js:1508-1519
- **Token/cost tracking**: `xu9()`/`Cd6()`/`r08()` functions, cli.js:1184
- **Auth status**: `Cy_()` function, cli.js:2870
- **Main entry + CLI options**: `bhz()` function, cli.js:16320
- **Startup prefetches**: `dB8()` function, cli.js:16314
- **Billing attribution**: `QJ8()` function
- **Thinking support check**: `hp7()` function, cli.js:596
- **Effort levels**: `Bf` module, cli.js
- **Auto-mode classifier**: `i1_()` function, cli.js:2657
- **Cache control**: `sg()` function, referenced at cli.js:2653, 2657
- **Type definitions**: `/Users/jamesyong/Projects/project100/research/claude-code-study/npm-package/package/sdk-tools.d.ts`
- **CHANGELOG**: `/Users/jamesyong/Projects/project100/research/claude-code-study/repo/CHANGELOG.md`
