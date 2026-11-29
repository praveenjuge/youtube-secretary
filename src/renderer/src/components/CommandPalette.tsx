import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus, Video, Search, ChevronRight } from 'vadivam-react'
import { api, useData } from '../api'
import { NAV, type Nav } from '../App'

interface Item {
  key: string
  label: string
  hint: string
  icon: React.JSX.Element
  run: () => void | Promise<void>
}

/** ⌘K: jump to any page or video, or capture an idea without leaving the keyboard. */
export function CommandPalette({ nav, onClose }: { nav: Nav; onClose: () => void }): React.JSX.Element {
  const { data: videos } = useData(() => api.listVideos(), ['videos'])
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => input.current?.focus(), [])

  const items = useMemo<Item[]>(() => {
    const needle = q.trim().toLowerCase()
    const pages: Item[] = NAV.filter((n) => !needle || n.label.toLowerCase().includes(needle)).map((n) => {
      const Icon = n.icon
      return { key: `p-${n.page}`, label: n.label, hint: 'Go to', icon: <Icon />, run: () => nav.go({ page: n.page }) }
    })
    const vids: Item[] = (videos ?? [])
      .filter((v) => needle && v.title.toLowerCase().includes(needle))
      .slice(0, 8)
      .map((v) => ({ key: v.id, label: v.title, hint: v.kind === 'short' ? 'Short' : 'Video', icon: <Video />, run: () => nav.go({ page: 'video', id: v.id }) }))
    const actions: Item[] = needle
      ? [
          { key: 'idea-long', label: `New idea: “${q.trim()}”`, hint: 'Long', icon: <Plus />, run: async () => void (await api.addIdea(q.trim(), 'long')) },
          { key: 'idea-short', label: `New Short idea: “${q.trim()}”`, hint: 'Short', icon: <Plus />, run: async () => void (await api.addIdea(q.trim(), 'short')) }
        ]
      : []
    return [...pages, ...vids, ...actions]
  }, [q, videos, nav])

  useEffect(() => setSel(0), [q])

  const choose = async (i: Item | undefined): Promise<void> => {
    if (!i) return
    await i.run()
    onClose()
  }

  return (
    <div className="palette-backdrop" onMouseDown={onClose}>
      <div className="palette" onMouseDown={(e) => e.stopPropagation()} data-testid="palette">
        <div className="row palette-input">
          <Search />
          <input
            ref={input}
            value={q}
            placeholder="Search pages and videos, or type an idea"
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose()
              if (e.key === 'ArrowDown') (e.preventDefault(), setSel((s) => Math.min(items.length - 1, s + 1)))
              if (e.key === 'ArrowUp') (e.preventDefault(), setSel((s) => Math.max(0, s - 1)))
              if (e.key === 'Enter') void choose(items[sel])
            }}
          />
        </div>
        <div className="palette-list">
          {items.map((i, idx) => (
            <button key={i.key} className={`palette-item ${idx === sel ? 'on' : ''}`} onMouseEnter={() => setSel(idx)} onClick={() => void choose(i)}>
              <span className="icon">{i.icon}</span>
              <span className="label">{i.label}</span>
              <span className="muted tiny">{i.hint}</span>
              <ChevronRight size={14} />
            </button>
          ))}
          {items.length === 0 && <div className="muted tiny" style={{ padding: 12 }}>No matches</div>}
        </div>
      </div>
    </div>
  )
}
