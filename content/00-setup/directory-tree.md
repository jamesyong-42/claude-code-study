# Claude Code Directory Tree

## GitHub Repository Structure

```
claude-code/
├── .claude/                              # Claude Code self-configuration
│   └── commands/                         # Slash commands for repo maintenance
│       ├── commit-push-pr.md             # /commit-push-pr — git workflow automation
│       ├── dedupe.md                     # /dedupe — find duplicate GitHub issues
│       └── triage-issue.md               # /triage — issue labeling and triage
│
├── .claude-plugin/
│   └── marketplace.json                  # Plugin marketplace manifest (13 plugins)
│
├── .devcontainer/                        # Dev container configuration
│   ├── devcontainer.json                 # Container settings
│   ├── Dockerfile                        # Container image definition
│   └── init-firewall.sh                  # Network firewall initialization
│
├── .github/
│   ├── ISSUE_TEMPLATE/                   # Issue templates
│   │   ├── bug_report.yml                # Bug report template
│   │   ├── config.yml                    # Template chooser config
│   │   ├── documentation.yml             # Documentation issue template
│   │   ├── feature_request.yml           # Feature request template
│   │   └── model_behavior.yml            # Model behavior issue template
│   │
│   └── workflows/                        # GitHub Actions workflows (12)
│       ├── auto-close-duplicates.yml     # Auto-close duplicate issues
│       ├── backfill-duplicate-comments.yml
│       ├── claude-dedupe-issues.yml      # Claude-powered dedup
│       ├── claude-issue-triage.yml       # Claude-powered triage
│       ├── claude.yml                    # Claude Code as CI agent
│       ├── issue-lifecycle-comment.yml
│       ├── issue-opened-dispatch.yml
│       ├── lock-closed-issues.yml
│       ├── log-issue-events.yml
│       ├── non-write-users-check.yml
│       ├── remove-autoclose-label.yml
│       └── sweep.yml
│
├── .vscode/
│   └── extensions.json                   # Recommended VS Code extensions
│
├── examples/
│   ├── hooks/
│   │   └── bash_command_validator_example.py  # Example hook: bash command validation
│   └── settings/
│       ├── README.md
│       ├── settings-bash-sandbox.json    # Sandboxed bash settings
│       ├── settings-lax.json             # Permissive settings
│       └── settings-strict.json          # Restrictive settings
│
├── plugins/                              # 13 official plugins
│   ├── agent-sdk-dev/                    # Agent SDK development tools
│   ├── claude-opus-4-5-migration/        # Model migration helper
│   ├── code-review/                      # PR code review
│   ├── commit-commands/                  # Git commit workflows
│   ├── explanatory-output-style/         # Educational output mode
│   ├── feature-dev/                      # Feature development workflow
│   ├── frontend-design/                  # Frontend design generation
│   ├── hookify/                          # Custom hook creation (Python)
│   ├── learning-output-style/            # Interactive learning mode
│   ├── plugin-dev/                       # Plugin development toolkit
│   ├── pr-review-toolkit/                # PR review agents
│   ├── ralph-wiggum/                     # Iterative development loops
│   ├── security-guidance/                # Security reminder hooks
│   └── README.md                         # Plugin directory overview
│
├── scripts/                              # Repository management scripts
│   ├── auto-close-duplicates.ts          # Close duplicate issues
│   ├── backfill-duplicate-comments.ts    # Backfill dup comments
│   ├── comment-on-duplicates.sh          # Post duplicate notice
│   ├── edit-issue-labels.sh              # Manage issue labels
│   ├── gh.sh                             # GitHub CLI wrapper
│   ├── issue-lifecycle.ts                # Issue lifecycle management
│   ├── lifecycle-comment.ts              # Lifecycle comment posting
│   └── sweep.ts                          # Issue sweep/cleanup
│
├── Script/
│   └── run_devcontainer_claude_code.ps1  # Windows devcontainer launcher
│
├── CHANGELOG.md                          # Release changelog (174K — very extensive)
├── demo.gif                              # Demo animation (11 MB)
├── LICENSE.md                            # License file
├── README.md                             # Project README
└── SECURITY.md                           # Security policy
```

## npm Package Structure

```
@anthropic-ai/claude-code@2.1.83/
├── cli.js                    # The entire CLI runtime (12.5 MB, bundled)
├── sdk-tools.d.ts            # TypeScript type definitions for all tool I/O
├── resvg.wasm                # SVG rendering engine (2.5 MB)
├── package.json              # Package manifest (zero deps)
├── bun.lock                  # Bun lockfile
├── LICENSE.md
├── README.md
└── vendor/                   # Native binaries (41 MB)
    ├── audio-capture/        # Audio capture native module
    │   ├── arm64-darwin/
    │   ├── arm64-linux/
    │   ├── arm64-win32/
    │   ├── x64-darwin/
    │   ├── x64-linux/
    │   └── x64-win32/
    ├── ripgrep/              # rg binary for file search
    │   ├── arm64-darwin/
    │   ├── arm64-linux/
    │   ├── arm64-win32/
    │   ├── x64-darwin/
    │   ├── x64-linux/
    │   ├── x64-win32/
    │   └── COPYING
    └── tree-sitter-bash/     # Tree-sitter grammar for bash parsing
        ├── arm64-darwin/
        ├── arm64-linux/
        ├── arm64-win32/
        ├── x64-darwin/
        ├── x64-linux/
        └── x64-win32/
```
