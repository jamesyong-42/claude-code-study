import { useEffect, useRef, useState } from 'react'
import mermaid from 'mermaid'

mermaid.initialize({
  startOnLoad: false,
  theme: 'dark',
  themeVariables: {
    primaryColor: '#3b82f6',
    primaryTextColor: '#e4e4e7',
    primaryBorderColor: '#3f3f46',
    lineColor: '#71717a',
    secondaryColor: '#27272a',
    tertiaryColor: '#18181b',
    background: '#18181b',
    mainBkg: '#27272a',
    nodeBorder: '#3f3f46',
    clusterBkg: '#1c1c1f',
    clusterBorder: '#3f3f46',
    titleColor: '#fafafa',
    edgeLabelBackground: '#27272a',
    actorBkg: '#27272a',
    actorBorder: '#3f3f46',
    actorTextColor: '#e4e4e7',
    actorLineColor: '#71717a',
    signalColor: '#71717a',
    signalTextColor: '#e4e4e7',
    labelBoxBkgColor: '#27272a',
    labelBoxBorderColor: '#3f3f46',
    labelTextColor: '#e4e4e7',
    loopTextColor: '#a1a1aa',
    noteBorderColor: '#3f3f46',
    noteBkgColor: '#27272a',
    noteTextColor: '#d4d4d8',
    activationBorderColor: '#3b82f6',
    activationBkgColor: '#1e3a5f',
    sequenceNumberColor: '#fafafa',
    sectionBkgColor: '#1c1c1f',
    altSectionBkgColor: '#18181b',
    sectionBkgColor2: '#27272a',
    taskBorderColor: '#3f3f46',
    taskBkgColor: '#27272a',
    taskTextColor: '#e4e4e7',
    taskTextLightColor: '#e4e4e7',
    taskTextOutsideColor: '#e4e4e7',
    activeTaskBorderColor: '#3b82f6',
    activeTaskBkgColor: '#1e3a5f',
    gridColor: '#3f3f46',
    doneTaskBkgColor: '#27272a',
    doneTaskBorderColor: '#3f3f46',
    critBorderColor: '#ef4444',
    critBkgColor: '#451a1a',
    todayLineColor: '#3b82f6',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  flowchart: {
    curve: 'basis',
    padding: 15,
    htmlLabels: true,
  },
  sequence: {
    diagramMarginX: 15,
    diagramMarginY: 15,
    actorMargin: 60,
    width: 150,
    height: 40,
    boxMargin: 10,
    boxTextMargin: 5,
    noteMargin: 10,
    messageMargin: 30,
  },
})

let mermaidCounter = 0

interface MermaidDiagramProps {
  chart: string
}

export default function MermaidDiagram({ chart }: MermaidDiagramProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [svg, setSvg] = useState<string>('')
  const [error, setError] = useState<string | null>(null)
  const idRef = useRef(`mermaid-${++mermaidCounter}`)

  useEffect(() => {
    let cancelled = false

    async function render() {
      try {
        const { svg: renderedSvg } = await mermaid.render(idRef.current, chart.trim())
        if (!cancelled) {
          setSvg(renderedSvg)
          setError(null)
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Failed to render diagram')
          // Clean up any leftover error elements mermaid might create
          const errorEl = document.getElementById('d' + idRef.current)
          if (errorEl) errorEl.remove()
        }
      }
    }

    render()

    return () => {
      cancelled = true
    }
  }, [chart])

  if (error) {
    return (
      <div className="mermaid-container">
        <pre className="text-xs text-zinc-500 overflow-x-auto">{chart.trim()}</pre>
        <p className="mt-2 text-xs text-amber-500">Diagram rendering unavailable</p>
      </div>
    )
  }

  return (
    <div
      ref={containerRef}
      className="mermaid-container"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}
