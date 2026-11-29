import { useEffect, useRef, useState } from 'react'
import { Sparkles, NotebookPen, Monitor, X, Play, Pause } from 'vadivam-react'
import type { Video } from '@shared/types'
import { api, cleanError } from '../api'
import { Markdown } from './Markdown'

export function ScriptTab({ video }: { video: Video }): React.JSX.Element {
  const [text, setText] = useState(video.script)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState(!video.script)
  const [prompter, setPrompter] = useState(false)

  useEffect(() => setText(video.script), [video.id, video.script])

  const write = async (mode: 'outline' | 'script'): Promise<void> => {
    if (text.trim() && !confirm('Replace the current script?')) return
    setBusy(mode)
    setError(null)
    try {
      const v = await api.writeScript(video.id, mode)
      setText(v.script)
      setEditing(false)
    } catch (e) {
      setError(cleanError(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div style={{ maxWidth: 820 }}>
      {error && <div className="error">{error}</div>}
      <div className="row" style={{ marginBottom: 14 }}>
        <button className="btn primary" disabled={!!busy} onClick={() => write('outline')} data-testid="write-outline">
          <Sparkles /> {busy === 'outline' ? 'Writing…' : 'Outline'}
        </button>
        <button className="btn" disabled={!!busy} onClick={() => write('script')} data-testid="write-script">
          <NotebookPen /> {busy === 'script' ? 'Writing…' : 'Full script'}
        </button>
        <span className="muted tiny">Based on your notes and what worked in your best videos.</span>
        <span style={{ flex: 1 }} />
        {text.trim() && (
          <>
            <button className="btn ghost" onClick={() => setEditing((e) => !e)}>
              {editing ? 'Preview' : 'Edit'}
            </button>
            <button className="btn" onClick={() => setPrompter(true)} data-testid="teleprompter">
              <Monitor /> Teleprompter
            </button>
          </>
        )}
      </div>
      {editing ? (
        <textarea
          className="textarea"
          rows={24}
          value={text}
          placeholder="Write or generate your outline here. Markdown works."
          onChange={(e) => setText(e.target.value)}
          onBlur={() => text !== video.script && api.updateVideo(video.id, { script: text })}
          data-testid="script-text"
          style={{ fontFamily: 'var(--mono)', fontSize: 12 }}
        />
      ) : (
        <div className="card selectable" data-testid="script-preview" style={{ fontSize: 14 }}>
          <Markdown text={text} />
        </div>
      )}
      {prompter && <Teleprompter text={text} onClose={() => setPrompter(false)} />}
    </div>
  )
}

/** Full-window, auto-scrolling prompter. Space to pause, arrows to change speed, Esc to close. */
function Teleprompter({ text, onClose }: { text: string; onClose: () => void }): React.JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(40)

  useEffect(() => {
    if (!playing) return
    let last = performance.now()
    let raf = 0
    const step = (t: number): void => {
      if (box.current) box.current.scrollTop += ((t - last) / 1000) * speed
      last = t
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [playing, speed])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
      if (e.key === ' ') (e.preventDefault(), setPlaying((p) => !p))
      if (e.key === 'ArrowUp') setSpeed((s) => Math.min(200, s + 10))
      if (e.key === 'ArrowDown') setSpeed((s) => Math.max(10, s - 10))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const spoken = text.replace(/\*\*/g, '').replace(/^#+\s*/gm, '')
  return (
    <div className="prompter" data-testid="prompter">
      <div className="row prompter-bar">
        <button className="btn small" onClick={() => setPlaying((p) => !p)}>
          {playing ? <Pause size={14} /> : <Play size={14} />} {playing ? 'Pause' : 'Start'}
        </button>
        <span className="tiny">Speed {speed} · ↑↓ to change · Space to pause</span>
        <span style={{ flex: 1 }} />
        <button className="btn small" onClick={onClose}>
          <X size={14} /> Close
        </button>
      </div>
      <div ref={box} className="prompter-text">
        <div style={{ height: '40vh' }} />
        {spoken.split('\n').map((l, i) => (
          <p key={i}>{l || ' '}</p>
        ))}
        <div style={{ height: '60vh' }} />
      </div>
    </div>
  )
}
