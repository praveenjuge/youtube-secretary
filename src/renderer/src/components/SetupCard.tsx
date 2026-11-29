import { CircleCheck, ChevronRight } from 'vadivam-react'
import { api, useData } from '../api'
import type { Nav } from '../App'

/** First-run checklist. Disappears once everything is connected. */
export function SetupCard({ nav }: { nav: Nav }): React.JSX.Element | null {
  const { data: auth } = useData(() => api.authStatus(), ['auth', 'settings'])
  const { data: settings } = useData(() => api.getSettings(), ['settings'])
  const { data: voice } = useData(() => api.getVoiceProfile(), ['settings'])
  const { data: videos } = useData(() => api.listVideos(), ['videos'])
  const { data: tools } = useData(() => api.toolStatus(), ['settings'])
  if (!auth || !settings || !videos || !tools) return null

  const steps = [
    { done: auth.anthropic.ok, label: 'Connect Claude', hint: 'Run `ant auth login` in Terminal', act: () => api.openSettings() },
    { done: auth.googleClientConfigured, label: 'Add your Google OAuth client', hint: 'Settings › Accounts', act: () => api.openSettings() },
    { done: auth.googleSignedIn, label: 'Sign in to YouTube', hint: 'Settings › Accounts', act: () => api.openSettings() },
    { done: videos.some((v) => v.youtubeId), label: 'Sync your channel', hint: 'Pulls every video and its stats', act: () => nav.go({ page: 'library', id: 'sync' }) },
    { done: !!voice, label: 'Teach Claude your voice', hint: 'Settings › Writing', act: () => api.openSettings() },
    { done: !!settings.recordingsFolder && !!tools.model, label: 'Pick a recordings folder', hint: 'Settings › Recordings', act: () => api.openSettings() }
  ]
  const left = steps.filter((s) => !s.done).length
  if (!left) return null
  return (
    <div className="card" style={{ marginBottom: 16 }} data-testid="setup">
      <div className="row" style={{ marginBottom: 6 }}>
        <strong>Finish setting up</strong>
        <span className="muted tiny">
          {steps.length - left} of {steps.length} done
        </span>
      </div>
      {steps.map((s) => (
        <button key={s.label} className="side-item" style={{ height: 34 }} onClick={s.act} disabled={s.done}>
          <span className="icon" style={{ color: s.done ? 'var(--green)' : 'var(--text-3)' }}>
            <CircleCheck />
          </span>
          <span style={{ textDecoration: s.done ? 'line-through' : undefined, color: s.done ? 'var(--text-2)' : undefined }}>{s.label}</span>
          <span className="muted tiny" style={{ marginLeft: 'auto' }}>
            {!s.done && s.hint}
          </span>
          {!s.done && <ChevronRight size={14} />}
        </button>
      ))}
    </div>
  )
}
