# IDE Integrations & Distribution Channels

## Research Summary

Claude Code (v2.1.83, `@anthropic-ai/claude-code`) is not just a terminal CLI -- it operates across six distinct surface areas: terminal CLI, VS Code extension, web app (claude.ai/code), mobile app, Remote Control bridge, and GitHub bot (@claude). The CLI binary itself is the shared backend for most of these integrations, connected via a "bridge" protocol for remote surfaces.

---

## 1. Distribution Channel Matrix

| Channel | Command / Method | Status | Platform | Auto-Update |
|---|---|---|---|---|
| **curl script (Recommended)** | `curl -fsSL https://claude.ai/install.sh \| bash` | Active, recommended | macOS, Linux | Yes (native auto-updater) |
| **PowerShell script (Recommended)** | `irm https://claude.ai/install.ps1 \| iex` | Active, recommended | Windows | Yes (native auto-updater) |
| **Homebrew Cask** | `brew install --cask claude-code` | Active | macOS, Linux | Via `brew upgrade` |
| **WinGet** | `winget install Anthropic.ClaudeCode` | Active | Windows | Via `winget upgrade` |
| **npm (Deprecated)** | `npm install -g @anthropic-ai/claude-code` | Deprecated | Cross-platform | Manual (`npm update -g`) |
| **VS Code Extension** | VS Code Marketplace | Active | Cross-platform | VS Code auto-update |

**Key findings from the codebase:**
- The `package.json` `prepare` script explicitly blocks direct `npm publish` without authorization, indicating a controlled release pipeline.
- The README explicitly marks npm install as **deprecated** in favor of native install scripts.
- The native installer produces a standalone binary that launches faster and includes an auto-updater.
- The CHANGELOG (v2.1.78) notes: "Native binary installs now launch quicker."
- The `/doctor` command shows auto-update channel and available versions (stable/latest).
- `DISABLE_AUTOUPDATER` environment variable suppresses package manager update notifications.
- `FORCE_AUTOUPDATE_PLUGINS` allows plugin auto-update even when the main auto-updater is disabled.

### Native Installer Architecture

```
curl script / PowerShell script
    |
    v
Downloads platform-specific binary
    |
    v
Installs to system path
    |
    v
Built-in auto-updater checks for new versions
    |
    v
Overlapping download protection (bug fixed in v2.1.82:
  "Fixed auto-updater starting overlapping binary downloads")
```

### Vendored Native Binaries

The npm package bundles platform-specific native modules for 6 architecture targets:

| Binary | Platforms |
|---|---|
| `audio-capture.node` | x64-darwin, arm64-darwin, arm64-win32, x64-win32, x64-linux, arm64-linux |
| `tree-sitter-bash.node` | x64-darwin, arm64-darwin, arm64-win32, x64-win32, x64-linux, arm64-linux |
| `ripgrep` (rg/rg.exe) | x64-darwin, arm64-darwin, arm64-win32, x64-win32, x64-linux, arm64-linux |

Optional dependencies in `package.json` include `@img/sharp-*` for 9 platform variants (image processing).

---

## 2. VS Code Extension

### Integration Model

The VS Code extension is the deepest IDE integration. It is **not** simply a terminal wrapper -- it provides a native chat panel, session management, and UI-specific features. The CLI process runs as a backend, communicating with the VS Code webview frontend.

### Feature Set (from CHANGELOG evidence)

| Feature | Description | Evidence |
|---|---|---|
| **Activity bar icon** | Spark icon listing all Claude Code sessions | v2.1.66 |
| **Session tabs** | AI-generated titles, full editor tabs | v2.1.78 |
| **Tab icon badges** | Blue (pending permissions), Orange (unread completions) | v2.1.48 |
| **Plan preview** | Full markdown document view with commenting support | v2.1.66 |
| **Native MCP management** | `/mcp` dialog to enable/disable servers, manage OAuth | v2.1.66 |
| **Permission destination selector** | Clickable selector for where settings are saved | v2.1.55 |
| **Session forking & rewind** | Fork conversation, rewind picker (Esc-twice or `/rewind`) | v2.1.68 (enabled for all) |
| **Plugin management** | Native install/trust/update UI | v2.1.74 |
| **Remote Control bridge** | `/remote-control` to bridge session to claude.ai/code | v2.1.78 |
| **Python venv activation** | Auto-activates Python virtual environments | v2.1.72 |
| **Usage display** | `/usage` command for plan usage | v2.1.74 |
| **Session resume from remote** | OAuth users can browse/resume remote sessions | v2.1.74 |
| **Model selection** | Context menu with currently selected model name | v2.1.47 |
| **Compaction display** | Collapsible "Compacted chat" card | v2.1.65 |
| **Not responding indicator** | Spinner turns red after 60s silence | v2.1.83 |

### VS Code-Specific Bug Fixes (sampling)

- PATH inheritance for Bash tool on Windows (Git Bash)
- Homebrew/PATH-dependent binaries not found when VS Code launched from Dock/Spotlight
- Hyperlinks opening twice on Cmd+click in xterm.js-based terminals
- RTL text rendering in chat panel
- Color rendering in terminals without truecolor support

### Architecture Diagram

```
+---------------------------+
|    VS Code Extension      |
|  (TypeScript + Webview)   |
+---------------------------+
|  Chat Panel  |  Session   |
|  Webview     |  Sidebar   |
|  (React)     |  (Tree)    |
+------+-------+-----+-----+
       |              |
       v              v
+---------------------------+
|   Claude Code CLI Process |
|   (Node.js backend)       |
|   - Tool execution        |
|   - API communication     |
|   - MCP server management |
+---------------------------+
       |
       v
+---------------------------+
|  Anthropic API / Bridge   |
+---------------------------+
```

### Recommended VS Code Dev Extensions (from .vscode/extensions.json)

The repo itself recommends these for development:
- `dbaeumer.vscode-eslint`
- `esbenp.prettier-vscode`
- `ms-vscode-remote.remote-containers`
- `eamodio.gitlens`

---

## 3. JetBrains Integration

**Status: Mentioned but no dedicated integration found in the codebase.**

The system prompt references "IDE integrations (VS Code, JetBrains)" on line 1748, indicating JetBrains support exists or is planned. However, the CHANGELOG has zero JetBrains-specific entries, and no JetBrains-specific code was found in the CLI bundle. This likely means JetBrains support works through the terminal panel (running `claude` in JetBrains' integrated terminal) rather than a dedicated plugin.

---

## 4. Web App (claude.ai/code)

### Architecture

The web app at `claude.ai/code` is a distinct frontend that connects to a local CLI instance via the **bridge protocol** (see section 6). It does not run the CLI directly -- instead, the user starts `claude remote-control` locally, which establishes a WebSocket connection to Anthropic's servers, allowing the web UI to send commands and receive responses.

Key evidence:
- `Remote Control - Connect your local environment to claude.ai/code` (line 7343)
- `Remote Control allows you to control sessions on your local device from...` (line 7356)
- `Remote Control runs as a persistent server that accepts multiple concurrent...` (line 7360)
- Session titles are AI-generated and visible in the web session list

### Web + Mobile Connection Flow

```
+------------------+      WebSocket       +-------------------+
| claude.ai/code   | <------------------> | Anthropic Server  |
| (Web Browser)    |                      | (CCR = Claude     |
+------------------+                      |  Code Relay)      |
                                          +--------+----------+
+------------------+                               |
| Mobile App       | <-----------------------------+
| (iOS/Android)    |      WebSocket
+------------------+
                                          +--------+----------+
                                          | Local CLI Instance |
                                          | (remote-control    |
                                          |  mode)             |
                                          +-------------------+
                                                   |
                                                   v
                                          +-------------------+
                                          | Local filesystem,  |
                                          | git, tools, MCP    |
                                          +-------------------+
```

---

## 5. Mobile App

Evidence for mobile app support:
- `Claude Remote Control is launching in spawn mode which lets you create new sessions in this project from Claude Code on Web or your Mobile app.` (line 7377)
- `Fixed Android app crash when running local slash commands (/voice, /cost) in Remote Control sessions` (CHANGELOG)

The mobile app connects through the same bridge/CCR infrastructure as the web app.

---

## 6. Bridge Mode (Remote Control)

### What Is Bridge Mode?

Bridge mode is the communication layer that connects the local CLI to remote surfaces (web, mobile, other CLI instances). It is implemented as a bidirectional WebSocket connection through Anthropic's CCR (Claude Code Relay) servers.

### Bridge Protocol Components

| Component | Role | Evidence |
|---|---|---|
| **WebSocket transport** | Primary communication channel | `[bridge:ws] sessionId=...` debug logs |
| **Poll-for-work loop** | Fallback/backup when WebSocket is down | `pollForWork`, `wakePollLoop` in bridge debug |
| **Heartbeat** | Keepalive mechanism | `heartbeat <status>` debug command |
| **Session reconnection** | Recovery after disconnection | `POST /bridge/reconnect` endpoint |
| **BridgeFatalError** | Fatal error handling with status codes | Used in poll and heartbeat failures |
| **QR code** | Quick mobile connection | QR code generation for session ingress URL |
| **CCR Client** | Server-side relay | `ccrClient.writeEvent()`, `ccrClient.flushInternalEvents()` |

### Bridge Debug Commands

The CLI includes a `/bridge` debug slash command (available when `USER_TYPE=ant`):

```
/bridge close <code>        fire transport close with given code
/bridge poll <status> [type] next poll throws BridgeFatalError(status, type)
/bridge reconnect-session fail  next POST /bridge/reconnect fails
/bridge heartbeat <status>  next heartbeat throws BridgeFatalError(status)
/bridge status              print bridge state
```

### Bridge Mode Lifecycle

```
1. User runs `claude remote-control` (or /remote-control in VS Code)
2. CLI generates session ingress URL
3. QR code displayed in terminal (for mobile scanning)
4. WebSocket connection established to CCR servers
5. claude.ai/code or mobile app connects via same CCR relay
6. Messages flow bidirectionally:
   - User input from web/mobile -> CCR -> local CLI
   - CLI responses -> CCR -> web/mobile
7. Heartbeat maintains connection
8. On disconnect: fast polling wakes, reconnection within seconds
```

### Bridge Properties

- **isBridge flag**: The CLI tracks whether it's operating in bridge mode via `this.isBridge`
- **Event writing**: In bridge mode, control requests are serialized differently (`if(this.isBridge)` check in write method)
- **Session management**: Bridge sessions have their own title management, idle state tracking, and archival
- **Poll rate optimization**: Reduced to once per 10 minutes while connected (v2.1.66), with immediate fast polling on transport loss

### Remote Control Modes

1. **Attach mode** (default from `/remote-control`): Bridges the current CLI session to the web
2. **Spawn mode** (from `claude remote-control`): Creates a persistent server that accepts multiple concurrent sessions from web/mobile

Evidence: `Remote Control runs as a persistent server that accepts multiple concurrent...` (line 7360)

---

## 7. Remote Control Command

### CLI Subcommand

```
claude remote-control [options]
```

**Description** (from line 7343-7360):
> Remote Control - Connect your local environment to claude.ai/code
> Remote Control allows you to control sessions on your local device from [the web].
> Remote Control runs as a persistent server that accepts multiple concurrent [sessions].

### Options

- `--name "My Project"`: Sets a custom session title visible in claude.ai/code (added v2.1.66)
- Spawn mode: Lets you create new sessions in this project from Claude Code on Web or Mobile app

### Integration Points

- Available in both CLI (`claude remote-control`) and VS Code (`/remote-control`)
- Only available for claude.ai OAuth users (not gateway or third-party provider deployments)
- Policy-controllable: Team plan OAuth users can have remote control restrictions
- Session titles sync between local and remote surfaces

---

## 8. MCP Server Mode

The CLI can act as an MCP (Model Context Protocol) server, enabling it to be controlled by other tools.

### Evidence

- `claude mcp serve` command exists in the CLI
- The system prompt references MCP server configuration extensively
- MCP connector for remote MCP servers is mentioned as a feature
- claude.ai MCP connectors (Slack, Gmail, etc.) work in both interactive and `--print` mode

### MCP Architecture

```
+-------------------+     JSON-RPC/stdio      +-------------------+
| Host Application  | <---------------------> | Claude Code       |
| (VS Code, other   |                         | (MCP Server Mode) |
| MCP clients)      |                         |                   |
+-------------------+                         +-------------------+
                                                       |
                                                       v
                                              +-------------------+
                                              | Configured MCP    |
                                              | Servers            |
                                              | (Slack, Gmail,    |
                                              |  Playwright, etc.) |
                                              +-------------------+
```

### MCP Management

- `/mcp` slash command in VS Code for native management
- `claude mcp add/remove/list` CLI commands
- `--mcp-config` CLI flag (with managed policy enforcement)
- `allowedMcpServers`/`deniedMcpServers` managed settings

---

## 9. Chrome MCP (Browser Automation)

### What Is Chrome MCP?

Chrome MCP is a browser automation capability exposed through MCP tools prefixed with `mcp__claude-in-chrome__*`. It enables Claude Code to interact with web pages in Chrome.

### Available Tools

| Tool | Purpose |
|---|---|
| `mcp__claude-in-chrome__tabs_context_mcp` | Get information about current browser tabs |
| `mcp__claude-in-chrome__tabs_create_mcp` | Create a new tab |
| `mcp__claude-in-chrome__javascript_tool` | Execute JavaScript in browser context |
| `mcp__claude-in-chrome__read_console_messages` | Read console output with pattern filtering |
| `mcp__claude-in-chrome__gif_creator` | Record multi-step browser interactions as GIF |

### System Prompt Guidelines for Chrome MCP

From the system prompt (lines 4303-4394):
- Start each browser session with `tabs_context_mcp` to understand current state
- Use pattern parameter with regex for filtering console output
- **Never** trigger JavaScript alerts/confirms/prompts (they block the extension)
- Use `console.log` + `read_console_messages` instead of alerts for debugging
- Tools are deferred and must be loaded via `ToolSearch` before first use

### Fast Path

Chrome MCP is one of the "fast-path exits" in the bootstrap. When detected, the system prompt includes detailed browser automation guidelines (two copies exist -- lines 4303-4340 and 4348-4394), suggesting it is injected dynamically based on whether the Chrome MCP server is connected.

---

## 10. Voice / Audio Input

### Native Audio Module

Voice input is powered by a vendored native module (`audio-capture.node`) compiled for 6 platform targets:

```
vendor/audio-capture/
  arm64-darwin/audio-capture.node
  x64-darwin/audio-capture.node
  arm64-linux/audio-capture.node
  x64-linux/audio-capture.node
  arm64-win32/audio-capture.node
  x64-win32/audio-capture.node
```

### Availability Logic (from line 6890)

```
1. If running remotely: "To use voice mode, run Claude Code locally instead."
2. If isNativeAudioAvailable() -> available
3. If Windows: "Voice recording requires the native audio module"
4. If WSL: Special WSL-specific guidance
5. If Linux (fallback): "macOS: brew install sox"
   Prompts to install audio recording tools
```

### Voice Mode Features (from CHANGELOG)

- Hold-to-talk activation
- Push-to-talk keybindings (including modifier combos like ctrl+k)
- CJK IME compatibility for full-width space activation
- WebSocket-based audio streaming to server
- SoX detection on Termux/Android
- WSL2 with WSLg support (Windows 11); clear error for WSL1/Win10
- macOS native binary includes `audio-input` entitlement for microphone permission
- `voiceEnabled: true` setting for auto-activation on startup
- `/voice` slash command to toggle

### Voice Mode Architecture

```
+-------------------+    Audio Stream     +-------------------+
| Native Audio      | ------------------> | Anthropic         |
| Module            |    (WebSocket)      | Speech-to-Text    |
| (audio-capture    |                     | Server            |
|  .node)           |                     +-------------------+
+-------------------+                              |
        ^                                          v
        |                                 +-------------------+
  Microphone                              | Transcribed Text  |
  Input                                   | -> CLI Input      |
                                          +-------------------+
```

---

## 11. GitHub Integration (@claude)

### README Evidence

> "Use it in your terminal, IDE, or tag @claude on Github."

### In-CLI GitHub Capabilities

The CLI has extensive GitHub awareness through its tool set:
- Git operations (status, diff, log, commit, push, branch management)
- PR creation via `gh` CLI
- PR review workflows (the repo includes a `pr-review-toolkit` plugin)
- Issue triage (`.claude/commands/triage-issue.md` custom command)
- Commit-push-PR workflow (`.claude/commands/commit-push-pr.md`)

### Remote Trigger System

A `RemoteTrigger` tool exists for managing scheduled remote Claude Code agents:

> "Manage scheduled remote Claude Code agents (triggers) via the claude.ai CCR API. Auth is handled in-process -- the token never reaches the shell."

This enables automated workflows where Claude Code runs in response to GitHub events (PRs, issues, etc.), with the triggers managed via the CCR (Claude Code Relay) API.

### Agent Launch Capability

From line 3180:
```
Remote agent launched in CCR.
The agent is now running and will receive instructions via mailbox.
```

This indicates a server-side agent execution model where Claude Code instances can be launched remotely and receive instructions asynchronously.

---

## 12. Auto-Update Mechanism

### Update Flow

```
CLI startup
    |
    v
Version check against registry
    |
    v
"It looks like your version of Claude Code (VERSION) needs an update."
    |
    v
[Native installer] -> Auto-updater downloads & applies
[npm install]      -> Prompts user to run npm update
[Homebrew]         -> Prompts user to run brew upgrade
```

### Relevant Environment Variables

| Variable | Purpose |
|---|---|
| `DISABLE_AUTOUPDATER` | Disables package manager update notifications |
| `FORCE_AUTOUPDATE_PLUGINS` | Allows plugin auto-update even when main updater is disabled |
| `CLAUDE_CODE_AUTO_UPDATE` | Controls auto-update behavior |
| `CLAUDE_CODE_DISABLE_NONSTREAMING_FALLBACK` | Disables non-streaming fallback |

### Version Metadata

The CLI embeds build-time metadata:
```json
{
  "VERSION": "2.1.83",
  "BUILD_TIME": "2026-03-24T22:15:20Z",
  "PACKAGE_URL": "@anthropic-ai/claude-code",
  "README_URL": "https://code.claude.com/docs/en/overview",
  "ISSUES_EXPLAINER": "report the issue at https://github.com/anthropics/claude-code/issues",
  "FEEDBACK_CHANNEL": "https://github.com/anthropics/claude-code/issues"
}
```

### /doctor Update Diagnostics

The `/doctor` command includes an Updates section showing:
- Auto-update channel
- Available npm versions (stable/latest)
- Reason why auto-updater is disabled (if applicable)
- Whether the install is managed, native, or npm

---

## 13. Authentication & Provider Matrix

| Auth Method | Provider | Environment Variables |
|---|---|---|
| **claude.ai OAuth** | Anthropic (consumer/Pro/Team/Enterprise) | `CLAUDE_CODE_OAUTH_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN_FILE_DESCRIPTOR` |
| **API Key** | Anthropic Direct | `ANTHROPIC_API_KEY` |
| **AWS Bedrock** | Amazon | `CLAUDE_CODE_USE_BEDROCK` + AWS credentials |
| **Google Vertex AI** | Google Cloud | `CLAUDE_CODE_USE_VERTEX` + GCP credentials |
| **Custom endpoint** | Third-party / Gateway | `ANTHROPIC_BASE_URL` |

The auth method determines feature availability:
- **Remote Control**: Only available for claude.ai OAuth users
- **Voice mode**: Available on all providers (local-only feature)
- **Chrome MCP**: Available on all providers
- **Remote triggers**: Only via claude.ai CCR API

---

## 14. Integration Feature Comparison

| Feature | Terminal CLI | VS Code Extension | Web (claude.ai/code) | Mobile App |
|---|---|---|---|---|
| Code editing | Yes | Yes (enhanced) | Via Remote Control | Via Remote Control |
| File system access | Yes | Yes | Via Remote Control | Via Remote Control |
| Tool execution | Yes | Yes | Via Remote Control | Via Remote Control |
| Voice input | Yes | Yes | No | No |
| Session management | Yes | Enhanced UI | Session list | Session list |
| MCP servers | Yes | Native UI | Connectors (Slack, etc.) | Limited |
| Plan review | Yes | Markdown preview | Yes | Yes |
| Plugin management | Yes | Native UI | N/A | N/A |
| Rewind/Fork | Yes | Enhanced UI | Yes | Yes |
| Background agents | Yes | Yes | Yes | Yes |
| Image paste | Yes | Yes | Yes | Yes |
| Permission UI | Prompt-based | Clickable selector | Web UI | App UI |
| Auto-update | Native updater | VS Code updates | N/A | App store |
| Offline capable | Yes | Yes | No | No |

---

## 15. Environment Variables (IDE/Integration-Related)

| Variable | Purpose |
|---|---|
| `CLAUDE_CODE_OAUTH_TOKEN` | OAuth token for claude.ai authentication |
| `CLAUDE_CODE_OAUTH_TOKEN_FILE_DESCRIPTOR` | OAuth token via file descriptor |
| `CLAUDE_CODE_USE_BEDROCK` | Use AWS Bedrock as API provider |
| `CLAUDE_CODE_USE_VERTEX` | Use Google Vertex AI as API provider |
| `CLAUDE_CODE_USE_BRIDGE` | Enable bridge mode |
| `CLAUDE_CODE_SESSION` | Session identifier |
| `CLAUDE_CODE_DEBUG` | Enable debug output |
| `CLAUDE_CODE_SKIP_*` | Various skip flags |
| `CLAUDE_CODE_AUTO_UPDATE` | Auto-update control |
| `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` | Strip credentials from subprocess environments |
| `CLAUDE_CODE_DISABLE_NONSTREAMING_FALLBACK` | Disable non-streaming fallback |
| `DISABLE_AUTOUPDATER` | Disable auto-updater |
| `FORCE_AUTOUPDATE_PLUGINS` | Force plugin auto-update |
| `USER_TYPE` | User type flag (e.g., `ant` for internal users) |

---

## Source Files Referenced

- `/Users/jamesyong/Projects/project100/research/claude-code-study/npm-package/package/cli.js` -- Main CLI bundle (minified, ~16k lines)
- `/Users/jamesyong/Projects/project100/research/claude-code-study/npm-package/package/package.json` -- Package metadata
- `/Users/jamesyong/Projects/project100/research/claude-code-study/repo/.vscode/extensions.json` -- Recommended VS Code extensions
- `/Users/jamesyong/Projects/project100/research/claude-code-study/repo/README.md` -- Installation methods and overview
- `/Users/jamesyong/Projects/project100/research/claude-code-study/repo/CHANGELOG.md` -- Feature history and bug fixes
- `/Users/jamesyong/Projects/project100/research/claude-code-study/npm-package/package/vendor/` -- Vendored native binaries
