import { useEffect, useState } from 'react'
import { ChartLine, FlaskConical, Sparkles } from 'vadivam-react'
import type { RetentionReport, Video } from '@shared/types'
import { api, useData, cleanError, fileUrl } from '../api'
import { TestCard } from '../pages/Growth'
import { fmtDuration } from '../utils'

export function InsightsTab({ video }: { video: Video }): React.JSX.Element {
  const [report, setReport] = useState<RetentionReport | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.cachedRetention(video.id).then(setReport)
  }, [video.id])

  if (!video.youtubeId) return <div className="muted">Insights show up once the video is on YouTube.</div>

  const load = async (): Promise<void> => {
    setBusy('ret')
    setError(null)
    try {
      setReport(await api.retention(video.id))
    } catch (e) {
      setError(cleanError(e))
    } finally {
      setBusy(null)
    }
  }

  const w = 600
  const h = 160
  const path = report?.curve.map((p, i) => `${i ? 'L' : 'M'}${(p.ratio * w).toFixed(1)},${(h - Math.min(1.2, p.watch) / 1.2 * h).toFixed(1)}`).join(' ')
  return (
    <div className="stack" style={{ gap: 18, maxWidth: 980 }}>
      {error && <div className="error">{error}</div>}
      <div className="card" data-testid="retention">
        <div className="row" style={{ marginBottom: 10 }}>
          <ChartLine />
          <strong>Audience retention</strong>
          <span className="tiny muted">Where people stop watching, and why</span>
          <span style={{ flex: 1 }} />
          <button className="btn primary" disabled={!!busy} onClick={load} data-testid="load-retention">
            <Sparkles /> {busy ? 'Reading the curve…' : report ? 'Refresh' : 'Explain retention'}
          </button>
        </div>
        {report && (
          <>
            <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ width: '100%', height: 160, display: 'block', background: 'var(--bg-2)', borderRadius: 8 }} role="img" aria-label="Retention curve">
              <path d={`${path} L${w},${h} L0,${h} Z`} fill="var(--accent-soft)" />
              <path d={path} fill="none" stroke="var(--accent)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
            </svg>
            <div className="row tiny muted" style={{ justifyContent: 'space-between', marginTop: 4 }}>
              <span>0:00</span>
              <span>{fmtDuration(report.durationS)}</span>
            </div>
            <p>{report.summary}</p>
            <div className="grid-2">
              <div>
                <strong className="tiny">Where people left</strong>
                {report.drops.map((d) => (
                  <div key={d.time} style={{ padding: '6px 0', borderTop: '1px solid var(--line)' }}>
                    <span className="pill orange">{d.time}</span> {d.why}
                    <div className="tiny muted">Next time: {d.fix}</div>
                  </div>
                ))}
              </div>
              <div>
                <strong className="tiny">What held</strong>
                {report.keep.map((k) => (
                  <div key={k} style={{ padding: '6px 0', borderTop: '1px solid var(--line)' }}>
                    {k}
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
      <AbTestSection video={video} />
    </div>
  )
}

function AbTestSection({ video }: { video: Video }): React.JSX.Element {
  const { data: tests } = useData(() => api.listTests(), ['videos', 'activity'])
  const { data: thumbs } = useData(() => api.listThumbnails(video.id), ['videos'], [video.id])
  const [kind, setKind] = useState<'title' | 'thumbnail'>('title')
  const [titles, setTitles] = useState<string[]>([video.title, ''])
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [days, setDays] = useState(3)
  const [error, setError] = useState<string | null>(null)
  const mine = tests?.filter((t) => t.videoId === video.id) ?? []
  const running = mine.find((t) => t.status !== 'done')

  useEffect(() => {
    api.latestMetadataDraft(video.id).then((d) => d && setTitles([video.title, ...d.titles.slice(0, 2).map((t) => t.title)]))
  }, [video.id, video.title])

  const start = async (): Promise<void> => {
    setError(null)
    const variants = kind === 'title' ? titles : [...picked]
    if (!confirm(`Start a ${kind} test? The app will change this video on YouTube every ${days} days.`)) return
    try {
      await api.startTest(video.id, kind, variants, days)
    } catch (e) {
      setError(cleanError(e))
    }
  }

  return (
    <div className="card" data-testid="ab-section">
      <div className="row" style={{ marginBottom: 10 }}>
        <FlaskConical />
        <strong>A/B test</strong>
        <span className="tiny muted">Swap versions every few days and compare views per day</span>
      </div>
      {error && <div className="error">{error}</div>}
      {mine.map((t) => (
        <TestCard key={t.id} test={t} title={video.title} />
      ))}
      {!running && video.privacy === 'public' && (
        <div className="stack" style={{ marginTop: mine.length ? 12 : 0 }}>
          <div className="row">
            <div className="segmented">
              <button className={kind === 'title' ? 'on' : ''} onClick={() => setKind('title')}>
                Titles
              </button>
              <button className={kind === 'thumbnail' ? 'on' : ''} onClick={() => setKind('thumbnail')}>
                Thumbnails
              </button>
            </div>
            <label className="row tiny">
              Swap every
              <input className="input" type="number" min={1} max={14} value={days} onChange={(e) => setDays(Number(e.target.value))} style={{ width: 56 }} />
              days
            </label>
          </div>
          {kind === 'title' ? (
            titles.map((t, i) => (
              <input
                key={i}
                className="input"
                value={t}
                placeholder={`Title ${i + 1}`}
                onChange={(e) => setTitles((xs) => xs.map((x, j) => (j === i ? e.target.value : x)))}
                data-testid={`ab-title-${i}`}
              />
            ))
          ) : (
            <div className="row" style={{ flexWrap: 'wrap' }}>
              {(thumbs ?? []).length < 2 && <span className="tiny muted">Add at least two thumbnails on the Thumbnail tab first.</span>}
              {thumbs?.map((t) => (
                <img
                  key={t.id}
                  src={fileUrl(t.filePath)}
                  alt=""
                  onClick={() =>
                    setPicked((p) => {
                      const n = new Set(p)
                      if (n.has(t.id)) n.delete(t.id)
                      else n.add(t.id)
                      return n
                    })
                  }
                  style={{ width: 160, aspectRatio: '16/9', objectFit: 'cover', borderRadius: 6, outline: picked.has(t.id) ? '3px solid var(--accent)' : 'none', cursor: 'pointer' }}
                />
              ))}
            </div>
          )}
          <div className="row">
            {kind === 'title' && (
              <button className="btn ghost small" onClick={() => setTitles((xs) => [...xs, ''])}>
                + Another title
              </button>
            )}
            <span style={{ flex: 1 }} />
            <button className="btn primary" onClick={start} data-testid="ab-start">
              Start test
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
