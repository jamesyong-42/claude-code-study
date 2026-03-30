import {
  Package, Code2, Shield, Puzzle, Wrench, GitBranch,
  Cpu, Globe, Terminal, Layers, Lock, Zap, Workflow
} from 'lucide-react'
import {
  PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  RadarChart, PolarGrid, PolarAngleAxis, Radar,
} from 'recharts'
import StatsCard from '../components/StatsCard'
import ChartSection from '../components/ChartSection'
import {
  packageSizeBreakdown, pluginMetrics, toolsByCategory,
  fileTypeDistribution, securityLayers, bundleLibrarySignatures
} from '../data/stats'

const COLORS = ['#3b82f6', '#8b5cf6', '#06b6d4', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#71717a']

const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    return (
      <div className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs shadow-xl">
        <p className="font-medium text-zinc-200">{label || payload[0]?.name}</p>
        {payload.map((p: any, i: number) => (
          <p key={i} className="text-zinc-400">
            {p.dataKey || p.name}: <span className="font-semibold text-zinc-200">{p.value}</span>
          </p>
        ))}
      </div>
    )
  }
  return null
}

// Tool category data for bar chart
const toolCategoryData = toolsByCategory.map((t) => ({
  name: t.category,
  count: t.count,
}))

// Security radar data
const securityRadarData = securityLayers.map((s) => ({
  layer: s.layer.replace('L', '').split(':')[0].trim(),
  strength: s.severity,
}))

// Bundle composition
const bundleComposition = [
  { name: 'Arrow Functions', value: 1113 },
  { name: 'Named Functions', value: 943 },
  { name: 'Async Functions', value: 514 },
  { name: 'Try/Catch Blocks', value: 517 },
  { name: 'Classes', value: 216 },
  { name: 'Switch Statements', value: 309 },
]

export default function Dashboard() {
  return (
    <div>
      {/* Hero */}
      <div className="mb-8">
        <div className="flex items-center gap-2 text-xs font-medium text-blue-400 mb-2">
          <Terminal className="h-3.5 w-3.5" />
          <span>@anthropic-ai/claude-code v2.1.83</span>
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-zinc-100">
          Claude Code Codebase Study
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-zinc-400">
          A comprehensive reverse-engineering study of Anthropic's Claude Code CLI -- a 57 MB terminal-based
          AI coding agent built on React 19 + Ink, distributed as a single zero-dependency npm package with
          vendored native binaries. It wraps the Claude API behind a six-layer security model, supports four
          cloud providers, and exposes an open-source plugin ecosystem of 13 official plugins -- while keeping
          its 12 MB TypeScript core entirely closed-source.
        </p>
      </div>

      {/* Key Stats Grid */}
      <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatsCard icon={Package} label="Package Size" value="57 MB" detail="Zero dependencies" color="blue" />
        <StatsCard icon={Code2} label="Bundle Lines" value="16,369" detail="12 MB cli.js" color="purple" />
        <StatsCard icon={Wrench} label="Built-in Tools" value="25" detail="8 categories" color="cyan" />
        <StatsCard icon={Shield} label="Security Layers" value="6" detail="Defense-in-depth" color="red" />
        <StatsCard icon={Puzzle} label="Official Plugins" value="13" detail="15 commands, 15 agents" color="green" />
        <StatsCard icon={Globe} label="API Providers" value="4" detail="6 auth methods" color="amber" />
      </div>

      {/* Second row of stats */}
      <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatsCard icon={GitBranch} label="npm Versions" value="358" detail="2-5 per week" color="zinc" />
        <StatsCard icon={Cpu} label="Platforms" value="6" detail="3 OS x 2 arch" color="zinc" />
        <StatsCard icon={Layers} label="Async Functions" value="54.5%" detail="514 of 943" color="zinc" />
        <StatsCard icon={Lock} label="Tengu Checks" value="23" detail="Tree-sitter bash" color="zinc" />
        <StatsCard icon={Zap} label="Estimated Libs" value="25-35" detail="92 copyright notices" color="zinc" />
        <StatsCard icon={Terminal} label="Repo is 86% MD" value="25,266" detail="Lines of text" color="zinc" />
      </div>

      {/* Charts Grid */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Package Size Breakdown */}
        <ChartSection
          title="Package Size Breakdown"
          description="Total 57 MB unpacked - dominated by vendor binaries"
        >
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie
                data={packageSizeBreakdown}
                cx="50%"
                cy="50%"
                innerRadius={55}
                outerRadius={95}
                dataKey="value"
                nameKey="name"
                label={({ name, value }) => `${name} (${value} MB)`}
                labelLine={true}
                strokeWidth={0}
              >
                {packageSizeBreakdown.map((entry, i) => (
                  <Cell key={i} fill={entry.fill} />
                ))}
              </Pie>
              <Tooltip content={<CustomTooltip />} />
            </PieChart>
          </ResponsiveContainer>
        </ChartSection>

        {/* Tools by Category */}
        <ChartSection
          title="Tools by Category"
          description="25 built-in tools across 8 categories"
        >
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={toolCategoryData} layout="vertical" margin={{ left: 80, right: 20, top: 5, bottom: 5 }}>
              <XAxis type="number" tick={{ fill: '#71717a', fontSize: 11 }} axisLine={{ stroke: '#27272a' }} />
              <YAxis type="category" dataKey="name" tick={{ fill: '#a1a1aa', fontSize: 11 }} axisLine={false} tickLine={false} width={80} />
              <Tooltip content={<CustomTooltip />} />
              <Bar dataKey="count" fill="#3b82f6" radius={[0, 4, 4, 0]} barSize={18} />
            </BarChart>
          </ResponsiveContainer>
        </ChartSection>

        {/* Security Layers Radar */}
        <ChartSection
          title="Security Layer Strength"
          description="Six independent layers of defense-in-depth"
        >
          <ResponsiveContainer width="100%" height={260}>
            <RadarChart data={securityRadarData} cx="50%" cy="50%" outerRadius={90}>
              <PolarGrid stroke="#27272a" />
              <PolarAngleAxis dataKey="layer" tick={{ fill: '#a1a1aa', fontSize: 10 }} />
              <Radar name="Strength" dataKey="strength" stroke="#ef4444" fill="#ef4444" fillOpacity={0.15} strokeWidth={2} />
              <Tooltip content={<CustomTooltip />} />
            </RadarChart>
          </ResponsiveContainer>
        </ChartSection>

        {/* Bundle Composition */}
        <ChartSection
          title="Bundle Code Composition"
          description="Structural analysis of the minified cli.js"
        >
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={bundleComposition} margin={{ left: 10, right: 20, top: 5, bottom: 5 }}>
              <XAxis dataKey="name" tick={{ fill: '#71717a', fontSize: 10 }} axisLine={{ stroke: '#27272a' }} interval={0} angle={-20} textAnchor="end" height={60} />
              <YAxis tick={{ fill: '#71717a', fontSize: 11 }} axisLine={{ stroke: '#27272a' }} />
              <Tooltip content={<CustomTooltip />} />
              <Bar dataKey="value" radius={[4, 4, 0, 0]} barSize={28}>
                {bundleComposition.map((_, i) => (
                  <Cell key={i} fill={COLORS[i % COLORS.length]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartSection>

        {/* File Type Distribution */}
        <ChartSection
          title="Repository File Type Distribution"
          description="Open-source repo is 86% Markdown"
        >
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie
                data={fileTypeDistribution}
                cx="50%"
                cy="50%"
                outerRadius={95}
                dataKey="lines"
                nameKey="type"
                label={({ type, percentage }) => `${type} (${percentage}%)`}
                labelLine={true}
                strokeWidth={0}
              >
                {fileTypeDistribution.map((_, i) => (
                  <Cell key={i} fill={COLORS[i % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip content={<CustomTooltip />} />
            </PieChart>
          </ResponsiveContainer>
        </ChartSection>

        {/* Library Signatures in Bundle */}
        <ChartSection
          title="Embedded Library Signatures"
          description="Top libraries detected in the minified bundle"
        >
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={bundleLibrarySignatures} layout="vertical" margin={{ left: 110, right: 20, top: 5, bottom: 5 }}>
              <XAxis type="number" tick={{ fill: '#71717a', fontSize: 11 }} axisLine={{ stroke: '#27272a' }} />
              <YAxis type="category" dataKey="library" tick={{ fill: '#a1a1aa', fontSize: 11 }} axisLine={false} tickLine={false} width={110} />
              <Tooltip content={<CustomTooltip />} />
              <Bar dataKey="occurrences" fill="#8b5cf6" radius={[0, 4, 4, 0]} barSize={16} />
            </BarChart>
          </ResponsiveContainer>
        </ChartSection>

        {/* Plugin Lines Bar Chart */}
        <ChartSection
          title="Plugin Ecosystem Size"
          description="13 plugins by lines of content (plugin-dev dominates at 21,959 lines)"
        >
          <ResponsiveContainer width="100%" height={260}>
            <BarChart
              data={pluginMetrics.slice(0, 10)}
              layout="vertical"
              margin={{ left: 100, right: 20, top: 5, bottom: 5 }}
            >
              <XAxis type="number" tick={{ fill: '#71717a', fontSize: 11 }} axisLine={{ stroke: '#27272a' }} />
              <YAxis type="category" dataKey="name" tick={{ fill: '#a1a1aa', fontSize: 10 }} axisLine={false} tickLine={false} width={100} />
              <Tooltip content={<CustomTooltip />} />
              <Bar dataKey="lines" fill="#06b6d4" radius={[0, 4, 4, 0]} barSize={14} />
            </BarChart>
          </ResponsiveContainer>
        </ChartSection>

        {/* Plugin Features Matrix */}
        <ChartSection
          title="Plugin Feature Matrix"
          description="Component types per plugin (commands, agents, skills, hooks)"
        >
          <ResponsiveContainer width="100%" height={260}>
            <BarChart
              data={pluginMetrics.slice(0, 8)}
              margin={{ left: 10, right: 10, top: 5, bottom: 5 }}
            >
              <XAxis dataKey="name" tick={{ fill: '#71717a', fontSize: 9 }} axisLine={{ stroke: '#27272a' }} interval={0} angle={-25} textAnchor="end" height={60} />
              <YAxis tick={{ fill: '#71717a', fontSize: 11 }} axisLine={{ stroke: '#27272a' }} />
              <Tooltip content={<CustomTooltip />} />
              <Bar dataKey="commands" stackId="a" fill="#3b82f6" name="Commands" />
              <Bar dataKey="agents" stackId="a" fill="#8b5cf6" name="Agents" />
              <Bar dataKey="skills" stackId="a" fill="#06b6d4" name="Skills" />
              <Bar dataKey="hooks" stackId="a" fill="#f59e0b" name="Hooks" />
            </BarChart>
          </ResponsiveContainer>
        </ChartSection>
      </div>

      {/* Programmable Lifecycle Section */}
      <div className="mt-8 rounded-xl border border-zinc-800 bg-zinc-900/30 p-6">
        <div className="flex items-center gap-2 mb-4">
          <Workflow className="h-5 w-5 text-emerald-400" />
          <h2 className="text-lg font-bold text-zinc-100">Programmable Lifecycle</h2>
          <span className="rounded bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-400">Phase 6</span>
        </div>
        <p className="text-sm text-zinc-400 mb-4">
          Claude Code exposes 8 distinct approaches to programmatic lifecycle management, from simple CLI piping to full multi-agent orchestration via channels.
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { title: '8 Approaches', desc: 'CLI automation, Agent SDK, plugins, hooks, channels, MCP, config watching, and CI/CD orchestration.' },
            { title: '25 Hook Events', desc: 'Full lifecycle interception with PreToolUse, PostToolUse, Stop, SessionStart, ConfigChange, and 20 more events.' },
            { title: '60+ CLI Flags', desc: 'Print mode, bare mode, stream-json, structured output via --json-schema, tool restrictions, and session management.' },
            { title: '2 SDK Languages', desc: 'TypeScript (@anthropic-ai/claude-agent-sdk) and Python (claude-agent-sdk) with full streaming and tool approval callbacks.' },
          ].map((item) => (
            <div key={item.title} className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-4">
              <h3 className="text-sm font-semibold text-emerald-400">{item.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-zinc-500">{item.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Key Findings Section */}
      <div className="mt-8 rounded-xl border border-zinc-800 bg-zinc-900/30 p-6">
        <h2 className="text-lg font-bold text-zinc-100 mb-4">Surprising Discoveries</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[
            { title: 'React Compiler in Production', desc: 'Uses React Compiler (formerly React Forget) for automatic memoization across the entire terminal UI -- one of the earliest large-scale production deployments.' },
            { title: '224 Symbol.dispose', desc: 'Extensive use of TC39\'s Explicit Resource Management proposal, suggesting aggressive adoption of `using` declarations for async cleanup.' },
            { title: '"Tengu" Security Layer', desc: 'The bash security layer uses the internal codename "Tengu" with obfuscated feature flags like tengu_cobalt_frost, suggesting active A/B experimentation.' },
            { title: 'Voice Input Built-in', desc: 'Vendored audio-capture native module enables microphone access directly from the CLI -- voice input baked into the architecture.' },
            { title: 'Two-Tier AI Safety', desc: 'In auto mode, two Claude instances evaluate every tool call -- the main model decides what to do, a secondary classifier decides if it should be allowed.' },
            { title: 'Hiring Easter Egg', desc: 'Line 6 of cli.js: "Want to see the unminified source? We\'re hiring!" -- both a recruiting tactic and candid acknowledgment the source is closed.' },
          ].map((finding) => (
            <div key={finding.title} className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-4">
              <h3 className="text-sm font-semibold text-zinc-200">{finding.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-zinc-500">{finding.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
