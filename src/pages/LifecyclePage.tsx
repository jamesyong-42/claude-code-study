import ResearchPage from '../components/ResearchPage'
import approachesMatrixMd from '@research/06-programmable-lifecycle/00-overview/approaches-matrix.md?raw'
import cliAutomationMd from '@research/06-programmable-lifecycle/01-cli-automation/cli-automation.md?raw'
import agentSdkMd from '@research/06-programmable-lifecycle/02-agent-sdk/agent-sdk.md?raw'
import pluginSystemMd from '@research/06-programmable-lifecycle/03-plugin-system/plugin-system.md?raw'
import hooksLifecycleMd from '@research/06-programmable-lifecycle/04-hooks-lifecycle/hooks-lifecycle.md?raw'
import channelsMd from '@research/06-programmable-lifecycle/05-channels/channels.md?raw'
import mcpIntegrationMd from '@research/06-programmable-lifecycle/06-mcp-integration/mcp-integration.md?raw'
import configWatchMd from '@research/06-programmable-lifecycle/07-config-watch/config-watch.md?raw'
import githubActionsMd from '@research/06-programmable-lifecycle/08-github-actions/github-actions-cicd.md?raw'

const sections = [
  { id: 'approaches-matrix', title: 'Approaches Matrix', content: approachesMatrixMd },
  { id: 'cli-automation', title: 'CLI Automation', content: cliAutomationMd },
  { id: 'agent-sdk', title: 'Agent SDK', content: agentSdkMd },
  { id: 'plugin-system', title: 'Plugin System', content: pluginSystemMd },
  { id: 'hooks-lifecycle', title: 'Hooks & Lifecycle', content: hooksLifecycleMd },
  { id: 'channels', title: 'Channels', content: channelsMd },
  { id: 'mcp-integration', title: 'MCP Integration', content: mcpIntegrationMd },
  { id: 'config-watch', title: 'Config & File Watch', content: configWatchMd },
  { id: 'github-actions', title: 'GitHub Actions / CI', content: githubActionsMd },
]

export default function LifecyclePage() {
  return (
    <ResearchPage
      title="Programmable Lifecycle Management"
      phase="Phase 6 -- Programmable Lifecycle"
      description="8 approaches to programmatic control: CLI automation, Agent SDK, plugins, hooks, channels, MCP, config watching, and CI/CD orchestration."
      sections={sections}
    />
  )
}
