import ResearchPage from '../components/ResearchPage'
import monorepoMd from '@research/01-structure/monorepo-packages.md?raw'
import techStackMd from '@research/01-structure/tech-stack.md?raw'
import buildCiMd from '@research/01-structure/build-ci-pipeline.md?raw'

const sections = [
  { id: 'monorepo', title: 'Monorepo & Packages', content: monorepoMd },
  { id: 'tech-stack', title: 'Tech Stack', content: techStackMd },
  { id: 'build-ci', title: 'Build & CI Pipeline', content: buildCiMd },
]

export default function StructurePage() {
  return (
    <ResearchPage
      title="Monorepo, Tech Stack & Build Pipeline"
      phase="Phase 1 -- Structure"
      description="Repository structure, npm package anatomy, plugin ecosystem, and CI/CD pipeline."
      sections={sections}
    />
  )
}
