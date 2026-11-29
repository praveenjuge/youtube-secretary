import { useState } from 'react'
import { Telescope, Hash, FlaskConical, RefreshCw, Plus, Sparkles, Trash, Copy } from 'vadivam-react'
import type { AbTest, AbVariantResult, KeywordReport } from '@shared/types'
import type { CompetitorGaps } from '@shared/api'
import { api, useData, cleanError } from '../api'
import type { Nav } from '../App'
import { fmtDate, fmtNum } from '../utils'

function useRun(): { busy: string | null; error: string | null; run: (label: string, fn: () => Promise<unknown>) => Promise<void> } {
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
  return { busy, error, run }
}

// Competitors ------------------------------------------------------------------------------

export function Competitors(): React.JSX.Element {
  const { data: comps, reload } = useData(() => api.listCompetitors(), ['settings'])
  const { data: cached } = useData(() => api.cachedCompetitorGaps(), [])
  const [gaps, setGaps] = useState<CompetitorGaps | null>(null)
  const [handle, setHandle] = useState('')
  const { busy, error, run } = useRun()
  const shown = gaps ?? cached ?? null
  const outliers = (comps ?? [])
    .flatMap((c) => c.videos.map((v) => ({ ...v, channel: c.title })))
    .filter((v) => v.outlier >= 1.8)
    .sort((a, b) => b.outlier - a.outlier)
    .slice(0, 12)

  return (
    <>
      <div className="toolbar">
        <h1>Competitor watch</h1>
        <div className="spacer" />
        <input className="input" style={{ width: 240 }} placeholder="@handle or channel link" value={handle} onChange={(e) => setHandle(e.target.value)} data-testid="competitor-input" />
        <button className="btn" disabled={!!busy || !handle.trim()} onClick={() => run('add', async () => (await api.addCompetitor(handle), setHandle('')))} data-testid="competitor-add">
          <Plus /> {busy === 'add' ? 'Adding…' : 'Add channel'}
        </button>
        <button className="btn" disabled={!!busy || !comps?.length} onClick={() => run('sync', async () => (await api.syncCompetitors(), reload()))}>
          <RefreshCw /> Refresh
        </button>
      </div>
      <div className="content">
        {error && <div className="error">{error}</div>}
        {comps?.length === 0 && (
          <div className="empty">
            <Telescope size={28} />
            Add channels like yours (Figma, shadcn/ui, design systems) to see what's taking off for them.
          </div>
        )}
        {!!comps?.length && (
          <>
            <div className="row" style={{ gap: 10, flexWrap: 'wrap', marginBottom: 16 }} data-testid="competitors">
              {comps.map((c) => (
                <div key={c.id} className="card row" style={{ padding: '8px 12px' }}>
                  {c.thumbnailUrl && <img src={c.thumbnailUrl} className="avatar" alt="" />}
                  <div>
                    <strong>{c.title}</strong>
                    <div className="tiny muted">
                      {fmtNum(c.subscribers)} subs · checked {c.syncedAt ? fmtDate(c.syncedAt) : 'never'}
                    </div>
                  </div>
                  <button className="btn ghost small" onClick={() => api.removeCompetitor(c.id).then(reload)} title="Remove">
                    <Trash size={13} />
                  </button>
                </div>
              ))}
            </div>
            <div className="grid-2" style={{ gridTemplateColumns: '1.3fr 1fr', alignItems: 'start' }}>
              <div className="card">
                <h3>Taking off right now</h3>
                <div className="tiny muted" style={{ marginBottom: 8 }}>Recent videos doing well above that channel's usual views.</div>
                {outliers.length === 0 && <div className="muted tiny">No clear outliers in their latest uploads.</div>}
                {outliers.map((v) => (
                  <button key={v.id} className="side-item" style={{ alignItems: 'flex-start' }} onClick={() => api.openExternal(`https://www.youtube.com/watch?v=${v.id}`)}>
                    <span className="pill orange">{v.outlier}×</span>
                    <span style={{ flex: 1 }}>
                      {v.title}
                      <div className="tiny muted">
                        {v.channel} · {fmtNum(v.views)} views · {fmtDate(v.publishedAt)}
                      </div>
                    </span>
                  </button>
                ))}
              </div>
              <div className="card" data-testid="gaps-card">
                <div className="row">
                  <h3 style={{ margin: 0 }}>Gaps you could fill</h3>
                  <span style={{ flex: 1 }} />
                  <button className="btn small" disabled={!!busy} onClick={() => run('gaps', async () => setGaps(await api.competitorGaps()))} data-testid="competitor-gaps">
                    <Sparkles size={13} /> {busy === 'gaps' ? 'Thinking…' : shown ? 'Again' : 'Find gaps'}
                  </button>
                </div>
                {shown && (
                  <>
                    <p className="tiny">{shown.summary}</p>
                    {shown.ideas.map((i) => (
                      <div key={i.title} className="row" style={{ padding: '6px 0', borderTop: '1px solid var(--line)' }}>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontWeight: 500 }}>{i.title}</div>
                          <div className="tiny muted">{i.why}</div>
                        </div>
                        <button className="btn small" onClick={() => api.addIdea(i.title, i.kind, i.why)}>
                          <Plus size={13} /> Idea
                        </button>
                      </div>
                    ))}
                  </>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </>
  )
}

// Keywords --------------------------------------------------------------------------------------

export function Keywords(): React.JSX.Element {
  const { data: last } = useData(() => api.lastKeywords(), [])
  const [seed, setSeed] = useState('')
  const [report, setReport] = useState<KeywordReport | null>(null)
  const [copied, setCopied] = useState(false)
  const { busy, error, run } = useRun()
  const r = report ?? last ?? null

  return (
    <>
      <div className="toolbar">
        <h1>Keyword ideas</h1>
        <div className="spacer" />
        <input
          className="input"
          style={{ width: 300 }}
          placeholder="Topic, e.g. figma variables"
          value={seed}
          onChange={(e) => setSeed(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && seed.trim() && run('kw', async () => setReport(await api.keywordIdeas(seed)))}
          data-testid="keyword-input"
        />
        <button className="btn primary" disabled={!!busy || !seed.trim()} onClick={() => run('kw', async () => setReport(await api.keywordIdeas(seed)))} data-testid="keyword-go">
          <Hash /> {busy ? 'Looking…' : 'Find keywords'}
        </button>
      </div>
      <div className="content" style={{ maxWidth: 980 }}>
        {error && <div className="error">{error}</div>}
        <div className="tiny muted" style={{ marginBottom: 12 }}>
          Based on YouTube's search autocomplete, which shows what people actually type. YouTube doesn't share search volume, so phrases are ranked by how often and how
          early they appear.
        </div>
        {r && (
          <div className="stack" data-testid="keyword-report">
            <div className="card">
              <strong>“{r.seed}”</strong>
              <p style={{ margin: '6px 0 0' }}>{r.advice}</p>
            </div>
            <table className="table">
              <thead>
                <tr>
                  <th>Phrase</th>
                  <th>Fit</th>
                  <th>What they want</th>
                  <th>Title idea</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {r.keywords.map((k) => (
                  <tr key={k.keyword}>
                    <td style={{ fontWeight: 500 }}>{k.keyword}</td>
                    <td>
                      <span className={`pill ${k.fit === 'great' ? 'green' : k.fit === 'good' ? 'blue' : ''}`}>{k.fit}</span>
                    </td>
                    <td className="tiny muted">{k.intent}</td>
                    <td>{k.titleIdea}</td>
                    <td>
                      <button className="btn small" onClick={() => api.addIdea(k.titleIdea, 'long', `Target phrase: ${k.keyword}`)}>
                        <Plus size={13} /> Idea
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="card row">
              <div className="selectable tiny" style={{ flex: 1 }}>
                {r.tags.join(', ')}
              </div>
              <button
                className="btn small"
                onClick={async () => {
                  await navigator.clipboard.writeText(r.tags.join(', '))
                  setCopied(true)
                  setTimeout(() => setCopied(false), 1500)
                }}
              >
                <Copy size={13} /> {copied ? 'Copied' : 'Copy tags'}
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  )
}

// A/B tests ---------------------------------------------------------------------------------------

export function Tests({ nav }: { nav: Nav }): React.JSX.Element {
  const { data: tests } = useData(() => api.listTests(), ['videos', 'activity'])
  const { data: videos } = useData(() => api.listVideos(), ['videos'])
  const title = (id: string): string => videos?.find((v) => v.id === id)?.title ?? 'Video'
  return (
    <>
      <div className="toolbar">
        <h1>A/B tests</h1>
      </div>
      <div className="content" style={{ maxWidth: 980 }}>
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="tiny muted">
            Start a test from a video's Insights tab. The app swaps the title or thumbnail every few days and compares average daily views for each version. YouTube's
            API doesn't expose click-through rate, so for a CTR test use Test &amp; Compare in YouTube Studio.
          </div>
        </div>
        {tests?.length === 0 && (
          <div className="empty">
            <FlaskConical size={28} />
            No tests yet.
          </div>
        )}
        <div className="stack">
          {tests?.map((t) => <TestCard key={t.id} test={t} title={title(t.videoId)} nav={nav} />)}
        </div>
      </div>
    </>
  )
}

export function TestCard({ test, title, nav }: { test: AbTest; title: string; nav?: Nav }): React.JSX.Element {
  const [results, setResults] = useState<AbVariantResult[] | null>(null)
  const { busy, error, run } = useRun()
  const best = results && [...results].sort((a, b) => b.perDay - a.perDay)[0]
  return (
    <div className="card" data-testid="ab-test">
      <div className="row">
        <FlaskConical />
        <strong>{test.kind === 'title' ? 'Title test' : 'Thumbnail test'}</strong>
        {nav && (
          <button className="btn ghost small" onClick={() => nav.go({ page: 'video', id: test.videoId, tab: 'insights' })}>
            {title}
          </button>
        )}
        <span className={`pill ${test.status === 'running' ? 'blue' : test.status === 'review' ? 'orange' : 'green'}`}>
          {test.status === 'review' ? 'ready to pick' : test.status}
        </span>
        <span style={{ flex: 1 }} />
        <span className="tiny muted">
          Started {fmtDate(test.startedAt)} · swaps every {test.rotateDays} days
        </span>
      </div>
      {error && <div className="error" style={{ marginTop: 8 }}>{error}</div>}
      <table className="table" style={{ marginTop: 8 }}>
        <tbody>
          {test.variants.map((v, i) => {
            const r = results?.find((x) => x.variant === i)
            return (
              <tr key={i}>
                <td style={{ width: 30 }}>{i === test.current && test.status !== 'done' ? <span className="pill blue">live</span> : test.winner === i ? <span className="pill green">winner</span> : ''}</td>
                <td>{test.kind === 'title' ? v : `Thumbnail ${i + 1}`}</td>
                <td className="num tiny">{r ? `${r.perDay} views/day over ${r.days} days` : ''}</td>
                <td style={{ width: 90 }}>
                  {test.status !== 'done' && (
                    <button className="btn small" disabled={!!busy} onClick={() => run('finish', () => (confirm('Keep this version and end the test?') ? api.finishTest(test.id, i) : Promise.resolve()))}>
                      Keep this
                    </button>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <div className="row" style={{ marginTop: 8 }}>
        <button className="btn small" disabled={!!busy} onClick={() => run('results', async () => setResults(await api.testResults(test.id)))} data-testid="ab-results">
          {busy === 'results' ? 'Loading…' : 'Check results'}
        </button>
        {best && best.days > 0 && <span className="tiny muted">Leading: {best.label} (analytics lag about 2 days)</span>}
      </div>
    </div>
  )
}
