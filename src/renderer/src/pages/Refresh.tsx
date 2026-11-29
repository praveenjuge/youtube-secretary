import { WandSparkles } from 'vadivam-react'
import { useState } from 'react'
import { api, useData, cleanError } from '../api'
import type { Nav } from '../App'
import { VideoThumb } from '../components/VideoThumb'
import { fmtDate, fmtDateTime, fmtNum } from '../utils'

export function Refresh({ nav }: { nav: Nav }): React.JSX.Element {
  const { data: queue } = useData(() => api.refreshQueue(), ['videos'])
  const { data: settings } = useData(() => api.getSettings(), ['settings'])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const run = async (label: string, fn: () => Promise<string | void>): Promise<void> => {
    setBusy(label)
    setError(null)
    setNotice(null)
    try {
      const msg = await fn()
      if (msg) setNotice(msg)
    } catch (e) {
      setError(cleanError(e))
    } finally {
      setBusy(null)
    }
  }

  const auto = settings?.autoApplyLowRisk ?? true
  return (
    <>
      <div className="toolbar">
        <h1>Refresh old videos</h1>
        <span className="muted">{queue?.length ?? 0} could be better</span>
        <div className="spacer" />
        <label className="row tiny">
          <input type="checkbox" checked={auto} onChange={(e) => api.setSettings({ autoApplyLowRisk: e.target.checked })} /> Apply low-risk fixes automatically
        </label>
        <button
          className="btn primary"
          disabled={!!busy}
          onClick={() =>
            run('batch', async () => {
              const r = await api.fixNext(5)
              return `${r.fixed} video${r.fixed === 1 ? '' : 's'} ${auto ? 'updated on YouTube' : 'have a new version to review'}. ${r.skipped ? `${r.skipped} had nothing safe to add.` : ''}`
            })
          }
          data-testid="fix-next"
        >
          <WandSparkles />
          {busy === 'batch' ? 'Working…' : 'Fix the next 5'}
        </button>
      </div>
      <div className="content">
        <div className="card" style={{ marginBottom: 14 }}>
          <strong>How this works</strong>
          <div className="tiny muted">
            Sorted by how much a video would gain: weak metadata on videos people still watch comes first. Low-risk fixes add chapters (from captions) and your link
            footer without touching what you wrote. Every change is logged in Activity and can be undone. Titles and thumbnails always wait for you.
          </div>
        </div>
        {error && <div className="error">{error}</div>}
        {notice && <div className="card" style={{ marginBottom: 12, background: 'var(--accent-soft)', boxShadow: 'none' }} data-testid="refresh-notice">{notice}</div>}
        <table className="table" data-testid="refresh-table">
          <thead>
            <tr>
              <th style={{ width: 110 }} />
              <th>Video</th>
              <th className="num">Views</th>
              <th>Issues</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {queue?.slice(0, 100).map((v) => (
              <tr key={v.id}>
                <td>
                  <VideoThumb video={v} />
                </td>
                <td>
                  <button className="btn ghost" style={{ padding: 0, height: 'auto', color: 'var(--text)', fontWeight: 500, whiteSpace: 'normal', textAlign: 'left' }} onClick={() => nav.go({ page: 'video', id: v.id, tab: 'metadata' })}>
                    {v.title}
                  </button>
                  <div className="tiny muted">{fmtDate(v.publishedAt)}</div>
                </td>
                <td className="num">{fmtNum(v.views)}</td>
                <td>
                  {v.audit.map((i) => (
                    <span key={i.code} className={`pill ${i.autoFixable ? 'blue' : 'orange'}`} style={{ marginRight: 4, marginBottom: 2 }}>
                      {i.label}
                    </span>
                  ))}
                </td>
                <td>
                  {v.audit.some((i) => i.autoFixable) && (
                    <button
                      className="btn small"
                      disabled={!!busy}
                      onClick={() =>
                        run(v.id, async () => {
                          const r = await api.lowRiskFix(v.id)
                          return r.changes.length ? `${r.changes.join(' and ')} on “${v.title}”${r.applied ? '' : ' (saved for review)'}.` : `Nothing safe to add on “${v.title}”.`
                        })
                      }
                    >
                      {busy === v.id ? 'Fixing…' : 'Quick fix'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

export function Activity(): React.JSX.Element {
  const { data: items } = useData(() => api.listActivity(), ['activity', 'videos'])
  const [error, setError] = useState<string | null>(null)
  return (
    <>
      <div className="toolbar">
        <h1>Activity</h1>
        <span className="muted">Everything the app changed, newest first</span>
      </div>
      <div className="content" style={{ maxWidth: 900 }}>
        {error && <div className="error">{error}</div>}
        {items?.length === 0 && <div className="empty">Nothing yet.</div>}
        <table className="table" data-testid="activity">
          <tbody>
            {items?.map((e) => (
              <tr key={e.id}>
                <td className="muted tiny" style={{ width: 130 }}>{fmtDateTime(e.at)}</td>
                <td>
                  <div>
                    {e.action} {e.auto && <span className="pill">auto</span>} {e.reverted && <span className="pill">undone</span>}
                  </div>
                  {e.videoTitle && <div className="tiny muted">{e.videoTitle}</div>}
                </td>
                <td style={{ width: 80 }}>
                  {e.action.includes('metadata') && !e.reverted && (
                    <button
                      className="btn small"
                      onClick={async () => {
                        setError(null)
                        if (!confirm('Put the previous title and description back?')) return
                        try {
                          await api.undoActivity(e.id)
                        } catch (err) {
                          setError(cleanError(err))
                        }
                      }}
                    >
                      Undo
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
