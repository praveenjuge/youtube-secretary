import { useState } from 'react'
import type { Privacy, Video } from '@shared/types'
import { api, useData, cleanError } from '../api'
import { fmtDateTime, fromLocalInput, toLocalInput } from '../utils'

export function PublishTab({ video }: { video: Video }): React.JSX.Element {
  const { data: items, reload } = useData(() => api.checklist(video.id), ['videos'], [video.id])
  const [privacy, setPrivacy] = useState<Privacy>(video.youtubeId ? video.privacy : 'public')
  const [mode, setMode] = useState<'now' | 'schedule'>(video.scheduledAt ? 'schedule' : 'now')
  const [when, setWhen] = useState(toLocalInput(video.scheduledAt))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const allOk = items?.every((i) => i.ok) ?? false
  const go = async (): Promise<void> => {
    const publishAt = mode === 'schedule' ? fromLocalInput(when) : null
    const what = video.youtubeId
      ? publishAt
        ? `Schedule this video for ${fmtDateTime(publishAt)}?`
        : `Change visibility to ${privacy}?`
      : publishAt
        ? `Upload and schedule for ${fmtDateTime(publishAt)}?`
        : `Upload now as ${privacy}?`
    if (!confirm(allOk ? what : `Some checklist items aren't done. ${what}`)) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const res = await api.publish({ videoId: video.id, privacy, publishAt })
      setNotice(res.warning ?? (publishAt ? `Scheduled for ${fmtDateTime(publishAt)}. YouTube will publish it.` : video.youtubeId ? 'Updated.' : 'Uploaded.'))
    } catch (e) {
      setError(cleanError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid-2" style={{ gridTemplateColumns: '1fr 1fr' }}>
      <div className="card">
        <div className="row" style={{ marginBottom: 8 }}>
          <h3 style={{ margin: 0 }}>Before you publish</h3>
          <span style={{ flex: 1 }} />
          <button className="btn ghost small" onClick={reload}>
            Check again
          </button>
        </div>
        {!items && <div className="muted tiny">Checking…</div>}
        <div data-testid="checklist">
          {items?.map((i) => (
            <div key={i.label} className="row" style={{ padding: '4px 0' }}>
              <span style={{ color: i.ok ? 'var(--green)' : 'var(--orange)', width: 16 }}>{i.ok ? '✓' : '○'}</span>
              <span className={i.ok ? '' : 'muted'}>{i.label}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="card">
        <h3>{video.youtubeId ? 'Visibility' : 'Upload'}</h3>
        {error && <div className="error">{error}</div>}
        {notice && (
          <div className="card" style={{ marginBottom: 10, background: 'var(--accent-soft)', boxShadow: 'none' }} data-testid="publish-notice">
            {notice}
          </div>
        )}
        <div className="segmented" style={{ marginBottom: 12 }}>
          <button className={mode === 'now' ? 'on' : ''} onClick={() => setMode('now')}>
            {video.youtubeId ? 'Set now' : 'Upload now'}
          </button>
          <button className={mode === 'schedule' ? 'on' : ''} onClick={() => setMode('schedule')}>
            Schedule
          </button>
        </div>
        {mode === 'now' ? (
          <label className="field">
            <span>Visibility</span>
            <select className="select" value={privacy} onChange={(e) => setPrivacy(e.target.value as Privacy)} data-testid="privacy">
              <option value="public">Public</option>
              <option value="unlisted">Unlisted</option>
              <option value="private">Private</option>
            </select>
          </label>
        ) : (
          <label className="field">
            <span>Publish at (YouTube publishes it, the app doesn’t need to be open)</span>
            <input className="input" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
          </label>
        )}
        <button className="btn primary" disabled={busy || (mode === 'schedule' && !when)} onClick={go} data-testid="publish">
          {busy ? 'Working…' : video.youtubeId ? 'Save' : mode === 'schedule' ? 'Upload and schedule' : 'Upload'}
        </button>
        {video.youtubeId && (
          <div className="tiny muted" style={{ marginTop: 10 }}>
            On YouTube as {video.privacy}
            {video.scheduledAt && video.stage === 'scheduled' ? `, goes public ${fmtDateTime(video.scheduledAt)}` : ''}.
          </div>
        )}
      </div>
    </div>
  )
}
