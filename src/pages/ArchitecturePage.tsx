import ResearchPage from '../components/ResearchPage'
import cliEntryMd from '@research/02-architecture/cli-entry-flow.md?raw'
import coreRuntimeMd from '@research/02-architecture/core-runtime.md?raw'
import toolSystemMd from '@research/02-architecture/tool-system.md?raw'
import providerMd from '@research/02-architecture/provider-api-layer.md?raw'

const sections = [
  { id: 'cli-entry', title: 'CLI Entry Flow', content: cliEntryMd },
  { id: 'core-runtime', title: 'Core Runtime', content: coreRuntimeMd },
  { id: 'tool-system', title: 'Tool System', content: toolSystemMd },
  { id: 'provider', title: 'Provider Layer', content: providerMd },
]

export default function ArchitecturePage() {
  return (
    <ResearchPage
      title="CLI Flow, Runtime & Provider Layer"
      phase="Phase 2 -- Architecture"
      description="Entry points, conversation loop, tool system, streaming, and multi-provider API layer."
      sections={sections}
    />
  )
}
