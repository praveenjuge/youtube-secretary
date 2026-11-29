import { FileText, PenLine, Image as ImageIcon, Scissors, Upload, ArrowLeft, ExternalLink, NotebookPen, Share2, ChartLine } from 'vadivam-react'
import { InsightsTab } from '../components/InsightsTab'
import { ScriptTab } from '../components/ScriptTab'
import { ShareTab } from '../components/ShareTab'
import { useEffect, useState } from 'react'
import type { Video } from '@shared/types'
import { STAGES, STAGE_LABELS } from '@shared/types'
import { api, useData, cleanError } from '../api'
import type { Nav } from '../App'
import { VideoThumb } from '../components/VideoThumb'
import { MetadataTab } from '../components/MetadataTab'
import { ThumbnailsTab } from '../components/ThumbnailsTab'
import { PublishTab } from '../components/PublishTab'
import { ShortsTab } from '../components/ShortsTab'
import { fmtDate, fmtDuration, fmtNum, fromLocalInput, toLocalInput } from '../utils'

const TABS: [string, string, typeof FileText][] = [
  ['details', 'Details', FileText],
  ['script', 'Script', NotebookPen],
  ['metadata', 'Title & description', PenLine],
  ['thumbnails', 'Thumbnail', ImageIcon],
  ['shorts', 'Shorts', Scissors],
  ['publish', 'Publish', Upload],
  ['share', 'Share', Share2],
  ['insights', 'Insights', ChartLine]
]

export function VideoDetail({ nav, id }: { nav: Nav; id: string }): React.JSX.Element {
  const { data: video, error } = useData(() => api.getVideo(id), ['videos'], [id])
  const tab = nav.route.tab ?? 'details'
  if (error) return <div className="content error">{error}</div>
  if (!video) return <div className="content muted">Loading…</div>

  return (
    <>
      <div className="toolbar">
        <button className="btn ghost" onClick={() => nav.go({ page: 'library' })}>
          <ArrowLeft /> Back
        </button>
        <h1 style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 560 }}>{video.title || 'Untitled'}</h1>
        <div className="spacer" />
        {video.youtubeId && (
          <button className="btn" onClick={() => api.openExternal(`https://studio.youtube.com/video/${video.youtubeId}/edit`)}>
            <ExternalLink /> Open in Studio
          </button>
        )}
      </div>
      <div className="content">
        <div className="tabs">
          {TABS.map(([k, label, Icon]) => (
            <button key={k} className={tab === k ? 'on' : ''} data-testid={`tab-${k}`} onClick={() => nav.go({ page: 'video', id, tab: k })}>
              <Icon size={14} />
              {label}
            </button>
          ))}
        </div>
        {tab === 'details' && <DetailsTab video={video} />}
        {tab === 'script' && <ScriptTab video={video} />}
        {tab === 'share' && <ShareTab video={video} />}
        {tab === 'insights' && <InsightsTab video={video} />}
        {tab === 'metadata' && <MetadataTab video={video} />}
        {tab === 'thumbnails' && <ThumbnailsTab video={video} />}
        {tab === 'publish' && <PublishTab video={video} />}
        {tab === 'shorts' && <ShortsTab video={video} nav={nav} />}
      </div>
    </>
  )
}

function DetailsTab({ video }: { video: Video }): React.JSX.Element {
  const [notes, setNotes] = useState(video.notes)
  const [title, setTitle] = useState(video.title)
  useEffect(() => {
    setNotes(video.notes)
    setTitle(video.title)
  }, [video.id, video.notes, video.title])

  return (
    <div className="grid-2" style={{ gridTemplateColumns: '1fr 300px' }}>
      <div>
        {!video.youtubeId && (
          <label className="field">
            <span>Working title</span>
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} onBlur={() => title !== video.title && api.updateVideo(video.id, { title })} />
          </label>
        )}
        <div className="grid-2">
          <label className="field">
            <span>Stage</span>
            <select className="select" value={video.stage} onChange={(e) => api.updateVideo(video.id, { stage: e.target.value as Video['stage'] })}>
              {STAGES.map((s) => (
                <option key={s} value={s}>
                  {STAGE_LABELS[s]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Type</span>
            <select className="select" value={video.kind} onChange={(e) => api.updateVideo(video.id, { kind: e.target.value as Video['kind'] })}>
              <option value="long">Long-form</option>
              <option value="short">Short</option>
            </select>
          </label>
        </div>
        {!video.youtubeId && (
          <label className="field">
            <span>Planned publish date</span>
            <input
              className="input"
              type="datetime-local"
              value={toLocalInput(video.scheduledAt)}
              onChange={(e) => api.updateVideo(video.id, { scheduledAt: fromLocalInput(e.target.value) })}
            />
          </label>
        )}
        <label className="field">
          <span>Notes</span>
          <textarea className="textarea" rows={5} value={notes} placeholder="What's this video about? Key points, links to mention…" onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== video.notes && api.updateVideo(video.id, { notes })} />
        </label>
        {video.transcript && video.transcript.length > 0 && (
          <details className="card" style={{ marginBottom: 14 }} data-testid="transcript">
            <summary style={{ fontWeight: 600 }}>Transcript ({video.transcript.length} lines)</summary>
            <div className="selectable tiny" style={{ maxHeight: 300, overflow: 'auto', marginTop: 8 }}>
              {video.transcript.map((t, i) => (
                <div key={i}>
                  <span className="muted" style={{ fontFamily: 'var(--mono)' }}>{fmtDuration(t.start)}</span> {t.text}
                </div>
              ))}
            </div>
          </details>
        )}
        {video.youtubeId && (
          <>
            <div className="section-title">Current description on YouTube</div>
            <pre className="card selectable" style={{ whiteSpace: 'pre-wrap', fontFamily: 'var(--font)', margin: 0 }}>
              {video.description || <span className="muted">Empty</span>}
            </pre>
          </>
        )}
      </div>
      <div className="stack" style={{ alignContent: 'start' }}>
        <div className="card" data-testid="video-stats">
          <VideoThumb video={video} />
          <div style={{ marginTop: 10 }} className="tiny muted">
            {video.youtubeId ? (
              <>
                {fmtNum(video.views)} views · {fmtNum(video.likes)} likes · {video.commentCount} comments
                <br />
                {fmtDate(video.publishedAt ?? video.scheduledAt)} · {fmtDuration(video.durationS)} · {video.privacy}
              </>
            ) : (
              'Not on YouTube yet'
            )}
          </div>
        </div>
        <RecordingCard video={video} />
        {video.audit.length > 0 && (
          <div className="card" data-testid="audit">
            <h3>Could be better</h3>
            {video.audit.map((i) => (
              <div key={i.code} className="row" style={{ padding: '3px 0' }}>
                <span className="pill orange">!</span> {i.label}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function RecordingCard({ video }: { video: Video }): React.JSX.Element {
  const [error, setError] = useState<string | null>(null)
  const act = async (fn: () => Promise<unknown>): Promise<void> => {
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(cleanError(e))
    }
  }
  const attach = (): Promise<void> =>
    act(async () => {
      const f = await api.pickFile([{ name: 'Video', extensions: ['mp4', 'mov', 'm4v', 'webm', 'mkv'] }])
      if (f) await api.attachFile(video.id, f)
    })
  const status = { none: 'No transcript', running: 'Transcribing…', done: 'Transcript ready', error: 'Transcription failed' }[video.transcriptStatus]
  return (
    <div className="card" data-testid="recording-card">
      <h3>Recording</h3>
      {error && <div className="error">{error}</div>}
      {video.filePath ? (
        <>
          <div className="tiny selectable" style={{ wordBreak: 'break-all' }}>{video.filePath}</div>
          <div className="tiny muted" style={{ margin: '6px 0' }} data-testid="transcript-status">{status}</div>
          <div className="row">
            <button className="btn small" onClick={() => api.revealFile(video.filePath!)}>Show in Finder</button>
            <button className="btn small" disabled={video.transcriptStatus === 'running'} onClick={() => act(() => api.transcribe(video.id))} data-testid="transcribe">
              {video.transcriptStatus === 'done' ? 'Transcribe again' : 'Transcribe'}
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="tiny muted" style={{ marginBottom: 6 }}>{video.youtubeId ? 'Not needed for published videos: Claude uses YouTube captions.' : 'No file yet.'}</div>
          <button className="btn small" onClick={attach}>Attach video file</button>
        </>
      )}
    </div>
  )
}
