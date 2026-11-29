import { useState } from 'react'
import { Radar, Plus, X, ExternalLink, RefreshCw } from 'vadivam-react'
import { api, useData, cleanError } from '../api'
import { relDays } from '../utils'

export function Trends(): React.JSX.Element {
  const [status, setStatus] = useState<'new' | 'used' | 'dismissed'>('new')
  const { data: items } = useData(() => api.listTrends(status), ['videos'], [status])
  const { data: settings } = useData(() => api.getSettings(), ['settings'])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const scan = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      await api.scanTrends()
    } catch (e) {
      setError(cleanError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="toolbar">
        <h1>Trend radar</h1>
        <div className="segmented">
          {(['new', 'used', 'dismissed'] as const).map((s) => (
            <button key={s} className={status === s ? 'on' : ''} onClick={() => setStatus(s)}>
              {s === 'new' ? 'New' : s === 'used' ? 'Turned into ideas' : 'Dismissed'}
            </button>
          ))}
        </div>
        <div className="spacer" />
        <button className="btn primary" onClick={scan} disabled={busy} data-testid="scan-trends">
          <RefreshCw /> {busy ? 'Searching the web…' : 'Scan now'}
        </button>
      </div>
      <div className="content" style={{ maxWidth: 980 }}>
        <div className="tiny muted" style={{ marginBottom: 12 }}>
          Every day Claude searches the web for this week’s news in: {settings?.trendTopics}. Change the topics in Settings.
        </div>
        {error && <div className="error">{error}</div>}
        {items?.length === 0 && (
          <div className="empty">
            <Radar size={28} />
            {status === 'new' ? 'Nothing new yet. Press Scan now.' : 'Nothing here.'}
          </div>
        )}
        <div className="stack" data-testid="trend-list">
          {items?.map((t) => (
            <div key={t.id} className="card" data-testid="trend">
              <div className="row tiny muted" style={{ marginBottom: 4 }}>
                <span className="pill">{t.source}</span>
                <span>found {relDays(t.foundAt)}</span>
                <span style={{ flex: 1 }} />
                <button className="btn ghost small" onClick={() => api.openExternal(t.url)}>
                  <ExternalLink size={13} /> Source
                </button>
              </div>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{t.title}</div>
              <div className="selectable" style={{ margin: '4px 0 10px' }}>{t.summary}</div>
              <div className="row" style={{ background: 'var(--bg-2)', borderRadius: 8, padding: '8px 10px' }}>
                <span className={`pill ${t.ideaKind === 'short' ? 'orange' : 'blue'}`}>{t.ideaKind === 'short' ? 'Short' : 'Long'}</span>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 500 }}>{t.ideaTitle}</div>
                  <div className="tiny muted">{t.why}</div>
                </div>
                {t.status === 'new' && (
                  <>
                    <button className="btn small" onClick={() => api.trendToIdea(t.id)} data-testid="trend-idea">
                      <Plus size={13} /> Add idea
                    </button>
                    <button className="btn ghost small" onClick={() => api.dismissTrend(t.id)} title="Dismiss">
                      <X size={13} />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  )
}
