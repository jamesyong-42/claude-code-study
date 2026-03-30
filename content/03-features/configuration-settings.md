# Configuration & Settings

## Overview

Claude Code uses a layered configuration system that merges settings from multiple sources. Configuration flows from enterprise-managed policies down to per-session CLI flags, with later sources overriding earlier ones. The system uses JSON settings files, environment variables, Statsig-backed feature flags, and CLI arguments.

---

## 1. Settings File Hierarchy

Settings are loaded in a strict order. Later sources override earlier ones.

```
                    +---------------------------+
                    | Enterprise Managed Policy |   (highest priority)
                    | managed-settings.json     |
                    | managed-settings.d/*.json |
                    +---------------------------+
                              |
                    +---------------------------+
                    |     CLI Flag Settings      |
                    |   --settings <file/json>   |
                    +---------------------------+
                              |
                    +---------------------------+
                    | Project Local Settings     |
                    | .claude/settings.local.json|
                    +---------------------------+
                              |
                    +---------------------------+
                    | Project Settings           |
                    | .claude/settings.json      |
                    +---------------------------+
                              |
                    +---------------------------+
                    |    User Global Settings    |   (lowest priority)
                    | ~/.claude/settings.json    |
                    +---------------------------+
```

### File Locations

| File | Scope | Git | Use For |
|------|-------|-----|---------|
| `~/.claude/settings.json` | Global | N/A | Personal preferences for all projects |
| `.claude/settings.json` | Project | Commit | Team-wide hooks, permissions, plugins |
| `.claude/settings.local.json` | Project | Gitignore | Personal overrides for this project |
| Enterprise: platform-specific (see below) | Managed | N/A | Organization-wide policy |

### Enterprise Managed Settings Locations

Managed settings are loaded from a platform-specific path:
- **macOS**: `/Library/Application Support/ClaudeCode/managed-settings.json` and `/Library/Application Support/ClaudeCode/managed-settings.d/*.json`
- **Windows**: `C:\Program Files\ClaudeCode\managed-settings.json` (and `managed-settings.d\`)
- **Linux**: `/etc/claude-code/managed-settings.json` (and `managed-settings.d/`)

### Settings Source Internal Names

The codebase uses these internal identifiers for settings sources:

| Internal Name | Display Name | Description |
|---|---|---|
| `userSettings` | User | `~/.claude/settings.json` |
| `projectSettings` | Project | `.claude/settings.json` |
| `localSettings` | Local | `.claude/settings.local.json` |
| `flagSettings` | Flag | `--settings` CLI flag |
| `policySettings` | Managed | Enterprise managed settings |

### Config Directory

The config directory defaults to `~/.claude` but can be overridden with the `CLAUDE_CONFIG_DIR` environment variable. Key files in the config directory:

- `settings.json` -- global user settings
- `auth.json` -- authentication tokens
- `statsig/` -- cached feature flag evaluations
- `projects/` -- per-project session data
- `local/` -- local npm installation directory
- `scheduled_tasks.json` -- persistent cron jobs

---

## 2. Complete Settings Schema

### Permissions

```json
{
  "permissions": {
    "allow": ["Bash(npm:*)", "Edit(.claude)", "Read"],
    "deny": ["Bash(rm -rf:*)"],
    "ask": ["Write(/etc/*)"],
    "defaultMode": "default",
    "additionalDirectories": ["/extra/dir"],
    "disableBypassPermissionsMode": "disable"
  }
}
```

**Permission Rule Syntax:**
- Exact match: `"Bash(npm run test)"`
- Prefix wildcard: `"Bash(git:*)"` -- matches `git status`, `git commit`, etc.
- Tool only: `"Read"` -- allows all Read operations

**`defaultMode` values:** `"default"`, `"plan"`, `"acceptEdits"`, `"dontAsk"`

**Permission Modes (internal):**

| Mode | Symbol | Description |
|------|--------|-------------|
| `default` | (none) | Normal interactive mode |
| `plan` | pause | Plan mode -- propose changes without executing |
| `acceptEdits` | fast-forward | Auto-accept file edits, still ask for commands |
| `bypassPermissions` | fast-forward (red) | Skip all permission prompts (dangerous) |
| `dontAsk` | fast-forward (red) | Never ask user for input |
| `auto` | fast-forward (yellow) | Auto mode (internal only) |

### Environment Variables (in settings)

```json
{
  "env": {
    "DEBUG": "true",
    "MY_API_KEY": "value"
  }
}
```

### Model & Agent

```json
{
  "model": "sonnet",
  "agent": "agent-name",
  "alwaysThinkingEnabled": true
}
```

Model can be `"sonnet"`, `"opus"`, `"haiku"`, or a full model ID string.

### Attribution (Commits & PRs)

```json
{
  "attribution": {
    "commit": "Custom commit trailer text",
    "pr": "Custom PR description text"
  }
}
```

Set `commit` or `pr` to empty string `""` to hide that attribution.

### MCP Server Management

```json
{
  "enableAllProjectMcpServers": true,
  "enabledMcpjsonServers": ["server1", "server2"],
  "disabledMcpjsonServers": ["blocked-server"]
}
```

### Plugins

```json
{
  "enabledPlugins": {
    "formatter@anthropic-tools": true
  }
}
```

Plugin syntax: `plugin-name@source` where source is `claude-code-marketplace`, `claude-plugins-official`, or `builtin`.

### Sandbox Configuration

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

The sandbox applies only to the Bash tool. It does not apply to Read, Write, WebSearch, WebFetch, MCPs, hooks, or internal commands.

### Enterprise/Managed-Only Settings

```json
{
  "allowManagedPermissionRulesOnly": true,
  "allowManagedHooksOnly": true,
  "strictKnownMarketplaces": []
}
```

These properties only take effect when specified in enterprise managed settings:
- `allowManagedPermissionRulesOnly` -- blocks user and project-defined permission allow/ask/deny rules
- `allowManagedHooksOnly` -- blocks user and project-defined hooks
- `strictKnownMarketplaces` -- restricts plugin marketplace sources

### Other Settings Fields

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `language` | string | (none) | Preferred response language (e.g., `"japanese"`) |
| `cleanupPeriodDays` | number | 30 | Days to keep transcripts (0 = disable persistence) |
| `respectGitignore` | boolean | true | Whether to respect .gitignore |
| `spinnerTipsEnabled` | boolean | (varies) | Show tips in spinner |
| `spinnerVerbs` | object | (none) | `{ "mode": "append"\|"replace", "verbs": [...] }` |
| `spinnerTipsOverride` | object | (none) | `{ "excludeDefault": true, "tips": ["Custom tip"] }` |
| `syntaxHighlightingDisabled` | boolean | false | Disable diff highlighting |
| `prefersReducedMotion` | boolean | false | Reduce animations |
| `defaultView` | string | (varies) | Default view mode (`"chat"` etc.) |
| `showSpinnerTree` | string | (varies) | Show teammate/spinner tree |
| `showExpandedTodos` | boolean | (varies) | Show expanded todo items |
| `verbose` | boolean | false | Verbose output |
| `skipWebFetchPreflight` | boolean | false | Skip web fetch preflight checks |
| `forceLoginMethod` | string | (none) | Force login method (`"claudeai"` etc.) |
| `forceLoginOrgUUID` | string | (none) | Force organization UUID for login |

### Hooks Configuration

Hooks are configured in the `"hooks"` key of settings files.

```json
{
  "hooks": {
    "EVENT_NAME": [
      {
        "matcher": "ToolName|OtherTool",
        "hooks": [
          {
            "type": "command",
            "command": "your-command-here",
            "timeout": 60,
            "statusMessage": "Running..."
          }
        ]
      }
    ]
  }
}
```

**Hook Events:**

| Event | Matcher | Purpose |
|-------|---------|---------|
| `PermissionRequest` | Tool name | Run before permission prompt |
| `PreToolUse` | Tool name | Run before tool, can block |
| `PostToolUse` | Tool name | Run after successful tool |
| `PostToolUseFailure` | Tool name | Run after tool fails |
| `Notification` | Notification type | Run on notifications |
| `Stop` | - | Run when Claude stops |
| `PreCompact` | `"manual"`/`"auto"` | Before compaction |
| `PostCompact` | `"manual"`/`"auto"` | After compaction |
| `UserPromptSubmit` | - | When user submits |
| `SessionStart` | - | When session starts |

**Hook Types:**
1. **Command Hook** -- runs a shell command: `{ "type": "command", "command": "...", "timeout": 30 }`
2. **Prompt Hook** -- evaluates a condition with LLM: `{ "type": "prompt", "prompt": "..." }` (tool events only)
3. **Agent Hook** -- runs an agent with tools: `{ "type": "agent", "prompt": "..." }` (tool events only)

**Hook JSON Output Fields:**
- `systemMessage` -- display a message to the user
- `continue` -- set to `false` to block/stop (default: true)
- `stopReason` -- message shown when `continue` is false
- `suppressOutput` -- hide stdout from transcript
- `decision` -- `"block"` for PostToolUse/Stop/UserPromptSubmit
- `reason` -- explanation for decision
- `hookSpecificOutput.permissionDecision` -- `"allow"`, `"deny"`, or `"ask"` (PreToolUse only)
- `hookSpecificOutput.updatedInput` -- modified tool input (PreToolUse only)
- `hookSpecificOutput.additionalContext` -- text injected into model context

---

## 3. Environment Variables Catalog

### Core Authentication & Provider Selection

| Variable | Description |
|----------|-------------|
| `ANTHROPIC_API_KEY` | Direct API key for Anthropic API |
| `ANTHROPIC_AUTH_TOKEN` | Alternative auth token |
| `ANTHROPIC_BASE_URL` | Custom base URL for Anthropic API |
| `CLAUDE_CODE_USE_BEDROCK` | Use AWS Bedrock provider |
| `CLAUDE_CODE_USE_VERTEX` | Use Google Vertex AI provider |
| `CLAUDE_CODE_USE_FOUNDRY` | Use Anthropic Foundry |
| `CLAUDE_CODE_SKIP_BEDROCK_AUTH` | Skip Bedrock auth validation |
| `CLAUDE_CODE_SKIP_VERTEX_AUTH` | Skip Vertex auth validation |
| `CLAUDE_CODE_SKIP_FOUNDRY_AUTH` | Skip Foundry auth validation |

### Bedrock Configuration

| Variable | Description |
|----------|-------------|
| `ANTHROPIC_BEDROCK_BASE_URL` | Custom Bedrock endpoint URL |
| `BEDROCK_BASE_URL` | Alternative Bedrock endpoint |
| `AWS_ACCESS_KEY_ID` | AWS access key for Bedrock |
| `AWS_SECRET_ACCESS_KEY` | AWS secret key for Bedrock |
| `AWS_SESSION_TOKEN` | AWS session token |
| `AWS_REGION` | AWS region |
| `AWS_DEFAULT_REGION` | Default AWS region |
| `AWS_PROFILE` | AWS profile name |
| `AWS_BEARER_TOKEN_BEDROCK` | Bearer token for Bedrock |
| `AWS_LOGIN_CACHE_DIRECTORY` | Custom login cache directory |

### Vertex AI Configuration

| Variable | Description |
|----------|-------------|
| `VERTEX_BASE_URL` | Custom Vertex AI endpoint |
| `ANTHROPIC_VERTEX_PROJECT_ID` | Vertex AI project ID |
| `CLOUD_ML_REGION` | Google Cloud region |
| `GOOGLE_APPLICATION_CREDENTIALS` | Path to service account JSON |
| `GOOGLE_CLOUD_PROJECT` | Google Cloud project |
| `GOOGLE_CLOUD_QUOTA_PROJECT` | Quota project |

### Foundry Configuration

| Variable | Description |
|----------|-------------|
| `ANTHROPIC_FOUNDRY_BASE_URL` | Foundry base URL |
| `ANTHROPIC_FOUNDRY_API_KEY` | Foundry API key |
| `ANTHROPIC_FOUNDRY_RESOURCE` | Foundry resource identifier |

### Model Configuration

| Variable | Description |
|----------|-------------|
| `ANTHROPIC_MODEL` | Override default model |
| `ANTHROPIC_SMALL_FAST_MODEL` | Model for fast/small tasks |
| `ANTHROPIC_SMALL_FAST_MODEL_AWS_REGION` | Region for small/fast model |
| `ANTHROPIC_DEFAULT_SONNET_MODEL` | Override default Sonnet model ID |
| `ANTHROPIC_DEFAULT_OPUS_MODEL` | Override default Opus model ID |
| `ANTHROPIC_DEFAULT_HAIKU_MODEL` | Override default Haiku model ID |
| `ANTHROPIC_CUSTOM_MODEL_OPTION` | Custom model option value |
| `ANTHROPIC_CUSTOM_MODEL_OPTION_NAME` | Display name for custom model |
| `ANTHROPIC_CUSTOM_MODEL_OPTION_DESCRIPTION` | Description for custom model |
| `CLAUDE_CODE_SUBAGENT_MODEL` | Model used for subagents |
| `MAX_THINKING_TOKENS` | Override max thinking token budget |
| `ANTHROPIC_BETAS` | Beta feature flags for API |

### OAuth & Authentication

| Variable | Description |
|----------|-------------|
| `CLAUDE_CODE_OAUTH_TOKEN` | OAuth access token |
| `CLAUDE_CODE_OAUTH_TOKEN_FILE_DESCRIPTOR` | File descriptor for OAuth token |
| `CLAUDE_CODE_OAUTH_REFRESH_TOKEN` | OAuth refresh token |
| `CLAUDE_CODE_OAUTH_SCOPES` | Required with refresh token |
| `CLAUDE_CODE_OAUTH_CLIENT_ID` | Custom OAuth client ID |
| `CLAUDE_CODE_CUSTOM_OAUTH_URL` | Custom OAuth URL |
| `CLAUDE_CODE_SESSION_ACCESS_TOKEN` | Session access token |
| `CLAUDE_CODE_API_KEY_FILE_DESCRIPTOR` | File descriptor for API key |
| `CLAUDE_CODE_API_KEY_HELPER_TTL_MS` | TTL for API key helper cache |
| `CLAUDE_CODE_ORGANIZATION_UUID` | Force organization UUID |
| `CLAUDE_CODE_ACCOUNT_UUID` | Account UUID |
| `CLAUDE_CODE_ACCOUNT_TAGGED_ID` | Account tagged ID |
| `CLAUDE_CODE_USER_EMAIL` | User email |

### Behavior Control

| Variable | Description |
|----------|-------------|
| `CLAUDE_CODE_SIMPLE` | Simplified system prompt mode |
| `CLAUDE_CODE_BRIEF` | Brief output mode |
| `CLAUDE_CODE_EFFORT_LEVEL` | Effort level for responses |
| `CLAUDE_CODE_ALWAYS_ENABLE_EFFORT` | Always enable effort control |
| `CLAUDE_CODE_MAX_OUTPUT_TOKENS` | Max output tokens per response |
| `CLAUDE_CODE_MAX_RETRIES` | Max API retries |
| `CLAUDE_CODE_MAX_TOOL_USE_CONCURRENCY` | Max concurrent tool uses |
| `CLAUDE_CODE_FILE_READ_MAX_OUTPUT_TOKENS` | Max tokens for file reads |
| `CLAUDE_CODE_PLAN_MODE_REQUIRED` | Force plan mode |
| `CLAUDE_CODE_PLAN_MODE_INTERVIEW_PHASE` | Plan mode interview toggle |
| `CLAUDE_CODE_RESUME_INTERRUPTED_TURN` | Resume interrupted turns |
| `CLAUDE_CODE_BLOCKING_LIMIT_OVERRIDE` | Override blocking limits |
| `CLAUDE_CODE_STALL_TIMEOUT_MS_FOR_TESTING` | Stall timeout override |
| `CLAUDE_CODE_EXIT_AFTER_FIRST_RENDER` | Exit after first render |
| `CLAUDE_CODE_EXIT_AFTER_STOP_DELAY` | Delay before exit on stop |
| `CLAUDE_CODE_QUESTION_PREVIEW_FORMAT` | Question preview format (`"markdown"` or `"html"`) |

### Feature Disable Flags

| Variable | Description |
|----------|-------------|
| `CLAUDE_CODE_DISABLE_THINKING` | Disable extended thinking |
| `CLAUDE_CODE_DISABLE_ADAPTIVE_THINKING` | Disable adaptive thinking |
| `CLAUDE_CODE_DISABLE_AUTO_MEMORY` | Disable auto-memory |
| `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS` | Disable background task creation |
| `CLAUDE_CODE_DISABLE_CLAUDE_MDS` | Disable loading CLAUDE.md files |
| `CLAUDE_CODE_DISABLE_COMMAND_INJECTION_CHECK` | Disable command injection checks |
| `CLAUDE_CODE_DISABLE_CRON` | Disable cron scheduling |
| `CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS` | Disable experimental betas |
| `CLAUDE_CODE_DISABLE_FAST_MODE` | Disable fast mode |
| `CLAUDE_CODE_DISABLE_FEEDBACK_SURVEY` | Disable feedback surveys |
| `CLAUDE_CODE_DISABLE_FILE_CHECKPOINTING` | Disable file checkpointing |
| `CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS` | Disable git-related instructions |
| `CLAUDE_CODE_DISABLE_LEGACY_MODEL_REMAP` | Disable legacy model remapping |
| `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` | Disable non-essential network traffic |
| `CLAUDE_CODE_DISABLE_NONSTREAMING_FALLBACK` | Disable fallback to non-streaming |
| `CLAUDE_CODE_DISABLE_OFFICIAL_MARKETPLACE_AUTOINSTALL` | Disable marketplace auto-install |
| `CLAUDE_CODE_DISABLE_PRECOMPACT_SKIP` | Disable precompact skip optimization |
| `CLAUDE_CODE_DISABLE_TERMINAL_TITLE` | Disable terminal title updates |
| `CLAUDE_CODE_DISABLE_VIRTUAL_SCROLL` | Disable virtual scroll |
| `CLAUDE_CODE_DISABLE_1M_CONTEXT` | Disable 1M token context |
| `CLAUDE_CODE_DISABLE_ADVISOR_TOOL` | Disable advisor tool |
| `CLAUDE_CODE_DISABLE_ATTACHMENTS` | Disable file attachments |
| `DISABLE_AUTO_COMPACT` | Disable auto-compaction |
| `DISABLE_COMPACT` | Disable compaction entirely |
| `DISABLE_INTERLEAVED_THINKING` | Disable interleaved thinking |
| `DISABLE_PROMPT_CACHING` | Disable prompt caching |
| `DISABLE_PROMPT_CACHING_HAIKU` | Disable prompt caching for Haiku |
| `DISABLE_PROMPT_CACHING_OPUS` | Disable prompt caching for Opus |
| `DISABLE_PROMPT_CACHING_SONNET` | Disable prompt caching for Sonnet |
| `DISABLE_TELEMETRY` | Disable telemetry |
| `DISABLE_ERROR_REPORTING` | Disable error reporting |
| `DISABLE_COST_WARNINGS` | Disable cost warnings |

### UI/Command Disable Flags

| Variable | Description |
|----------|-------------|
| `DISABLE_AUTOUPDATER` | Disable auto-updater |
| `DISABLE_DOCTOR_COMMAND` | Disable `/doctor` command |
| `DISABLE_BUG_COMMAND` | Disable `/bug` command |
| `DISABLE_FEEDBACK_COMMAND` | Disable `/feedback` command |
| `DISABLE_LOGIN_COMMAND` | Disable `/login` command |
| `DISABLE_LOGOUT_COMMAND` | Disable `/logout` command |
| `DISABLE_UPGRADE_COMMAND` | Disable `/upgrade` command |
| `DISABLE_EXTRA_USAGE_COMMAND` | Disable extra usage command |
| `DISABLE_INSTALL_GITHUB_APP_COMMAND` | Disable GitHub App install command |
| `DISABLE_INSTALLATION_CHECKS` | Disable installation checks |

### Telemetry & Observability

| Variable | Description |
|----------|-------------|
| `CLAUDE_CODE_ENABLE_TELEMETRY` | Enable telemetry collection |
| `CLAUDE_CODE_ENHANCED_TELEMETRY_BETA` | Enable enhanced telemetry beta |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | OpenTelemetry collector endpoint |
| `OTEL_EXPORTER_OTLP_HEADERS` | OTLP headers |
| `OTEL_EXPORTER_OTLP_PROTOCOL` | OTLP protocol |
| `OTEL_EXPORTER_OTLP_INSECURE` | Allow insecure OTLP |
| `OTEL_TRACES_EXPORTER` | Traces exporter type |
| `OTEL_METRICS_EXPORTER` | Metrics exporter type |
| `OTEL_LOGS_EXPORTER` | Logs exporter type |
| `OTEL_LOG_TOOL_CONTENT` | Log tool content in telemetry |
| `OTEL_LOG_TOOL_DETAILS` | Log tool details |
| `OTEL_LOG_USER_PROMPTS` | Log user prompts |
| `CLAUDE_CODE_OTEL_FLUSH_TIMEOUT_MS` | OTLP flush timeout |
| `CLAUDE_CODE_OTEL_SHUTDOWN_TIMEOUT_MS` | OTLP shutdown timeout |
| `CLAUDE_CODE_OTEL_HEADERS_HELPER_DEBOUNCE_MS` | OTLP headers helper debounce |
| `CLAUDE_CODE_PERFETTO_TRACE` | Perfetto trace file path |
| `CLAUDE_CODE_FRAME_TIMING_LOG` | Frame timing log |
| `BETA_TRACING_ENDPOINT` | Beta tracing endpoint |
| `ENABLE_BETA_TRACING_DETAILED` | Enable detailed beta tracing |
| `CLAUDE_CODE_DATADOG_FLUSH_INTERVAL_MS` | Datadog flush interval |

### Shell & Environment

| Variable | Description |
|----------|-------------|
| `CLAUDE_CODE_SHELL` | Override detected shell |
| `CLAUDE_CODE_SHELL_PREFIX` | Shell command prefix |
| `CLAUDE_CODE_GIT_BASH_PATH` | Path to git bash (Windows) |
| `CLAUDE_CODE_TMUX_PREFIX` | Tmux prefix key |
| `CLAUDE_CODE_TMUX_PREFIX_CONFLICTS` | Tmux prefix conflict mode |
| `CLAUDE_CODE_TMUX_SESSION` | Tmux session name |
| `CLAUDE_CODE_TMUX_TRUECOLOR` | Enable truecolor in tmux |
| `CLAUDE_CODE_TMPDIR` | Override temp directory |
| `CLAUDE_TMPDIR` | Alternative temp directory |
| `BASH_MAX_OUTPUT_LENGTH` | Max bash output length |
| `TASK_MAX_OUTPUT_LENGTH` | Max task output length |
| `CLAUDE_CODE_DONT_INHERIT_ENV` | Don't inherit environment vars |
| `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` | Scrub env vars for subprocesses |
| `CLAUDE_ENV_FILE` | Env file for bash exports |

### Network & Proxy

| Variable | Description |
|----------|-------------|
| `HTTP_PROXY` | HTTP proxy URL |
| `HTTPS_PROXY` | HTTPS proxy URL |
| `NO_PROXY` | Proxy exclusion list |
| `ANTHROPIC_UNIX_SOCKET` | Unix socket for API |
| `CLAUDE_CODE_CLIENT_CERT` | Client certificate path |
| `CLAUDE_CODE_CLIENT_KEY` | Client key path |
| `CLAUDE_CODE_CLIENT_KEY_PASSPHRASE` | Client key passphrase |
| `NODE_EXTRA_CA_CERTS` | Extra CA certificates |
| `ANTHROPIC_CUSTOM_HEADERS` | Custom HTTP headers |
| `CLAUDE_CODE_EXTRA_BODY` | Extra request body content |
| `CLAUDE_CODE_EXTRA_METADATA` | Extra metadata |
| `CLAUDE_CODE_PROXY_RESOLVES_HOSTS` | Proxy resolves hostnames |

### Debug & Development

| Variable | Description |
|----------|-------------|
| `CLAUDE_DEBUG` | Enable debug output |
| `CLAUDE_CODE_DEBUG_LOG_LEVEL` | Debug log level |
| `CLAUDE_CODE_DEBUG_LOGS_DIR` | Debug logs directory |
| `CLAUDE_CODE_DEBUG_REPAINTS` | Debug UI repaints |
| `CLAUDE_CODE_DIAGNOSTICS_FILE` | Diagnostics output file |
| `CLAUDE_CODE_PROFILE_STARTUP` | Profile startup performance |
| `CLAUDE_CODE_SLOW_OPERATION_THRESHOLD_MS` | Threshold for slow operation warnings |
| `DEBUG` | Node.js debug flag |
| `DEBUG_AUTH` | Debug auth flow |
| `DEBUG_SDK` | Debug SDK calls |
| `CLAUDE_CODE_SYNTAX_HIGHLIGHT` | Force syntax highlighting |
| `CLAUDE_CODE_ACCESSIBILITY` | Accessibility mode |

### MCP Configuration

| Variable | Description |
|----------|-------------|
| `MCP_TIMEOUT` | MCP server connection timeout |
| `MCP_TOOL_TIMEOUT` | MCP tool execution timeout |
| `MAX_MCP_OUTPUT_TOKENS` | Max tokens from MCP tools |
| `MCP_SERVER_CONNECTION_BATCH_SIZE` | MCP server connection batch size |
| `MCP_REMOTE_SERVER_CONNECTION_BATCH_SIZE` | Remote MCP batch size |
| `ENABLE_MCP_LARGE_OUTPUT_FILES` | Enable large MCP outputs |
| `CLAUDE_CODE_MCP_INSTR_DELTA` | MCP instruction delta |
| `ENABLE_CLAUDEAI_MCP_SERVERS` | Enable claude.ai MCP servers |

### Entrypoint & Session

| Variable | Description |
|----------|-------------|
| `CLAUDE_CODE_ENTRYPOINT` | Override entrypoint detection |
| `CLAUDE_CODE_ENVIRONMENT_KIND` | Environment kind (e.g., `"bridge"`) |
| `CLAUDE_CODE_REMOTE` | Running in remote mode |
| `CLAUDE_CODE_REMOTE_SESSION_ID` | Remote session ID |
| `CLAUDE_CODE_REMOTE_ENVIRONMENT_TYPE` | Remote environment type |
| `CLAUDE_CODE_REMOTE_SEND_KEEPALIVES` | Send keepalives in remote |
| `CLAUDE_CODE_REMOTE_MEMORY_DIR` | Remote memory directory |
| `CLAUDE_CODE_CONTAINER_ID` | Container ID |
| `CLAUDE_CODE_IS_COWORK` | Running in cowork mode |
| `CLAUDE_CODE_ACTION` | Running as GitHub Action |
| `CLAUDE_CODE_TAGS` | Tags for the session |
| `CLAUDE_CODE_BASE_REF` | Base ref for diff |

### Plugin Configuration

| Variable | Description |
|----------|-------------|
| `CLAUDE_CODE_PLUGIN_CACHE_DIR` | Plugin cache directory |
| `CLAUDE_CODE_PLUGIN_SEED_DIR` | Plugin seed directory |
| `CLAUDE_CODE_PLUGIN_GIT_TIMEOUT_MS` | Git timeout for plugin install |
| `CLAUDE_CODE_PLUGIN_USE_ZIP_CACHE` | Use zip cache for plugins |
| `CLAUDE_CODE_SYNC_PLUGIN_INSTALL` | Synchronous plugin installation |
| `CLAUDE_CODE_SYNC_PLUGIN_INSTALL_TIMEOUT_MS` | Sync install timeout |
| `FORCE_AUTOUPDATE_PLUGINS` | Force plugin auto-updates |
| `CLAUDE_CODE_USE_COWORK_PLUGINS` | Use cowork plugins |

### IDE Integration

| Variable | Description |
|----------|-------------|
| `CLAUDE_CODE_AUTO_CONNECT_IDE` | Auto-connect to IDE |
| `CLAUDE_CODE_IDE_HOST_OVERRIDE` | Override IDE host |
| `CLAUDE_CODE_IDE_SKIP_AUTO_INSTALL` | Skip IDE auto-install |
| `CLAUDE_CODE_IDE_SKIP_VALID_CHECK` | Skip IDE validation check |
| `FORCE_CODE_TERMINAL` | Force code terminal mode |

### Misc / Advanced

| Variable | Description |
|----------|-------------|
| `API_TIMEOUT_MS` | API request timeout |
| `CLAUDE_CONFIG_DIR` | Override config directory |
| `CLAUDE_CODE_GLOB_HIDDEN` | Include hidden files in glob |
| `CLAUDE_CODE_GLOB_NO_IGNORE` | Don't respect ignore files in glob |
| `CLAUDE_CODE_GLOB_TIMEOUT_SECONDS` | Glob timeout |
| `CLAUDE_CODE_SEARCH_HINTS_IN_LIST` | Show search hints in list |
| `CLAUDE_CODE_SKIP_PROMPT_HISTORY` | Skip prompt history |
| `CLAUDE_CODE_SSE_PORT` | SSE server port |
| `CLAUDE_CODE_WORKER_EPOCH` | Worker epoch identifier |
| `CLAUDE_CODE_USE_NATIVE_FILE_SEARCH` | Use native file search |
| `CLAUDE_CODE_USE_POWERSHELL_TOOL` | Use PowerShell tool |
| `CLAUDE_REPL_MODE` | REPL mode |
| `CLAUDE_CODE_NEW_INIT` | New init flow |
| `CLAUDE_CODE_FORCE_FULL_LOGO` | Force full logo display |
| `CLAUDE_CODE_FORCE_GLOBAL_CACHE` | Force global cache |
| `CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS` | Emit session state events |
| `CLAUDE_CODE_EMIT_TOOL_USE_SUMMARIES` | Emit tool use summaries |
| `CLAUDE_CODE_INCLUDE_PARTIAL_MESSAGES` | Include partial messages |
| `CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION` | Enable prompt suggestions |
| `CLAUDE_CODE_ENABLE_TASKS` | Enable tasks feature |
| `CLAUDE_CODE_ENABLE_TOKEN_USAGE_ATTACHMENT` | Enable token usage attachment |
| `CLAUDE_CODE_ENABLE_XAA` | Enable XAA (external auth adapter) |
| `CLAUDE_CODE_ENABLE_CFC` | Enable CFC feature |
| `CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING` | Enable SDK file checkpointing |
| `CLAUDE_CODE_ENABLE_FINE_GRAINED_TOOL_STREAMING` | Enable fine-grained streaming |
| `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS` | Enable experimental agent teams |
| `CLAUDE_CODE_BASH_SANDBOX_SHOW_INDICATOR` | Show sandbox indicator |
| `CLAUDE_CODE_ADDITIONAL_PROTECTION` | Additional protection mode |
| `CLAUDE_CODE_CHROME_PERMISSION_MODE` | Chrome permission mode |
| `CLAUDE_CODE_AUTO_COMPACT_WINDOW` | Auto-compact window size |
| `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` | Auto-compact percentage override |
| `ENABLE_PROMPT_CACHING_1H_BEDROCK` | Enable 1h prompt caching on Bedrock |
| `ENABLE_TOOL_SEARCH` | Enable tool search |
| `EMBEDDED_SEARCH_TOOLS` | Enable embedded search tools |
| `FALLBACK_FOR_ALL_PRIMARY_MODELS` | Fallback for all primary models |
| `USE_API_CONTEXT_MANAGEMENT` | Use API context management |
| `USE_BUILTIN_RIPGREP` | Use built-in ripgrep |
| `SLASH_COMMAND_TOOL_CHAR_BUDGET` | Slash command character budget |
| `MAX_STRUCTURED_OUTPUT_RETRIES` | Max structured output retries |
| `REVIEW_REMOTE` | Remote for PR review |
| `SWE_BENCH_INSTANCE_ID` | SWE-bench instance ID |
| `SWE_BENCH_RUN_ID` | SWE-bench run ID |
| `SWE_BENCH_TASK_ID` | SWE-bench task ID |

---

## 4. Feature Flags (Statsig)

Claude Code uses Statsig for feature flag evaluation. Feature flags are referenced internally with a `tengu_` prefix and are checked via a gate function (`m8()` in the minified code). The flags use deliberately obfuscated names.

### Selected Feature Flags

| Flag Name | Apparent Purpose |
|-----------|-----------------|
| `tengu_amber_flint` | Unknown (A/B test) |
| `tengu_amber_prism` | Unknown (A/B test) |
| `tengu_auto_background_agents` | Auto-start background agents |
| `tengu_auto_mode_config` | Auto mode configuration |
| `tengu_attribution_header` | Attribution header control |
| `tengu_bridge_repl_v2` | Bridge REPL v2 |
| `tengu_ccr_bridge` | CCR bridge feature |
| `tengu_chrome_auto_enable` | Auto-enable Chrome integration |
| `tengu_cobalt_frost` | Unknown feature |
| `tengu_compact_cache_prefix` | Compact cache prefix |
| `tengu_compact_streaming_retry` | Streaming retry for compaction |
| `tengu_destructive_command_warning` | Warn on destructive commands |
| `tengu_fgts` | Fine-grained tool streaming |
| `tengu_granite_whisper` | Unknown feature |
| `tengu_harbor` | Harbor feature (permissions?) |
| `tengu_harbor_permissions` | Harbor permissions |
| `tengu_immediate_model_command` | Immediate model command |
| `tengu_jade_anvil_4` | Unknown feature |
| `tengu_kairos_brief` | Kairos brief mode |
| `tengu_keybinding_customization_release` | Keybinding customization |
| `tengu_mcp_elicitation` | MCP elicitation support |
| `tengu_miraculo_the_bard` | Unknown feature |
| `tengu_permission_explainer` | Permission explanation UI |
| `tengu_pid_based_version_locking` | PID-based version locking |
| `tengu_plan_mode_interview_phase` | Plan mode interview phase |
| `tengu_pr_status_cli` | PR status in CLI |
| `tengu_prompt_cache_1h_config` | 1-hour prompt cache config |
| `tengu_remote_backend` | Remote backend feature |
| `tengu_session_memory` | Session memory |
| `tengu_slate_prism` | Agent progress summaries |
| `tengu_sm_compact` | SM compact feature |
| `tengu_system_prompt_global_cache` | System prompt global cache |
| `tengu_tool_input_aliasing` | Tool input aliasing |
| `tengu_tool_search_unsupported_models` | Tool search for unsupported models |
| `tengu_ultraplan_model` | Ultra plan model selection |
| `tengu_vscode_cc_auth` | VS Code auth integration |
| `enhanced_telemetry_beta` | Enhanced telemetry beta |

Most flag names are deliberately obscured (e.g., `tengu_cobalt_frost`, `tengu_jade_anvil_4`). These are likely A/B experiments. The `m8()` function returns a dynamic config value (often boolean or numeric), not just a gate check.

### Policy Checks

Enterprise managed settings use a separate function (`X$()`) for policy-level feature gates:
- `allow_remote_control` -- whether remote control is permitted
- `allow_remote_sessions` -- whether remote sessions are permitted

---

## 5. Git Integration

### Git Root Detection

Claude Code detects git repositories by walking up the directory tree from the working directory, checking for a `.git` directory or file at each level. The logic is in the `uWA`/`C9` function chain:

1. Start at current working directory
2. Walk up the directory tree
3. At each level, `stat()` the `.git` entry
4. If `.git` is a directory or file (worktree pointer), that directory is the git root
5. For worktrees, follow the `gitdir:` pointer and resolve `commondir` to find the main repo root

### Key Git Functions

| Function | Purpose |
|----------|---------|
| `KH()` (isGit) | Async check if CWD is inside a git repo |
| `C9()` (findGitRoot) | Find git root from a path (cached) |
| `VA()` (getGitPath) | Get the git binary path |
| `QJ6()` (getWorktreeCount) | Count active worktrees |
| `XK8()` (getStatus) | Get tracked/untracked file lists |
| `ta8()` (autoStash) | Auto-stash changes before operations |

### Git-Related Environment Variables

- `CLAUDE_CODE_BASE_REF` -- base ref for diff operations (default: auto-detected main branch)
- `CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS` -- suppress git-related system prompt instructions
- `CLAUDE_CODE_GIT_BASH_PATH` -- path to git bash on Windows

### Startup Telemetry

On startup, Claude Code checks and reports:
- `is_git` -- whether the CWD is a git repo
- `worktree_count` -- number of active worktrees
- `repo_text_file_size_bytes` -- total text file size in repo
- `gh_auth_status` -- GitHub CLI auth status

---

## 6. Project Detection

Claude Code determines the project boundary through:

1. **Git root** -- the primary boundary. Claude Code looks for `.git` up the directory tree.
2. **Working directory** -- if not in a git repo, the CWD is the project root.
3. **Additional directories** -- the `permissions.additionalDirectories` setting extends the boundary.
4. **Worktree support** -- for git worktrees, the system follows `gitdir:` pointers to resolve the main repo root.

The project root determines:
- Where `.claude/settings.json` and `.claude/settings.local.json` are loaded from
- Where CLAUDE.md files are searched
- The scope of file operations (Read, Write, Edit, Glob, Grep)
- Git operations context

---

## 7. Theme & Appearance

### Color System

Claude Code detects terminal color support via:
- `COLORTERM` environment variable (truecolor detection)
- `TERM_PROGRAM` (iTerm2, Alacritty, Kitty detection)
- `TERM` (256color detection)

### Terminal Detection

The codebase detects numerous terminals for compatibility:

| Variable | Terminal |
|----------|---------|
| `ITERM_SESSION_ID` | iTerm2 |
| `KITTY_WINDOW_ID` | Kitty |
| `ALACRITTY_LOG` | Alacritty |
| `KONSOLE_VERSION` | Konsole |
| `GNOME_TERMINAL_SERVICE` | GNOME Terminal |
| `TERMINATOR_UUID` | Terminator |
| `TILIX_ID` | Tilix |
| `VTE_VERSION` | VTE-based terminals |
| `XTERM_VERSION` | xterm |
| `ZED_TERM` | Zed editor terminal |
| `WT_SESSION` | Windows Terminal |

### Appearance Settings

| Setting/Variable | Description |
|---|---|
| `prefersReducedMotion` | Reduce animations (settings.json) |
| `syntaxHighlightingDisabled` | Disable diff highlighting (settings.json) |
| `CLAUDE_CODE_SYNTAX_HIGHLIGHT` | Override syntax highlighting (env) |
| `CLAUDE_CODE_TMUX_TRUECOLOR` | Force truecolor in tmux (env) |
| `CLAUDE_CODE_DISABLE_TERMINAL_TITLE` | Don't update terminal title (env) |
| `CLAUDE_CODE_DISABLE_VIRTUAL_SCROLL` | Disable virtual scroll (env) |
| `CLAUDE_CODE_ACCESSIBILITY` | Accessibility mode (env) |
| `CLAUDE_CODE_FORCE_FULL_LOGO` | Force full logo display (env) |

---

## 8. Keyboard Shortcuts

Claude Code supports keyboard shortcut configuration. The `tengu_keybinding_customization_release` feature flag gates custom keybinding support.

### Built-in Shortcuts

The primary configurable shortcut is **Shift+Enter** for multi-line input. The setup process modifies iTerm2 or Terminal.app preferences to map Shift+Enter:

```
This command configures a convenient Shift+Enter shortcut for multi-line prompts.
```

The iTerm2/Terminal.app setup backs up existing preferences before modification and can restore them on failure.

### Tmux Integration

Tmux prefix key conflicts can be managed with:
- `CLAUDE_CODE_TMUX_PREFIX` -- set the tmux prefix key
- `CLAUDE_CODE_TMUX_PREFIX_CONFLICTS` -- handle prefix conflicts

---

## 9. Model Configuration

### Resolution Order

Model selection follows this precedence:
1. `--model` CLI flag
2. `ANTHROPIC_MODEL` environment variable
3. `model` field in settings.json
4. Subscription default (based on plan)

### Model Aliases

Short aliases map to full model IDs:
- `"sonnet"` -> current Sonnet model (e.g., `claude-sonnet-4-6`)
- `"opus"` -> current Opus model (e.g., `claude-opus-4-6`)
- `"haiku"` -> current Haiku model

### Override Environment Variables

| Variable | Description |
|----------|-------------|
| `ANTHROPIC_DEFAULT_SONNET_MODEL` | Override the model ID that `"sonnet"` resolves to |
| `ANTHROPIC_DEFAULT_OPUS_MODEL` | Override the model ID that `"opus"` resolves to |
| `ANTHROPIC_DEFAULT_HAIKU_MODEL` | Override the model ID that `"haiku"` resolves to |
| `ANTHROPIC_CUSTOM_MODEL_OPTION` | Add a custom model option to the selector |

### Fallback Model

The `--fallback-model` flag or settings specify a model to fall back to when the primary model fails. The fallback model cannot be the same as the main model.

### Thinking Configuration

Thinking can be controlled via:
- `--thinking enabled|disabled|adaptive` CLI flag
- `--max-thinking-tokens <number>` CLI flag
- `MAX_THINKING_TOKENS` env var
- `alwaysThinkingEnabled` in settings.json
- `CLAUDE_CODE_DISABLE_THINKING` -- disable thinking entirely
- `CLAUDE_CODE_DISABLE_ADAPTIVE_THINKING` -- disable adaptive thinking

### Provider Selection

Provider is determined by environment variables:

| Condition | Provider |
|-----------|----------|
| `CLAUDE_CODE_USE_BEDROCK=1` | AWS Bedrock |
| `CLAUDE_CODE_USE_VERTEX=1` | Google Vertex AI |
| `CLAUDE_CODE_USE_FOUNDRY=1` | Anthropic Foundry |
| `ANTHROPIC_API_KEY` set | Direct API |
| OAuth login | Claude.ai (default) |

---

## 10. Telemetry & Analytics

### Telemetry Events

Claude Code uses a `tengu_` prefix for all telemetry event names. Events are sent to Anthropic's telemetry infrastructure. Key categories:

**Startup Events:**
- `tengu_startup_telemetry` -- git status, sandbox state, terminal info
- `tengu_managed_settings_loaded` -- enterprise settings detected

**API Events:**
- `tengu_api_query` -- API request metadata
- `tengu_api_success` -- successful API call
- `tengu_api_error` -- API errors
- `tengu_api_retry` -- retries

**Tool Events:**
- `tengu_bash_tool_reset_to_original_dir` -- bash tool CWD reset
- `tengu_ripgrep_eagain_retry` -- ripgrep retry on EAGAIN

**Config Events:**
- `tengu_config_parse_error` -- config file parse failures
- `tengu_startup_manual_model_config` -- manual model configuration

### OpenTelemetry Support

Claude Code supports OTLP export for enterprise observability:

```bash
export OTEL_EXPORTER_OTLP_ENDPOINT="http://localhost:4317"
export CLAUDE_CODE_ENABLE_TELEMETRY=1
```

Configurable via:
- Standard OTEL environment variables (`OTEL_EXPORTER_OTLP_*`)
- `CLAUDE_CODE_OTEL_FLUSH_TIMEOUT_MS` -- flush timeout
- `CLAUDE_CODE_OTEL_SHUTDOWN_TIMEOUT_MS` -- shutdown timeout
- `OTEL_LOG_TOOL_CONTENT` / `OTEL_LOG_TOOL_DETAILS` / `OTEL_LOG_USER_PROMPTS` -- content logging

### Disabling Telemetry

- `DISABLE_TELEMETRY=1` -- disable all telemetry
- `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` -- disable non-essential network traffic

---

## 11. Doctor Command

The `/doctor` command runs diagnostics on the Claude Code installation. It checks:

1. **Installation type** -- how Claude Code was installed (npm global, native binary, local, etc.)
2. **Multiple installations** -- detects conflicting installations
3. **Config install method** -- verifies config consistency
4. **Node.js version** -- requires Node.js 18+
5. **Authentication status** -- validates API key or OAuth tokens
6. **Git availability** -- checks git binary and repo state
7. **Sandbox status** -- checks if sandboxing is enabled and working
8. **Network connectivity** -- tests API reachability
9. **Settings validation** -- checks for parse errors in settings files

The doctor command can be disabled with `DISABLE_DOCTOR_COMMAND=1`.

The diagnostic results include:
- `installationType` -- how the binary was installed
- `configInstallMethod` -- config-stored install method
- `multipleInstallations` -- list of detected installations

---

## 12. Example Settings Configurations

### Strict (Enterprise)

From `settings-strict.json` -- maximum restrictions:
```json
{
  "permissions": {
    "disableBypassPermissionsMode": "disable",
    "ask": ["Bash"],
    "deny": ["WebSearch", "WebFetch"]
  },
  "allowManagedPermissionRulesOnly": true,
  "allowManagedHooksOnly": true,
  "strictKnownMarketplaces": [],
  "sandbox": {
    "autoAllowBashIfSandboxed": false,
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

### Lax (Enterprise)

From `settings-lax.json` -- minimal restrictions:
```json
{
  "permissions": {
    "disableBypassPermissionsMode": "disable"
  },
  "strictKnownMarketplaces": []
}
```

### Bash Sandbox

From `settings-bash-sandbox.json` -- sandbox-focused:
```json
{
  "allowManagedPermissionRulesOnly": true,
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

---

## 13. CLAUDE.md Configuration

CLAUDE.md files provide project-specific instructions to Claude Code. They are loaded from multiple locations:

| File | Scope |
|------|-------|
| `CLAUDE.md` | Project root |
| `.claude/CLAUDE.md` | Project config directory |
| `~/.claude/CLAUDE.md` | Global user instructions |
| Additional directories via `CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD` | Extended scope |

CLAUDE.md loading can be disabled with `CLAUDE_CODE_DISABLE_CLAUDE_MDS=1`.

---

## 14. Settings JSON Schema

A JSON Schema is published at:
```
https://json.schemastore.org/claude-code-settings.json
```

This can be used for IDE validation and autocompletion when editing settings files.

---

## 15. CLI Flag Summary

The CLI accepts the following major flags (this is a subset; use `claude --help` for the complete list):

| Flag | Description |
|------|-------------|
| `--print`, `-p` | Non-interactive mode (pipe-friendly) |
| `--model` | Override model selection |
| `--fallback-model` | Fallback model on primary failure |
| `--thinking` | `enabled`/`disabled`/`adaptive` |
| `--max-thinking-tokens` | Token budget for thinking |
| `--settings` | Path to settings file or inline JSON |
| `--setting-sources` | Comma-separated setting sources (`user`, `project`, `local`) |
| `--verbose` | Verbose output |
| `--debug` | Debug mode |
| `--output-format` | `text`, `json`, `stream-json` |
| `--continue` | Continue last conversation |
| `--resume` | Resume a specific session |
| `--worktree` | Use git worktree isolation |
| `--teleport` | Resume a remote session |
| `--remote` | Create a remote session |
| `--init-only` | Run setup only, then exit |
| `--dangerously-skip-permissions` | Bypass all permission checks |
| `--permission-prompt-tool` | External permission prompt tool |
| `--allowed-tools` | Pre-allowed tool list |
| `--disallowed-tools` | Blocked tool list |
| `--mcp-config` | MCP server config file |
| `--system-prompt` / `--system-prompt-file` | Custom system prompt |
| `--append-system-prompt` / `--append-system-prompt-file` | Append to system prompt |
| `--max-turns` | Maximum conversation turns |
| `--max-budget-usd` | Maximum USD budget |
| `--effort` | Effort level |
| `--json-schema` | Structured output schema |
| `--sdk-url` | SDK connection URL |
| `--handle-uri` | Handle deep link URI |
| `--agent` | Named agent to use |
| `--from-pr` | Start from a PR |
| `--auto-connect-ide` | Auto-connect to IDE |
| `--session-persistence` | Enable/disable session persistence |
