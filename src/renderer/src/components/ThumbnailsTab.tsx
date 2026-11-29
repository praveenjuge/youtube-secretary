import { Sparkles, ImagePlus } from 'vadivam-react'
import { useEffect, useState } from 'react'
import type { ThumbnailConcept, Video } from '@shared/types'
import { api, useData, cleanError, fileUrl } from '../api'

export function ThumbnailsTab({ video }: { video: Video }): React.JSX.Element {
  const { data: thumbs } = useData(() => api.listThumbnails(video.id), ['videos'], [video.id])
  const { data: recent } = useData(() => api.recentThumbnails(), ['videos'])
  const [concepts, setConcepts] = useState<ThumbnailConcept[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const [dropping, setDropping] = useState(false)
  const [dark, setDark] = useState(true)

  useEffect(() => {
    api.latestThumbnailConcepts(video.id).then(setConcepts)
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

  const copy = async (text: string): Promise<void> => {
    await navigator.clipboard.writeText(text)
    setCopied(text)
    setTimeout(() => setCopied(null), 1500)
  }

  const onDrop = (e: React.DragEvent): void => {
    e.preventDefault()
    setDropping(false)
    const files = [...e.dataTransfer.files]
    void run('add', async () => {
      for (const f of files) await api.addThumbnail(video.id, window.bridge.pathForFile(f))
    })
  }

  const active = thumbs?.find((t) => t.isActive)

  return (
    <div className="stack" style={{ gap: 18 }}>
      {error && <div className="error">{error}</div>}

      <div className="row">
        <button className="btn primary" disabled={!!busy} onClick={() => run('concepts', async () => setConcepts(await api.thumbnailConcepts(video.id)))} data-testid="thumb-concepts">
          <Sparkles />
          {busy === 'concepts' ? 'Claude is thinking…' : concepts ? 'New concepts' : 'Get thumbnail ideas'}
        </button>
        <span className="muted tiny">Copy a prompt into your image tool, then drop the image here.</span>
      </div>

      {concepts && (
        <div className="grid-3" data-testid="concepts">
          {concepts.map((c) => (
            <div key={c.name} className="card stack" style={{ gap: 8 }}>
              <div className="row">
                <strong>{c.name}</strong>
                <span style={{ flex: 1 }} />
                <span className="pill blue">“{c.overlayText}”</span>
              </div>
              <div className="tiny muted">{c.layout}</div>
              <div className="tiny selectable" style={{ background: 'var(--bg-2)', padding: 8, borderRadius: 6, maxHeight: 160, overflow: 'auto' }}>
                {c.imagePrompt}
              </div>
              <div className="row">
                <button className="btn small" onClick={() => copy(c.imagePrompt)}>
                  {copied === c.imagePrompt ? 'Copied' : 'Copy prompt'}
                </button>
                <button className="btn small" onClick={() => copy(c.overlayText)}>
                  {copied === c.overlayText ? 'Copied' : 'Copy text'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div
        onDragOver={(e) => {
          e.preventDefault()
          setDropping(true)
        }}
        onDragLeave={() => setDropping(false)}
        onDrop={onDrop}
        className="card"
        style={{ border: `2px dashed ${dropping ? 'var(--accent)' : 'var(--line-2)'}`, boxShadow: 'none' }}
        data-testid="thumb-drop"
      >
        <div className="row" style={{ marginBottom: thumbs?.length ? 12 : 0 }}>
          <strong>Your thumbnails</strong>
          <span className="muted tiny">Drop images here (PNG, JPG, WebP). They’re resized to 1280×720 under 2 MB.</span>
          <span style={{ flex: 1 }} />
          <button className="btn small" onClick={() => run('add', () => api.addThumbnail(video.id))}>
            <ImagePlus /> Add image…
          </button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
          {(thumbs ?? []).map((t) => (
            <div key={t.id} style={{ position: 'relative' }}>
              <img
                src={fileUrl(t.filePath)}
                alt=""
                onClick={() => api.setActiveThumbnail(t.id)}
                style={{ width: '100%', aspectRatio: '16/9', objectFit: 'cover', borderRadius: 8, outline: t.isActive ? '3px solid var(--accent)' : 'none', cursor: 'pointer' }}
              />
              <div className="row tiny" style={{ marginTop: 4 }}>
                {t.isActive ? <span className="pill blue">Active</span> : <span className="muted">Click to use</span>}
                {t.uploadedAt && <span className="pill green">On YouTube</span>}
                <span style={{ flex: 1 }} />
                <button className="btn ghost small" onClick={() => api.deleteThumbnail(t.id)}>
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {active && (
        <div className="card" data-testid="thumb-preview">
          <div className="row" style={{ marginBottom: 12 }}>
            <strong>How it looks next to your recent videos</strong>
            <span style={{ flex: 1 }} />
            <div className="segmented">
              <button className={dark ? 'on' : ''} onClick={() => setDark(true)}>
                Dark
              </button>
              <button className={!dark ? 'on' : ''} onClick={() => setDark(false)}>
                Light
              </button>
            </div>
            {video.youtubeId && (
              <button
                className="btn primary"
                disabled={!!busy}
                data-testid="push-thumb"
                onClick={() => run('push', async () => confirm('Set this thumbnail on YouTube?') && api.pushThumbnail(video.id))}
              >
                {busy === 'push' ? 'Uploading…' : 'Set on YouTube'}
              </button>
            )}
          </div>
          <div style={{ background: dark ? '#0f0f0f' : '#fff', color: dark ? '#f1f1f1' : '#0f0f0f', padding: 16, borderRadius: 10 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14 }}>
              {[{ title: video.title, url: fileUrl(active.filePath), mine: true }, ...(recent ?? []).slice(0, 5).map((r) => ({ ...r, mine: false }))].map((r, i) => (
                <div key={i}>
                  <img src={r.url} alt="" style={{ width: '100%', aspectRatio: '16/9', objectFit: 'cover', borderRadius: 10, outline: r.mine ? '2px solid #3ea6ff' : 'none' }} />
                  <div style={{ fontSize: 13, fontWeight: 600, marginTop: 6, lineHeight: 1.3 }}>{r.title}</div>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 14, marginTop: 16, alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: 11, opacity: 0.6, marginBottom: 4 }}>Search result</div>
                <img src={fileUrl(active.filePath)} alt="" style={{ width: 246, aspectRatio: '16/9', objectFit: 'cover', borderRadius: 8 }} />
              </div>
              <div>
                <div style={{ fontSize: 11, opacity: 0.6, marginBottom: 4 }}>Up next (small)</div>
                <img src={fileUrl(active.filePath)} alt="" style={{ width: 168, aspectRatio: '16/9', objectFit: 'cover', borderRadius: 8 }} />
              </div>
              <div>
                <div style={{ fontSize: 11, opacity: 0.6, marginBottom: 4 }}>Phone</div>
                <img src={fileUrl(active.filePath)} alt="" style={{ width: 120, aspectRatio: '16/9', objectFit: 'cover', borderRadius: 6 }} />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
