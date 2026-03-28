import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeRaw from 'rehype-raw'
import rehypeHighlight from 'rehype-highlight'
import MermaidDiagram from './MermaidDiagram'
import type { Components } from 'react-markdown'

interface MarkdownRendererProps {
  content: string
}

export default function MarkdownRenderer({ content }: MarkdownRendererProps) {
  const components: Components = {
    // Handle code blocks - detect mermaid and render as diagrams
    code(props) {
      const { children, className, ...rest } = props
      const match = /language-(\w+)/.exec(className || '')
      const lang = match ? match[1] : null

      if (lang === 'mermaid') {
        return <MermaidDiagram chart={String(children).replace(/\n$/, '')} />
      }

      // Inline code
      if (!className) {
        return <code {...rest} className={className}>{children}</code>
      }

      // Block code - let rehype-highlight handle it
      return (
        <code {...rest} className={className}>
          {children}
        </code>
      )
    },
    // Make tables scrollable
    table(props) {
      return (
        <div className="overflow-x-auto">
          <table {...props} />
        </div>
      )
    },
    // Add anchor links to headings
    h1(props) {
      const { children, ...rest } = props
      const id = typeof children === 'string'
        ? children.toLowerCase().replace(/[^\w\s-]/g, '').replace(/\s+/g, '-')
        : undefined
      return <h1 id={id} {...rest}>{children}</h1>
    },
    h2(props) {
      const { children, ...rest } = props
      const id = typeof children === 'string'
        ? children.toLowerCase().replace(/[^\w\s-]/g, '').replace(/\s+/g, '-')
        : undefined
      return <h2 id={id} {...rest}>{children}</h2>
    },
    h3(props) {
      const { children, ...rest } = props
      const id = typeof children === 'string'
        ? children.toLowerCase().replace(/[^\w\s-]/g, '').replace(/\s+/g, '-')
        : undefined
      return <h3 id={id} {...rest}>{children}</h3>
    },
  }

  return (
    <div className="prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeRaw, rehypeHighlight]}
        components={components}
      >
        {content}
      </ReactMarkdown>
    </div>
  )
}
