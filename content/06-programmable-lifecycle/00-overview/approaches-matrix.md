# Programmable Lifecycle Management — Approaches Matrix

## Executive Summary

Claude Code offers **8 distinct approaches** to programmatic lifecycle management, ranging from simple CLI piping to full multi-agent orchestration. This document compares them across key dimensions to help you choose the right approach for your use case.

## Approach Comparison Matrix

| Dimension | CLI Automation (`-p`) | Agent SDK (Python/TS) | Plugin System | Hooks | Channels | MCP Integration | Config/File Watch | GitHub Actions/CI |
|---|---|---|---|---|---|---|---|---|
| **Primary Use** | Scripted tasks, CI jobs | Custom agent apps | Extending Claude's behavior | Lifecycle interception | External event push | Tool provision | Reactive configuration | PR/issue automation |
| **Complexity** | Low | Medium | Medium-High | Medium | High | Medium | Low | Medium |
| **Language** | Bash/any | Python, TypeScript | Markdown + any | Shell, HTTP, LLM | TypeScript (MCP SDK) | Any (MCP protocol) | JSON, Markdown | YAML + any |
| **Runtime** | CLI process | SDK spawns CLI | Inside session | Inside session | MCP subprocess | MCP subprocess | File system | GitHub runner |
| **Bidirectional** | Stdin→Stdout | Full API | Context injection | Input/Output JSON | Push + Reply tools | Request/Response | Reactive hooks | Comments + commits |
| **Session Scope** | One-shot or resume | Multi-turn, resumable | Session-scoped | Session-scoped | Session-scoped | Session-scoped | Persistent (files) | Per-workflow run |
| **Streaming** | stream-json events | Callbacks | N/A | N/A | SSE (channel impl) | N/A | N/A | N/A |
| **Structured Output** | --json-schema | Zod/Pydantic | N/A | JSON protocol | <channel> tags | Tool schemas | Settings JSON | Action outputs |
| **Permission Control** | --allowedTools, modes | canUseTool callback | Plugin restrictions | PermissionRequest hook | Permission relay | Project-scoped | Settings cascade | --dangerously-skip |
| **Tool Restriction** | --tools, --allowedTools | allowedTools option | Agent frontmatter | PreToolUse blocking | N/A | Per-tool approval | disallowedTools | claude_args |
| **Enterprise Ready** | Yes | Yes | Managed settings | Managed hooks | Enterprise controls | Managed MCP | Managed settings | OIDC + WIF |
| **Auth Options** | API key, OAuth, providers | Same as CLI | N/A (inherits) | N/A (inherits) | claude.ai only | N/A (inherits) | N/A | API key, Bedrock, Vertex |

## When to Use What

### Decision Tree

```
Start here: What do you need?
│
├─ Run Claude once and get output?
│  └─ CLI `-p` mode (simplest)
│
├─ Build a custom agent application?
│  └─ Agent SDK (Python or TypeScript)
│
├─ React to events OUTSIDE Claude? (webhooks, chat messages, alerts)
│  └─ Channels (push events into running session)
│
├─ React to events INSIDE Claude? (tool use, prompts, session lifecycle)
│  └─ Hooks (intercept and modify behavior)
│
├─ Give Claude access to external data/tools?
│  └─ MCP Integration (tool provider)
│
├─ Extend Claude with reusable behaviors?
│  └─ Plugin System (agents, commands, skills, hooks bundled)
│
├─ Automate PR reviews, issue triage, CI/CD?
│  └─ GitHub Actions (claude-code-action@v1)
│
└─ Set project conventions, inject context, watch files?
   └─ Config & File Watch (CLAUDE.md, settings, hooks)
```

### Use Case → Approach Mapping

| Use Case | Primary Approach | Secondary |
|----------|-----------------|-----------|
| CI linting/review | CLI `-p` + `--bare` | GitHub Actions |
| Automated PR creation | GitHub Actions | CLI `-p` |
| Custom code review bot | Agent SDK | GitHub Actions |
| Chat bot bridging (Telegram/Discord) | Channels | Plugin |
| Webhook-driven automation | Channels | Hooks + MCP |
| Security enforcement | Hooks (PreToolUse) | Plugin |
| Auto-formatting after edits | Hooks (PostToolUse) | Plugin |
| Test enforcement | Hooks (Stop) | Plugin (hookify) |
| Context injection per-project | Config (CLAUDE.md) | Hooks (SessionStart) |
| Multi-agent orchestration | Agent Teams | Agent SDK |
| Scheduled tasks | Cloud/Desktop scheduled | CLI cron |
| Remote session control | Remote Control | Channels |
| Database/API access for Claude | MCP Integration | Plugin (MCP bundled) |
| Reusable team workflows | Plugin System | Skills/Commands |
| Environment-specific setup | Config (settings cascade) | Hooks (CwdChanged) |
| Structured data extraction | CLI `--json-schema` | Agent SDK |
| Real-time streaming processing | CLI `stream-json` | Agent SDK streaming |
| File change monitoring | Hooks (FileChanged) | Config (.claude/rules/) |
| Enterprise policy enforcement | Managed settings | Managed hooks + MCP |

## Lifecycle Coverage Map

Shows which approaches can act at each lifecycle point:

```
Session Lifecycle              CLI   SDK   Plugin  Hooks  Channel  MCP  Config  CI
────────────────────────────   ───   ───   ──────  ─────  ───────  ───  ──────  ──
Session Start                   -     -     ✓       ✓      -       -    ✓       -
Instructions Loaded             -     -     ✓       ✓      -       -    ✓       -
User Prompt Submit              -     -     ✓       ✓      ✓*      -    -       -
Pre Tool Use                    ✓†    ✓†    ✓       ✓      -       -    -       -
Permission Request              -     ✓     ✓       ✓      ✓       -    -       -
Tool Execution                  ✓†    ✓†    -       -      -       ✓    -       -
Post Tool Use                   -     -     ✓       ✓      -       -    -       -
Stop (response complete)        -     -     ✓       ✓      -       -    -       -
Subagent Start/Stop             -     -     ✓       ✓      -       -    -       -
Task Created/Completed          -     -     ✓       ✓      -       -    -       -
Teammate Idle                   -     -     -       ✓      -       -    -       -
Context Compaction              -     -     ✓       ✓      -       -    -       -
Config Change                   -     -     -       ✓      -       -    ✓       -
File Changed                    -     -     -       ✓      -       -    -       -
Directory Changed               -     -     -       ✓      -       -    -       -
Worktree Create/Remove          -     -     -       ✓      -       -    -       -
Session End                     -     -     ✓       ✓      -       -    -       -

✓† = controls via flags/options, not event interception
✓* = channels push into the prompt stream, triggering this indirectly
```

## Composability

These approaches are designed to be composed:

1. **Plugin = Hooks + Skills + Commands + Agents + MCP** — a plugin bundles all of these
2. **GitHub Actions = CLI `-p`** — the action wraps the CLI with GitHub context
3. **Agent SDK = CLI `-p` + structured bindings** — SDK spawns CLI as a subprocess
4. **Channels = MCP + push notifications** — channels are MCP servers with the channel capability
5. **Config → Hooks** — ConfigChange/FileChanged hooks make config reactive

### Common Composition Patterns

| Pattern | Components |
|---------|-----------|
| **Security-enforced CI** | GitHub Actions + Hooks (PreToolUse) + Settings (managed) |
| **Chat-driven development** | Channel (Telegram) + Hooks (permission relay) + Plugin |
| **Multi-agent with quality gates** | Agent Teams + Hooks (TeammateIdle, TaskCompleted) |
| **Reactive monorepo** | Config (.claude/rules/) + Hooks (CwdChanged, FileChanged) + MCP |
| **Custom agent platform** | Agent SDK + MCP (custom tools) + Hooks (approval callbacks) |
| **Enterprise lockdown** | Managed settings + Managed hooks + Managed MCP + allowedChannelPlugins |

## Key Numbers

| Metric | Value |
|--------|-------|
| CLI flags for automation | 60+ |
| Hook lifecycle events | 25 |
| Plugin components types | 5 (agents, commands, skills, hooks, MCP) |
| Official plugins | 13 |
| Skill frontmatter fields | 18 |
| Channel supported platforms | 4 (Telegram, Discord, iMessage, fakechat) |
| MCP transport types | 3 (stdio, SSE, HTTP) |
| Settings cascade levels | 5 |
| CLAUDE.md locations | 7+ |
| GitHub Action auth methods | 3 (API key, Bedrock OIDC, Vertex WIF) |
| Agent SDK languages | 2 (Python, TypeScript) |
| Stream-JSON event types | 11+ |
| Permission modes | 6 |
| Auto-mode block categories | 28 |
| Scheduled task tiers | 3 (cloud, desktop, /loop) |
