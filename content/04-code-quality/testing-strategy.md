# Claude Code Testing Strategy

## Executive Summary

Claude Code's core CLI is a compiled, bundled JavaScript file (`cli.js`, ~16,000+ lines minified). The open-source GitHub repository (`anthropics/claude-code`) does **not** contain application source code or unit tests -- it hosts plugins, issue management workflows, and community infrastructure. This means the actual test suite for the core product is entirely internal to Anthropic and is not publicly observable.

However, there is a substantial amount of testing-related infrastructure that IS visible: plugin validation tooling, hook testing scripts, the `doctor` diagnostic command, CI workflows for issue management, and detailed guidance for plugin developers on testing strategies. This document catalogs everything observable.

---

## 1. What Is NOT Observable (The Closed-Source Core)

The following are almost certainly present internally but cannot be confirmed from the public artifacts:

- **Unit test suite** -- The cli.js bundle contains references to "test", "mock", "fixture", "snapshot", and "regression" in its system prompt text (instructions to the model), but no actual test runner code is bundled
- **Integration tests** -- References to "smoke test" appear in the cron scheduling examples within the system prompt
- **CI/CD pipeline for the core** -- No GitHub Actions workflow in the repo runs tests on the CLI code itself
- **Type checking / linting on source** -- The `.vscode/extensions.json` and `.devcontainer/devcontainer.json` recommend ESLint and Prettier, suggesting the internal codebase uses them, but no public CI step runs them

**Key evidence from cli.js system prompt text:**
- Line ~1837: `"Bug fixes: Reproduce the original bug -> verify fix -> run regression tests -> check related functionality for side effects"` -- This is guidance the AI gives to users, not internal test infrastructure
- Line ~1357: `"tomorrow morning, run the smoke test"` -- Example for cron scheduling feature

---

## 2. The `doctor` Command -- Built-in Diagnostic Self-Tests

### Discovery

The CLI includes a `doctor` subcommand, registered as:

```
q.command("doctor")
  .description("Check the health of your Claude Code auto-updater...")
  .action(async () => { let [{doctorHandler}, {createRoot}] = ... })
```

The `doctor` command is referenced in error recovery paths:
```
process.stderr.write('Try running "claude doctor" for diagnostics\n')
```

This appears when native update installation fails.

### What Doctor Checks

The doctor command is loaded dynamically (`doctorHandler` is imported lazily). Based on the context where it is recommended (update failures) and the description ("Check the health of your Claude Code auto-updater"), it performs health checks on:

- Auto-updater installation integrity
- Native binary installation status
- Node.js environment compatibility
- MCP server connectivity (the description warns that "stdio servers from .mcp.json are spawned for health checks")

This is the closest thing to a "self-test" built into the distributed product.

---

## 3. Plugin Validation Infrastructure

### `claude plugin validate <path>`

The CLI includes a built-in plugin validation command:

```
w.command("validate <path>")
  .description("Validate a plugin or marketplace manifest")
  .action(async (O, j) => { pluginValidateHandler(O, j) })
```

This validates plugin structure, manifest correctness, and configuration integrity before deployment.

### Hook Development Scripts

The `plugin-dev` skill provides three testing scripts in `/plugins/plugin-dev/skills/hook-development/scripts/`:

#### `test-hook.sh` -- Hook Execution Tester
- Feeds sample JSON input to hook scripts via stdin
- Measures execution time
- Validates JSON output structure
- Interprets exit codes (0 = approved, 2 = blocked, 124 = timeout)
- Sets up proper environment variables (`CLAUDE_PROJECT_DIR`, `CLAUDE_PLUGIN_ROOT`, `CLAUDE_ENV_FILE`)
- Supports sample input generation: `./test-hook.sh --create-sample PreToolUse`
- Supports verbose mode and configurable timeouts

Path: `/plugins/plugin-dev/skills/hook-development/scripts/test-hook.sh`

#### `hook-linter.sh` -- Static Analysis for Hooks
Checks hook scripts for 13 categories of issues:
1. Executable permission
2. Shebang presence
3. `set -euo pipefail` usage
4. Stdin input reading
5. jq usage for JSON parsing
6. Unquoted variables (injection risk)
7. Hardcoded absolute paths
8. `CLAUDE_PLUGIN_ROOT` usage
9. Explicit exit codes (0 or 2)
10. JSON output for decision hooks
11. Long-running code detection
12. Error messages to stderr
13. Input validation

Path: `/plugins/plugin-dev/skills/hook-development/scripts/hook-linter.sh`

#### `validate-hook-schema.sh` -- Configuration Validator
Validates `hooks.json` files for:
- Valid JSON syntax
- Valid event types (`PreToolUse`, `PostToolUse`, `UserPromptSubmit`, `Stop`, `SubagentStop`, `SessionStart`, `SessionEnd`, `PreCompact`, `Notification`)
- Required fields (`matcher`, `hooks` array, `type`)
- Hook type validity (`command` or `prompt`)
- Timeout ranges (5-600 seconds)
- Hardcoded path detection
- Prompt hook event compatibility

Path: `/plugins/plugin-dev/skills/hook-development/scripts/validate-hook-schema.sh`

### Other Validation Scripts

- **`validate-agent.sh`** -- Validates agent markdown files for frontmatter structure, required fields (name, description, model, color), field format constraints, system prompt presence and quality
  Path: `/plugins/plugin-dev/skills/agent-development/scripts/validate-agent.sh`

- **`validate-settings.sh`** -- Validates `.claude/plugin-name.local.md` settings files for frontmatter markers, non-empty content, key-value pair structure, boolean field correctness
  Path: `/plugins/plugin-dev/skills/plugin-settings/scripts/validate-settings.sh`

- **`parse-frontmatter.sh`** -- Utility for extracting and querying YAML frontmatter fields from settings files
  Path: `/plugins/plugin-dev/skills/plugin-settings/scripts/parse-frontmatter.sh`

---

## 4. Hookify Plugin -- Inline Testing Patterns

The hookify plugin (Python) has no formal test suite (no `test_*.py` files, no `pytest` configuration), but it does include **inline test blocks** at the bottom of its core modules.

### `rule_engine.py` -- `if __name__ == '__main__'` block (lines 277-313)

```python
# For testing
if __name__ == '__main__':
    rule = Rule(
        name="test-rm",
        enabled=True,
        event="bash",
        conditions=[
            Condition(field="command", operator="regex_match", pattern=r"rm\s+-rf")
        ],
        message="Dangerous rm command!"
    )
    engine = RuleEngine()
    test_input = {"tool_name": "Bash", "tool_input": {"command": "rm -rf /tmp/test"}}
    result = engine.evaluate_rules([rule], test_input)
    print("Match result:", result)
    # Also tests non-matching input
```

### `config_loader.py` -- `if __name__ == '__main__'` block (lines 278-297)

```python
# For testing
if __name__ == '__main__':
    test_content = """---
name: test-rule
enabled: true
event: bash
pattern: "rm -rf"
---
Warning message...
"""
    fm, msg = extract_frontmatter(test_content)
    print("Frontmatter:", fm)
    rule = Rule.from_dict(fm, msg)
    print("Rule:", rule)
```

### Design-for-Testability Assessment

The hookify codebase has good testability characteristics:
- **Dataclasses** (`Rule`, `Condition`) with `from_dict` factory methods -- easy to construct in tests
- **Pure functions** with clear inputs/outputs (`_rule_matches`, `_check_condition`, `_regex_match`)
- **Cached regex compilation** via `@lru_cache` -- deterministic and testable
- **Fail-safe error handling** -- all hooks exit 0 on any error, never blocking user operations
- **No external dependencies** -- uses only Python stdlib

What is missing:
- No pytest or unittest infrastructure
- No test directory or test files
- No CI running Python tests
- The inline `__main__` blocks are not automated

---

## 5. Plugin Developer Testing Guidance

The `plugin-dev` skill provides comprehensive testing guidance in:

**`/plugins/plugin-dev/skills/command-development/references/testing-strategies.md`**

This 700-line document defines **7 levels of testing** for plugin commands:

| Level | Name | Approach |
|-------|------|----------|
| 1 | Syntax & Structure Validation | Automated shell scripts check YAML, .md format, file location |
| 2 | Frontmatter Field Validation | Automated scripts verify field types, values, ranges |
| 3 | Manual Command Invocation | Run `claude --debug`, check `/help`, invoke command |
| 4 | Argument Testing | Test matrix for positional args, special chars, empty args |
| 5 | File Reference Testing | Test `@` syntax, non-existent files, large files |
| 6 | Bash Execution Testing | Test `!` backtick commands, failures, security |
| 7 | Integration Testing | Command + hook, command sequences, command + MCP |

It also covers:
- **Pre-commit hooks** for command validation
- **CI/CD templates** (GitHub Actions workflow example for command testing)
- **Edge case testing** (empty args, special characters, long inputs, unusual file paths)
- **Performance testing** (response time measurement, resource monitoring)
- **User acceptance testing** (beta tester guide templates)
- **Comprehensive release checklists** (structure, functionality, edge cases, integration, quality, distribution)

### Recommended Testing Workflow (from scripts/README.md)

1. Write hook script
2. Lint with `hook-linter.sh`
3. Create test input with `test-hook.sh --create-sample`
4. Test with `test-hook.sh -v`
5. Add to `hooks.json`
6. Validate with `validate-hook-schema.sh`
7. Test in Claude Code with `claude --debug`

---

## 6. CI/CD and Quality Gates

### What GitHub Actions Workflows Exist

The repository has **11 GitHub Actions workflows**, but **none run tests on the CLI code**. All workflows focus on issue management:

| Workflow | Purpose |
|----------|---------|
| `claude.yml` | Claude Code Action responds to @claude mentions in issues/PRs |
| `claude-issue-triage.yml` | AI-powered issue triage on new issues |
| `claude-dedupe-issues.yml` | Duplicate issue detection |
| `auto-close-duplicates.yml` | Scheduled duplicate auto-closing |
| `sweep.yml` | Scheduled issue lifecycle enforcement |
| `issue-lifecycle-comment.yml` | Lifecycle state comments |
| `issue-opened-dispatch.yml` | Issue open event dispatch |
| `lock-closed-issues.yml` | Lock stale closed issues |
| `log-issue-events.yml` | Event logging |
| `non-write-users-check.yml` | Security check for `allowed_non_write_users` changes |
| `remove-autoclose-label.yml` | Label management |
| `backfill-duplicate-comments.yml` | Backfill missing duplicate comments |

### Quality Tooling in Development Environment

The `.devcontainer/devcontainer.json` reveals the development environment includes:
- **ESLint** (`dbaeumer.vscode-eslint`)
- **Prettier** (`esbenp.prettier-vscode`) with format-on-save enabled
- **GitLens** for git insight
- **Node.js** as the runtime user
- **4GB heap** allocation (`--max-old-space-size=4096`)

The `.vscode/extensions.json` recommends the same tools, confirming these are part of the development workflow.

### Security Quality Gate

The `non-write-users-check.yml` workflow is a notable security quality gate. It:
- Triggers on PRs that modify `.github/**` files
- Detects additions/modifications to `allowed_non_write_users`
- Posts a security warning comment about the risks
- Flags the PR for AppSec team review

---

## 7. The Hookify "Require Tests" Pattern

Hookify includes a built-in example rule that enforces test execution:

**`/plugins/hookify/examples/require-tests-stop.local.md`**

```yaml
---
name: require-tests-run
enabled: false
event: stop
action: block
conditions:
  - field: transcript
    operator: not_contains
    pattern: npm test|pytest|cargo test
---
```

This blocks the agent from stopping if no test command appears in the session transcript. It represents a meta-testing pattern: using hooks to enforce that Claude itself runs tests before declaring work complete.

---

## 8. Issue Templates -- Implications for Testing

The bug report template (`bug_report.yml`) collects:
- **Steps to reproduce** (required) -- suggests no automated reproduction suite
- **Regression check** -- "Is this a regression?" with "Last Working Version" field -- suggests version-specific testing matters
- **Platform matrix** -- OS, terminal, API platform -- suggests cross-platform testing is important
- **Model selection** -- Sonnet/Opus -- suggests model-specific behavior testing

The **model behavior template** (`model_behavior.yml`) is notable because it represents a testing gap unique to AI products:
- "Claude modified files I didn't ask it to modify"
- "Claude ignored my instructions"
- "Claude reverted/undid previous changes"
- "Subagent behaved unexpectedly"

These are behavioral issues that are inherently difficult to test deterministically and suggest the team relies heavily on user reports for behavioral regression detection.

---

## 9. SDK Type Definitions -- Testing Implications

The `sdk-tools.d.ts` file (auto-generated from JSON Schema) defines typed interfaces for every tool input and output. Key observations:

- **26+ tool input types** and matching output types are defined
- Types are generated via `json-schema-to-typescript` -- suggesting a schema-first development approach
- Typed outputs include structured status fields (e.g., `status: "completed" | "async_launched"`)
- The schema serves as a contract that could be used for property-based testing or schema validation

The auto-generation comment: `"DO NOT MODIFY IT BY HAND. Instead, modify the source JSONSchema file, and run json-schema-to-typescript to regenerate this file"` -- indicates a schema-first workflow where JSON Schema is the source of truth, with type definitions derived from it.

---

## 10. Settings Validation Patterns

While no `validateSettings` or `validateConfig` function names appear in the bundle, the CLI does have implicit validation:

- **Config type checking** -- The bundle contains validation logic that compares field types: `"Type '${A.type}' does not match '${q.type}'"` and `"Value Type '${A.valueType}' does not match '${q.valueType}'"`
- **Schema-driven validation** -- The auto-generated type definitions from JSON Schema suggest runtime validation against schemas
- **Plugin manifest validation** -- The `claude plugin validate` command performs structural validation

---

## 11. Summary of Testing Strategy

### What We Can Confirm

| Component | Testing Approach | Automated? |
|-----------|-----------------|------------|
| Core CLI | Internal (not visible) | Unknown |
| Plugin validation | `claude plugin validate` command | Yes |
| Hook scripts | `test-hook.sh`, `hook-linter.sh`, `validate-hook-schema.sh` | Yes (manual trigger) |
| Agent definitions | `validate-agent.sh` | Yes (manual trigger) |
| Settings files | `validate-settings.sh` | Yes (manual trigger) |
| Hookify rules | Inline `__main__` blocks | No (not in CI) |
| SDK types | Schema-first generation | Yes (code generation) |
| Health diagnostics | `claude doctor` command | Yes (user-triggered) |
| Issue management | 11 GitHub Actions workflows | Yes (scheduled/event-driven) |
| Dev environment | ESLint + Prettier | Yes (editor integration) |

### What We Cannot Confirm

- Unit test framework (likely Jest or Vitest given the TypeScript/Node.js ecosystem)
- Test coverage metrics
- Integration test suite
- E2E test infrastructure
- Performance benchmarks
- Model behavior regression tests
- Cross-platform CI matrix

### Architectural Observations

1. **Schema-first design** enables contract-based testing -- JSON Schema as source of truth for both types and validation
2. **Plugin ecosystem is better-tested than it appears** -- the `plugin-dev` skill provides thorough testing infrastructure for third-party developers
3. **Fail-safe philosophy** -- all hooks exit 0 on error, preferring to allow operations rather than block users due to hook failures
4. **AI-assisted quality** -- Claude Code Action is used for issue triage, suggesting the team uses their own product for quality management
5. **The "require tests" hook pattern** is a meta-innovation -- using the AI agent's hook system to enforce that the agent itself runs tests, closing a loop that traditional testing cannot

### Key Gaps Visible from the Outside

1. **No public CI for code quality** -- no workflow runs linting, type-checking, or tests on the repository itself
2. **Hookify has no formal test suite** -- the most complex Python code in the repo relies on inline `__main__` blocks
3. **No automated cross-platform testing** -- the bug report template's platform fields suggest this is a real concern
4. **Model behavior testing** -- the dedicated issue template for model behavior suggests these regressions are caught primarily through user reports

---

## Source Files Referenced

- `/plugins/plugin-dev/skills/hook-development/scripts/test-hook.sh`
- `/plugins/plugin-dev/skills/hook-development/scripts/hook-linter.sh`
- `/plugins/plugin-dev/skills/hook-development/scripts/validate-hook-schema.sh`
- `/plugins/plugin-dev/skills/hook-development/scripts/README.md`
- `/plugins/plugin-dev/skills/agent-development/scripts/validate-agent.sh`
- `/plugins/plugin-dev/skills/plugin-settings/scripts/validate-settings.sh`
- `/plugins/plugin-dev/skills/plugin-settings/scripts/parse-frontmatter.sh`
- `/plugins/plugin-dev/skills/command-development/references/testing-strategies.md`
- `/plugins/plugin-dev/skills/plugin-structure/examples/standard-plugin.md`
- `/plugins/hookify/core/rule_engine.py`
- `/plugins/hookify/core/config_loader.py`
- `/plugins/hookify/hooks/pretooluse.py`
- `/plugins/hookify/hooks/stop.py`
- `/plugins/hookify/examples/require-tests-stop.local.md`
- `/plugins/hookify/README.md`
- `/.github/workflows/*.yml` (all 11 workflows)
- `/.github/ISSUE_TEMPLATE/bug_report.yml`
- `/.github/ISSUE_TEMPLATE/model_behavior.yml`
- `/.devcontainer/devcontainer.json`
- `/.vscode/extensions.json`
- `/npm-package/package/sdk-tools.d.ts`
- `/npm-package/package/cli.js`

All paths are relative to the repository root at:
`/Users/jamesyong/Projects/project100/research/claude-code-study/repo/`
