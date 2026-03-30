# GitHub Actions, CI/CD, and External Orchestration

## Table of Contents

1. [Executive Summary](#executive-summary)
2. [claude-code-action@v1 -- The Core Action](#claude-code-actionv1----the-core-action)
3. [Trigger Patterns](#trigger-patterns)
4. [Authentication Options](#authentication-options)
5. [claude_args Passthrough](#claude_args-passthrough)
6. [GitHub Code Review (Managed Service)](#github-code-review-managed-service)
7. [GitLab CI/CD Integration](#gitlab-cicd-integration)
8. [Slack Integration](#slack-integration)
9. [Scheduled Tasks](#scheduled-tasks)
10. [Remote Control](#remote-control)
11. [Agent Teams](#agent-teams)
12. [Web Sessions and /teleport](#web-sessions-and-teleport)
13. [The Self-Referential Pattern](#the-self-referential-pattern)
14. [External Orchestration Comparison Matrix](#external-orchestration-comparison-matrix)
15. [Cost Considerations and Optimization](#cost-considerations-and-optimization)

---

## Executive Summary

Claude Code extends well beyond the terminal. Anthropic provides a comprehensive ecosystem for running Claude Code in external environments -- CI/CD pipelines, chat platforms, scheduled infrastructure, and multi-device sessions. These integrations turn Claude Code from a local development tool into a programmable automation platform that can respond to events, run on schedules, coordinate across devices, and orchestrate parallel work.

The orchestration surface consists of:

| Layer | Components | Where It Runs |
|-------|-----------|---------------|
| **CI/CD Actions** | `claude-code-action@v1`, GitLab CI job | GitHub/GitLab runners |
| **Managed Review** | Code Review (multi-agent) | Anthropic cloud |
| **Chat Platform** | Slack `@Claude` routing | Anthropic cloud (web sessions) |
| **Scheduled Tasks** | Cloud tasks, Desktop tasks, `/loop` | Cloud, local machine, or in-session |
| **Remote Access** | Remote Control, `/teleport` | Local machine (proxied via Anthropic API) |
| **Multi-Agent** | Agent Teams | Local machine (multiple processes) |

The self-referential pattern is notable: the Claude Code repository (`anthropics/claude-code`) uses `claude-code-action@v1` to manage its own GitHub issues -- making the tool a consumer of its own CI/CD integration.

---

## claude-code-action@v1 -- The Core Action

### Overview

`anthropics/claude-code-action@v1` is a GitHub Action that runs Claude Code inside GitHub Actions workflows. It is built on the [Claude Agent SDK](https://platform.claude.com/docs/en/agent-sdk/overview) and serves as the foundational building block for all GitHub-based Claude Code automation.

Repository: [github.com/anthropics/claude-code-action](https://github.com/anthropics/claude-code-action)

### Quick Setup

The fastest path is the CLI installer:

```bash
claude
# Then inside the session:
/install-github-app
```

This command guides you through GitHub App installation and secret configuration. For manual setup:

1. Install the Claude GitHub App: [github.com/apps/claude](https://github.com/apps/claude)
2. Add `ANTHROPIC_API_KEY` to repository secrets
3. Copy the workflow file into `.github/workflows/`

### Action Parameters

| Parameter | Description | Required |
|-----------|-------------|----------|
| `prompt` | Instructions for Claude (plain text or a skill name) | No* |
| `claude_args` | CLI arguments passed through to Claude Code | No |
| `anthropic_api_key` | Claude API key | Yes** |
| `github_token` | GitHub token for API access | No |
| `trigger_phrase` | Custom trigger phrase (default: `@claude`) | No |
| `use_bedrock` | Use AWS Bedrock instead of direct API | No |
| `use_vertex` | Use Google Vertex AI instead of direct API | No |
| `allowed_non_write_users` | Users without write access who can trigger the action | No |
| `settings` | JSON-format configuration (replaces old `claude_env`) | No |

\* When `prompt` is omitted for issue/PR comments, Claude responds to the trigger phrase.
\** Required for direct Claude API; not needed for Bedrock/Vertex.

### Auto-Detection of Execution Mode

A key v1 improvement: the action automatically detects how to run based on context. No `mode` parameter is needed.

```
Webhook Event Analysis
        |
        v
  +------------------+
  | issue_comment?   |--yes--> Does body contain @claude? --yes--> Interactive Mode
  | pr_review?       |--yes--> Does body contain @claude? --yes--> Interactive Mode
  | issues opened?   |--yes--> Does body/title contain @claude? --yes--> Interactive Mode
  +------------------+
        |
        | Has `prompt` parameter?
        |--yes--> Automation Mode (runs immediately)
        |
        | PR event + no prompt?
        |--yes--> Review Mode
```

**Interactive Mode**: Responds to `@claude` mentions in comments. Claude analyzes context and responds conversationally.

**Automation Mode**: When `prompt` is provided, Claude executes the instructions immediately without waiting for mentions. Used for scheduled tasks, custom workflows, and slash command invocations.

**Review Mode**: Triggered on PR events, Claude analyzes the diff and posts review comments.

### Minimal Workflow Example

```yaml
name: Claude Code
on:
  issue_comment:
    types: [created]
  pull_request_review_comment:
    types: [created]
jobs:
  claude:
    runs-on: ubuntu-latest
    steps:
      - uses: anthropics/claude-code-action@v1
        with:
          anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}
          # Responds to @claude mentions automatically
```

### Beta to GA Migration

v1.0 introduced breaking changes from the beta:

| Old Beta Input | New v1.0 Input |
|----------------|----------------|
| `mode` | *(Removed -- auto-detected)* |
| `direct_prompt` | `prompt` |
| `override_prompt` | `prompt` with GitHub variables |
| `custom_instructions` | `claude_args: --append-system-prompt` |
| `max_turns` | `claude_args: --max-turns` |
| `model` | `claude_args: --model` |
| `allowed_tools` | `claude_args: --allowedTools` |
| `disallowed_tools` | `claude_args: --disallowedTools` |
| `claude_env` | `settings` JSON format |

---

## Trigger Patterns

### @claude Mentions

The most common trigger. Users mention `@claude` in issue comments, PR review comments, or PR reviews to invoke Claude.

```yaml
on:
  issue_comment:
    types: [created]
  pull_request_review_comment:
    types: [created]
  pull_request_review:
    types: [submitted]
  issues:
    types: [opened, assigned]

jobs:
  claude:
    if: |
      (github.event_name == 'issue_comment' && contains(github.event.comment.body, '@claude')) ||
      (github.event_name == 'pull_request_review_comment' && contains(github.event.comment.body, '@claude')) ||
      (github.event_name == 'pull_request_review' && contains(github.event.review.body, '@claude')) ||
      (github.event_name == 'issues' && (contains(github.event.issue.body, '@claude') || contains(github.event.issue.title, '@claude')))
```

Common usage patterns:

```text
@claude implement this feature based on the issue description
@claude how should I implement user authentication for this endpoint?
@claude fix the TypeError in the user dashboard component
```

### PR Events (Automatic Review)

Trigger on PR open/synchronize for automatic code review:

```yaml
on:
  pull_request:
    types: [opened, synchronize]

jobs:
  review:
    runs-on: ubuntu-latest
    steps:
      - uses: anthropics/claude-code-action@v1
        with:
          anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}
          prompt: "Review this pull request for code quality, correctness, and security."
          claude_args: "--max-turns 5"
```

### Issue Events (Triage, Deduplication)

Trigger on issue creation for automated triage:

```yaml
on:
  issues:
    types: [opened]

jobs:
  triage:
    runs-on: ubuntu-latest
    steps:
      - uses: anthropics/claude-code-action@v1
        with:
          anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}
          prompt: "/triage-issue REPO: ${{ github.repository }} ISSUE_NUMBER: ${{ github.event.issue.number }}"
          allowed_non_write_users: "*"
          claude_args: "--model claude-opus-4-6"
```

### Scheduled Triggers

Run Claude on a cron schedule for reports, maintenance, or monitoring:

```yaml
on:
  schedule:
    - cron: "0 9 * * *"  # Daily at 9am UTC

jobs:
  report:
    runs-on: ubuntu-latest
    steps:
      - uses: anthropics/claude-code-action@v1
        with:
          anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}
          prompt: "Generate a summary of yesterday's commits and open issues"
          claude_args: "--model opus"
```

### Manual Dispatch

Allow manual triggering with custom inputs:

```yaml
on:
  workflow_dispatch:
    inputs:
      issue_number:
        description: 'Issue number to process'
        required: true
        type: string

jobs:
  process:
    runs-on: ubuntu-latest
    steps:
      - uses: anthropics/claude-code-action@v1
        with:
          anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}
          prompt: "/dedupe ${{ github.repository }}/issues/${{ inputs.issue_number }}"
```

### Assignment Trigger

Claude can be triggered when assigned to issues or PRs:

```yaml
on:
  issues:
    types: [assigned]
  pull_request:
    types: [assigned]
```

### Trigger Pattern Summary

| Trigger | Event Type | Condition | Use Case |
|---------|-----------|-----------|----------|
| `@claude` mention | `issue_comment`, `pull_request_review_comment` | `contains(body, '@claude')` | Interactive assistance |
| PR opened | `pull_request: [opened, synchronize]` | None (or path filter) | Automatic review |
| Issue opened | `issues: [opened]` | None | Triage, deduplication |
| Assignment | `issues: [assigned]` | Specific assignee | Delegated implementation |
| Schedule | `schedule: cron` | None | Reports, maintenance |
| Manual | `workflow_dispatch` | User-provided inputs | Ad-hoc operations |
| Cross-repo | `repository_dispatch` | Custom event type | Internal event forwarding |

---

## Authentication Options

### Option 1: Direct Anthropic API Key

The simplest approach. Store `ANTHROPIC_API_KEY` in repository secrets.

```yaml
steps:
  - uses: anthropics/claude-code-action@v1
    with:
      anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}
```

**Pros**: Simple setup, no cloud provider needed.
**Cons**: Direct API billing, no data residency controls.

### Option 2: AWS Bedrock with OIDC

For enterprise environments requiring AWS infrastructure. Uses GitHub OIDC to assume an IAM role -- no static credentials stored.

```
GitHub Actions Runner
        |
        | (1) Request OIDC token from GitHub
        v
GitHub OIDC Provider (token.actions.githubusercontent.com)
        |
        | (2) Exchange for temporary AWS credentials
        v
AWS STS (sts.amazonaws.com)
        |
        | (3) Assume IAM Role with Bedrock permissions
        v
Amazon Bedrock (Claude models)
```

```yaml
jobs:
  claude-pr:
    runs-on: ubuntu-latest
    permissions:
      contents: write
      pull-requests: write
      issues: write
      id-token: write  # Required for OIDC
    steps:
      - uses: actions/checkout@v4

      - name: Generate GitHub App token
        id: app-token
        uses: actions/create-github-app-token@v2
        with:
          app-id: ${{ secrets.APP_ID }}
          private-key: ${{ secrets.APP_PRIVATE_KEY }}

      - name: Configure AWS Credentials (OIDC)
        uses: aws-actions/configure-aws-credentials@v4
        with:
          role-to-assume: ${{ secrets.AWS_ROLE_TO_ASSUME }}
          aws-region: us-west-2

      - uses: anthropics/claude-code-action@v1
        with:
          github_token: ${{ steps.app-token.outputs.token }}
          use_bedrock: "true"
          claude_args: '--model us.anthropic.claude-sonnet-4-6 --max-turns 10'
```

**Setup Requirements**:
1. Enable Amazon Bedrock with Claude model access
2. Configure GitHub as OIDC Identity Provider in AWS IAM
3. Create IAM Role with Bedrock permissions and GitHub trust policy
4. Store `AWS_ROLE_TO_ASSUME` in repository secrets

**Note**: Bedrock model IDs include a region prefix (e.g., `us.anthropic.claude-sonnet-4-6`).

### Option 3: Google Vertex AI with Workload Identity Federation

For GCP-native environments. Uses Workload Identity Federation -- no downloaded service account keys.

```
GitHub Actions Runner
        |
        | (1) Request OIDC token from GitHub
        v
Google STS (sts.googleapis.com)
        |
        | (2) Exchange for GCP access token via WIF
        v
IAM Credentials API
        |
        | (3) Impersonate service account
        v
Vertex AI (Claude models)
```

```yaml
jobs:
  claude-pr:
    runs-on: ubuntu-latest
    permissions:
      contents: write
      pull-requests: write
      issues: write
      id-token: write  # Required for WIF
    steps:
      - uses: actions/checkout@v4

      - name: Generate GitHub App token
        id: app-token
        uses: actions/create-github-app-token@v2
        with:
          app-id: ${{ secrets.APP_ID }}
          private-key: ${{ secrets.APP_PRIVATE_KEY }}

      - name: Authenticate to Google Cloud
        id: auth
        uses: google-github-actions/auth@v2
        with:
          workload_identity_provider: ${{ secrets.GCP_WORKLOAD_IDENTITY_PROVIDER }}
          service_account: ${{ secrets.GCP_SERVICE_ACCOUNT }}

      - uses: anthropics/claude-code-action@v1
        with:
          github_token: ${{ steps.app-token.outputs.token }}
          use_vertex: "true"
          claude_args: '--model claude-sonnet-4@20250514 --max-turns 10'
        env:
          ANTHROPIC_VERTEX_PROJECT_ID: ${{ steps.auth.outputs.project_id }}
          CLOUD_ML_REGION: us-east5
```

**Setup Requirements**:
1. Enable IAM Credentials API, STS API, and Vertex AI API
2. Create Workload Identity Pool + GitHub OIDC provider
3. Create service account with `Vertex AI User` role
4. Configure IAM bindings for impersonation
5. Store `GCP_WORKLOAD_IDENTITY_PROVIDER` and `GCP_SERVICE_ACCOUNT` in secrets

### Option 4: Custom GitHub App

For organizations needing branded usernames or custom auth flows. Replaces the default `github.com/apps/claude` with a self-managed app.

```yaml
- name: Generate GitHub App token
  id: app-token
  uses: actions/create-github-app-token@v2
  with:
    app-id: ${{ secrets.APP_ID }}
    private-key: ${{ secrets.APP_PRIVATE_KEY }}

- uses: anthropics/claude-code-action@v1
  with:
    github_token: ${{ steps.app-token.outputs.token }}
    anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}
```

App permissions required:
- **Contents**: Read & Write
- **Issues**: Read & Write
- **Pull requests**: Read & Write

### Authentication Comparison

| Method | Credential Type | Data Residency | Setup Complexity | Cost Model |
|--------|----------------|----------------|-----------------|------------|
| Direct API Key | Static secret | Anthropic | Low | Per-token API billing |
| AWS Bedrock OIDC | Temporary (STS) | AWS region | Medium | AWS Bedrock pricing |
| Vertex AI WIF | Temporary (STS) | GCP region | Medium | GCP Vertex pricing |
| Custom GitHub App | JWT + installation token | Varies | High | Depends on API provider |

---

## claude_args Passthrough

The `claude_args` parameter accepts any Claude Code CLI argument, passed directly to the underlying `claude` process. This is the primary mechanism for controlling Claude's behavior in CI.

### Common Arguments

```yaml
claude_args: "--max-turns 5 --model claude-sonnet-4-6 --mcp-config /path/to/config.json"
```

| Argument | Purpose | Example |
|----------|---------|---------|
| `--max-turns` | Maximum conversation turns (default: 10) | `--max-turns 5` |
| `--model` | Model selection | `--model claude-opus-4-6` |
| `--allowedTools` | Comma-separated allowed tools | `--allowedTools "Bash,Read,Edit"` |
| `--disallowedTools` | Tools to disallow | `--disallowedTools "Write"` |
| `--append-system-prompt` | Additional system instructions | `--append-system-prompt "Follow our coding standards"` |
| `--mcp-config` | MCP server configuration file | `--mcp-config /path/to/config.json` |
| `--debug` | Enable debug output | `--debug` |
| `--permission-mode` | Set permission mode | `--permission-mode acceptEdits` |

### Multi-Line claude_args

For complex configurations, use YAML multi-line:

```yaml
- uses: anthropics/claude-code-action@v1
  with:
    anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}
    claude_args: |
      --model claude-opus-4-6
      --max-turns 10
      --append-system-prompt "Follow our coding standards"
```

### Real-World Examples from the Claude Code Repo

**Triage workflow** (Opus for nuanced labeling):
```yaml
claude_args: |
  --model claude-opus-4-6
```

**Deduplication workflow** (Sonnet for high-volume search):
```yaml
claude_args: "--model claude-sonnet-4-5-20250929"
```

**General assistant** (Sonnet for interactive help):
```yaml
claude_args: "--model claude-sonnet-4-5-20250929"
```

### Slash Command Invocation via prompt + claude_args

The `prompt` parameter can invoke Claude Code slash commands defined in `.claude/commands/`:

```yaml
- uses: anthropics/claude-code-action@v1
  with:
    prompt: "/triage-issue REPO: ${{ github.repository }} ISSUE_NUMBER: ${{ github.event.issue.number }} EVENT: ${{ github.event_name }}"
    anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}
    claude_args: "--model claude-opus-4-6"
```

This bridges repository-defined slash commands with CI automation -- the same command a developer would run locally can be invoked by a GitHub Actions workflow.

---

## GitHub Code Review (Managed Service)

### Overview

Code Review is a managed, multi-agent service that automatically reviews pull requests. Unlike `claude-code-action` (which runs on your runners), Code Review runs on Anthropic infrastructure. It is separate from the GitHub Action and available for Teams and Enterprise subscriptions.

### How It Works

```
PR Opened / Push / @claude review
        |
        v
  Anthropic Infrastructure
        |
        +---> Agent 1: Logic errors
        +---> Agent 2: Security vulnerabilities
        +---> Agent 3: Edge cases / regressions
        +---> Agent N: Additional analysis
        |
        v
  Verification Step (check against actual code)
        |
        v
  Deduplication + Severity Ranking
        |
        v
  Inline PR Comments (specific lines)
  + Check Run Summary
```

Multiple specialized agents analyze the diff and surrounding codebase in parallel. A verification step filters false positives. Results are ranked by severity and posted as inline comments.

### Severity Levels

| Marker | Severity | Meaning |
|--------|----------|---------|
| Red circle | Important | A bug that should be fixed before merging |
| Yellow circle | Nit | Minor issue, worth fixing but not blocking |
| Purple circle | Pre-existing | Bug in the codebase not introduced by the PR |

### Review Trigger Modes

| Mode | Behavior | Cost |
|------|----------|------|
| **Once after PR creation** | Reviews when PR is opened or marked ready | Low (one review per PR) |
| **After every push** | Reviews on every push to the PR branch | High (scales with push count) |
| **Manual** | Only when `@claude review` or `@claude review once` is posted | Variable |

### Manual Trigger Commands

| Command | Effect |
|---------|--------|
| `@claude review` | Starts review AND subscribes PR to push-triggered reviews |
| `@claude review once` | Single review, no subscription to future pushes |

### Customization

Code Review reads two configuration files:

- **`CLAUDE.md`**: Shared project instructions (also used by interactive Claude Code sessions). Newly-introduced violations are flagged as nit-level findings.
- **`REVIEW.md`**: Review-only guidance. Encodes team style guidelines, required checks, and files to skip.

Example `REVIEW.md`:
```markdown
# Code Review Guidelines

## Always check
- New API endpoints have corresponding integration tests
- Database migrations are backward-compatible
- Error messages don't leak internal details to users

## Style
- Prefer `match` statements over chained `isinstance` checks
- Use structured logging, not f-string interpolation in log calls

## Skip
- Generated files under `src/gen/`
- Formatting-only changes in `*.lock` files
```

### Check Run Integration

Each review creates a **Claude Code Review** check run that:
- Appears alongside CI checks
- Shows all findings sorted by severity
- Renders annotations in the **Files changed** tab
- Always completes with **neutral** conclusion (never blocks merge)
- Includes machine-readable severity data parseable via `gh`:

```bash
gh api repos/OWNER/REPO/check-runs/CHECK_RUN_ID \
  --jq '.output.text | split("bughunter-severity: ")[1] | split(" -->")[0] | fromjson'
# Returns: {"normal": 2, "nit": 1, "pre_existing": 0}
```

### Pricing

Code Review averages $15-25 per review, scaling with PR size and complexity. Billed as extra usage, separate from plan limits.

### Setup

1. Go to [claude.ai/admin-settings/claude-code](https://claude.ai/admin-settings/claude-code)
2. Install Claude GitHub App
3. Select repositories
4. Set review trigger per repo

---

## GitLab CI/CD Integration

### Overview

Claude Code integrates with GitLab CI/CD through a standard CI job that installs and runs the `claude` CLI. Unlike the GitHub Action (which is a pre-packaged action), GitLab integration installs Claude Code directly and uses `AI_FLOW_*` environment variables for context.

This integration is maintained by GitLab (not Anthropic) and is currently in beta.

### Basic .gitlab-ci.yml

```yaml
stages:
  - ai

claude:
  stage: ai
  image: node:24-alpine3.21
  rules:
    - if: '$CI_PIPELINE_SOURCE == "web"'
    - if: '$CI_PIPELINE_SOURCE == "merge_request_event"'
  variables:
    GIT_STRATEGY: fetch
  before_script:
    - apk update
    - apk add --no-cache git curl bash
    - curl -fsSL https://claude.ai/install.sh | bash
  script:
    - /bin/gitlab-mcp-server || true
    - >
      claude
      -p "${AI_FLOW_INPUT:-'Summarize recent changes and suggest improvements'}"
      --permission-mode acceptEdits
      --allowedTools "Bash Read Edit Write mcp__gitlab"
      --debug
```

### Key Differences from GitHub Actions

| Aspect | GitHub Actions | GitLab CI/CD |
|--------|---------------|--------------|
| **Package** | Pre-packaged Action (`anthropics/claude-code-action@v1`) | CLI installed via `curl` |
| **Context** | Auto-injected from webhook events | `AI_FLOW_*` environment variables |
| **Mention trigger** | Built-in `@claude` detection | Requires webhook + pipeline trigger API |
| **MCP** | Via `--mcp-config` in `claude_args` | Via `gitlab-mcp-server` binary |
| **Git operations** | GitHub App token for commits/PRs | `CI_JOB_TOKEN` or Project Access Token |
| **Maintained by** | Anthropic | GitLab |

### AWS Bedrock on GitLab (OIDC)

```yaml
claude-bedrock:
  stage: ai
  image: node:24-alpine3.21
  before_script:
    - apk add --no-cache bash curl jq git python3 py3-pip
    - pip install --no-cache-dir awscli
    - curl -fsSL https://claude.ai/install.sh | bash
    - export AWS_WEB_IDENTITY_TOKEN_FILE="${CI_JOB_JWT_FILE:-/tmp/oidc_token}"
    - if [ -n "${CI_JOB_JWT_V2}" ]; then printf "%s" "$CI_JOB_JWT_V2" > "$AWS_WEB_IDENTITY_TOKEN_FILE"; fi
    - >
      aws sts assume-role-with-web-identity
      --role-arn "$AWS_ROLE_TO_ASSUME"
      --role-session-name "gitlab-claude-$(date +%s)"
      --web-identity-token "file://$AWS_WEB_IDENTITY_TOKEN_FILE"
      --duration-seconds 3600 > /tmp/aws_creds.json
    - export AWS_ACCESS_KEY_ID="$(jq -r .Credentials.AccessKeyId /tmp/aws_creds.json)"
    - export AWS_SECRET_ACCESS_KEY="$(jq -r .Credentials.SecretAccessKey /tmp/aws_creds.json)"
    - export AWS_SESSION_TOKEN="$(jq -r .Credentials.SessionToken /tmp/aws_creds.json)"
  script:
    - /bin/gitlab-mcp-server || true
    - >
      claude
      -p "${AI_FLOW_INPUT:-'Implement the requested changes and open an MR'}"
      --permission-mode acceptEdits
      --allowedTools "Bash Read Edit Write mcp__gitlab"
```

### Mention-Driven Triggers on GitLab

Unlike GitHub (where `@claude` detection is built in), GitLab requires explicit webhook setup:

1. Add a project webhook for "Comments (notes)" events
2. Route comments containing `@claude` through a listener
3. Listener calls the Pipeline Trigger API with `AI_FLOW_INPUT` and `AI_FLOW_CONTEXT` variables
4. Pipeline starts with the comment context injected

---

## Slack Integration

### Overview

Claude Code in Slack bridges team chat with Claude Code on the web. When you mention `@Claude` with a coding task in a Slack channel, Claude automatically detects intent and creates a web session to execute the work.

### Architecture

```
Slack Channel
    |
    | (1) @Claude mention detected
    v
Claude for Slack App (routing engine)
    |
    +---> Intent Analysis
    |     |
    |     +---> Coding task? --> Claude Code Web Session
    |     |                          |
    |     |                          +---> Progress updates to Slack thread
    |     |                          +---> Completion summary with action buttons
    |     |                          +---> [View Session] [Create PR] [Change Repo]
    |     |
    |     +---> General question? --> Claude Chat (in Code+Chat mode)
    |
    v
Session appears at claude.ai/code
```

### Routing Modes

| Mode | Behavior |
|------|----------|
| **Code only** | All `@Claude` mentions route to Claude Code sessions |
| **Code + Chat** | Intelligent routing: coding tasks go to Code, writing/analysis goes to Chat. "Retry as Code" button available if misrouted. |

### Session Flow

1. **Initiation**: `@Claude` mention in a channel (not DMs)
2. **Detection**: Message analyzed for coding intent
3. **Context Gathering**: Thread context + recent channel messages collected
4. **Session Creation**: New Claude Code web session created
5. **Progress Updates**: Status updates posted to Slack thread
6. **Completion**: Summary with action buttons (`View Session`, `Create PR`, `Change Repo`)

### Requirements

- Claude Pro/Max/Teams/Enterprise with Claude Code access
- Claude Code on the web access enabled
- GitHub account connected with authenticated repositories
- Claude app installed in Slack workspace
- Claude invited to specific channels via `/invite @Claude`

### Action Buttons

| Button | Effect |
|--------|--------|
| **View Session** | Opens full transcript at claude.ai/code |
| **Create PR** | Creates a pull request from session changes |
| **Retry as Code** | Retries as Claude Code if initially routed to Chat |
| **Change Repo** | Select a different repository |

### Limitations

- GitHub only (no GitLab/Bitbucket repository support)
- One PR per session
- Rate limits apply per individual user's plan
- Channel-only (no DM support)
- Claude must be explicitly invited to each channel

---

## Scheduled Tasks

Claude Code offers three tiers of scheduled execution, each with different persistence and infrastructure characteristics.

### Comparison Matrix

| Feature | Cloud Tasks | Desktop Tasks | `/loop` (Session) |
|---------|------------|---------------|-------------------|
| **Runs on** | Anthropic cloud | Local machine | Local machine |
| **Requires machine on** | No | Yes | Yes |
| **Requires open session** | No | No | Yes |
| **Persistent across restarts** | Yes | Yes | No |
| **Access to local files** | No (fresh clone) | Yes | Yes |
| **MCP servers** | Connectors per task | Config files + connectors | Inherits from session |
| **Permission prompts** | No (autonomous) | Configurable | Inherits from session |
| **Minimum interval** | 1 hour | 1 minute | 1 minute |
| **Creation method** | Web UI, Desktop, `/schedule` | Desktop app | `/loop` command |

### Cloud Scheduled Tasks

Cloud tasks run on Anthropic infrastructure and survive machine power-offs. They clone repositories fresh on each run.

**Creation**:
- Web: [claude.ai/code/scheduled](https://claude.ai/code/scheduled)
- Desktop: Schedule page -> New remote task
- CLI: `/schedule daily PR review at 9am`

**Configuration**:
- **Repositories**: One or more GitHub repos (cloned each run, default branch)
- **Branch permissions**: Default to `claude/`-prefixed branches only; can allow unrestricted
- **Environment**: Network access, env vars, setup scripts via cloud environments
- **Connectors**: MCP connectors (Slack, Linear, Google Drive, etc.)
- **Frequency**: Hourly, Daily, Weekdays, Weekly

**Management via CLI**:
```
/schedule list          # List all tasks
/schedule update        # Modify a task
/schedule run           # Trigger immediately
```

### Desktop Scheduled Tasks

Run on the user's machine with access to local files and tools. Configured through the Claude Desktop app.

### /loop (Session-Scoped Scheduling)

The lightest-weight option. Runs within the current session and is gone when you exit.

```text
/loop 5m check if the deployment finished and tell me what happened
/loop 20m /review-pr 1234
```

**Interval syntax**:
| Form | Example | Parsed |
|------|---------|--------|
| Leading token | `/loop 30m check the build` | Every 30 minutes |
| Trailing `every` | `/loop check the build every 2 hours` | Every 2 hours |
| No interval | `/loop check the build` | Default: every 10 minutes |

**One-time reminders** (natural language):
```text
remind me at 3pm to push the release branch
in 45 minutes, check whether the integration tests passed
```

**Underlying tools**:
| Tool | Purpose |
|------|---------|
| `CronCreate` | Schedule a task (5-field cron expression) |
| `CronList` | List scheduled tasks with IDs |
| `CronDelete` | Cancel a task by ID |

**Constraints**:
- Tasks fire between turns, not during responses
- 3-day auto-expiry for recurring tasks
- Max 50 tasks per session
- Local timezone for all cron expressions
- Jitter: recurring tasks fire up to 10% late (capped at 15 min)

**Disable**: `CLAUDE_CODE_DISABLE_CRON=1`

---

## Remote Control

### Overview

Remote Control connects a local Claude Code session to claude.ai/code or the Claude mobile app. The session keeps running locally -- your filesystem, MCP servers, and tools remain available -- while you interact from any device.

### Architecture

```
Your Machine (session runs here)
    |
    | Outbound HTTPS only (no inbound ports)
    v
Anthropic API (TLS relay)
    ^         ^         ^
    |         |         |
Browser   Mobile     Another
(claude.  (iOS/     Browser
ai/code)  Android)
```

All traffic uses the same TLS transport as regular Claude Code sessions. Multiple short-lived credentials, each scoped to a single purpose.

### Three Entry Points

**1. Server Mode** -- dedicated Remote Control process:
```bash
claude remote-control
```

| Flag | Description |
|------|-------------|
| `--name "My Project"` | Custom session title |
| `--spawn <mode>` | `same-dir` (default) or `worktree` for parallel sessions |
| `--capacity <N>` | Max concurrent sessions (default: 32) |
| `--verbose` | Detailed logging |
| `--sandbox` / `--no-sandbox` | Filesystem/network isolation |

Press spacebar to toggle QR code display for phone access.

**2. Interactive Session with Remote Control**:
```bash
claude --remote-control
# or with name:
claude --remote-control "My Project"
```
Full interactive terminal session + remote access simultaneously.

**3. From Existing Session**:
```text
/remote-control
# or with name:
/remote-control My Project
```

### Connecting from Another Device

- Open the displayed session URL in any browser
- Scan the QR code with the Claude mobile app
- Find the session in claude.ai/code session list (green dot = online)

### Enable for All Sessions

Via `/config`, set **Enable Remote Control for all sessions** to `true`. Each `claude` process registers one remote session automatically.

### Remote Control vs Claude Code on the Web

| Aspect | Remote Control | Claude Code on Web |
|--------|---------------|-------------------|
| **Execution** | Your machine | Anthropic cloud |
| **Local files** | Full access | No (fresh clone) |
| **MCP servers** | Your local config | Connectors only |
| **Setup** | Run `claude remote-control` | None (web) |
| **Use case** | Continue local work from another device | Start fresh without local setup |

### Limitations

- One remote session per interactive process (use server mode for multiple)
- Terminal must stay open
- ~10 minute network timeout kills the session
- Not supported with API keys, Bedrock, Vertex, or Foundry (requires claude.ai OAuth)

---

## Agent Teams

### Overview

Agent Teams is an experimental feature that coordinates multiple Claude Code instances working together. One session acts as team lead, spawning and coordinating teammates. Each teammate has its own context window and can communicate with other teammates directly.

**Status**: Experimental, disabled by default.

**Enable**:
```json
{
  "env": {
    "CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS": "1"
  }
}
```

### Architecture

```
Team Lead (your session)
    |
    +---> Shared Task List (file-locked)
    |     - Pending tasks
    |     - In-progress tasks (claimed)
    |     - Completed tasks
    |     - Task dependencies
    |
    +---> Teammate 1 (own context window)
    |     |
    |     +---> Can message any teammate
    |     +---> Claims tasks from shared list
    |     +---> Reports back to lead
    |
    +---> Teammate 2 (own context window)
    |     ...
    +---> Teammate N
    |
    +---> Mailbox (inter-agent messaging)
```

Storage:
- Team config: `~/.claude/teams/{team-name}/config.json`
- Task list: `~/.claude/tasks/{team-name}/`

### Agent Teams vs Subagents

| Aspect | Subagents | Agent Teams |
|--------|-----------|-------------|
| **Context** | Own window; results return to caller | Own window; fully independent |
| **Communication** | Report back to main agent only | Message each other directly |
| **Coordination** | Main agent manages all work | Shared task list with self-coordination |
| **Best for** | Focused tasks where only result matters | Complex work requiring discussion |
| **Token cost** | Lower (results summarized) | Higher (each teammate = separate instance) |

### Display Modes

| Mode | Description | Requirement |
|------|-------------|-------------|
| **In-process** | All teammates in main terminal; Shift+Down to cycle | Any terminal |
| **Split panes** | Each teammate gets its own pane | tmux or iTerm2 |
| **Auto** (default) | Split panes if in tmux, in-process otherwise | -- |

### Key Features

**Plan Approval**: Require teammates to plan before implementing. The lead reviews and approves/rejects plans.

```text
Spawn an architect teammate to refactor the authentication module.
Require plan approval before they make any changes.
```

**Task Dependencies**: Tasks can depend on other tasks. Blocked tasks cannot be claimed until dependencies complete. Unblocking happens automatically.

**Hooks for Quality Gates**:
| Hook | Purpose |
|------|---------|
| `TeammateIdle` | Runs when teammate is about to go idle; exit code 2 sends feedback |
| `TaskCreated` | Runs when task is being created; exit code 2 prevents creation |
| `TaskCompleted` | Runs when task is marked complete; exit code 2 prevents completion |

### Use Case Examples

**Parallel Code Review**:
```text
Create an agent team to review PR #142. Spawn three reviewers:
- One focused on security implications
- One checking performance impact
- One validating test coverage
Have them each review and report findings.
```

**Competing Hypothesis Investigation**:
```text
Users report the app exits after one message instead of staying connected.
Spawn 5 agent teammates to investigate different hypotheses. Have them talk to
each other to try to disprove each other's theories, like a scientific debate.
```

### Best Practices

- Start with 3-5 teammates; 5-6 tasks per teammate
- Give teammates explicit context in spawn prompts (they do not inherit lead's conversation history)
- Break work so each teammate owns different files
- Use `--dangerously-skip-permissions` cautiously (propagates to all teammates)
- Start with research/review tasks before attempting parallel implementation

### Limitations

- No session resumption for in-process teammates
- One team per session; no nested teams
- Lead is fixed (cannot promote a teammate)
- All teammates inherit lead's permission mode at spawn
- Split panes not supported in VS Code terminal, Windows Terminal, or Ghostty

---

## Web Sessions and /teleport

### Claude Code on the Web

Claude Code on the web ([claude.ai/code](https://claude.ai/code)) provides cloud-hosted Claude Code sessions. These run on Anthropic infrastructure with fresh repository clones.

### /teleport -- Session Mobility

The `/teleport` command enables session mobility between local and web environments. When you run `/teleport` in a local session, it creates a web session that continues the conversation context.

This enables workflows like:
1. Start debugging locally with full access to your environment
2. `/teleport` to move the session to the web
3. Continue from your phone or another computer
4. Share the web session URL with a teammate

### Web Session Characteristics

| Aspect | Detail |
|--------|--------|
| **Repository** | Fresh clone from GitHub (default branch) |
| **Branch** | Default to `claude/`-prefixed branches |
| **Network** | Configurable via cloud environments |
| **MCP** | Via connected connectors (not local config) |
| **Permissions** | Autonomous (no permission prompts) |
| **Sharing** | Auto-visible to organization (Teams/Enterprise) |

---

## The Self-Referential Pattern

### Claude Code Managing Its Own Repository

The `anthropics/claude-code` repository uses `claude-code-action@v1` to manage its own GitHub issues. This self-referential pattern provides a real-world reference implementation.

### Workflow Catalog

The repository contains 12 workflows, 3 of which use `claude-code-action@v1`:

| Workflow | Model | Trigger | Claude Command | Purpose |
|----------|-------|---------|---------------|---------|
| `claude.yml` | Sonnet 4.5 | `@claude` mentions | (interactive) | General assistant |
| `claude-issue-triage.yml` | Opus 4.6 | Issue opened, comment created | `/triage-issue` | Auto-label issues |
| `claude-dedupe-issues.yml` | Sonnet 4.5 | Issue opened, manual dispatch | `/dedupe` | Detect duplicate issues |

### Supporting Automation (Non-Claude)

| Workflow | Trigger | Technology | Purpose |
|----------|---------|-----------|---------|
| `sweep.yml` | Cron 2x daily | Bun + TypeScript | Mark stale + close expired |
| `auto-close-duplicates.yml` | Cron daily | Bun + TypeScript | Close confirmed duplicates |
| `lock-closed-issues.yml` | Cron daily | github-script | Lock closed issues after 7 days |
| `issue-lifecycle-comment.yml` | Issue labeled | Bun + TypeScript | Post lifecycle nudge comments |
| `issue-opened-dispatch.yml` | Issue opened | gh CLI | Forward to internal repo |
| `log-issue-events.yml` | Issue opened/closed | curl | Log to Statsig analytics |
| `backfill-duplicate-comments.yml` | Manual dispatch | Bun + TypeScript | Retroactive dedup |
| `non-write-users-check.yml` | PR touching `.github/` | gh CLI | Security: flag permission changes |
| `remove-autoclose-label.yml` | Issue comment | github-script | Remove autoclose on activity |

### Issue Lifecycle Pipeline

The complete pipeline from issue creation to closure:

```
Issue Opened
    |
    +---> [claude-issue-triage.yml] /triage-issue (Opus 4.6)
    |     Labels: bug, enhancement, needs-repro, invalid, etc.
    |
    +---> [claude-dedupe-issues.yml] /dedupe (Sonnet 4.5)
    |     5 parallel search agents -> comment with up to 3 duplicates
    |
    +---> [issue-opened-dispatch.yml] -> Internal repo
    +---> [log-issue-events.yml] -> Statsig analytics
    |
    v
Issue Labeled
    +---> [issue-lifecycle-comment.yml] -> Post timeout warning
    |
    v
User Comments
    +---> [claude-issue-triage.yml] (comment mode) -> Remove lifecycle labels if info provided
    +---> [remove-autoclose-label.yml] -> Fast path: remove autoclose label
    |
    v
Scheduled Sweeps
    +---> [sweep.yml] 2x daily: mark stale (14d inactive) + close expired
    +---> [auto-close-duplicates.yml] daily: close after 3-day grace
    +---> [lock-closed-issues.yml] daily: lock after 7 days closed
```

### Security Patterns

The repository demonstrates several security patterns:

1. **Sandboxed tool access**: `gh.sh` wrapper restricts Claude to read-only `gh` operations
2. **Pinned action versions**: `actions/checkout` pinned to commit hash
3. **`allowed_non_write_users: "*"`**: Used carefully for triage/dedupe (read-only operations)
4. **Security check workflow**: `non-write-users-check.yml` flags PRs that add `allowed_non_write_users`
5. **Concurrency groups**: Issue triage uses `cancel-in-progress: true` to prevent stale runs
6. **Timeout enforcement**: 5-minute timeout on Claude invocations, 10-minute job timeout

### Model Selection Strategy

| Task | Model | Reasoning |
|------|-------|-----------|
| Issue triage (labeling) | Opus 4.6 | Nuanced decisions requiring deep understanding |
| Duplicate detection | Sonnet 4.5 | High-volume search with adequate quality |
| General `@claude` responses | Sonnet 4.5 | Good balance of quality and cost for interactive use |

---

## External Orchestration Comparison Matrix

### All Orchestration Approaches

| Approach | Trigger | Runs On | Persistence | Local Files | MCP | Cost Model |
|----------|---------|---------|------------|-------------|-----|------------|
| **GitHub Action** (`claude-code-action`) | PR/issue events, schedule, manual | GitHub runners | Per-run | No (checkout) | Via config file | API tokens + runner minutes |
| **Code Review** (managed) | PR events, `@claude review` | Anthropic cloud | Per-review | No | No | $15-25/review |
| **GitLab CI/CD** | MR events, schedule, manual | GitLab runners | Per-run | No (checkout) | Via gitlab-mcp-server | API tokens + runner minutes |
| **Slack** | `@Claude` mention in channel | Anthropic cloud | Web session | No (clone) | Connectors | Plan limits |
| **Cloud Scheduled** | Cron schedule | Anthropic cloud | Persistent | No (clone) | Connectors | Plan limits |
| **Desktop Scheduled** | Cron schedule | Local machine | Persistent | Yes | Config files + connectors | Plan limits |
| **`/loop`** | Cron within session | Local machine | Session-scoped | Yes | Inherited | Plan limits |
| **Remote Control** | Manual (any device) | Local machine | While running | Yes | Local config | Plan limits |
| **Agent Teams** | Manual | Local machine | Session-scoped | Yes | Inherited | Tokens x teammates |

### Decision Tree: Choosing an Orchestration Approach

```
What do you need?
    |
    +-- Respond to GitHub events? --> GitHub Action (claude-code-action@v1)
    |
    +-- Automatic PR review? --> Code Review (managed) for Teams/Enterprise
    |                        --> GitHub Action + prompt for self-hosted
    |
    +-- Respond to GitLab events? --> GitLab CI/CD job
    |
    +-- Team chat integration? --> Slack (@Claude routing)
    |
    +-- Recurring automation?
    |   |
    |   +-- Needs to run reliably without your machine? --> Cloud scheduled tasks
    |   +-- Needs local files? --> Desktop scheduled tasks
    |   +-- Quick polling during a session? --> /loop
    |
    +-- Access local session from phone/tablet? --> Remote Control
    |
    +-- Parallel work with coordination? --> Agent Teams
    |
    +-- Move session between devices? --> /teleport or Remote Control
```

---

## Cost Considerations and Optimization

### Cost Components

Every external orchestration approach involves two cost dimensions:

1. **Compute costs**: Runner/infrastructure time (GitHub Actions minutes, GitLab runner minutes, Anthropic cloud time)
2. **API/token costs**: Per-token charges based on model, prompt length, and response length

### Model Pricing Impact

Model selection is the largest cost lever:

| Model | Relative Cost | Best For |
|-------|--------------|----------|
| Claude Sonnet | 1x (baseline) | High-volume tasks: dedup, interactive help, reviews |
| Claude Opus | ~5x Sonnet | Nuanced tasks: triage labeling, complex analysis |

The Claude Code repo demonstrates this pattern: Opus for triage (where accuracy matters most), Sonnet for everything else.

### Optimization Strategies

**1. Limit conversation turns**
```yaml
claude_args: "--max-turns 5"
```
Prevents runaway conversations. Default is 10.

**2. Set workflow timeouts**
```yaml
jobs:
  claude:
    timeout-minutes: 10
    steps:
      - uses: anthropics/claude-code-action@v1
        timeout-minutes: 5
```

**3. Use concurrency controls**
```yaml
concurrency:
  group: issue-triage-${{ github.event.issue.number }}
  cancel-in-progress: true
```
Cancels stale runs when new events arrive for the same issue.

**4. Filter triggers precisely**
```yaml
if: |
  github.event_name == 'issue_comment' &&
  contains(github.event.comment.body, '@claude') &&
  github.event.comment.user.type != 'Bot'
```
Prevents bot-triggered feedback loops.

**5. Use appropriate models per task**
- Sonnet for high-volume, less-critical tasks
- Opus only for tasks requiring deep reasoning

**6. Scheduled task frequency**
- Cloud scheduled tasks: minimum 1 hour interval
- Consider `@claude review once` instead of `After every push` for Code Review

**7. Agent Teams token scaling**
Agent teams use tokens linearly with teammate count. Three focused teammates often outperform five scattered ones. Budget 5-6 tasks per teammate.

### Code Review Pricing

| Trigger Mode | Cost Pattern |
|-------------|-------------|
| Once after PR creation | $15-25 per PR |
| After every push | $15-25 x number of pushes |
| Manual (`@claude review once`) | $15-25 per invocation |

### Cost Monitoring

- **Code Review**: [claude.ai/analytics/code-review](https://claude.ai/analytics/code-review) -- PRs reviewed, weekly cost, per-repo breakdown
- **GitHub Actions**: GitHub billing dashboard for runner minutes
- **GitLab CI/CD**: GitLab plan's runner billing
- **Slack/Cloud tasks**: Individual plan rate limits

### Secret Management Summary

| Secret | Used By | Purpose |
|--------|---------|---------|
| `ANTHROPIC_API_KEY` | GitHub Action, GitLab CI | Claude API authentication |
| `GITHUB_TOKEN` | All GitHub workflows | GitHub API access (auto-provided) |
| `APP_ID` + `APP_PRIVATE_KEY` | Custom GitHub App workflows | GitHub App token generation |
| `AWS_ROLE_TO_ASSUME` | Bedrock workflows | IAM role ARN for OIDC |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | Vertex workflows | WIF provider resource name |
| `GCP_SERVICE_ACCOUNT` | Vertex workflows | Service account email |
| `STATSIG_API_KEY` | Analytics workflows | Event logging |

---

*Document based on claude-code-action@v1 GA release, Claude Code v2.1.72+, and the anthropics/claude-code repository workflows as of 2025.*
