import { NavLink } from 'react-router-dom'
import {
  LayoutDashboard,
  FolderTree,
  Cpu,
  Shield,
  BarChart3,
  Layers,
  X,
  Terminal,
  Workflow,
} from 'lucide-react'

interface SidebarProps {
  onClose: () => void
}

const navItems = [
  {
    label: 'Dashboard',
    path: '/',
    icon: LayoutDashboard,
    phase: null,
  },
  {
    label: 'Structure',
    path: '/structure',
    icon: FolderTree,
    phase: 'Phase 1',
    sub: ['Monorepo & Packages', 'Tech Stack', 'Build & CI Pipeline'],
  },
  {
    label: 'Architecture',
    path: '/architecture',
    icon: Cpu,
    phase: 'Phase 2',
    sub: ['CLI Entry Flow', 'Core Runtime', 'Tool System', 'Provider Layer'],
  },
  {
    label: 'Features',
    path: '/features',
    icon: Shield,
    phase: 'Phase 3',
    sub: ['Permission & Security', 'Hooks & Plugins', 'Memory & Context', 'IDE Integrations', 'Configuration'],
  },
  {
    label: 'Code Quality',
    path: '/code-quality',
    icon: BarChart3,
    phase: 'Phase 4',
    sub: ['Design Patterns', 'Testing Strategy', 'Code Metrics'],
  },
  {
    label: 'Synthesis',
    path: '/synthesis',
    icon: Layers,
    phase: 'Phase 5',
    sub: ['Executive Summary', 'Cross-Cutting Analysis'],
  },
  {
    label: 'Lifecycle',
    path: '/lifecycle',
    icon: Workflow,
    phase: 'Phase 6',
    sub: ['Approaches Matrix', 'CLI Automation', 'Agent SDK', 'Plugin System', 'Hooks & Lifecycle', 'Channels', 'MCP Integration', 'Config & File Watch', 'GitHub Actions / CI'],
  },
]

export default function Sidebar({ onClose }: SidebarProps) {
  return (
    <nav className="flex h-full flex-col border-r border-zinc-800 bg-zinc-925">
      {/* Header */}
      <div className="flex h-14 items-center justify-between border-b border-zinc-800 px-4">
        <div className="flex items-center gap-2">
          <Terminal className="h-5 w-5 text-blue-400" />
          <span className="text-sm font-bold text-zinc-100">claude-code</span>
        </div>
        <button
          onClick={onClose}
          className="rounded-md p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation */}
      <div className="flex-1 overflow-y-auto px-3 py-4">
        <ul className="space-y-1">
          {navItems.map((item) => (
            <li key={item.path}>
              <NavLink
                to={item.path}
                end={item.path === '/'}
                onClick={onClose}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-blue-500/10 text-blue-400'
                      : 'text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-200'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <item.icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-blue-400' : 'text-zinc-500'}`} />
                    <div className="flex flex-1 items-center justify-between">
                      <span>{item.label}</span>
                      {item.phase && (
                        <span className={`text-[10px] font-normal ${isActive ? 'text-blue-400/60' : 'text-zinc-600'}`}>
                          {item.phase}
                        </span>
                      )}
                    </div>
                  </>
                )}
              </NavLink>
              {/* Sub-items */}
              {item.sub && (
                <ul className="ml-9 mt-0.5 space-y-0.5">
                  {item.sub.map((subItem) => (
                    <li key={subItem}>
                      <span className="block py-0.5 text-xs text-zinc-600">
                        {subItem}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </div>

      {/* Footer */}
      <div className="border-t border-zinc-800 px-4 py-3">
        <p className="text-[10px] text-zinc-600">
          Reverse-engineering study of<br />
          @anthropic-ai/claude-code
        </p>
        <p className="mt-1 text-[10px] text-zinc-700">
          March 2026
        </p>
      </div>
    </nav>
  )
}
