import { Sparkles, Kanban, CalendarDays, Clapperboard } from 'vadivam-react'
import { PlanDay } from '../components/PlanDay'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Stage, Video } from '@shared/types'
import { STAGES, STAGE_LABELS } from '@shared/types'
import type { IdeaSuggestion } from '@shared/api'
import { api, useData, cleanError } from '../api'
import type { Nav } from '../App'

const dayKey = (d: Date): string => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`

export function Pipeline({ nav }: { nav: Nav }): React.JSX.Element {
  const { data: videos } = useData(() => api.listVideos(), ['videos'])
  const [view, setView] = useState<'board' | 'calendar'>('board')
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<'long' | 'short'>('long')
  const [ideas, setIdeas] = useState<IdeaSuggestion[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [planning, setPlanning] = useState(false)
  const ideaInput = useRef<HTMLInputElement>(null)
  // Menu commands: File › New Idea (⌘N) and Plan Recording Day (⇧⌘R).
  useEffect(() => {
    if (nav.route.id === 'new-idea') ideaInput.current?.focus()
    if (nav.route.id === 'plan-day') setPlanning(true)
  }, [nav.route])

  const add = async (): Promise<void> => {
    if (!title.trim()) return
    await api.addIdea(title.trim(), kind)
    setTitle('')
  }

  const suggest = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      setIdeas(await api.suggestIdeas())
    } catch (e) {
      setError(cleanError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="toolbar">
        <h1>Pipeline</h1>
        <div className="segmented">
          <button className={view === 'board' ? 'on' : ''} onClick={() => setView('board')}>
            <Kanban size={14} /> Board
          </button>
          <button className={view === 'calendar' ? 'on' : ''} onClick={() => setView('calendar')} data-testid="view-calendar">
            <CalendarDays size={14} /> Calendar
          </button>
        </div>
        <div className="spacer" />
        <input
          className="input"
          style={{ width: 260 }}
          placeholder="New idea… (press Enter)"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
          ref={ideaInput}
          data-testid="new-idea"
        />
        <select className="select" style={{ width: 90 }} value={kind} onChange={(e) => setKind(e.target.value as 'long' | 'short')}>
          <option value="long">Long</option>
          <option value="short">Short</option>
        </select>
        <button className="btn" onClick={() => setPlanning(true)} data-testid="plan-day-open">
          <Clapperboard /> Plan recording day
        </button>
        <button className="btn" onClick={suggest} disabled={busy} data-testid="suggest-ideas">
          <Sparkles />
          {busy ? 'Thinking…' : 'Suggest ideas'}
        </button>
      </div>
      <div className="content">
        {error && <div className="error">{error}</div>}
        {ideas && (
          <div className="card" style={{ marginBottom: 16 }} data-testid="idea-suggestions">
            <div className="row">
              <h3 style={{ margin: 0 }}>Ideas from Claude</h3>
              <span style={{ flex: 1 }} />
              <button className="btn ghost small" onClick={() => setIdeas(null)}>
                Close
              </button>
            </div>
            {ideas.map((i) => (
              <div key={i.title} className="row" style={{ padding: '6px 0', borderTop: '1px solid var(--line)' }}>
                <span className="pill">{i.kind === 'short' ? 'Short' : 'Long'}</span>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 500 }}>{i.title}</div>
                  <div className="tiny muted">{i.why}</div>
                </div>
                <button
                  className="btn small"
                  onClick={async () => {
                    await api.addIdea(i.title, i.kind, i.why)
                    setIdeas((xs) => xs?.filter((x) => x !== i) ?? null)
                  }}
                >
                  Add
                </button>
              </div>
            ))}
          </div>
        )}
        {planning && <PlanDay videos={videos ?? []} onClose={() => setPlanning(false)} />}
        {view === 'board' ? <Board videos={videos ?? []} nav={nav} /> : <Calendar videos={videos ?? []} nav={nav} />}
      </div>
    </>
  )
}

function Board({ videos, nav }: { videos: Video[]; nav: Nav }): React.JSX.Element {
  const [over, setOver] = useState<Stage | null>(null)
  const cutoff = Date.now() - 30 * 86_400_000
  const cols = useMemo(() => {
    const map = Object.fromEntries(STAGES.map((s) => [s, [] as Video[]])) as Record<Stage, Video[]>
    for (const v of videos) {
      // Keep the board about current work: old published videos live in the Library.
      if (v.stage === 'published' && v.youtubeId && new Date(v.publishedAt ?? 0).getTime() < cutoff) continue
      map[v.stage].push(v)
    }
    return map
  }, [videos, cutoff])

  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${STAGES.length}, minmax(0, 1fr))`, gap: 10, minHeight: 400 }} data-testid="board">
      {STAGES.map((s) => (
        <div
          key={s}
          onDragOver={(e) => {
            e.preventDefault()
            setOver(s)
          }}
          onDragLeave={() => setOver(null)}
          onDrop={(e) => {
            setOver(null)
            const id = e.dataTransfer.getData('text/plain')
            if (id) void api.updateVideo(id, { stage: s })
          }}
          style={{ background: over === s ? 'var(--accent-soft)' : 'var(--bg-2)', borderRadius: 10, padding: 8 }}
          data-testid={`col-${s}`}
        >
          <div className="row tiny" style={{ fontWeight: 600, padding: '2px 4px 8px' }}>
            {STAGE_LABELS[s]} <span className="muted">{cols[s].length}</span>
          </div>
          <div className="stack" style={{ gap: 6 }}>
            {cols[s].map((v) => (
              <div
                key={v.id}
                className="card"
                draggable
                onDragStart={(e) => e.dataTransfer.setData('text/plain', v.id)}
                onClick={() => nav.go({ page: 'video', id: v.id })}
                onContextMenu={(e) => (e.preventDefault(), api.videoMenu(v.id))}
                style={{ padding: '8px 10px', cursor: 'grab' }}
              >
                <div style={{ fontWeight: 500, fontSize: 12 }}>{v.title || 'Untitled'}</div>
                <div className="row tiny muted" style={{ marginTop: 4 }}>
                  <span className={`pill ${v.kind === 'short' ? 'orange' : ''}`}>{v.kind === 'short' ? 'Short' : 'Long'}</span>
                  {v.transcriptStatus === 'running' && <span>transcribing…</span>}
                  {v.scheduledAt && <span>{new Date(v.scheduledAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

function Calendar({ videos, nav }: { videos: Video[]; nav: Nav }): React.JSX.Element {
  const [month, setMonth] = useState(() => {
    const d = new Date()
    return new Date(d.getFullYear(), d.getMonth(), 1)
  })
  const byDay = useMemo(() => {
    const m = new Map<string, Video[]>()
    for (const v of videos) {
      const iso = v.publishedAt ?? v.scheduledAt
      if (!iso) continue
      if (v.youtubeId && v.privacy !== 'public' && v.stage === 'published') continue
      const k = dayKey(new Date(iso))
      m.set(k, [...(m.get(k) ?? []), v])
    }
    return m
  }, [videos])

  const start = new Date(month)
  start.setDate(1 - ((month.getDay() + 6) % 7))
  const days = Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start)
    d.setDate(start.getDate() + i)
    return d
  })
  const todayKey = dayKey(new Date())

  const onDrop = (d: Date, id: string): void => {
    const v = videos.find((x) => x.id === id)
    if (!v || v.youtubeId) return
    const when = new Date(d)
    const prev = v.scheduledAt ? new Date(v.scheduledAt) : null
    when.setHours(prev?.getHours() ?? 17, prev?.getMinutes() ?? 30, 0, 0)
    void api.updateVideo(id, { scheduledAt: when.toISOString() })
  }

  return (
    <div data-testid="calendar">
      <div className="row" style={{ marginBottom: 10 }}>
        <button className="btn small" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>
          ‹
        </button>
        <strong style={{ minWidth: 140, textAlign: 'center' }}>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</strong>
        <button className="btn small" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>
          ›
        </button>
        <span className="muted tiny" style={{ marginLeft: 12 }}>
          Drag a draft to another day to reschedule it. Published videos sit on the day they went out.
        </span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4 }}>
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
          <div key={d} className="tiny muted" style={{ padding: '0 6px' }}>
            {d}
          </div>
        ))}
        {days.map((d) => {
          const items = byDay.get(dayKey(d)) ?? []
          const inMonth = d.getMonth() === month.getMonth()
          return (
            <div
              key={d.toISOString()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => onDrop(d, e.dataTransfer.getData('text/plain'))}
              style={{
                minHeight: 92,
                borderRadius: 8,
                padding: 6,
                background: 'var(--bg-2)',
                opacity: inMonth ? 1 : 0.45,
                outline: dayKey(d) === todayKey ? '2px solid var(--accent)' : undefined
              }}
            >
              <div className="tiny muted">{d.getDate()}</div>
              {items.map((v) => (
                <div
                  key={v.id}
                  draggable={!v.youtubeId}
                  onDragStart={(e) => e.dataTransfer.setData('text/plain', v.id)}
                  onClick={() => nav.go({ page: 'video', id: v.id })}
                  onContextMenu={(e) => (e.preventDefault(), api.videoMenu(v.id))}
                  className="tiny"
                  style={{
                    marginTop: 3,
                    padding: '2px 5px',
                    borderRadius: 4,
                    background: v.stage === 'published' ? 'rgba(40,205,65,.16)' : 'var(--accent-soft)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    cursor: 'pointer'
                  }}
                  title={v.title}
                >
                  {v.kind === 'short' ? '▮ ' : ''}
                  {v.title}
                </div>
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}
