export const stats = {
  overview: {
    version: "2.1.83",
    npmVersionsPublished: 358,
    maintainers: 14,
    runtimeDependencies: 0,
    releaseCadence: "2-5 per week",
    packageName: "@anthropic-ai/claude-code",
  },
  codebaseSize: {
    repoFiles: 180,
    repoTotalLines: 25266,
    bundleLines: 16369,
    bundleSizeMB: 11.9,
    totalPackageSizeMB: 57,
    vendorTotalSizeMB: 42,
    vendorBinaries: 18,
    platformsCovered: 6,
    openToClosedRatio: 1.54,
    repoMarkdownPercentage: 86.4,
  },
  bundleAnalysis: {
    functions: 943,
    classes: 216,
    arrowFunctions: 1113,
    asyncFunctions: 514,
    asyncFunctionPercentage: 54.5,
    awaitExpressions: 725,
    tryCatchBlocks: 517,
    errorHandling: 624,
    copyrightNotices: 92,
    estimatedEmbeddedLibraries: "25-35",
    asyncGeneratorFunctions: 100,
    forAwaitLoops: 107,
    abortControllerOccurrences: 108,
    symbolDisposeOccurrences: 224,
  },
  summary: {
    totalPlugins: 13,
    totalTools: 25,
    totalToolCategories: 8,
    totalWorkflows: 12,
    hookEvents: 5,
    pluginsWithHooks: 5,
    sdkToolInterfaces: 45,
  },
  lifecycle: {
    approaches: 8,
    hookEvents: 25,
    cliFlags: 60,
    pluginComponents: 5,
    sdkLanguages: 2,
    channelTypes: 3,
    mcpSubcommands: 6,
    ciTriggerPatterns: 8,
  },
};

export const packageSizeBreakdown = [
  { name: "Vendor Binaries", value: 42, fill: "#3b82f6" },
  { name: "cli.js Bundle", value: 11.9, fill: "#8b5cf6" },
  { name: "resvg.wasm", value: 2.4, fill: "#06b6d4" },
  { name: "Other (pkg, types)", value: 0.7, fill: "#71717a" },
];

export const pluginMetrics = [
  { name: "plugin-dev", files: 56, lines: 21959, agents: 3, commands: 1, skills: 7, hooks: 0 },
  { name: "hookify", files: 24, lines: 2529, agents: 1, commands: 4, skills: 1, hooks: 4 },
  { name: "pr-review-toolkit", files: 9, lines: 1020, agents: 6, commands: 1, skills: 0, hooks: 0 },
  { name: "ralph-wiggum", files: 8, lines: 745, agents: 0, commands: 3, skills: 0, hooks: 1 },
  { name: "feature-dev", files: 6, lines: 677, agents: 3, commands: 1, skills: 0, hooks: 0 },
  { name: "agent-sdk-dev", files: 5, lines: 678, agents: 2, commands: 1, skills: 0, hooks: 0 },
  { name: "code-review", files: 3, lines: 377, agents: 0, commands: 1, skills: 0, hooks: 0 },
  { name: "commit-commands", files: 5, lines: 325, agents: 0, commands: 3, skills: 0, hooks: 0 },
  { name: "opus-migration", files: 5, lines: 311, agents: 0, commands: 0, skills: 1, hooks: 0 },
  { name: "security-guidance", files: 3, lines: 305, agents: 0, commands: 0, skills: 0, hooks: 1 },
  { name: "learning-style", files: 4, lines: 132, agents: 0, commands: 0, skills: 0, hooks: 1 },
  { name: "explanatory-style", files: 4, lines: 111, agents: 0, commands: 0, skills: 0, hooks: 1 },
  { name: "frontend-design", files: 3, lines: 81, agents: 0, commands: 0, skills: 1, hooks: 0 },
];

export const toolsByCategory = [
  { category: "Filesystem", count: 6, tools: "FileEdit, FileRead, FileWrite, Glob, Grep, NotebookEdit" },
  { category: "MCP", count: 7, tools: "ListMcpResources, Mcp, ReadMcpResource, Subscribe/Unsubscribe..." },
  { category: "Orchestration", count: 5, tools: "Agent, TaskOutput, ExitPlanMode, TaskStop, TodoWrite" },
  { category: "Network", count: 2, tools: "WebFetch, WebSearch" },
  { category: "Execution", count: 1, tools: "Bash" },
  { category: "Interaction", count: 1, tools: "AskUserQuestion" },
  { category: "Configuration", count: 1, tools: "Config" },
  { category: "Git", count: 2, tools: "EnterWorktree, ExitWorktree" },
];

export const fileTypeDistribution = [
  { type: ".md", count: 96, lines: 21832, percentage: 86.4 },
  { type: ".yml", count: 17, lines: 1205, percentage: 4.8 },
  { type: ".sh", count: 18, lines: 1771, percentage: 7.0 },
  { type: ".py", count: 12, lines: 877, percentage: 3.5 },
  { type: ".ts", count: 5, lines: 748, percentage: 3.0 },
  { type: ".json", count: 26, lines: 559, percentage: 2.2 },
];

export const securityLayers = [
  { layer: "L6: Enterprise Settings", description: "Managed policies, bypass disable", severity: 95 },
  { layer: "L5: AI Classifier", description: "28 BLOCK + 7 ALLOW rules", severity: 90 },
  { layer: "L4: Hook System", description: "PreToolUse / PostToolUse hooks", severity: 70 },
  { layer: "L3: Permission Rules", description: "allow/deny/ask per tool", severity: 80 },
  { layer: "L2: Tengu (Bash)", description: "23 tree-sitter checks", severity: 85 },
  { layer: "L1: OS Sandbox", description: "Seatbelt / Landlock+seccomp", severity: 100 },
];

export const bundleLibrarySignatures = [
  { library: "Zod", occurrences: 624 },
  { library: "Ink (Terminal UI)", occurrences: 385 },
  { library: "Diff/Patch/Semver", occurrences: 341 },
  { library: "WebSocket", occurrences: 268 },
  { library: "Sharp/Resvg", occurrences: 170 },
  { library: "React Hooks", occurrences: 116 },
  { library: "Markdown", occurrences: 55 },
  { library: "Anthropic SDK", occurrences: 28 },
  { library: "Yoga Layout", occurrences: 12 },
  { library: "Commander/Yargs", occurrences: 9 },
];

export const vendorBinaries = [
  { binary: "ripgrep", purpose: "File content search (Grep tool)", totalSizeMB: 29.3, platforms: 6 },
  { binary: "tree-sitter-bash", purpose: "Bash command parsing (Tengu)", totalSizeMB: 10.2, platforms: 6 },
  { binary: "audio-capture", purpose: "Voice input capture", totalSizeMB: 2.6, platforms: 6 },
  { binary: "resvg.wasm", purpose: "SVG rendering", totalSizeMB: 2.4, platforms: 1 },
];

export const hookEvents = [
  { event: "PreToolUse", plugins: 2, pluginNames: "hookify, security-guidance" },
  { event: "PostToolUse", plugins: 1, pluginNames: "hookify" },
  { event: "Stop", plugins: 2, pluginNames: "hookify, ralph-wiggum" },
  { event: "UserPromptSubmit", plugins: 1, pluginNames: "hookify" },
  { event: "SessionStart", plugins: 2, pluginNames: "explanatory-style, learning-style" },
];

export const lifecycleApproaches = [
  { approach: "CLI Automation (-p)", complexity: "Low", language: "Bash/any", scope: "One-shot", streaming: true, structured: true },
  { approach: "Agent SDK", complexity: "Medium", language: "Python, TS", scope: "Multi-turn", streaming: true, structured: true },
  { approach: "Plugin System", complexity: "Medium-High", language: "Markdown + any", scope: "Session", streaming: false, structured: false },
  { approach: "Hooks & Lifecycle", complexity: "Medium", language: "Shell, HTTP", scope: "Session", streaming: false, structured: true },
  { approach: "Channels", complexity: "High", language: "TypeScript", scope: "Session", streaming: true, structured: true },
  { approach: "MCP Integration", complexity: "Medium", language: "Any (MCP)", scope: "Session", streaming: false, structured: true },
  { approach: "Config & File Watch", complexity: "Low", language: "JSON, Markdown", scope: "Persistent", streaming: false, structured: true },
  { approach: "GitHub Actions/CI", complexity: "Medium", language: "YAML + any", scope: "Per-workflow", streaming: false, structured: true },
];

export const lifecycleComplexity = [
  { name: "CLI Automation", complexity: 1 },
  { name: "Config Watch", complexity: 1 },
  { name: "Agent SDK", complexity: 2 },
  { name: "Hooks", complexity: 2 },
  { name: "MCP", complexity: 2 },
  { name: "GitHub Actions", complexity: 2 },
  { name: "Plugin System", complexity: 3 },
  { name: "Channels", complexity: 4 },
];
