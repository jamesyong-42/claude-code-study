# Claude Code -- Tech Stack Analysis

> Analysis of `@anthropic-ai/claude-code` v2.1.83
> Source: npm package + GitHub repo (github.com/anthropics/claude-code)

---

## 1. Language Breakdown

| Language     | Role / Context                                                                                      |
| ------------ | --------------------------------------------------------------------------------------------------- |
| **TypeScript** | Primary application language. The entire CLI is written in TypeScript, compiled and bundled into a single `cli.js`. GitHub Actions automation scripts (`scripts/*.ts`) also use TypeScript with Bun shebangs (`#!/usr/bin/env bun`). |
| **JavaScript** | Output artifact only. The shipped `cli.js` (12 MB, 16,369 lines of minified ESM) is the sole JS file. |
| **Shell (Bash)** | DevContainer firewall setup (`init-firewall.sh`), GitHub Actions helper scripts (`comment-on-duplicates.sh`, `edit-issue-labels.sh`, `gh.sh`), plugin hook handlers (`hooks-handlers/session-start.sh`). |
| **PowerShell** | Windows DevContainer launcher (`Script/run_devcontainer_claude_code.ps1`) supporting Docker and Podman backends. |
| **Python**   | Example hook scripts (`examples/hooks/bash_command_validator_example.py`). Not part of the core product. |
| **Rust**     | Vendored native binaries -- ripgrep (`rg`) and tree-sitter-bash are Rust-compiled. Not built from source in this repo. |
| **C/C++**    | Audio capture native addon (`.node` files), likely compiled with Node-API / napi-rs. |
| **WebAssembly** | `resvg.wasm` (2.4 MB) for SVG rendering/rasterization. |
| **Markdown** | Extensive use for plugin definitions, agent definitions, skill descriptions, and slash commands. These are structured `.md` files that serve as configuration/prompts. |

## 2. Runtime Requirements

| Requirement    | Detail                                                                 |
| -------------- | ---------------------------------------------------------------------- |
| **Node.js**    | `>=18.0.0` (from `engines` in package.json)                           |
| **Module system** | ESM (`"type": "module"` in package.json)                            |
| **Bun**        | Used for development/CI scripts only (shebangs: `#!/usr/bin/env bun`). Not required at runtime. `bun.lock` present but nearly empty (only optional deps). |
| **OS support** | macOS (darwin), Linux, Windows (win32) -- arm64 and x64 architectures |
| **Docker**     | DevContainer uses `node:20` base image                                |
| **NODE_OPTIONS** | DevContainer sets `--max-old-space-size=4096`                       |

### Platform-specific sandboxing

The CLI implements OS-specific sandbox strategies:
- **macOS**: Uses `sandbox-exec` (Apple's Seatbelt sandbox) for command isolation
- **Linux**: Uses `bubblewrap` (bwrap) + `seccomp` BPF filters + `socat` for network bridging. Requires `NET_ADMIN` and `NET_RAW` capabilities in containers.
- **Windows**: Limited sandboxing (relies on process-level isolation)

## 3. Dependency Strategy: Zero Runtime Dependencies

The `dependencies` field in `package.json` is **empty** (`{}`). This is achieved through:

1. **Aggressive bundling**: All dependencies are compiled and tree-shaken into a single `cli.js` file (12 MB, ~16,369 lines minified). The bundler inlines every npm dependency.

2. **Native addons as vendored binaries**: Platform-specific native code is pre-compiled and shipped in `vendor/` directories for all supported platform/arch combinations, loaded at runtime via `createRequire(import.meta.url)`.

3. **Optional dependencies for Sharp**: The only declared dependencies are `optionalDependencies` for platform-specific Sharp native image processing binaries:

```json
"optionalDependencies": {
    "@img/sharp-darwin-arm64": "^0.34.2",
    "@img/sharp-darwin-x64": "^0.34.2",
    "@img/sharp-linux-arm": "^0.34.2",
    "@img/sharp-linux-arm64": "^0.34.2",
    "@img/sharp-linux-x64": "^0.34.2",
    "@img/sharp-linuxmusl-arm64": "^0.34.2",
    "@img/sharp-linuxmusl-x64": "^0.34.2",
    "@img/sharp-win32-arm64": "^0.34.2",
    "@img/sharp-win32-x64": "^0.34.2"
}
```

This approach means `npm install @anthropic-ai/claude-code` installs nothing beyond the package itself and optional native sharp binaries. There is no `node_modules` tree to resolve at runtime.

## 4. Build Toolchain Analysis

### Bundler: esbuild (strong evidence)

The bundle exhibits classic **esbuild** characteristics:

| Evidence | Detail |
| -------- | ------ |
| **ESM output with `createRequire`** | Line 1: `import{createRequire as Sn4}from"node:module"` -- esbuild's pattern for CJS interop in ESM bundles |
| **Helper functions** | `__esModule`, `__toESM`, `__toCommonJS`, `__commonJS`, `__defProp`, `__export`, `__copyProps`, `__reExport` -- all standard esbuild bundle helpers |
| **Variable mangling** | Short identifiers like `Sn4`, `Nn4`, `Vn4`, `dL6`, `hqA` -- esbuild's minification style |
| **Lazy initialization pattern** | `var y = (A, q) => () => (A && (q = A(A = 0)), q)` -- esbuild's lazy module pattern |
| **CommonJS wrapper** | `var u = (A, q) => () => (q || A((q = {exports: {}}).exports, q), q.exports)` -- esbuild's CJS module wrapper |
| **`Symbol.dispose` polyfill** | Inline polyfills for TC39 Explicit Resource Management (`Symbol.dispose`, `Symbol.asyncDispose`) |
| **No webpack/rollup markers** | No `__webpack_require__`, no Rollup module boundary comments, no Vite markers |

### TypeScript patterns

- **Zod** for schema validation: Variable `R` is used extensively (`R.object()`, `R.string()`, etc.) -- ~76 occurrences of `R.object` pattern, plus `z.object` pattern (~14 occurrences). Zod schemas are lazily initialized via `p6()` wrappers.
- **json-schema-to-typescript**: The `sdk-tools.d.ts` file is auto-generated from JSON Schema definitions.
- **Strict TypeScript**: Uses modern TS features including `Symbol.dispose`/`Symbol.asyncDispose` (TC39 Explicit Resource Management).

### Bun in development

- CI/automation scripts use `#!/usr/bin/env bun` shebangs
- `bun.lock` present (lockfile version 1) but only tracks optional dependencies
- Bun is likely used for running TypeScript scripts directly (no compile step needed)

## 5. Detected Libraries (from bundle analysis)

### UI Framework

| Library | Evidence | Purpose |
| ------- | -------- | ------- |
| **React** | `createElement`, `useState`, `useEffect`, `useRef`, `useCallback`, `useMemo`, `useReducer`, `forwardRef`, `memo`, `Fragment`, `Suspense`, `StrictMode` (~279 React-related pattern matches) | Core UI rendering engine |
| **Ink** (by Vadim Demedes) | Direct reference to `github.com/vadimdemedes/ink`, `useInput`, `useApp`, `useStdin`, `useStdout`, `useFocus`, `yogaNode` references | Terminal UI framework -- renders React components to terminal output |
| **Yoga Layout** | `yogaNode`, layout computation references | Flexbox layout engine used by Ink for terminal UI positioning |
| **react-reconciler** | `createReconciler` reference | Custom React renderer (Ink uses this to target the terminal) |

### CLI Framework

| Library | Evidence | Purpose |
| ------- | -------- | ------- |
| **Commander.js** | `new $R4().configureHelp().enablePositionalOptions()`, `.command()`, `.option()`, `.parse()`, `new i4()` (Option class), `wR4` (InvalidArgumentError) (~128 pattern matches) | CLI argument parsing, subcommand routing, help generation |

### API & Networking

| Library | Evidence | Purpose |
| ------- | -------- | ------- |
| **@anthropic-ai/sdk** | `new Anthropic({ apiKey, dangerouslyAllowBrowser: true })`, messages API references | Official Anthropic API client |
| **google-auth-library** | `GoogleAuth`, `ExternalAccountClient`, `getApplicationDefault`, GCP credential handling code | Google Cloud / Vertex AI authentication |
| **AWS SDK (Bedrock)** | `BedrockRuntimeClient`, `AssumeRole`, STS references, AWS credential chain | AWS Bedrock API access |
| **WebSocket (ws)** | ~374 WebSocket-related pattern matches | Real-time communication (MCP server connections, streaming) |
| **node-fetch / undici** | HTTP client references | HTTP requests (may also use native `fetch`) |

### Code Processing

| Library | Evidence | Purpose |
| ------- | -------- | ------- |
| **tree-sitter** | `treeSitter`, `TreeSitter` references + vendored native binaries | Code parsing (specifically bash syntax for the Bash tool) |
| **highlight.js** | `hljs.highlight`, `registerLanguage`, `useBR`, highlighter code | Syntax highlighting for code display in terminal |
| **diff/patch** | ~244 diff-related pattern matches | File diffing for the Edit tool |

### HTML / Content Processing

| Library | Evidence | Purpose |
| ------- | -------- | ------- |
| **htmlparser2** | `parseDocument`, `DomHandler`, `domutils` | HTML parsing (for web fetch content processing) |
| **cheerio** | References in HTML processing context | jQuery-like HTML manipulation |
| **xss / cssfilter** | CSS whitelist sanitizer, XSS filtering (~20 matches) | HTML/CSS sanitization for safe rendering |
| **turndown** | References in content processing | HTML-to-Markdown conversion (for WebFetch tool) |

### Image Processing

| Library | Evidence | Purpose |
| ------- | -------- | ------- |
| **Sharp** | `@img/sharp-*` optional deps, Copyright notices "Lovell Fuller" | Image resizing, format conversion (screenshots, image reading) |
| **@resvg/resvg-wasm** | `resvg.wasm` file, `initWasm`, `renderAsync` | SVG to PNG rasterization (for rendering SVG content) |

### Observability / Analytics

| Library | Evidence | Purpose |
| ------- | -------- | ------- |
| **Sentry** | `@sentry` references, DSN configuration | Error tracking and crash reporting |
| **Statsig** | `statsig.anthropic.com`, `statsig.com` in firewall allowlist | Feature flagging and A/B testing |

### Terminal Utilities

| Library | Evidence | Purpose |
| ------- | -------- | ------- |
| **debug** | `process.env.DEBUG`, debug formatting utilities (~149 matches) | Debug logging with category filtering |
| **semver** | Version comparison utilities | Node.js and package version checks |
| **shell-quote** | `Yz6.default.quote()` for shell escaping | Safe shell command construction for sandbox |
| **clipboard utilities** | `pbcopy`, `xclip`, `xsel` references | Cross-platform clipboard access |

### Security / Auth

| Library | Evidence | Purpose |
| ------- | -------- | ------- |
| **OAuth2/PKCE** | Token management, authorization_code flow, refresh_token | Authentication flows (Anthropic Console OAuth) |
| **macOS Keychain** | `security find-generic-password`, plist references | Secure credential storage on macOS |

### LSP Integration

| Library | Evidence | Purpose |
| ------- | -------- | ------- |
| **vscode-jsonrpc** | JSON-RPC message types | LSP client communication protocol |
| **vscode-languageserver-protocol** | `RequestType`, `NotificationType`, `MessageConnection` | Language Server Protocol types for IDE integration |

## 6. Vendored Binary Catalog

### ripgrep (`vendor/ripgrep/`)

| Detail | Value |
| ------ | ----- |
| **Purpose** | Fast file content search (powers the Grep tool and sandbox file scanning) |
| **Language** | Rust |
| **License** | Dual: Unlicense / MIT |
| **Platforms** | 6 binaries across all supported platform/arch combos |

| Platform | Binary | Size |
| -------- | ------ | ---- |
| macOS arm64 | `rg` | 4.2 MB |
| macOS x64 | `rg` | 4.9 MB |
| Linux arm64 | `rg` | 5.0 MB |
| Linux x64 | `rg` | 6.3 MB |
| Windows arm64 | `rg.exe` | 3.8 MB |
| Windows x64 | `rg.exe` | 5.2 MB |

### tree-sitter-bash (`vendor/tree-sitter-bash/`)

| Detail | Value |
| ------ | ----- |
| **Purpose** | Bash syntax parsing -- used to analyze shell commands for safety validation and sandbox enforcement |
| **Format** | Node.js native addon (`.node` files) |
| **Platforms** | 6 binaries |

| Platform | Size |
| -------- | ---- |
| macOS arm64 | 1.8 MB |
| macOS x64 | 1.7 MB |
| Linux arm64 | 1.7 MB |
| Linux x64 | 1.7 MB |
| Windows arm64 | 1.6 MB |
| Windows x64 | 1.6 MB |

### audio-capture (`vendor/audio-capture/`)

| Detail | Value |
| ------ | ----- |
| **Purpose** | Native audio input capture -- enables voice input / microphone access for the CLI |
| **Format** | Node.js native addon (`.node` files) |
| **Platforms** | 6 binaries |

| Platform | Size |
| -------- | ---- |
| macOS arm64 | 429 KB |
| macOS x64 | 421 KB |
| Linux arm64 | 448 KB |
| Linux x64 | 483 KB |
| Windows arm64 | 437 KB |
| Windows x64 | 481 KB |

### resvg.wasm (root level)

| Detail | Value |
| ------ | ----- |
| **Purpose** | SVG rendering -- rasterizes SVG images to PNG for display or processing |
| **Format** | WebAssembly module |
| **Size** | 2.4 MB |
| **Platform** | Universal (WASM runs on all platforms) |

### Size Summary

| Component | Size |
| --------- | ---- |
| Total package | **57 MB** |
| `vendor/` directory | **42 MB** |
| `cli.js` (bundled application) | **12 MB** |
| `resvg.wasm` | **2.4 MB** |
| `sdk-tools.d.ts` | **116 KB** |

## 7. Node.js Built-in Module Usage

The bundle makes extensive use of Node.js built-in modules (all imported via `node:` protocol):

| Module | Purpose |
| ------ | ------- |
| `node:module` | `createRequire` for CJS interop in ESM bundle |
| `node:fs`, `node:fs/promises` | File system operations (read, write, watch) |
| `node:path` | Path manipulation |
| `node:os` | Platform detection, home directory, temp directory |
| `node:child_process` | Process spawning (`spawn`, `execSync`) for tool execution |
| `node:crypto` | Random bytes, hashing (for session IDs, sandbox tokens) |
| `node:stream` | Stream processing |
| `node:util` | Utility functions, inspect |
| `node:net` | TCP networking |
| `node:http` | HTTP server (for OAuth callback, proxy bridges) |
| `node:url` | URL parsing, `fileURLToPath` |

## 8. DevContainer & Docker Configuration

The `.devcontainer/` setup provides a sandboxed development environment:

- **Base image**: `node:20` (Debian-based)
- **Shell**: zsh with Powerlevel10k theme
- **Editor tools**: nano, vim
- **Dev tools**: git, gh (GitHub CLI), fzf, jq, delta (git diff viewer)
- **Network security**: iptables + ipset firewall restricting outbound traffic to:
  - GitHub (API, web, git)
  - `registry.npmjs.org`
  - `api.anthropic.com`
  - `sentry.io`
  - `statsig.anthropic.com` / `statsig.com`
  - VS Code marketplace and update servers
- **Capabilities**: `NET_ADMIN`, `NET_RAW` (for firewall configuration)
- **VS Code extensions**: Claude Code, ESLint, Prettier, GitLens

## 9. TypeScript Type System (sdk-tools.d.ts)

The `sdk-tools.d.ts` file (116 KB) defines the complete tool interface for the Claude Code SDK. Key patterns:

- **Generated from JSON Schema** via `json-schema-to-typescript`
- **Discriminated unions** for tool inputs and outputs (`ToolInputSchemas`, `ToolOutputSchemas`)
- **22 tool types** defined with full input/output schemas:
  - `Agent`, `Bash`, `FileEdit`, `FileRead`, `FileWrite`, `Glob`, `Grep`
  - `TodoWrite`, `WebFetch`, `WebSearch`, `NotebookEdit`
  - `McpInput`, `ReadMcpResource`, `ListMcpResources`, `SubscribeMcpResource`
  - `SubscribePolling`, `UnsubscribePolling`
  - `Config`, `EnterWorktree`, `ExitWorktree`
  - `AskUserQuestion`, `TaskStop`, `TaskOutput`, `ExitPlanMode`
- **Rich output types**: `FileReadOutput` is a 4-way discriminated union (text, image, notebook, PDF)
- **MCP integration**: Extensive MCP tool/resource schemas for third-party tool integration

## 10. GitHub Repo Structure

The public repo contains no application source code (it is closed-source). The repo includes:

| Directory/File | Purpose |
| -------------- | ------- |
| `.devcontainer/` | Docker-based sandbox environment for running Claude Code |
| `.github/workflows/` | 12 GitHub Actions workflows for issue triage, dedup, auto-close |
| `.claude/commands/` | Slash command definitions (commit-push-pr, dedupe, triage-issue) |
| `.claude-plugin/` | Plugin marketplace metadata |
| `plugins/` | 14 official plugins (code-review, commit-commands, feature-dev, etc.) |
| `examples/` | Hook examples (Python) and settings examples (JSON) |
| `scripts/` | TypeScript (Bun) and Bash scripts for issue management automation |
| `Script/` | PowerShell DevContainer launcher for Windows |

### Script Languages in Repo

| File | Language | Runner |
| ---- | -------- | ------ |
| `scripts/auto-close-duplicates.ts` | TypeScript | `#!/usr/bin/env bun` |
| `scripts/backfill-duplicate-comments.ts` | TypeScript | `#!/usr/bin/env bun` |
| `scripts/issue-lifecycle.ts` | TypeScript | `#!/usr/bin/env bun` |
| `scripts/lifecycle-comment.ts` | TypeScript | `#!/usr/bin/env bun` |
| `scripts/sweep.ts` | TypeScript | `#!/usr/bin/env bun` |
| `scripts/comment-on-duplicates.sh` | Bash | sh |
| `scripts/edit-issue-labels.sh` | Bash | sh |
| `scripts/gh.sh` | Bash | sh |
| `Script/run_devcontainer_claude_code.ps1` | PowerShell | pwsh |

## 11. Key Architectural Observations

### Single-file distribution
The entire application ships as one `cli.js` file with a `#!/usr/bin/env node` shebang. All JavaScript/TypeScript dependencies are bundled in. Native code is vendored as pre-compiled binaries selected at runtime by `process.platform` and `process.arch`.

### ESM-first with CJS compatibility
The package uses `"type": "module"` and the bundle is ESM, but uses `createRequire(import.meta.url)` to load CJS modules and native addons within the ESM context.

### React for terminal UI
The use of React + Ink for terminal rendering is a distinctive choice. The full React runtime (including reconciler, hooks, Suspense, and memo) is bundled to drive the interactive terminal UI. Yoga handles flexbox-style layout calculations for terminal output.

### Multi-provider API support
The codebase bundles authentication and client code for three cloud providers:
- **Anthropic API** (direct, via `@anthropic-ai/sdk`)
- **AWS Bedrock** (via `@aws-sdk/client-bedrock-runtime`)
- **Google Cloud Vertex AI** (via `google-auth-library`)

### Defense-in-depth sandboxing
The sandbox architecture is sophisticated, using platform-native mechanisms:
- macOS: `sandbox-exec` profiles
- Linux: `bubblewrap` containers + `seccomp` BPF filters + `socat` network bridges
- Network proxy interception for controlling outbound access
- `@anthropic-ai/sandbox-runtime` as an optional global package for enhanced Linux sandboxing

### MCP (Model Context Protocol) as first-class
Extensive MCP client infrastructure is bundled, including resource subscription/polling, tool discovery, and multi-server management. The tool type system in `sdk-tools.d.ts` includes 6 MCP-related tool types. The bundle contains massive lookup tables mapping hundreds of known MCP tool names to categories (search vs. read).
