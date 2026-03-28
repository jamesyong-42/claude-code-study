import { Menu, Terminal, GitBranch, Package } from 'lucide-react'

interface TopBarProps {
  onMenuToggle: () => void
}

export default function TopBar({ onMenuToggle }: TopBarProps) {
  return (
    <header className="flex h-14 shrink-0 items-center border-b border-zinc-800 bg-zinc-950/80 px-4 backdrop-blur-sm">
      <button
        onClick={onMenuToggle}
        className="mr-3 rounded-md p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 lg:hidden"
      >
        <Menu className="h-5 w-5" />
      </button>

      <div className="flex items-center gap-2">
        <Terminal className="h-5 w-5 text-blue-400" />
        <h1 className="text-sm font-semibold text-zinc-100">
          Claude Code Research Study
        </h1>
      </div>

      <div className="ml-auto flex items-center gap-3">
        <span className="hidden items-center gap-1.5 rounded-full bg-blue-500/10 px-2.5 py-1 text-xs font-medium text-blue-400 sm:flex">
          <Package className="h-3 w-3" />
          v2.1.83
        </span>
        <span className="hidden items-center gap-1.5 rounded-full bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-400 sm:flex">
          <GitBranch className="h-3 w-3" />
          57 MB Package
        </span>
        <span className="hidden items-center gap-1.5 rounded-full bg-purple-500/10 px-2.5 py-1 text-xs font-medium text-purple-400 md:flex">
          0 Dependencies
        </span>
      </div>
    </header>
  )
}
