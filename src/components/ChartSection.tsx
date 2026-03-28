import { ReactNode } from 'react'

interface ChartSectionProps {
  title: string
  description?: string
  children: ReactNode
}

export default function ChartSection({ title, description, children }: ChartSectionProps) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5">
      <div className="mb-4">
        <h3 className="text-sm font-semibold text-zinc-100">{title}</h3>
        {description && (
          <p className="mt-1 text-xs text-zinc-500">{description}</p>
        )}
      </div>
      <div className="min-h-[240px]">
        {children}
      </div>
    </div>
  )
}
