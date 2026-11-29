import { Sparkles } from 'vadivam-react'
import { useEffect, useState } from 'react'
import type { MetadataDraft, Video } from '@shared/types'
import { api, useData, cleanError } from '../api'
import { fmtDateTime } from '../utils'

export function MetadataTab({ video }: { video: Video }): React.JSX.Element {
  const { data: versions } = useData(() => api.listVersions(video.id), ['videos'], [video.id])
  const [draft, setDraft] = useState<MetadataDraft | null>(null)
  const [title, setTitle] = useState(video.title)
  const [body, setBody] = useState(video.description)
  const [tags, setTags] = useState(video.tags.join(', '))
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    setTitle(video.title)
    setBody(video.description)
    setTags(video.tags.join(', '))
    api.latestMetadataDraft(video.id).then(setDraft)
  }, [video.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (label: string, fn: () => Promise<void>): Promise<void> => {
    setBusy(label)
    setError(null)
    setNotice(null)
    try {
      await fn()
    } catch (e) {
      setError(cleanError(e))
    } finally {
      setBusy(null)
    }
  }

  const generate = (): Promise<void> =>
    run('generate', async () => {
      const d = await api.draftMetadata(video.id)
      setDraft(d)
      await fillFromDraft(d, d.titles[0]?.title ?? title)
    })

  const fillFromDraft = async (d: MetadataDraft, t: string): Promise<void> => {
    setTitle(t)
    setBody(await api.composeDescription(d.description, d.chapters, d.hashtags))
    setTags(d.tags.join(', '))
  }

  const tagList = (): string[] =>
    tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)

  const save = (): Promise<void> =>
    run('save', async () => {
      await api.saveVersion(video.id, { title, description: body, tags: tagList() })
      setNotice(video.youtubeId ? 'Saved as a new version. Apply it to push to YouTube.' : 'Saved.')
    })

  const apply = (versionId: string): Promise<void> =>
    run('apply', async () => {
      if (video.youtubeId && !confirm('Update this video on YouTube with this version?')) return
      await api.applyVersion(versionId)
      setNotice(video.youtubeId ? 'Updated on YouTube.' : 'Applied.')
    })

  const dirty = title !== video.title || body !== video.description || tagList().join(',') !== video.tags.join(',')
  const latestUnapplied = versions?.find((v) => !v.appliedAt)

  return (
    <div className="grid-2" style={{ gridTemplateColumns: '1fr 320px' }}>
      <div>
        {error && <div className="error">{error}</div>}
        {notice && <div className="card" style={{ marginBottom: 12 }}>{notice}</div>}
        <div className="row" style={{ marginBottom: 14 }}>
          <button className="btn primary" onClick={generate} disabled={!!busy} data-testid="generate-metadata">
            <Sparkles />
            {busy === 'generate' ? 'Claude is writing…' : draft ? 'Write again' : 'Write with Claude'}
          </button>
          <span className="muted tiny">Uses the transcript (or YouTube captions) and your channel voice.</span>
        </div>

        <label className="field">
          <span>
            Title <span className="muted">({title.length}/100)</span>
          </span>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} data-testid="meta-title" />
        </label>
        <label className="field">
          <span>
            Description <span className="muted">({body.length}/5000)</span>
          </span>
          <textarea className="textarea" rows={16} value={body} onChange={(e) => setBody(e.target.value)} data-testid="meta-description" />
        </label>
        <label className="field">
          <span>Tags (comma separated)</span>
          <input className="input" value={tags} onChange={(e) => setTags(e.target.value)} />
        </label>
        <div className="row">
          <button className="btn" onClick={save} disabled={!!busy || !dirty} data-testid="save-version">
            Save version
          </button>
          {video.youtubeId && latestUnapplied && (
            <button className="btn primary" onClick={() => apply(latestUnapplied.id)} disabled={!!busy} data-testid="apply-version">
              {busy === 'apply' ? 'Updating YouTube…' : 'Apply latest version to YouTube'}
            </button>
          )}
        </div>
      </div>

      <div className="stack" style={{ alignContent: 'start' }}>
        {draft && (
          <div className="card" data-testid="title-options">
            <h3>Title options</h3>
            {draft.titles.map((t) => (
              <button
                key={t.title}
                className="side-item"
                style={{ display: 'block', padding: '6px 8px', background: t.title === title ? 'var(--accent-soft)' : undefined }}
                onClick={() => setTitle(t.title)}
              >
                <div style={{ fontWeight: 500 }}>{t.title}</div>
                <div className="tiny muted">{t.reason}</div>
              </button>
            ))}
          </div>
        )}
        <div className="card">
          <h3>Versions</h3>
          {(versions ?? []).length === 0 && <div className="muted tiny">No versions yet.</div>}
          {(versions ?? []).slice(0, 12).map((v) => (
            <div key={v.id} style={{ padding: '6px 0', borderTop: '1px solid var(--line)' }}>
              <div style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v.title}</div>
              <div className="row tiny muted">
                <span>{v.source === 'youtube' ? 'Original' : v.source}</span>·<span>{fmtDateTime(v.createdAt)}</span>
                {v.appliedAt ? <span className="pill green">applied</span> : <span className="pill">saved</span>}
                <span style={{ flex: 1 }} />
                <button
                  className="btn ghost small"
                  onClick={() => {
                    setTitle(v.title)
                    setBody(v.description)
                    setTags(v.tags.join(', '))
                  }}
                >
                  Load
                </button>
                {video.youtubeId && !v.appliedAt && (
                  <button className="btn ghost small" onClick={() => apply(v.id)} disabled={!!busy}>
                    Apply
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
