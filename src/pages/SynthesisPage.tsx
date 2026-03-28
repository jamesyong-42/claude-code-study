import ResearchPage from '../components/ResearchPage'
import summaryMd from '@research/05-synthesis/executive-summary.md?raw'
import crossCuttingMd from '@research/05-synthesis/cross-cutting-analysis.md?raw'

const sections = [
  { id: 'summary', title: 'Executive Summary', content: summaryMd },
  { id: 'cross-cutting', title: 'Cross-Cutting Analysis', content: crossCuttingMd },
]

export default function SynthesisPage() {
  return (
    <ResearchPage
      title="Cross-Cutting Analysis"
      phase="Phase 5 -- Synthesis"
      description="End-to-end data flows, architectural decisions, and strategic analysis."
      sections={sections}
    />
  )
}
