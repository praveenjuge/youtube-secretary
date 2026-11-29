import { Plus, Sparkles, AlarmClock } from 'vadivam-react'
import { SetupCard } from '../components/SetupCard'
import { useEffect, useRef, useState } from 'react'
import type { Video } from '@shared/types'
import { STAGE_LABELS } from '@shared/types'
import { api, useData, cleanError } from '../api'
import type { Nav } from '../App'
import { fmtDateTime, relDays } from '../utils'

function Goal({ label, done, goal }: { label: string; done: number; goal: number }): React.JSX.Element {
  const pct = Math.min(1, goal ? done / goal : 0)
  return (
    <div className="card">
      <div className="muted tiny">{label}</div>
      <div className="stat">
        {done}
        <span className="muted" style={{ fontSize: 15 }}> / {goal}</span>
      </div>
      <div className="bar">
        <div style={{ width: `${pct * 100}%`, background: pct >= 1 ? 'var(--green)' : 'var(--accent)' }} />
      </div>
    </div>
  )
}

function List({ title, items, nav, empty }: { title: string; items: Video[]; nav: Nav; empty: string }): React.JSX.Element {
  return (
    <div className="card">
      <h3>
        {title} <span className="muted">{items.length || ''}</span>
      </h3>
      {items.length === 0 && <div className="muted tiny">{empty}</div>}
      {items.map((v) => (
        <button key={v.id} className="list-row" onClick={() => nav.go({ page: 'video', id: v.id })} onContextMenu={(e) => (e.preventDefault(), api.videoMenu(v.id))}>
          <span className="pill">{v.kind === 'short' ? 'Short' : 'Long'}</span>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v.title || 'Untitled'}</span>
          <span className="count">{v.scheduledAt ? relDays(v.scheduledAt) : STAGE_LABELS[v.stage]}</span>
        </button>
      ))}
    </div>
  )
}

export function Today({ nav }: { nav: Nav }): React.JSX.Element {
  const { data: b, error } = useData(() => api.todayBrief(), ['videos', 'comments', 'settings'])
  const { data: rec } = useData(() => api.recordingDay(), ['videos'])
  const { data: slot } = useData(() => api.recordingSlot(), ['videos', 'settings'])
  const [focus, setFocus] = useState<string | null>(null)
  const [focusBusy, setFocusBusy] = useState(false)
  const [focusError, setFocusError] = useState<string | null>(null)
  const asked = useRef(false)

  const askFocus = async (): Promise<void> => {
    setFocusBusy(true)
    setFocusError(null)
    try {
      setFocus(await api.generateFocus())
    } catch (e) {
      setFocusError(cleanError(e))
    } finally {
      setFocusBusy(false)
    }
  }

  // First open of the day: ask Claude once, then reuse the cached line.
  useEffect(() => {
    if (!b || asked.current) return
    asked.current = true
    if (b.focus) setFocus(b.focus)
    else void askFocus()
  }, [b])

  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
  return (
    <>
      <div className="toolbar">
        <h1>Today</h1>
        <span className="muted">{today}</span>
        <div className="spacer" />
        <button className="btn" onClick={() => nav.go({ page: 'pipeline' })}>
          <Plus /> New idea
        </button>
      </div>
      <div className="content">
        {error && <div className="error">{error}</div>}
        <SetupCard nav={nav} />
        <div className="card" style={{ marginBottom: 16, background: 'var(--accent-soft)', boxShadow: 'none' }} data-testid="focus">
          <div className="row">
            <Sparkles style={{ color: 'var(--accent)' }} />
            <strong>Focus</strong>
            <span style={{ flex: 1 }} />
            <button className="btn ghost small" onClick={askFocus} disabled={focusBusy}>
              {focusBusy ? 'Thinking…' : 'Refresh'}
            </button>
          </div>
          <div style={{ fontSize: 15, marginTop: 4 }}>{focusError ?? focus ?? (focusBusy ? 'Looking at your week…' : '')}</div>
        </div>
        {b && (
          <>
            <div className="grid-3" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
              <Goal label="Long videos this week" done={b.progress.long} goal={b.progress.goalLong} />
              <Goal label="Shorts this week" done={b.progress.shorts} goal={b.progress.goalShorts} />
              <div className="card">
                <div className="muted tiny">Weekly streak</div>
                <div className="stat">{b.progress.streakWeeks}</div>
                <div className="muted tiny">weeks in a row with an upload</div>
              </div>
              <button className="card" style={{ border: 0, textAlign: 'left' }} onClick={() => nav.go({ page: 'comments' })}>
                <div className="muted tiny">Comments to answer</div>
                <div className="stat">{b.openComments}</div>
                <div className="muted tiny">{b.openQuestions} questions</div>
              </button>
            </div>
            {slot && (
              <div className="card row" style={{ marginTop: 14, gap: 12 }} data-testid="slot">
                <AlarmClock style={{ color: slot.urgency.level >= 2 ? 'var(--orange)' : 'var(--accent)' }} />
                <div style={{ flex: 1 }}>
                  <div>
                    {slot.at ? (
                      <>
                        <strong>{new Date(slot.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</strong>{' '}
                        {slot.source === 'calendar' ? 'is your next free hour today' : 'is your recording time'}
                      </>
                    ) : (
                      'No free hour left today'
                    )}
                    {slot.video && slot.at && (
                      <>
                        {' '}
                        · record <strong>{slot.video.title}</strong>
                      </>
                    )}
                  </div>
                  <div className="tiny muted">{slot.calendarError ?? slot.urgency.message}</div>
                </div>
                {slot.video && (
                  <button className="btn small" onClick={() => nav.go({ page: 'video', id: slot.video!.id, tab: 'script' })}>
                    Open script
                  </button>
                )}
              </div>
            )}
            {rec && (
              <div className="card row" style={{ marginTop: 14 }} data-testid="recording-day">
                <span className="pill blue">Recording day</span>
                <span>
                  {new Date(rec.date).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}: {rec.ids.length} videos with outlines ready
                </span>
              </div>
            )}
            {b.gaps.length > 0 && (
              <div className="card" style={{ marginTop: 14 }} data-testid="gaps">
                {b.gaps.map((g) => (
                  <div key={g} className="row" style={{ padding: '2px 0' }}>
                    <span className="pill orange">!</span> {g}
                  </div>
                ))}
              </div>
            )}
            <div className="grid-2" style={{ marginTop: 14 }}>
              <List title="Record" items={b.toRecord} nav={nav} empty="No ideas waiting. Add some in Pipeline." />
              <List title="Edit" items={b.toEdit} nav={nav} empty="Nothing recorded and waiting." />
              <List title="Publish" items={b.toPublish} nav={nav} empty="Nothing marked ready." />
              <div className="card">
                <h3>Coming up</h3>
                {b.upcoming.length === 0 && <div className="muted tiny">Nothing scheduled in the next 2 weeks.</div>}
                {b.upcoming.map((v) => (
                  <button key={v.id} className="list-row" onClick={() => nav.go({ page: 'video', id: v.id })} onContextMenu={(e) => (e.preventDefault(), api.videoMenu(v.id))}>
                    <span className="pill blue">{v.kind === 'short' ? 'Short' : 'Long'}</span>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v.title}</span>
                    <span className="count">{fmtDateTime(v.scheduledAt)}</span>
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </>
  )
}
