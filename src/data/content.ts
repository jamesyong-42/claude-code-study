// This file imports all markdown content at build time using Vite's ?raw imports
// Each phase maps to a set of markdown documents

export interface DocSection {
  id: string;
  title: string;
  content: string;
}

export interface PhaseData {
  id: string;
  title: string;
  shortTitle: string;
  phase: string;
  icon: string;
  description: string;
  sections: DocSection[];
}

// We use dynamic imports with ?raw to embed markdown at build time
// These will be loaded in the page components
export const phases: Omit<PhaseData, 'sections'>[] = [
  {
    id: 'structure',
    title: 'Monorepo, Tech Stack & Build Pipeline',
    shortTitle: 'Structure',
    phase: 'Phase 1',
    icon: 'FolderTree',
    description: 'Repository structure, npm package anatomy, plugin ecosystem, and CI/CD pipeline.',
  },
  {
    id: 'architecture',
    title: 'CLI Flow, Runtime & Provider Layer',
    shortTitle: 'Architecture',
    phase: 'Phase 2',
    icon: 'Cpu',
    description: 'Entry points, conversation loop, tool system, streaming, and multi-provider API layer.',
  },
  {
    id: 'features',
    title: 'Security, Plugins, Memory & IDE',
    shortTitle: 'Features',
    phase: 'Phase 3',
    icon: 'Shield',
    description: 'Permission model, hook system, memory management, IDE integrations, and configuration.',
  },
  {
    id: 'code-quality',
    title: 'Patterns, Testing & Metrics',
    shortTitle: 'Code Quality',
    phase: 'Phase 4',
    icon: 'BarChart3',
    description: 'Design patterns, testing strategy, and quantitative code metrics.',
  },
  {
    id: 'synthesis',
    title: 'Cross-Cutting Analysis',
    shortTitle: 'Synthesis',
    phase: 'Phase 5',
    icon: 'Layers',
    description: 'End-to-end data flows, architectural decisions, and strategic analysis.',
  },
  {
    id: 'lifecycle',
    title: 'Programmable Lifecycle Management',
    shortTitle: 'Lifecycle',
    phase: 'Phase 6',
    icon: 'Workflow',
    description: '8 approaches to programmatic control: CLI automation, Agent SDK, plugins, hooks, channels, MCP, config watching, and CI/CD orchestration.',
  },
];
