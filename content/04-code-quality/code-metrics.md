# Claude Code - Comprehensive Code Metrics

> Quantitative analysis of the Claude Code codebase: GitHub repository (open-source) and npm package (closed-source bundle). Version 2.1.83, analyzed 2026-03-25.

---

## 1. Executive Summary

| Metric | Value |
|--------|-------|
| **Total repo files** (excl. `.git`) | ~180 |
| **Total repo lines of code** | ~25,266 |
| **Bundle (cli.js) lines** | 16,369 |
| **Bundle (cli.js) size** | 11.9 MB |
| **Total npm package size** | ~57 MB |
| **Total vendor binaries** | 18 (3 tools x 6 platforms) |
| **Plugins** | 13 |
| **SDK tools** | 25 |
| **GitHub workflows** | 12 |
| **Open:closed source ratio** | 1.54:1 (lines) |

The open-source repository contains **no application source code** -- it is entirely configuration, documentation, plugins, scripts, and CI automation. The actual product is distributed as a single minified JavaScript bundle (`cli.js`) in the npm package.

---

## 2. GitHub Repository Metrics

### 2.1 Files by Type

| Extension | Count | Lines | % of Total Lines |
|-----------|------:|------:|-----------------:|
| `.md` | 96 | ~21,832 | 86.4% |
| `.sh` | 18 | 1,771 | 7.0% |
| `.py` | 12 | 877 | 3.5% |
| `.ts` | 5 | 748 | 3.0% |
| `.json` | 26 | 559 | 2.2% |
| `.yml` | 17 | 1,205 | 4.8% |
| `.ps1` | 1 | 151 | 0.6% |
| `Dockerfile` | 1 | 91 | 0.4% |
| Other (gitignore, gitattributes) | 3 | 33 | 0.1% |
| Binary (gif) | 1 | -- | -- |

**Key finding**: The repository is **86% Markdown** by lines. It is primarily a documentation and plugin ecosystem, not a traditional source code repository.

### 2.2 Directory Structure

```
repo/
  .claude/commands/           3 files (116 lines)
  .claude-plugin/             1 file (marketplace.json)
  .devcontainer/              3 files (285 lines)
  .github/
    ISSUE_TEMPLATE/           5 files (667 lines)
    workflows/                12 files (538 lines)
  .vscode/                    1 file
  examples/
    hooks/                    1 file (83 lines)
    settings/                 4 files (83 lines)
  plugins/                    13 plugins (~135 files, ~29,250 lines)
  scripts/                    8 files (1,031 lines)
  Script/                     1 file (151 lines)
  Root docs                   4 files (2,606 lines)
```

Maximum directory depth: **7 levels** (e.g., `plugins/plugin-dev/skills/command-development/references/`)

### 2.3 Plugin Metrics

Ranked by total lines of code:

| # | Plugin | Files | Lines | Agents | Commands | Skills | Hooks |
|---|--------|------:|------:|-------:|---------:|-------:|------:|
| 1 | **plugin-dev** | 56 | 21,959 | 3 | 1 | 7 | 0 |
| 2 | **hookify** | 24 | 2,529 | 1 | 4 | 1 | 4 |
| 3 | **pr-review-toolkit** | 9 | 1,020 | 6 | 1 | 0 | 0 |
| 4 | **ralph-wiggum** | 8 | 745 | 0 | 3 | 0 | 1 |
| 5 | **agent-sdk-dev** | 5 | 678 | 2 | 1 | 0 | 0 |
| 6 | **feature-dev** | 6 | 677 | 3 | 1 | 0 | 0 |
| 7 | **code-review** | 3 | 377 | 0 | 1 | 0 | 0 |
| 8 | **commit-commands** | 5 | 325 | 0 | 3 | 0 | 0 |
| 9 | **claude-opus-4-5-migration** | 5 | 311 | 0 | 0 | 1 | 0 |
| 10 | **security-guidance** | 3 | 305 | 0 | 0 | 0 | 1 |
| 11 | **learning-output-style** | 4 | 132 | 0 | 0 | 0 | 1 |
| 12 | **explanatory-output-style** | 4 | 111 | 0 | 0 | 0 | 1 |
| 13 | **frontend-design** | 3 | 81 | 0 | 0 | 1 | 0 |
| | **TOTAL** | **135** | **29,250** | **15** | **15** | **10** | **8** |

**Key findings**:
- `plugin-dev` is an order of magnitude larger than any other plugin (75% of all plugin code)
- It contains 7 skills -- the most comprehensive developer reference in the ecosystem
- `hookify` is the most feature-complete plugin with agents, commands, skills, AND hooks
- `pr-review-toolkit` has the most agents (6) -- a team of specialized code reviewers

### 2.4 Plugin Complexity Ranking

Composite score based on: component diversity (agents + commands + skills + hooks), total lines, and file count.

| Rank | Plugin | Component Types | Score |
|------|--------|:-:|---:|
| 1 | plugin-dev | 3 (agents, commands, skills) | Very High |
| 2 | hookify | 4 (agents, commands, skills, hooks) | High |
| 3 | pr-review-toolkit | 2 (agents, commands) | Medium-High |
| 4 | ralph-wiggum | 2 (commands, hooks) | Medium |
| 5 | feature-dev | 2 (agents, commands) | Medium |
| 6 | agent-sdk-dev | 2 (agents, commands) | Medium |
| 7 | commit-commands | 1 (commands) | Low-Medium |
| 8 | code-review | 1 (commands) | Low-Medium |
| 9 | claude-opus-4-5-migration | 1 (skills) | Low |
| 10 | security-guidance | 1 (hooks) | Low |
| 11-13 | learning-output-style, explanatory-output-style, frontend-design | 1 each | Minimal |

### 2.5 Hook Event Coverage

| Hook Event | Plugins Using It |
|------------|-----------------|
| `PreToolUse` | hookify, security-guidance |
| `PostToolUse` | hookify |
| `Stop` | hookify, ralph-wiggum |
| `UserPromptSubmit` | hookify |
| `SessionStart` | explanatory-output-style, learning-output-style |

- **5 distinct hook events** are used across the plugin ecosystem
- `hookify` is the only plugin that registers for 4 different hook events
- `PreToolUse` and `Stop` are the most popular events (2 plugins each)

### 2.6 Workflow Metrics

| Workflow | Lines | Triggers | Cron Schedule |
|----------|------:|----------|---------------|
| lock-closed-issues | 92 | schedule, workflow_dispatch | Daily at 14:00 UTC |
| claude-dedupe-issues | 83 | issues, workflow_dispatch | -- |
| non-write-users-check | 47 | pull_request | -- |
| backfill-duplicate-comments | 43 | workflow_dispatch | -- |
| remove-autoclose-label | 41 | issue_comment | -- |
| log-issue-events | 39 | issues | -- |
| claude-issue-triage | 38 | issues, issue_comment | -- |
| claude | 38 | issue_comment, pr_review_comment, issues, pr_review | -- |
| auto-close-duplicates | 31 | schedule, workflow_dispatch | Daily at 09:00 UTC |
| sweep | 31 | schedule, workflow_dispatch | Twice daily (10:00, 22:00 UTC) |
| issue-opened-dispatch | 28 | issues | -- |
| issue-lifecycle-comment | 27 | issues | -- |
| **TOTAL** | **538** | | **3 cron schedules** |

- All 12 workflows have exactly **1 job** each
- **3 scheduled workflows** run automatically on cron
- The `claude` workflow is the most trigger-rich with 4 event types
- Every workflow is focused on **issue management** -- zero CI/CD for code building

### 2.7 Script Metrics

| Script | Lines | Language |
|--------|------:|----------|
| auto-close-duplicates.ts | 277 | TypeScript |
| backfill-duplicate-comments.ts | 212 | TypeScript |
| sweep.ts | 168 | TypeScript |
| comment-on-duplicates.sh | 100 | Shell |
| gh.sh | 96 | Shell |
| edit-issue-labels.sh | 87 | Shell |
| lifecycle-comment.ts | 53 | TypeScript |
| issue-lifecycle.ts | 38 | TypeScript |
| **TOTAL** | **1,031** | 5 TS + 3 Shell |

All scripts are **issue management automation** -- none relate to building, testing, or deploying the product itself.

### 2.8 Top 20 Longest Markdown Documents

| File (relative to repo root) | Lines |
|-------------------------------|------:|
| CHANGELOG.md | 2,521 |
| plugins/plugin-dev/skills/command-development/references/interactive-commands.md | 920 |
| plugins/plugin-dev/skills/command-development/references/marketplace-considerations.md | 904 |
| plugins/plugin-dev/skills/command-development/SKILL.md | 834 |
| plugins/plugin-dev/skills/plugin-structure/examples/advanced-plugin.md | 765 |
| plugins/plugin-dev/skills/command-development/references/documentation-patterns.md | 739 |
| plugins/plugin-dev/skills/command-development/references/advanced-workflows.md | 722 |
| plugins/plugin-dev/skills/hook-development/SKILL.md | 712 |
| plugins/plugin-dev/skills/command-development/references/testing-strategies.md | 702 |
| plugins/plugin-dev/skills/skill-development/SKILL.md | 637 |
| plugins/plugin-dev/skills/command-development/references/plugin-features-reference.md | 609 |
| plugins/plugin-dev/skills/plugin-structure/examples/standard-plugin.md | 587 |
| plugins/plugin-dev/skills/plugin-structure/references/component-patterns.md | 567 |
| plugins/plugin-dev/skills/command-development/examples/plugin-commands.md | 557 |
| plugins/plugin-dev/skills/mcp-integration/SKILL.md | 554 |
| plugins/plugin-dev/skills/plugin-structure/references/manifest-reference.md | 552 |
| plugins/plugin-dev/skills/mcp-integration/references/authentication.md | 549 |
| plugins/plugin-dev/skills/plugin-settings/references/parsing-techniques.md | 549 |
| plugins/plugin-dev/skills/plugin-settings/SKILL.md | 544 |
| plugins/plugin-dev/skills/mcp-integration/references/server-types.md | 536 |

19 of the top 20 longest documents belong to `plugin-dev`. The plugin development documentation is the single largest artifact in the open-source repository.

---

## 3. npm Package Metrics

### 3.1 Package Size Breakdown

| Component | Size | % of Package |
|-----------|-----:|:------------:|
| **vendor/ripgrep** (6 binaries) | 30.0 MB | 51.8% |
| **cli.js** (main bundle) | 11.9 MB | 20.6% |
| **vendor/tree-sitter-bash** (6 binaries) | 10.2 MB | 17.6% |
| **vendor/audio-capture** (6 binaries) | 2.6 MB | 4.5% |
| **resvg.wasm** | 2.4 MB | 4.1% |
| **sdk-tools.d.ts** | 116 KB | 0.2% |
| Other (README, package.json, etc.) | ~4 KB | <0.1% |
| **TOTAL** | **~57 MB** | 100% |

**Key finding**: Native binaries and WASM account for **78%** of the package. The JavaScript bundle is only 21% of total size.

### 3.2 cli.js Bundle Analysis

| Metric | Count |
|--------|------:|
| **Total lines** | 16,369 |
| **Total size** | 12,522,312 bytes (11.9 MB) |
| **Function definitions** (`function name()`) | 943 |
| **Class definitions** (`class Name`) | 216 |
| **Arrow functions** (`=> {` or `=> expr`) | 1,113 |
| **Async functions** | 514 |
| **Await expressions** | 725 |
| **Try/catch blocks** | 517 |
| **Switch statements** | 309 |
| **Promise usages** (new, .all, .race, .resolve) | 320 |
| **Error handling** (Error(), throw, catch) | 624 |
| **Console statements** | 169 |
| **process.env references** | 224 |
| **Module import/export** | 266 |
| **Prototype access** | 100 |
| **Event patterns** (.on, .once, .emit) | 139 |
| **String literals (20+ chars)** | 1,993 |
| **Copyright/license notices** | 92 |
| **Spawn/exec/fork** | 442 |
| **WebSocket references** | 268 |
| **Node.js built-in imports** | 41 |

#### Bundle Composition Estimates

The minified bundle embeds many libraries. Detected signature frequencies:

| Library/Pattern | Reference Count | Role |
|-----------------|----------------:|------|
| **Zod** (schema validation) | 624 | Input validation |
| **Ink** (React terminal UI) | 385 | Terminal rendering |
| **Diff/patch/semver/glob** | 341 | File operations |
| **WebSocket** | 268 | MCP/streaming communication |
| **process.env** | 224 | Configuration |
| **Sharp/resvg/image** | 170 | Image processing |
| **React** | 115 | UI framework |
| **Markdown/remark** | 55 | Content rendering |
| **Anthropic SDK** | 28 | API communication |
| **Yoga** (layout engine) | 12 | Terminal layout |
| **Commander/yargs** | 9 | CLI argument parsing |
| **Tree-sitter** | 6 | Code parsing |
| **Sentry** | 3 | Error reporting |

**Estimated embedded libraries**: ~25-35 distinct packages bundled into cli.js, based on the 92 copyright/license notices found in the minified output.

### 3.3 sdk-tools.d.ts Analysis

| Metric | Count |
|--------|------:|
| **Total lines** | 2,819 |
| **Interfaces** | 45 |
| **Type aliases** | 6 |
| **Union type references** | 127 |
| **Input types** | 25 |
| **Output types** | 20 |
| **Tools with both Input & Output** | 20 |
| **Input-only tools** | 5 (FileRead, ListMcpResources, Mcp, TaskOutput, AskUserQuestion*) |

*AskUserQuestion has output but its output is defined inline in the union.

### 3.4 Tool Catalog (25 tools)

| Category | Tools | Count |
|----------|-------|------:|
| **Filesystem** | FileEdit, FileRead, FileWrite, Glob, Grep, NotebookEdit | 6 |
| **MCP** | ListMcpResources, Mcp, ReadMcpResource, SubscribeMcpResource, UnsubscribeMcpResource, SubscribePolling, UnsubscribePolling | 7 |
| **Orchestration** | Agent, TaskOutput, ExitPlanMode, TaskStop, TodoWrite | 5 |
| **Network** | WebFetch, WebSearch | 2 |
| **Execution** | Bash | 1 |
| **Interaction** | AskUserQuestion | 1 |
| **Configuration** | Config | 1 |
| **Git** | EnterWorktree, ExitWorktree | 2 |

### 3.5 Platform Coverage Matrix

All three vendor binaries support the same 6 platform combinations:

| | arm64-darwin | arm64-linux | arm64-win32 | x64-darwin | x64-linux | x64-win32 |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| **ripgrep** | 4.2 MB | 5.0 MB | 3.8 MB | 4.9 MB | 6.3 MB | 5.2 MB |
| **tree-sitter-bash** | 1.8 MB | 1.7 MB | 1.6 MB | 1.7 MB | 1.7 MB | 1.6 MB |
| **audio-capture** | 0.4 MB | 0.4 MB | 0.4 MB | 0.4 MB | 0.5 MB | 0.5 MB |
| **Per-platform total** | 6.4 MB | 7.1 MB | 5.8 MB | 7.0 MB | 8.5 MB | 7.3 MB |

- **x64-linux** is the largest platform at 8.5 MB of binaries
- **arm64-win32** is the smallest at 5.8 MB
- ripgrep accounts for ~65% of binary size on every platform

---

## 4. Derived Metrics

### 4.1 Open Source vs. Closed Source

| Dimension | Open Source (repo) | Closed Source (bundle) | Ratio |
|-----------|-------------------:|-----------------------:|------:|
| Lines of code | 25,266 | 16,369 | 1.54:1 |
| Files | ~180 | 1 (cli.js) | 180:1 |
| Languages | 7 (MD, TS, PY, SH, JSON, YML, PS1) | 1 (JS) | 7:1 |
| Executable code lines | ~3,396 (PY+TS+SH) | 16,369 | 0.21:1 |

When comparing only executable code, the closed-source bundle contains **4.8x more code** than the open-source portion.

### 4.2 Codebase Character

The repo is **not a traditional software project**. It contains:
- **Zero** build configuration (no tsconfig, no webpack/vite/esbuild config)
- **Zero** test files
- **Zero** CI/CD for build/deploy
- **Zero** application source code
- 86% Markdown documentation
- All TypeScript/shell scripts are for GitHub issue management only

The actual product is compiled elsewhere and distributed as a pre-built bundle.

### 4.3 Bundle Density

| Metric | Value |
|--------|------:|
| **Bytes per line** | 765 |
| **Functions per 1000 lines** | 57.6 |
| **Classes per 1000 lines** | 13.2 |
| **Async functions as % of all functions** | 54.5% |
| **Try/catch blocks per 1000 lines** | 31.6 |
| **Error handling per 1000 lines** | 38.1 |

The bundle is **heavily async** (54.5% of functions) and has **extensive error handling** (38 error-related patterns per 1000 lines), suggesting robust production-grade code.

### 4.4 Plugin Ecosystem Statistics

| Metric | Value |
|--------|------:|
| Total plugins | 13 |
| Plugins with agents | 5 |
| Plugins with commands | 8 |
| Plugins with skills | 5 |
| Plugins with hooks | 5 |
| Max component types per plugin | 4 (hookify) |
| Most agents in a plugin | 6 (pr-review-toolkit) |
| Most commands in a plugin | 4 (hookify) |
| Most skills in a plugin | 7 (plugin-dev) |
| Total agents across all plugins | 15 |
| Total commands across all plugins | 15 |
| Total skills across all plugins | 10 |
| Total hook registrations | 8 |
| Distinct hook events used | 5 |

### 4.5 Dependency Estimation

Based on 92 copyright/license notices embedded in cli.js, the bundle contains approximately **25-35 third-party libraries**. Major identified dependencies:

1. **@anthropic-ai/sdk** -- Anthropic API client
2. **React** -- UI framework
3. **Ink** -- React terminal renderer
4. **Yoga** -- Flexbox layout engine
5. **Zod** -- Schema validation
6. **tree-sitter** -- Code parsing
7. **sharp/resvg** -- Image processing
8. **marked/remark** -- Markdown rendering
9. **semver** -- Version comparison
10. **diff** -- Text diffing
11. **minimatch/glob** -- File pattern matching
12. **commander/yargs** -- CLI argument parsing
13. **ws** (WebSocket) -- MCP communication
14. **Sentry** -- Error monitoring
15. **AWS SDK** (partial) -- Bedrock support

---

## 5. Comparative Analysis

### 5.1 Package vs. Repo Size

```
Package: 57,972 KB
  [========================================] 100%
    Vendor binaries: 43,180 KB (74.5%)
    [==============================        ]
    cli.js: 12,230 KB (21.1%)
    [========                              ]
    resvg.wasm: 2,420 KB (4.2%)
    [==                                    ]
    Other: 122 KB (0.2%)
    [                                      ]

Repo: ~2,500 KB (text only, est.)
  [=                                       ] 4.3% of package
```

### 5.2 Lines by Purpose

```
Plugin documentation (plugin-dev)   21,959  ||||||||||||||||||||||||
Other plugin code                    7,291  ||||||||
cli.js bundle                       16,369  |||||||||||||||||
CHANGELOG.md                         2,521  |||
Workflows + issue templates          1,205  ||
Scripts                               1,031  ||
sdk-tools.d.ts                        2,819  |||
Root docs                               116  |
DevContainer / config                   597  |
```

### 5.3 Most Common Patterns in cli.js

The bundle's structure suggests a well-organized application with:
- **Heavy validation** (624 zod references, 517 try/catch blocks)
- **Concurrent operations** (514 async functions, 320 Promise usages)
- **Rich terminal UI** (385 ink references, 12 yoga references)
- **Extensive process management** (442 spawn/exec, 224 process.env)
- **Network-oriented** (268 WebSocket references, 28 Anthropic SDK calls)

---

## 6. Data Quality Notes

- Line counts for repo files are exact (via `wc -l`)
- Bundle analysis counts are regex-based estimates; minification may cause undercounting or overcounting
- Library reference counts include both actual usage and documentation strings embedded in the bundle
- Package size in KB is from `du -sk` (1024-byte blocks)
- The plugin-dev plugin has no `.claude-plugin/plugin.json` manifest, suggesting it may be documentation-only (not installable)
- Binary file sizes are exact from `ls -la`

---

*Generated from analysis of @anthropic-ai/claude-code v2.1.83 and the anthropics/claude-code GitHub repository.*
