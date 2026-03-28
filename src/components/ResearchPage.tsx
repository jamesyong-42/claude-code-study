import { useState } from 'react'
import MarkdownRenderer from './MarkdownRenderer'

interface Section {
  id: string
  title: string
  content: string
}

interface ResearchPageProps {
  title: string
  phase: string
  description: string
  sections: Section[]
}

export default function ResearchPage({ title, phase, description, sections }: ResearchPageProps) {
  const [activeTab, setActiveTab] = useState(0)

  return (
    <div>
      {/* Page header */}
      <div className="mb-6">
        <div className="flex items-center gap-2 text-xs font-medium text-blue-400 mb-1">
          <span className="rounded bg-blue-500/10 px-2 py-0.5">{phase}</span>
        </div>
        <h1 className="text-2xl font-bold text-zinc-100 tracking-tight">{title}</h1>
        <p className="mt-1 text-sm text-zinc-400">{description}</p>
      </div>

      {/* Tab navigation */}
      {sections.length > 1 && (
        <div className="mb-6 flex gap-1 overflow-x-auto border-b border-zinc-800 pb-px">
          {sections.map((section, i) => (
            <button
              key={section.id}
              onClick={() => setActiveTab(i)}
              className={`shrink-0 rounded-t-lg px-4 py-2 text-sm font-medium transition-colors ${
                activeTab === i
                  ? 'border-b-2 border-blue-400 bg-zinc-900/50 text-blue-400'
                  : 'text-zinc-500 hover:bg-zinc-900/30 hover:text-zinc-300'
              }`}
            >
              {section.title}
            </button>
          ))}
        </div>
      )}

      {/* Content */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/30 p-6 lg:p-8">
        <MarkdownRenderer content={sections[activeTab]?.content || ''} />
      </div>
    </div>
  )
}
