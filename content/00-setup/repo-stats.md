# Claude Code Repository Stats

## Source Overview

Claude Code's codebase is split across two distribution channels:

### 1. GitHub Repository (`github.com/anthropics/claude-code`)
- **Purpose**: Open-source plugin ecosystem, community tooling, issue management
- **Total files**: 184
- **Total directories**: 97
- **Total lines** (code + docs): ~32,338

| Extension | Count |
|-----------|-------|
| `.md` | 100 |
| `.json` | 26 |
| `.sh` | 18 |
| `.yml` | 17 |
| `.py` | 12 |
| `.ts` | 5 |
| `.ps1` | 1 |
| `.gitignore` | 2 |
| `.gitattributes` | 1 |
| `.gif` | 1 |
| `Dockerfile` | 1 |

### 2. npm Package (`@anthropic-ai/claude-code@2.1.83`)
- **Purpose**: The actual CLI runtime (compiled/bundled)
- **Unpacked size**: 59.3 MB
- **cli.js**: 12.5 MB, ~16,369 lines (bundled single-file)
- **sdk-tools.d.ts**: 2,819 lines (TypeScript type definitions for all tools)
- **resvg.wasm**: 2.5 MB (SVG rendering engine)
- **Vendored binaries**: 41 MB total
  - `ripgrep` (29 MB) — cross-platform: arm64/x64 for darwin, linux, win32
  - `tree-sitter-bash` (10 MB) — cross-platform native modules
  - `audio-capture` (2.6 MB) — cross-platform native modules
- **Node.js**: >= 18.0.0 required
- **Module type**: ESM (`"type": "module"`)
- **Dependencies**: None (zero runtime deps — everything is bundled)
- **Optional deps**: `@img/sharp-*` for 9 platform variants (image processing)
- **Maintainers**: 14 Anthropic engineers

## Key Observations

1. **Zero-dependency architecture**: The npm package has no runtime dependencies. Everything is bundled into a single `cli.js` file with vendored native binaries.
2. **Cross-platform support**: Native binaries are bundled for darwin/linux/win32 on both arm64 and x64.
3. **The CLI source is not open-source**: `cli.js` is a bundled/compiled artifact, not readable source code. The GitHub repo contains only the plugin ecosystem and community tooling.
4. **Plugin-first design**: The majority of the GitHub repo is plugin code (13 official plugins), suggesting the plugin system is a first-class architectural concern.
5. **358 npm versions published**: Very active release cadence.
