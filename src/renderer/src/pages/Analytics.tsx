import { Sparkles } from 'vadivam-react'
import { useState } from 'react'
import { api, useData, cleanError } from '../api'
import { fmtDate, fmtDuration, fmtNum } from '../utils'
import { Markdown } from '../components/Markdown'

export function Analytics(): React.JSX.Element {
  const [days, setDays] = useState(28)
  const { data: a, reload } = useData(() => api.analytics(days), [], [days])
  const { data: reports } = useData(() => api.listReports(), ['reports'])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const run = async (label: string, fn: () => Promise<unknown>): Promise<void> => {
    setBusy(label)
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(cleanError(e))
    } finally {
      setBusy(null)
    }
  }

  const max = Math.max(1, ...(a?.daily.map((d) => d.views) ?? [1]))
  return (
    <>
      <div className="toolbar">
        <h1>Analytics</h1>
        <div className="segmented">
          {[7, 28, 90].map((d) => (
            <button key={d} className={days === d ? 'on' : ''} onClick={() => setDays(d)}>
              {d} days
            </button>
          ))}
        </div>
        <div className="spacer" />
        <button className="btn" disabled={!!busy} onClick={() => run('refresh', async () => (await api.analytics(days, true), reload()))}>
          {busy === 'refresh' ? 'Loading…' : 'Refresh'}
        </button>
      </div>
      <div className="content">
        {error && <div className="error">{error}</div>}
        {a && (
          <>
            <div className="muted tiny" style={{ marginBottom: 10 }}>
              {fmtDate(a.start)} to {fmtDate(a.end)} (YouTube Analytics runs about 2 days behind)
            </div>
            <div className="grid-3" data-testid="analytics-totals">
              <div className="card">
                <div className="muted tiny">Views</div>
                <div className="stat">{fmtNum(a.totals.views)}</div>
              </div>
              <div className="card">
                <div className="muted tiny">Watch time</div>
                <div className="stat">{fmtNum(Math.round(a.totals.minutesWatched / 60))}h</div>
              </div>
              <div className="card">
                <div className="muted tiny">Subscribers gained</div>
                <div className="stat">{fmtNum(a.totals.subscribersGained)}</div>
              </div>
            </div>
            <div className="card" style={{ marginTop: 14 }}>
              <h3>Daily views</h3>
              <svg viewBox={`0 0 ${a.daily.length * 10} 100`} preserveAspectRatio="none" style={{ width: '100%', height: 120, display: 'block' }} role="img" aria-label="Daily views">
                {a.daily.map((d, i) => (
                  <rect key={d.date} x={i * 10 + 1} width={8} y={100 - (d.views / max) * 96} height={(d.views / max) * 96} rx={1.5} fill="var(--accent)">
                    <title>
                      {d.date}: {d.views} views
                    </title>
                  </rect>
                ))}
              </svg>
            </div>
            <div className="section-title">Top videos</div>
            <table className="table">
              <thead>
                <tr>
                  <th>Video</th>
                  <th className="num">Views</th>
                  <th className="num">Watch time</th>
                  <th className="num">Avg viewed</th>
                  <th className="num">Subs</th>
                </tr>
              </thead>
              <tbody>
                {a.top.map((t) => (
                  <tr key={t.youtubeId}>
                    <td>{t.title}</td>
                    <td className="num">{fmtNum(t.views)}</td>
                    <td className="num">{fmtNum(Math.round(t.minutesWatched / 60))}h</td>
                    <td className="num">{fmtDuration(t.avgViewDurationS)}</td>
                    <td className="num">{t.subscribersGained}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        {!a && !error && <div className="muted">Loading analytics…</div>}

        <div className="row section-title">
          Weekly reports
          <span style={{ flex: 1 }} />
          <button className="btn small" disabled={!!busy} onClick={() => run('report', () => api.weeklyReport(true))} data-testid="weekly-report">
            <Sparkles size={14} />
            {busy === 'report' ? 'Claude is writing…' : 'Write this week’s report'}
          </button>
        </div>
        {reports?.length === 0 && <div className="muted tiny">A report is written every Monday. You can also write one now.</div>}
        <div className="stack" data-testid="reports">
          {reports?.map((r) => (
            <div key={r.id} className="card selectable">
              <div className="muted tiny">Week of {fmtDate(new Date(new Date(r.weekStart).getTime() - 7 * 86_400_000).toISOString())}</div>
              <Markdown text={r.body} />
            </div>
          ))}
        </div>
      </div>
    </>
  )
}
