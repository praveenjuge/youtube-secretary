import { Fragment } from 'react'

/** Tiny renderer for the short markdown Claude writes in reports: headings, bullets, bold, italics. */
function inline(text: string): React.ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? (
      <strong key={i}>{part.slice(2, -2)}</strong>
    ) : part.length > 2 && part.startsWith('*') && part.endsWith('*') ? (
      <em key={i}>{part.slice(1, -1)}</em>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    )
  )
}

export function Markdown({ text }: { text: string }): React.JSX.Element {
  const blocks: React.JSX.Element[] = []
  let list: string[] = []
  const flush = (): void => {
    if (list.length) blocks.push(<ul key={blocks.length} style={{ paddingLeft: 18, margin: '4px 0 10px' }}>{list.map((l, i) => <li key={i}>{inline(l)}</li>)}</ul>)
    list = []
  }
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (/^[-*]\s+/.test(line)) {
      list.push(line.replace(/^[-*]\s+/, ''))
      continue
    }
    if (/^\d+\.\s+/.test(line)) {
      list.push(line.replace(/^\d+\.\s+/, ''))
      continue
    }
    flush()
    if (!line) continue
    const h = /^(#{1,4})\s+(.*)$/.exec(line)
    if (h) blocks.push(<div key={blocks.length} style={{ fontWeight: 600, fontSize: h[1].length <= 2 ? 15 : 13, margin: '10px 0 4px' }}>{inline(h[2])}</div>)
    else blocks.push(<p key={blocks.length} style={{ margin: '4px 0 8px' }}>{inline(line)}</p>)
  }
  flush()
  return <div>{blocks}</div>
}
