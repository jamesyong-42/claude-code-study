import ResearchPage from '../components/ResearchPage'
import permissionMd from '@research/03-features/permission-security.md?raw'
import hooksMd from '@research/03-features/hooks-plugins.md?raw'
import memoryMd from '@research/03-features/memory-context.md?raw'
import ideMd from '@research/03-features/ide-integrations.md?raw'
import configMd from '@research/03-features/configuration-settings.md?raw'

const sections = [
  { id: 'permission', title: 'Permission & Security', content: permissionMd },
  { id: 'hooks', title: 'Hooks & Plugins', content: hooksMd },
  { id: 'memory', title: 'Memory & Context', content: memoryMd },
  { id: 'ide', title: 'IDE Integrations', content: ideMd },
  { id: 'config', title: 'Configuration', content: configMd },
]

export default function FeaturesPage() {
  return (
    <ResearchPage
      title="Security, Plugins, Memory & IDE"
      phase="Phase 3 -- Features"
      description="Permission model, hook system, memory management, IDE integrations, and configuration."
      sections={sections}
    />
  )
}
