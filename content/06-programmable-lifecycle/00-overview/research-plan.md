# Programmable Lifecycle Management — Research Plan

## Objective
Comprehensive research on all approaches to programmatically manage, control, and automate Claude Code's lifecycle — from spawning sessions to controlling tool use, pushing events, and orchestrating multi-agent teams.

## Research Directions (8 parallel agents)

### 1. CLI Automation & SDK Mode (`01-cli-automation/`)
- Print mode (`-p` / `--print`) for non-interactive usage
- Bare mode (`--bare`) for fast scripted calls
- Output formats: `text`, `json`, `stream-json`
- Structured outputs with `--json-schema`
- Piping/composability (Unix philosophy)
- Session management: `--continue`, `--resume`, `--session-id`
- System prompt customization flags
- Tool restriction with `--allowedTools` / `--disallowedTools`
- Budget control with `--max-budget-usd` and `--max-turns`
- Permission modes for automation
- Stream event types and real-time processing

### 2. Agent SDK (Python & TypeScript) (`02-agent-sdk/`)
- Official SDK packages for Python and TypeScript
- Structured outputs with native types
- Tool approval callbacks
- Native message objects
- Streaming with callbacks
- Programmatic session management
- Custom tool definitions
- Agent SDK documentation at platform.claude.com

### 3. Plugin System (`03-plugin-system/`)
- Plugin architecture: agents, commands, skills, hooks
- Plugin manifest (plugin.json) structure
- Plugin lifecycle: install, enable, configure, reload
- Plugin marketplaces
- Creating custom plugins
- Plugin directories and `--plugin-dir`
- Plugin settings and state management
- SKILL.md progressive disclosure

### 4. Hooks & Lifecycle Events (`04-hooks-lifecycle/`)
- All 20+ hook events and their contracts
- Hook types: command, http, prompt, agent
- Input/output schemas for each event
- Blocking vs non-blocking hooks
- Matcher patterns and filtering
- Hook locations and scope hierarchy
- Permission manipulation from hooks
- Session environment persistence (`$CLAUDE_ENV_FILE`)
- Quality gates with hooks

### 5. Channels — Event Push System (`05-channels/`)
- Channel architecture (MCP server + stdio)
- One-way vs two-way channels
- Notification format and `<channel>` tags
- Reply tools for bidirectional communication
- Permission relay for remote approval
- Sender gating and allowlists
- Supported channels: Telegram, Discord, iMessage, fakechat
- Custom channel development
- Enterprise controls
- Research preview status

### 6. MCP Integration (`06-mcp-integration/`)
- MCP server configuration (.mcp.json)
- Runtime MCP tool registration
- MCP as tool provider vs channel
- Dynamic tool loading and deferred tools
- MCP server lifecycle management
- `--mcp-config` and `--strict-mcp-config`
- MCP elicitation and resource subscriptions

### 7. Configuration & File Watch (`07-config-watch/`)
- `.claude/` directory structure and purpose
- CLAUDE.md hierarchy (global, project, local, rules)
- Settings cascade (user → project → local → enterprise)
- ConfigChange hook for reactive config
- FileChanged hook for file watching
- CwdChanged hook for directory changes
- InstructionsLoaded hook for CLAUDE.md events
- Auto memory and dream system
- Session persistence (JSONL files)

### 8. GitHub Actions & CI/CD (`08-github-actions/`)
- claude-code-action@v1 configuration
- Trigger patterns (@claude mentions, PR events, schedules)
- Authentication: API key, Bedrock OIDC, Vertex WIF
- `claude_args` passthrough
- GitHub App setup and permissions
- GitLab CI/CD integration
- Code Review automation
- Slack integration for task dispatch
- Scheduled tasks (cloud, desktop, /loop)
- Remote sessions and /teleport

## Folder Structure
```
06-programmable-lifecycle/
├── 00-overview/
│   ├── research-plan.md          # This file
│   └── approaches-matrix.md      # Comparison matrix of all approaches
├── 01-cli-automation/
│   └── cli-automation.md
├── 02-agent-sdk/
│   └── agent-sdk.md
├── 03-plugin-system/
│   └── plugin-system.md
├── 04-hooks-lifecycle/
│   └── hooks-lifecycle.md
├── 05-channels/
│   └── channels.md
├── 06-mcp-integration/
│   └── mcp-integration.md
├── 07-config-watch/
│   └── config-watch.md
└── 08-github-actions/
    └── github-actions-cicd.md
```
