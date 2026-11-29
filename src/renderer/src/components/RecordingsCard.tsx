import { useState } from 'react'
import { api, useData, cleanError } from '../api'

export function RecordingsCard(): React.JSX.Element {
  const { data: settings } = useData(() => api.getSettings(), ['settings'])
  const { data: tools, reload } = useData(() => api.toolStatus(), ['settings'])
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const pick = async (): Promise<void> => {
    setError(null)
    try {
      const folder = await api.pickFolder()
      if (!folder) return
      const { found } = await api.setRecordingsFolder(folder)
      setNote(found ? `Found ${found} recording${found > 1 ? 's' : ''}. Adding them now.` : 'Watching for new recordings.')
    } catch (e) {
      setError(cleanError(e))
    }
  }

  const download = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      await api.downloadWhisperModel()
      reload()
    } catch (e) {
      setError(cleanError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="section-title">Recordings</div>
      <div className="card stack" data-testid="recordings">
        {error && <div className="error">{error}</div>}
        <div className="row">
          <div>
            <strong>Recordings folder</strong>
            <div className="tiny muted">New videos saved here show up as drafts and get transcribed on your Mac.</div>
            <div className="tiny selectable" style={{ marginTop: 4 }}>{settings?.recordingsFolder ?? 'Not set'}</div>
            {note && <div className="tiny" style={{ marginTop: 4 }}>{note}</div>}
          </div>
          <span style={{ flex: 1 }} />
          {settings?.recordingsFolder && (
            <button className="btn" onClick={() => api.setRecordingsFolder(null)}>
              Stop watching
            </button>
          )}
          <button className="btn" onClick={pick}>
            {settings?.recordingsFolder ? 'Change' : 'Choose folder'}
          </button>
        </div>
        <div className="row">
          <div>
            <strong>Blog folder</strong>
            <div className="tiny muted">Where “Write blog post” saves markdown and screenshots.</div>
            <div className="tiny selectable" style={{ marginTop: 4 }}>{settings?.blogFolder ?? '~/Documents/YouTube Secretary/Blog'}</div>
          </div>
          <span style={{ flex: 1 }} />
          <button
            className="btn"
            onClick={async () => {
              const f = await api.pickFolder()
              if (f) await api.setSettings({ blogFolder: f })
            }}
          >
            Change
          </button>
        </div>
        <div className="row">
          <div>
            <strong>Transcription</strong>
            <div className="tiny muted">
              ffmpeg {tools?.ffmpeg ? '✓' : '✗'} · whisper-cli {tools?.whisper ? '✓' : '✗'} · model {tools?.model ? '✓' : 'not downloaded'}
            </div>
            {!tools?.whisper && <div className="tiny">Install with: brew install ffmpeg whisper-cpp</div>}
          </div>
          <span style={{ flex: 1 }} />
          {!tools?.model && (
            <button className="btn" onClick={download} disabled={busy} data-testid="download-model">
              {busy ? 'Downloading…' : 'Download model (148 MB)'}
            </button>
          )}
        </div>
      </div>
    </>
  )
}
