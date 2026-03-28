import ResearchPage from '../components/ResearchPage'
import patternsMd from '@research/04-code-quality/design-patterns.md?raw'
import testingMd from '@research/04-code-quality/testing-strategy.md?raw'
import metricsMd from '@research/04-code-quality/code-metrics.md?raw'

const sections = [
  { id: 'patterns', title: 'Design Patterns', content: patternsMd },
  { id: 'testing', title: 'Testing Strategy', content: testingMd },
  { id: 'metrics', title: 'Code Metrics', content: metricsMd },
]

export default function CodeQualityPage() {
  return (
    <ResearchPage
      title="Patterns, Testing & Metrics"
      phase="Phase 4 -- Code Quality"
      description="Design patterns, testing strategy, and quantitative code metrics."
      sections={sections}
    />
  )
}
