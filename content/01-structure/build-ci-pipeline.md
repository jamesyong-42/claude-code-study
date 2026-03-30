# Claude Code: Build System & CI/CD Pipeline Analysis

## Table of Contents

1. [Executive Summary](#executive-summary)
2. [Repository Structure Overview](#repository-structure-overview)
3. [Build System](#build-system)
4. [GitHub Actions Workflows](#github-actions-workflows)
5. [Scripts Catalog](#scripts-catalog)
6. [Claude-Powered Automation Commands](#claude-powered-automation-commands)
7. [Issue Management Automation Pipeline](#issue-management-automation-pipeline)
8. [DevContainer Architecture](#devcontainer-architecture)
9. [Release Process](#release-process)
10. [CI/CD Flow Diagram](#cicd-flow-diagram)
11. [Git Configuration & Artifacts](#git-configuration--artifacts)

---

## Executive Summary

The Claude Code repository (github.com/anthropics/claude-code) is a **public-facing open-source repo** that does **not** contain the actual source code. The TypeScript source is built internally at Anthropic and published to npm as a single minified `cli.js` bundle (~12.5 MB, ~16,369 lines). The public repo serves three primary purposes:

1. **Issue tracking** -- community bug reports and feature requests
2. **Community content** -- plugins, examples, settings, documentation
3. **Automated issue management** -- a sophisticated Claude-powered triage and lifecycle pipeline

There are **no build/test/lint CI workflows** in the public repo because there is no buildable source code to compile. All 12 GitHub Actions workflows are dedicated to **issue management automation** and **security checks**.

---

## Repository Structure Overview

```
anthropics/claude-code/
├── .claude/
│   └── commands/              # Claude Code slash commands for CI automation
│       ├── commit-push-pr.md  # /commit-push-pr command
│       ├── dedupe.md          # /dedupe command (duplicate detection)
│       └── triage-issue.md    # /triage-issue command (issue labeling)
├── .claude-plugin/
│   └── marketplace.json       # Plugin marketplace manifest (13 plugins)
├── .devcontainer/
│   ├── devcontainer.json      # DevContainer configuration
│   ├── Dockerfile             # Node 20 + Claude Code sandbox image
│   └── init-firewall.sh       # iptables-based network allowlist
├── .github/
│   └── workflows/             # 12 GitHub Actions workflows (all issue mgmt)
├── .vscode/
│   └── extensions.json        # Recommended VS Code extensions
├── Script/
│   └── run_devcontainer_claude_code.ps1  # Windows DevContainer launcher
├── examples/
│   ├── hooks/                 # Hook examples
│   └── settings/              # Settings JSON examples
├── plugins/                   # 13 official Claude Code plugins
├── scripts/                   # TypeScript/shell automation scripts
├── CHANGELOG.md               # 2,521 lines, ~250 versions documented
├── README.md
├── LICENSE.md
└── SECURITY.md
```

---

## Build System

### Key Finding: Closed-Source Build Pipeline

The actual build happens **entirely within Anthropic's internal infrastructure**. The public repository contains zero build configuration files -- no `tsconfig.json`, no `esbuild.config.js`, no `webpack.config.js`, no `Makefile`.

### Evidence from the npm Package

The published npm package (`@anthropic-ai/claude-code@2.1.83`) contains:

| File | Size | Description |
|------|------|-------------|
| `cli.js` | 12.5 MB (16,369 lines) | Single bundled, minified entry point |
| `resvg.wasm` | 2.5 MB | SVG rendering (for OG image generation) |
| `sdk-tools.d.ts` | 119 KB | TypeScript type definitions for SDK tools |
| `package.json` | 1.2 KB | Package manifest |
| `bun.lock` | 596 B | Near-empty lockfile |
| `vendor/` | ~35 MB | Platform-specific native binaries |

### Build Tool Identification

Line 6 of `cli.js` contains the revealing comment:
```
// Want to see the unminified source? We're hiring!
```

The code is heavily minified with single-character variable names (e.g., `i6`, `k4`, `f9`, `E3`), consistent with esbuild or a similar high-performance JavaScript bundler. The output is a single-file ESM module (`"type": "module"` in package.json).

### Vendored Native Binaries

The `vendor/` directory ships pre-compiled platform-specific binaries for 6 platforms (arm64/x64 x darwin/linux/win32):

| Binary | Purpose | Platforms |
|--------|---------|-----------|
| `ripgrep/rg` | Fast file content search (Grep tool) | 6 platforms |
| `tree-sitter-bash/*.node` | Bash command parsing/analysis | 6 platforms |
| `audio-capture/*.node` | Voice mode audio capture | 6 platforms |

### Package Dependencies

The `package.json` declares zero runtime `dependencies`. All dependencies are bundled into `cli.js`. The only `optionalDependencies` are platform-specific `@img/sharp-*` packages for image processing (9 platform variants).

The `bun.lock` is essentially empty (no resolved packages), confirming that `bun install` at the npm package level is a no-op -- all code is pre-bundled.

### Anti-Publishing Guard

The `prepare` script in `package.json` blocks direct `npm publish`:
```json
"prepare": "node -e \"if (!process.env.AUTHORIZED) { console.error('ERROR: Direct publishing is not allowed.\\nPlease see the release workflow documentation to publish this package.'); process.exit(1); }\""
```

This means publishing requires setting `AUTHORIZED=1` in the environment, which would be done by an internal CI/CD release pipeline. The release workflow documentation referenced here is not public.

---

## GitHub Actions Workflows

All 12 workflows serve issue management automation. There are no build, test, or deployment workflows in the public repo.

### Workflow Summary Table

| Workflow | Trigger | Purpose | Runtime |
|----------|---------|---------|---------|
| `claude.yml` | `@claude` mentions in issues/PRs | General Claude Code assistant | claude-code-action (Sonnet 4.5) |
| `claude-issue-triage.yml` | Issue opened, comment created | Auto-label issues | claude-code-action (Opus 4.6) |
| `claude-dedupe-issues.yml` | Issue opened, manual dispatch | Detect duplicate issues | claude-code-action (Sonnet 4.5) |
| `issue-lifecycle-comment.yml` | Issue labeled | Post lifecycle nudge comments | Bun + TypeScript |
| `sweep.yml` | Cron (10:00, 22:00 UTC), manual | Mark stale + close expired issues | Bun + TypeScript |
| `auto-close-duplicates.yml` | Cron (09:00 UTC daily), manual | Auto-close confirmed duplicates | Bun + TypeScript |
| `lock-closed-issues.yml` | Cron (14:00 UTC daily), manual | Lock issues closed >7 days | github-script |
| `backfill-duplicate-comments.yml` | Manual dispatch only | Retroactive duplicate detection | Bun + TypeScript |
| `issue-opened-dispatch.yml` | Issue opened | Dispatch event to internal repo | gh CLI |
| `log-issue-events.yml` | Issue opened/closed | Log events to Statsig analytics | curl |
| `non-write-users-check.yml` | PR touching `.github/**` | Security review for permission changes | gh CLI |
| `remove-autoclose-label.yml` | Issue comment created | Remove autoclose on user activity | github-script |

### Detailed Workflow Analysis

#### 1. `claude.yml` -- General Claude Code Assistant

- **Trigger**: `@claude` mentions in issue comments, PR review comments, PR reviews, or new issues
- **Model**: Claude Sonnet 4.5 (`claude-sonnet-4-5-20250929`)
- **Permissions**: Read-only (contents, pull-requests, issues) + `id-token: write`
- **Action**: Uses `anthropics/claude-code-action@v1` to respond to mentions
- **Security**: Checkout pinned to specific commit hash (`@11bd71901bbe5b1630ceea73d27597364c9af683`)

#### 2. `claude-issue-triage.yml` -- AI-Powered Issue Triage

- **Trigger**: Issue opened OR non-bot comment on a non-PR issue
- **Model**: Claude Opus 4.6 (the most capable model, used for nuanced triage decisions)
- **Concurrency**: Groups by issue number, cancels in-progress runs (so re-triage on new comments)
- **Timeout**: 5 minutes per Claude invocation
- **Slash Command**: `/triage-issue` -- applies category labels (bug, enhancement, etc.) and lifecycle labels (needs-repro, needs-info)
- **Key behavior**: On new issues, applies full category + lifecycle labels. On comments, only evaluates lifecycle labels (removes stale/autoclose on activity, removes needs-repro/needs-info when info provided)

#### 3. `claude-dedupe-issues.yml` -- Duplicate Detection

- **Trigger**: Issue opened OR manual dispatch with issue number
- **Model**: Claude Sonnet 4.5
- **Slash Command**: `/dedupe` -- searches for up to 3 potential duplicate issues
- **Analytics**: Logs events to Statsig on every run (success or failure)
- **Process**: Uses 5 parallel search agents with diverse keywords, then filters false positives

#### 4. `issue-lifecycle-comment.yml` -- Lifecycle Label Notifications

- **Trigger**: Issue labeled (any label)
- **Runtime**: Bun (latest) + TypeScript
- **Script**: `scripts/lifecycle-comment.ts`
- **Behavior**: When a lifecycle label is applied, posts a comment explaining why and the auto-close timeline. Only acts on labels defined in `issue-lifecycle.ts`.

#### 5. `sweep.yml` -- Stale Issue Cleanup

- **Trigger**: Twice-daily cron (10:00 UTC, 22:00 UTC) + manual dispatch
- **Runtime**: Bun + TypeScript
- **Script**: `scripts/sweep.ts`
- **Concurrency**: Single instance (`daily-issue-sweep` group)
- **Two-phase operation**:
  1. **Mark stale**: Issues inactive for 14 days get the `stale` label (skips assigned, locked, or upvoted issues with >=10 thumbs-up)
  2. **Close expired**: Issues with lifecycle labels past their timeout are closed (respects human activity after labeling as a safety net)

#### 6. `auto-close-duplicates.yml` -- Duplicate Auto-Closure

- **Trigger**: Daily cron (09:00 UTC) + manual dispatch
- **Runtime**: Bun + TypeScript
- **Script**: `scripts/auto-close-duplicates.ts`
- **Logic**: Scans all open issues for bot duplicate-detection comments older than 3 days. If no human activity after the comment and the issue author hasn't thumbs-downed the duplicate suggestion, closes the issue as a duplicate.
- **Analytics**: Uses Statsig API key for tracking

#### 7. `lock-closed-issues.yml` -- Issue Locking

- **Trigger**: Daily cron (14:00 UTC / 8am Pacific) + manual dispatch
- **Runtime**: Inline JavaScript via `actions/github-script`
- **Concurrency**: `lock-threads` group
- **Behavior**: Finds all closed issues inactive for >7 days, posts an explanation comment, then locks with `resolved` reason. Paginated through all closed issues.

#### 8. `backfill-duplicate-comments.yml` -- Retroactive Deduplication

- **Trigger**: Manual dispatch only
- **Inputs**: `days_back` (default: 90), `dry_run` (default: true)
- **Runtime**: Bun + TypeScript
- **Script**: `scripts/backfill-duplicate-comments.ts`
- **Purpose**: One-time/periodic catch-up job to trigger deduplication for old issues that predate the automated dedupe workflow. Dispatches the `claude-dedupe-issues.yml` workflow for each issue missing a duplicate detection comment.

#### 9. `issue-opened-dispatch.yml` -- Internal Event Forwarding

- **Trigger**: Issue opened
- **Timeout**: 1 minute
- **Behavior**: Sends a `repository_dispatch` event to an internal Anthropic repository (target repo stored in `ISSUE_OPENED_DISPATCH_TARGET_REPO` secret). This likely triggers internal tracking or notification workflows.
- **Failure handling**: Silently swallows errors (`exit 0` on failure)

#### 10. `log-issue-events.yml` -- Statsig Analytics

- **Trigger**: Issue opened OR closed
- **Behavior**: POSTs a `github_issue_created` event to Statsig's event logging API with issue metadata (number, title, author, timestamp)
- **Security**: Uses environment variables to prevent injection attacks in shell templating

#### 11. `non-write-users-check.yml` -- Security Guard

- **Trigger**: PR touching any file in `.github/`
- **Behavior**: Scans the PR diff for additions of `allowed_non_write_users` in workflow files. If found, posts a one-time security warning comment about the risk of allowing non-write users to trigger Claude Code Action workflows. References AppSec team for review.
- **Purpose**: Prevents accidental privilege escalation in CI workflows

#### 12. `remove-autoclose-label.yml` -- Activity Detection

- **Trigger**: New comment on an issue
- **Condition**: Issue is open, has `autoclose` label, commenter is not the bot
- **Behavior**: Removes the `autoclose` label when a real user comments, preventing auto-closure of issues with active discussion

---

## Scripts Catalog

All scripts live in the `scripts/` directory and are executed by GitHub Actions workflows using Bun.

### TypeScript Scripts

| Script | Executed By | Purpose |
|--------|-------------|---------|
| `auto-close-duplicates.ts` | `auto-close-duplicates.yml` | Closes issues confirmed as duplicates after 3-day grace period |
| `backfill-duplicate-comments.ts` | `backfill-duplicate-comments.yml` | Triggers dedupe workflow for issues missing duplicate analysis |
| `issue-lifecycle.ts` | Imported by other scripts | **Shared config module** defining lifecycle labels, timeouts, and messages |
| `lifecycle-comment.ts` | `issue-lifecycle-comment.yml` | Posts explanatory comment when lifecycle labels are applied |
| `sweep.ts` | `sweep.yml` | Two-phase stale marking + expired issue closure |

### Shell Scripts

| Script | Executed By | Purpose |
|--------|-------------|---------|
| `comment-on-duplicates.sh` | `/dedupe` Claude command | Posts formatted duplicate list comment on an issue |
| `edit-issue-labels.sh` | `/triage-issue` Claude command | Validates and applies/removes labels on an issue |
| `gh.sh` | `/dedupe` and `/triage-issue` commands | **Sandboxed `gh` CLI wrapper** -- restricts to read-only operations |

### Shared Configuration: `issue-lifecycle.ts`

This is the single source of truth for the entire lifecycle system:

| Label | Timeout (days) | Reason | Nudge Message |
|-------|---------------|--------|---------------|
| `invalid` | 3 | Not about Claude Code | Links to support.anthropic.com |
| `needs-repro` | 7 | Needs reproduction steps | Asks for steps, what happened, what was expected |
| `needs-info` | 7 | Needs more information | Asks for version, OS, error messages |
| `stale` | 14 | Inactive too long | Generic inactivity notice |
| `autoclose` | 14 | Inactive too long | Marked for automatic closure |

**STALE_UPVOTE_THRESHOLD**: 10 (issues with >=10 thumbs-up are immune from stale marking)

### Security: The `gh.sh` Sandbox

The `gh.sh` script is a critical security boundary. It wraps the `gh` CLI to:

1. **Restrict commands**: Only allows `issue view`, `issue list`, `search issues`, `label list`
2. **Restrict flags**: Only `--comments`, `--state`, `--limit`, `--label`
3. **Scope to repo**: Forces all commands to operate on `GH_REPO` (set from environment)
4. **Block injection**: Prevents `repo:`, `org:`, `user:` qualifiers in search queries
5. **Validate inputs**: Ensures issue numbers are numeric, no extra positional arguments

This prevents Claude from performing write operations or accessing other repositories when running in the `/dedupe` and `/triage-issue` commands.

---

## Claude-Powered Automation Commands

The `.claude/commands/` directory contains three slash commands that serve as AI-powered automation tools, invoked by GitHub Actions workflows via `claude-code-action`.

### `/triage-issue`

- **Invoked by**: `claude-issue-triage.yml`
- **Model**: Opus 4.6
- **Tools allowed**: `gh.sh` (read-only), `edit-issue-labels.sh`
- **Behavior**:
  - On new issues: Full triage -- validates it's about Claude Code, applies category labels (bug/enhancement/question), applies lifecycle labels (needs-repro/needs-info), checks for duplicates
  - On comments: Only evaluates lifecycle labels -- removes stale/autoclose on activity, removes needs-repro/needs-info when info provided
- **Design constraints**: "DO NOT post any comments" -- the triage bot is label-only, never speaks
- **Conservative stance**: "When in doubt, don't apply a lifecycle label -- false positives are worse than missing labels"

### `/dedupe`

- **Invoked by**: `claude-dedupe-issues.yml`
- **Model**: Sonnet 4.5
- **Tools allowed**: `gh.sh` (read-only), `comment-on-duplicates.sh`
- **Multi-agent workflow**:
  1. Agent 1: Check if issue should be skipped (closed, already has dedupe comment, too broad)
  2. Agent 2: Summarize the issue
  3. Agents 3-7: 5 parallel search agents with diverse keywords
  4. Agent 8: Filter false positives from search results
  5. Final: Post comment via `comment-on-duplicates.sh` (max 3 duplicates)

### `/commit-push-pr`

- **Not used by any workflow** -- utility command for manual use
- **Tools allowed**: Git operations (checkout, add, status, push, commit) + `gh pr create`
- **Single-turn**: "You MUST do all of the above in a single message"

---

## Issue Management Automation Pipeline

The following diagram shows the complete lifecycle of a GitHub issue from creation to closure.

```
┌─────────────────────────────────────────────────────────────────────┐
│                      ISSUE OPENED                                    │
│                                                                      │
│  Triggers 4 parallel workflows:                                      │
│                                                                      │
│  1. claude-issue-triage.yml ──► /triage-issue (Opus 4.6)            │
│     └─ Applies labels: bug, enhancement, needs-repro, invalid, etc.  │
│                                                                      │
│  2. claude-dedupe-issues.yml ──► /dedupe (Sonnet 4.5)               │
│     └─ Posts "Found N possible duplicate issues" comment              │
│                                                                      │
│  3. issue-opened-dispatch.yml ──► Internal repo dispatch             │
│     └─ Notifies Anthropic's internal systems                         │
│                                                                      │
│  4. log-issue-events.yml ──► Statsig analytics                       │
│     └─ Logs github_issue_created event                               │
└──────────────────────────────┬──────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────────┐
│                    ISSUE LABELED                                     │
│                                                                      │
│  issue-lifecycle-comment.yml                                         │
│  └─ If label is lifecycle (invalid/needs-repro/needs-info/stale/    │
│     autoclose), posts nudge comment with timeout warning             │
└──────────────────────────────┬──────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────────┐
│                  USER COMMENTS ON ISSUE                               │
│                                                                      │
│  Triggers 2 workflows:                                               │
│                                                                      │
│  1. claude-issue-triage.yml ──► /triage-issue (comment mode)         │
│     └─ Removes lifecycle labels if info provided                     │
│     └─ Removes stale/autoclose on any human activity                 │
│                                                                      │
│  2. remove-autoclose-label.yml                                       │
│     └─ Removes 'autoclose' label if present (fast path)              │
└──────────────────────────────┬──────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────────┐
│               SCHEDULED SWEEPS (Twice Daily)                         │
│                                                                      │
│  sweep.yml (10:00 UTC, 22:00 UTC)                                   │
│  ├─ Phase 1: Mark stale                                              │
│  │  └─ Issues inactive 14+ days → add 'stale' label                 │
│  │  └─ Skip: assigned, locked, >=10 thumbs-up                       │
│  │                                                                   │
│  └─ Phase 2: Close expired                                           │
│     └─ Issues with lifecycle labels past timeout → close             │
│     └─ Safety: skip if human commented after label applied           │
│                                                                      │
│  auto-close-duplicates.yml (09:00 UTC daily)                         │
│  └─ Issues with bot duplicate comment >3 days old                    │
│  └─ No human activity after comment                                  │
│  └─ Author didn't thumbs-down → close as duplicate                   │
│                                                                      │
│  lock-closed-issues.yml (14:00 UTC daily)                            │
│  └─ Closed issues inactive >7 days → lock with comment               │
└─────────────────────────────────────────────────────────────────────┘
```

### Lifecycle State Machine

```
                    ┌──────────┐
         opened ──► │  OPEN    │ ◄── user comments (removes lifecycle labels)
                    └────┬─────┘
                         │
              ┌──────────┼──────────┐
              ▼          ▼          ▼
         ┌─────────┐ ┌────────┐ ┌────────┐
         │ invalid │ │needs-  │ │needs-  │
         │ (3 day) │ │repro   │ │info    │
         └────┬────┘ │(7 day) │ │(7 day) │
              │      └───┬────┘ └───┬────┘
              │          │          │
              ▼          ▼          ▼
         ┌────────────────────────────┐
         │         CLOSED             │ ◄── sweep.ts closes after timeout
         └─────────────┬──────────────┘
                       │ 7 days
                       ▼
         ┌─────────────────────────────┐
         │         LOCKED              │ ◄── lock-closed-issues.yml
         └─────────────────────────────┘

  Parallel path for all open issues:

         ┌──────────┐   14 days    ┌────────┐   14 days    ┌────────┐
         │  OPEN    │ ──────────►  │ stale  │ ──────────►  │ CLOSED │
         └──────────┘              └────────┘              └────────┘
                                       │
                                  user comments
                                       │
                                       ▼
                                  label removed
                                  (back to OPEN)

  Parallel path for duplicates:

         ┌──────────┐  bot comment  ┌──────────────┐  3 days  ┌────────┐
         │  OPEN    │ ──────────►   │ has duplicate │ ──────►  │ CLOSED │
         └──────────┘               │ comment       │          │(as dup)│
                                    └──────────────┘          └────────┘
                                         │
                                    user comments or
                                    author thumbs-down
                                         │
                                         ▼
                                    NOT auto-closed
```

---

## DevContainer Architecture

The DevContainer provides a sandboxed development environment for running Claude Code safely.

### Container Image (`Dockerfile`)

- **Base**: `node:20`
- **Shell**: Zsh with Powerlevel10k theme (via `zsh-in-docker`)
- **Tools installed**: git, gh (GitHub CLI), fzf, jq, nano, vim, iptables, ipset, iproute2, dnsutils, git-delta
- **Claude Code**: Installed globally via `npm install -g @anthropic-ai/claude-code@${CLAUDE_CODE_VERSION}`
- **User**: Runs as `node` (non-root), with sudo access only for the firewall script

### Network Firewall (`init-firewall.sh`)

The firewall is the most significant security feature. It implements a **strict allowlist** that blocks all outbound traffic except to specific services:

| Allowed Domain | Purpose |
|---------------|---------|
| GitHub IPs (API, web, git) | Repository access |
| `registry.npmjs.org` | npm package installation |
| `api.anthropic.com` | Claude API access |
| `sentry.io` | Error reporting |
| `statsig.anthropic.com` / `statsig.com` | Feature flags and analytics |
| VS Code marketplace + blob storage | Extension installation |
| Docker DNS (127.0.0.11) | Container internal DNS |
| Host network (auto-detected) | Container-host communication |

**Security properties**:
- Default policy: DROP all input/forward/output
- Uses `ipset` with `hash:net` for efficient CIDR matching
- Fetches GitHub IP ranges dynamically from `api.github.com/meta`
- Resolves other domains via DNS at setup time
- Verification: Confirms `example.com` is blocked AND `api.github.com` is reachable
- Requires `NET_ADMIN` and `NET_RAW` capabilities (`--cap-add` in `devcontainer.json`)

### DevContainer Configuration (`devcontainer.json`)

- **VS Code Extensions**: Claude Code extension, ESLint, Prettier, GitLens
- **Environment Variables**:
  - `NODE_OPTIONS=--max-old-space-size=4096` (4GB heap limit)
  - `CLAUDE_CONFIG_DIR=/home/node/.claude`
  - `POWERLEVEL9K_DISABLE_GITSTATUS=true` (performance optimization)
- **Persistent Volumes**: Bash history and Claude config survive container rebuilds
- **Workspace**: Bind-mounted with `delegated` consistency for performance
- **Post-start**: Firewall initialization runs automatically and must complete before the container is ready (`waitFor: postStartCommand`)

### Windows Helper Script (`Script/run_devcontainer_claude_code.ps1`)

PowerShell script for Windows users to:
1. Initialize Docker or Podman backend
2. Build and start the DevContainer
3. Find the container ID
4. Execute `claude` inside the container with an interactive zsh shell

---

## Release Process

### What We Can Infer

The release process is entirely internal to Anthropic. Based on evidence:

1. **Build**: TypeScript source is compiled and bundled (likely esbuild) into a single `cli.js` file internally. The bundler minifies and tree-shakes all dependencies into the output.

2. **Native binaries**: Platform-specific binaries for ripgrep, tree-sitter-bash, and audio-capture are compiled separately and placed in `vendor/`.

3. **Publishing gate**: The `prepare` script requires `AUTHORIZED=1` environment variable, indicating a CI system sets this. The comment "Please see the release workflow documentation" suggests internal documentation exists.

4. **Package registry**: Published to npm as `@anthropic-ai/claude-code`.

5. **Additional distribution channels** (from README):
   - Direct install scripts: `curl -fsSL https://claude.ai/install.sh | bash`
   - Homebrew cask: `brew install --cask claude-code`
   - Windows: `irm https://claude.ai/install.ps1 | iex`
   - WinGet: `winget install Anthropic.ClaudeCode`

### Release Cadence Analysis

Based on the CHANGELOG.md (2,521 lines, ~250 version entries):

| Version Range | Approximate Period | Versions | Notes |
|--------------|-------------------|----------|-------|
| 0.2.x | Early development | ~30 versions | Initial public release era |
| 1.0.x | Stable v1 | ~50 versions | First stable major |
| 2.0.x | Major v2 | ~40 versions | Significant rewrite |
| 2.1.x | Current | ~83 versions | Rapid iteration |

The current cadence appears to be **2-5 releases per week** based on the density of 2.1.x versions. Version numbers are not always sequential (e.g., 2.1.82 is skipped), suggesting some versions may be internal-only or reverted.

Recent releases (2.1.70+) contain increasingly large changelogs with 20-80 bullet points each, indicating growing feature velocity. The latest version (2.1.83) has 68 changelog items.

### CHANGELOG Format

- Manually written (not auto-generated from commits)
- Bullet-point format with clear categorization (Added, Fixed, Improved, Changed)
- References specific features, tools, and configuration names
- Includes platform-specific notes (macOS, Linux, Windows, WSL, VS Code)

---

## CI/CD Flow Diagram

```mermaid
graph TB
    subgraph "Issue Opened"
        A[New Issue Created] --> B[claude-issue-triage.yml]
        A --> C[claude-dedupe-issues.yml]
        A --> D[issue-opened-dispatch.yml]
        A --> E[log-issue-events.yml]
    end

    subgraph "AI-Powered Triage"
        B --> F["/triage-issue command<br/>(Opus 4.6)"]
        F --> G["gh.sh (read issue)"]
        F --> H["edit-issue-labels.sh<br/>(apply labels)"]
        C --> I["/dedupe command<br/>(Sonnet 4.5)"]
        I --> J["5 parallel search agents"]
        I --> K["comment-on-duplicates.sh"]
    end

    subgraph "Label Applied"
        H --> L[issue-lifecycle-comment.yml]
        L --> M["lifecycle-comment.ts<br/>(post timeout warning)"]
    end

    subgraph "User Activity"
        N[User Comments] --> O[claude-issue-triage.yml<br/>comment mode]
        N --> P[remove-autoclose-label.yml]
        O --> Q["Remove lifecycle labels<br/>if info provided"]
    end

    subgraph "Scheduled Jobs"
        R["sweep.yml<br/>(2x daily)"] --> S["sweep.ts<br/>Mark stale + close expired"]
        T["auto-close-duplicates.yml<br/>(daily)"] --> U["auto-close-duplicates.ts<br/>Close confirmed dupes"]
        V["lock-closed-issues.yml<br/>(daily)"] --> W["Lock issues closed >7d"]
    end

    subgraph "Security & Analytics"
        X[PR touches .github/] --> Y[non-write-users-check.yml]
        E --> Z[Statsig Analytics]
        C --> Z
    end

    subgraph "Internal"
        D --> AA[Anthropic Internal Repo<br/>repository_dispatch]
    end

    subgraph "Manual Operations"
        BB[Manual Dispatch] --> CC[backfill-duplicate-comments.yml]
        CC --> C
    end
```

---

## Git Configuration & Artifacts

### `.gitattributes`

```
* text=auto eol=lf
*.sh text eol=lf
```

Forces LF line endings across all text files, with explicit LF enforcement for shell scripts. This ensures consistent behavior across platforms (especially important given Windows DevContainer support).

### `.gitignore`

Minimal -- only ignores `.DS_Store`. This makes sense because the repo contains no build artifacts, node_modules, or generated files. All buildable source is in the private internal repository.

### Secrets Used Across Workflows

| Secret | Used By | Purpose |
|--------|---------|---------|
| `GITHUB_TOKEN` | Most workflows | GitHub API access (auto-provided) |
| `ANTHROPIC_API_KEY` | claude.yml, triage, dedupe | Claude API for AI-powered automation |
| `STATSIG_API_KEY` | dedupe, auto-close, log-events | Analytics event logging |
| `ISSUE_OPENED_DISPATCH_TARGET_REPO` | issue-opened-dispatch | Internal repo target |
| `ISSUE_OPENED_DISPATCH_TOKEN` | issue-opened-dispatch | Cross-repo dispatch auth |

### External Services

| Service | Purpose | Integration Point |
|---------|---------|-------------------|
| Statsig | Feature flags & event analytics | API calls from workflows |
| Anthropic API | AI-powered triage and deduplication | claude-code-action |
| GitHub API | Issue management, search, labeling | gh CLI + direct API calls |

---

## Key Architectural Observations

1. **Separation of concerns**: The public repo is purely a community interface. All engineering work (source code, builds, tests) happens internally. This is unusual for an open-source project -- it's more of an "open community, closed source" model.

2. **AI-first issue management**: The issue pipeline is remarkably sophisticated, using Claude (via `claude-code-action`) at two tiers:
   - Opus 4.6 for nuanced triage decisions (labeling)
   - Sonnet 4.5 for high-volume deduplication and general responses

3. **Defense in depth for automation**: Multiple safety mechanisms prevent false closures:
   - 3-day grace period for duplicates
   - Author thumbs-down veto on duplicate detection
   - Human activity detection before auto-closure
   - 10-upvote immunity from stale marking
   - Separate lifecycle label removal on any human comment

4. **Sandboxed tool access**: The `gh.sh` wrapper prevents Claude from performing write operations beyond its allowed scope, even though it runs with repository access. This is a deliberate security boundary within the AI automation system.

5. **Single-file distribution**: The 12.5 MB `cli.js` bundles everything (TypeScript compiled, all npm dependencies, WASM modules referenced) into one file, with only platform-specific native binaries kept separate in `vendor/`. This eliminates install-time dependency resolution issues.
