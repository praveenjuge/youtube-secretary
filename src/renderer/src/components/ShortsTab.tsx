import { Sparkles, Plus } from 'vadivam-react'
import { useEffect, useRef, useState } from 'react'
import type { ClipSuggestion, ShortClip, Video } from '@shared/types'
import { api, useData, cleanError, fileUrl } from '../api'
import type { Nav } from '../App'
import { fmtDuration } from '../utils'

const parseTime = (t: string): number => t.split(':').reduce((acc, p) => acc * 60 + Number(p || 0), 0)

export function ShortsTab({ video, nav }: { video: Video; nav: Nav }): React.JSX.Element {
  const { data: clips } = useData(() => api.listClips(video.id), ['videos'], [video.id])
  const [ideas, setIdeas] = useState<ClipSuggestion[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.latestClipSuggestions(video.id).then(setIdeas)
  }, [video.id])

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

  if (video.kind === 'short') return <div className="muted">This is already a Short. Cut Shorts from long videos.</div>

  const taken = new Set((clips ?? []).map((c) => `${c.start}-${c.end}`))
  return (
    <div className="stack" style={{ gap: 18 }}>
      {error && <div className="error">{error}</div>}
      <div className="row">
        <button className="btn primary" disabled={!!busy || !video.transcript} onClick={() => run('suggest', async () => setIdeas(await api.suggestClips(video.id)))} data-testid="suggest-clips">
          <Sparkles />
          {busy === 'suggest' ? 'Claude is watching…' : ideas ? 'Find more moments' : 'Find Short moments'}
        </button>
        <span className="muted tiny">
          {!video.filePath ? 'Attach the video file on the Details tab to cut clips.' : !video.transcript ? 'Transcribe the video first.' : 'Claude picks self-contained moments from the transcript.'}
        </span>
        <span style={{ flex: 1 }} />
        <button
          className="btn"
          disabled={!video.filePath}
          onClick={() => run('add', () => api.saveClip({ parentId: video.id, start: 0, end: Math.min(30, video.durationS ?? 30), title: `${video.title} (Short)`, hook: '' }))}
        >
          <Plus /> Manual clip
        </button>
      </div>

      {ideas && ideas.length > 0 && (
        <div className="card" data-testid="clip-ideas">
          <h3>Suggested moments</h3>
          {ideas.map((c) => (
            <div key={`${c.start}-${c.end}`} className="row" style={{ padding: '6px 0', borderTop: '1px solid var(--line)' }}>
              <span className="pill" style={{ fontFamily: 'var(--mono)' }}>
                {fmtDuration(c.start)}–{fmtDuration(c.end)}
              </span>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 500 }}>{c.title}</div>
                <div className="tiny muted">
                  “{c.hook}” · {c.reason}
                </div>
              </div>
              <button
                className="btn small"
                disabled={taken.has(`${c.start}-${c.end}`) || !video.filePath}
                onClick={() => run('add', () => api.saveClip({ parentId: video.id, start: c.start, end: c.end, title: c.title, hook: c.hook }))}
              >
                {taken.has(`${c.start}-${c.end}`) ? 'Added' : 'Use'}
              </button>
            </div>
          ))}
        </div>
      )}

      {(clips ?? []).map((c) => (
        <ClipEditor key={c.id} clip={c} video={video} nav={nav} busy={busy} run={run} />
      ))}
    </div>
  )
}

function ClipEditor({
  clip,
  video,
  nav,
  busy,
  run
}: {
  clip: ShortClip
  video: Video
  nav: Nav
  busy: string | null
  run: (label: string, fn: () => Promise<unknown>) => Promise<void>
}): React.JSX.Element {
  const [start, setStart] = useState(fmtDuration(clip.start))
  const [end, setEnd] = useState(fmtDuration(clip.end))
  const [title, setTitle] = useState(clip.title)
  const [cropX, setCropX] = useState(clip.cropX)
  const ref = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    if (ref.current) ref.current.currentTime = clip.start
  }, [clip.start])

  const save = (patch: Partial<ShortClip> = {}): Promise<void> =>
    run('save', () => api.saveClip({ id: clip.id, parentId: clip.parentId, start: parseTime(start), end: parseTime(end), title, hook: clip.hook, cropX, captions: clip.captions, ...patch }))

  const len = parseTime(end) - parseTime(start)
  return (
    <div className="card" data-testid="clip">
      <div style={{ display: 'grid', gridTemplateColumns: '240px 1fr', gap: 16 }}>
        <div style={{ position: 'relative', aspectRatio: '16/9', background: '#000', borderRadius: 8, overflow: 'hidden' }}>
          {video.filePath && <video ref={ref} src={fileUrl(video.filePath)} muted style={{ width: '100%', height: '100%', objectFit: 'contain' }} />}
          {/* the 9:16 window that will be kept */}
          <div
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              width: `${(9 / 16) * (9 / 16) * 100}%`,
              left: `${cropX * (100 - (9 / 16) * (9 / 16) * 100)}%`,
              border: '2px solid #ffd60a',
              boxShadow: '0 0 0 999px rgba(0,0,0,.55)'
            }}
          />
        </div>
        <div className="stack" style={{ gap: 8 }}>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} onBlur={() => save()} />
          <div className="row">
            <label className="row tiny">
              Start <input className="input" style={{ width: 70 }} value={start} onChange={(e) => setStart(e.target.value)} onBlur={() => save()} />
            </label>
            <label className="row tiny">
              End <input className="input" style={{ width: 70 }} value={end} onChange={(e) => setEnd(e.target.value)} onBlur={() => save()} />
            </label>
            <span className={`pill ${len > 60 ? 'red' : ''}`}>{Math.round(len)}s</span>
            <button className="btn ghost small" onClick={() => ref.current && ((ref.current.currentTime = parseTime(start)), void ref.current.play())}>
              ▶ Preview
            </button>
          </div>
          <label className="row tiny">
            Crop position
            <input type="range" min={0} max={1} step={0.01} value={cropX} onChange={(e) => setCropX(Number(e.target.value))} onMouseUp={() => save({ cropX })} style={{ flex: 1 }} />
          </label>
          <label className="row tiny">
            <input type="checkbox" checked={clip.captions} onChange={(e) => save({ captions: e.target.checked })} /> Burn in captions
          </label>
          <div className="row">
            <button className="btn primary small" disabled={!!busy || clip.status === 'exporting'} onClick={() => run('export', () => api.exportClip(clip.id))} data-testid="export-clip">
              {clip.status === 'exporting' ? 'Cutting…' : clip.status === 'done' ? 'Export again' : 'Export 9:16'}
            </button>
            {clip.status === 'done' && clip.shortVideoId && (
              <button className="btn small" onClick={() => nav.go({ page: 'video', id: clip.shortVideoId!, tab: 'publish' })} data-testid="open-short">
                Open Short
              </button>
            )}
            {clip.outputPath && (
              <button className="btn ghost small" onClick={() => api.revealFile(clip.outputPath!)}>
                Show file
              </button>
            )}
            <span style={{ flex: 1 }} />
            <button className="btn ghost small danger" onClick={() => run('del', () => api.deleteClip(clip.id))}>
              Remove
            </button>
          </div>
          {clip.error && <div className="error tiny">{clip.error}</div>}
        </div>
      </div>
    </div>
  )
}
