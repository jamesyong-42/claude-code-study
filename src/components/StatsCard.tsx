import { type LucideIcon } from 'lucide-react'

interface StatsCardProps {
  icon: LucideIcon
  label: string
  value: string | number
  detail?: string
  color?: string
}

export default function StatsCard({ icon: Icon, label, value, detail, color = 'blue' }: StatsCardProps) {
  const colorMap: Record<string, { bg: string; text: string; icon: string }> = {
    blue: { bg: 'bg-blue-500/10', text: 'text-blue-400', icon: 'text-blue-400' },
    purple: { bg: 'bg-purple-500/10', text: 'text-purple-400', icon: 'text-purple-400' },
    cyan: { bg: 'bg-cyan-500/10', text: 'text-cyan-400', icon: 'text-cyan-400' },
    green: { bg: 'bg-emerald-500/10', text: 'text-emerald-400', icon: 'text-emerald-400' },
    amber: { bg: 'bg-amber-500/10', text: 'text-amber-400', icon: 'text-amber-400' },
    red: { bg: 'bg-red-500/10', text: 'text-red-400', icon: 'text-red-400' },
    zinc: { bg: 'bg-zinc-800', text: 'text-zinc-300', icon: 'text-zinc-400' },
  }

  const c = colorMap[color] || colorMap.blue

  return (
    <div className="group rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 transition-colors hover:border-zinc-700 hover:bg-zinc-900">
      <div className="flex items-start justify-between">
        <div className={`rounded-lg ${c.bg} p-2`}>
          <Icon className={`h-4 w-4 ${c.icon}`} />
        </div>
      </div>
      <div className="mt-3">
        <p className="text-2xl font-bold tracking-tight text-zinc-100">{value}</p>
        <p className="mt-0.5 text-sm text-zinc-400">{label}</p>
        {detail && (
          <p className={`mt-1 text-xs ${c.text}`}>{detail}</p>
        )}
      </div>
    </div>
  )
}
