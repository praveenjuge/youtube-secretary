import { useMemo, useState } from 'react'
import { Clapperboard, X } from 'vadivam-react'
import type { Video } from '@shared/types'
import { api, cleanError } from '../api'
import { fmtDateTime } from '../utils'

const nextSaturday = (): string => {
  const d = new Date()
  d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7))
  return d.toISOString().slice(0, 10)
}

/** Pick ideas for one recording session; Claude outlines them and they get spread over next week. */
export function PlanDay({ videos, onClose }: { videos: Video[]; onClose: () => void }): React.JSX.Element {
  const ideas = useMemo(() => videos.filter((v) => !v.youtubeId && (v.stage === 'idea' || v.stage === 'scripted')), [videos])
  const [picked, setPicked] = useState<Set<string>>(() => {
    const longs = ideas.filter((v) => v.kind === 'long').slice(0, 3)
    const shorts = ideas.filter((v) => v.kind === 'short').slice(0, 3)
    return new Set([...longs, ...shorts].map((v) => v.id))
  })
  const [date, setDate] = useState(nextSaturday())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<{ title: string; publishAt: string }[] | null>(null)

  const toggle = (id: string): void =>
    setPicked((p) => {
      const n = new Set(p)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  const plan = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      const r = await api.planRecordingDay([...picked], new Date(`${date}T10:00`).toISOString())
      setResult(r.planned)
    } catch (e) {
      setError(cleanError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="palette-backdrop" onMouseDown={onClose}>
      <div className="palette" style={{ width: 620, padding: 18 }} onMouseDown={(e) => e.stopPropagation()} data-testid="plan-day">
        <div className="row" style={{ marginBottom: 12 }}>
          <Clapperboard />
          <strong style={{ fontSize: 15 }}>Plan a recording day</strong>
          <span style={{ flex: 1 }} />
          <button className="btn ghost small" onClick={onClose}>
            <X size={14} />
          </button>
        </div>
        {error && <div className="error">{error}</div>}
        {result ? (
          <>
            <div className="muted tiny" style={{ marginBottom: 8 }}>Outlines are ready on each video’s Script tab. Planned publish dates:</div>
            {result.map((r) => (
              <div key={r.title} className="row" style={{ padding: '4px 0' }}>
                <span style={{ flex: 1 }}>{r.title}</span>
                <span className="pill blue">{fmtDateTime(r.publishAt)}</span>
              </div>
            ))}
            <button className="btn primary" style={{ marginTop: 12 }} onClick={onClose}>
              Done
            </button>
          </>
        ) : (
          <>
            <label className="field">
              <span>Recording day</span>
              <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ width: 180 }} />
            </label>
            <div className="muted tiny" style={{ marginBottom: 6 }}>
              Pick what to record. Claude writes an outline for each, then long videos go out Mon/Wed/Fri and Shorts Tue/Thu/Sat the week after.
            </div>
            <div style={{ maxHeight: 280, overflow: 'auto' }}>
              {ideas.length === 0 && <div className="muted">No ideas yet. Add some first.</div>}
              {ideas.map((v) => (
                <label key={v.id} className="row" style={{ padding: '5px 0', borderTop: '1px solid var(--line)' }}>
                  <input type="checkbox" checked={picked.has(v.id)} onChange={() => toggle(v.id)} />
                  <span style={{ flex: 1 }}>{v.title}</span>
                  <span className={`pill ${v.kind === 'short' ? 'orange' : ''}`}>{v.kind === 'short' ? 'Short' : 'Long'}</span>
                </label>
              ))}
            </div>
            <div className="row" style={{ marginTop: 14 }}>
              <span className="muted tiny">{picked.size} selected</span>
              <span style={{ flex: 1 }} />
              <button className="btn primary" disabled={busy || picked.size === 0} onClick={plan} data-testid="plan-day-go">
                {busy ? 'Writing outlines…' : 'Plan it'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
