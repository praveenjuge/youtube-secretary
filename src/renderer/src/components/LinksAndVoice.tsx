import { Sparkles } from 'vadivam-react'
import { useState } from 'react'
import type { LinkItem } from '@shared/types'
import { api, useData, cleanError } from '../api'

export function LinksEditor(): React.JSX.Element {
  const { data: links } = useData(() => api.listLinks(), ['settings'])
  const [label, setLabel] = useState('')
  const [url, setUrl] = useState('')
  const [kind, setKind] = useState<LinkItem['kind']>('product')
  const [error, setError] = useState<string | null>(null)

  const add = async (): Promise<void> => {
    setError(null)
    try {
      await api.saveLink({ label, url, kind, inFooter: kind === 'social' })
      setLabel('')
      setUrl('')
    } catch (e) {
      setError(cleanError(e))
    }
  }

  return (
    <div className="card" data-testid="links">
      <div className="tiny muted" style={{ marginBottom: 8 }}>
        Claude uses these exact URLs in descriptions. Links marked “footer” go at the bottom of every description.
      </div>
      {error && <div className="error">{error}</div>}
      <table className="table">
        <tbody>
          {(links ?? []).map((l) => (
            <tr key={l.id}>
              <td style={{ width: 140, fontWeight: 500 }}>{l.label}</td>
              <td className="muted selectable" style={{ wordBreak: 'break-all' }}>{l.url}</td>
              <td style={{ width: 70 }}>
                <span className={`pill ${l.kind === 'product' ? 'blue' : ''}`}>{l.kind}</span>
              </td>
              <td style={{ width: 80 }}>
                <label className="row tiny">
                  <input type="checkbox" checked={l.inFooter} onChange={(e) => api.saveLink({ ...l, inFooter: e.target.checked })} /> footer
                </label>
              </td>
              <td style={{ width: 30 }}>
                <button className="btn ghost small" onClick={() => api.deleteLink(l.id)} title="Remove">
                  ✕
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row" style={{ marginTop: 10 }}>
        <input className="input" style={{ width: 140 }} placeholder="Label" value={label} onChange={(e) => setLabel(e.target.value)} />
        <input className="input" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} />
        <select className="select" style={{ width: 100 }} value={kind} onChange={(e) => setKind(e.target.value as LinkItem['kind'])}>
          <option value="product">Product</option>
          <option value="social">Social</option>
        </select>
        <button className="btn" onClick={add} disabled={!label || !url}>
          Add
        </button>
      </div>
    </div>
  )
}

export function VoiceCard(): React.JSX.Element {
  const { data: voice } = useData(() => api.getVoiceProfile(), ['settings'])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const build = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      await api.buildVoiceProfile()
    } catch (e) {
      setError(cleanError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card" data-testid="voice">
      {error && <div className="error">{error}</div>}
      <div className="row" style={{ marginBottom: voice ? 10 : 0 }}>
        <div className="tiny muted">Claude studies all your titles and top videos so its writing sounds like you.</div>
        <span style={{ flex: 1 }} />
        <button className="btn" onClick={build} disabled={busy} data-testid="build-voice">
          <Sparkles />
          {busy ? 'Learning your voice…' : voice ? 'Rebuild' : 'Learn my voice'}
        </button>
      </div>
      {voice && (
        <div className="selectable">
          <p style={{ marginTop: 0 }}>{voice.summary}</p>
          <div className="grid-2">
            <div>
              <strong className="tiny">Title patterns</strong>
              <ul className="tiny" style={{ paddingLeft: 16 }}>
                {voice.titlePatterns.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
            <div>
              <strong className="tiny">What works</strong>
              <ul className="tiny" style={{ paddingLeft: 16 }}>
                {voice.whatWorks.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
