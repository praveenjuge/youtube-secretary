import { useState } from 'react'
import { api, useData, cleanError } from '../api'
import { LinksEditor, VoiceCard } from '../components/LinksAndVoice'
import { RecordingsCard } from '../components/RecordingsCard'

export function SettingsPage(): React.JSX.Element {
  const { data: auth } = useData(() => api.authStatus(), ['auth'])
  const { data: settings } = useData(() => api.getSettings(), ['settings'])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const run = async (fn: () => Promise<unknown>): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(cleanError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="toolbar">
        <h1>Settings</h1>
      </div>
      <div className="content" style={{ maxWidth: 720 }}>
        {error && <div className="error">{error}</div>}

        <div className="section-title">YouTube</div>
        <div className="card stack" data-testid="google-card">
          <div className="row">
            <div>
              <strong>Google OAuth client</strong>
              <div className="tiny muted">The Desktop client JSON from Google Cloud Console.</div>
            </div>
            <div className="spacer" style={{ flex: 1 }} />
            <span className={`pill ${auth?.googleClientConfigured ? 'green' : ''}`}>{auth?.googleClientConfigured ? 'Added' : 'Missing'}</span>
            <button className="btn" disabled={busy} onClick={() => run(() => api.importGoogleClient())}>
              {auth?.googleClientConfigured ? 'Replace' : 'Add client JSON'}
            </button>
          </div>
          <div className="row">
            <div>
              <strong>Channel</strong>
              <div className="tiny muted">
                {auth?.channel ? `${auth.channel.title} (${auth.channel.handle})` : 'Sign in and pick your channel on the Google screen.'}
              </div>
            </div>
            <div className="spacer" style={{ flex: 1 }} />
            {auth?.googleSignedIn ? (
              <>
                <span className="pill green">Connected</span>
                <button className="btn" disabled={busy} onClick={() => run(() => api.signOut())}>
                  Sign out
                </button>
              </>
            ) : (
              <button className="btn primary" disabled={busy || !auth?.googleClientConfigured} onClick={() => run(() => api.signIn())} data-testid="google-signin">
                {busy ? 'Waiting for browser…' : 'Sign in with Google'}
              </button>
            )}
          </div>
        </div>

        <div className="section-title">Claude</div>
        <div className="card row" data-testid="anthropic-card">
          <div>
            <strong>Anthropic</strong>
            <div className="tiny muted">Uses your `ant auth login` session, or ANTHROPIC_API_KEY if it's set.</div>
            <div className="tiny" style={{ marginTop: 4 }}>{auth?.anthropic.detail ?? 'Checking…'}</div>
          </div>
          <div className="spacer" style={{ flex: 1 }} />
          <span className={`pill ${auth?.anthropic.ok ? 'green' : 'red'}`}>{auth ? (auth.anthropic.ok ? 'Connected' : 'Not connected') : '…'}</span>
        </div>

        <RecordingsCard />

        <div className="section-title">Channel voice</div>
        <VoiceCard />

        <div className="section-title">Links</div>
        <LinksEditor />

        {settings && (
          <>
            <div className="section-title">Weekly goal and nudges</div>
            <div className="card row" data-testid="goals">
              <label className="row">
                Long videos
                <input className="input" style={{ width: 60 }} type="number" min={0} max={14} value={settings.weeklyGoalLong} onChange={(e) => api.setSettings({ weeklyGoalLong: Number(e.target.value) })} />
              </label>
              <label className="row">
                Shorts
                <input className="input" style={{ width: 60 }} type="number" min={0} max={21} value={settings.weeklyGoalShorts} onChange={(e) => api.setSettings({ weeklyGoalShorts: Number(e.target.value) })} />
              </label>
              <span style={{ flex: 1 }} />
              <label className="row">
                <input type="checkbox" checked={settings.notifications} onChange={(e) => api.setSettings({ notifications: e.target.checked })} /> macOS notifications
              </label>
            </div>
            <div className="section-title">Reminders and trend radar</div>
            <div className="card stack" data-testid="reminder-settings">
              <div className="row">
                <label className="row">
                  Preferred recording time
                  <input className="input" type="time" style={{ width: 110 }} value={settings.recordingTime} onChange={(e) => api.setSettings({ recordingTime: e.target.value })} />
                </label>
                <span style={{ flex: 1 }} />
                <label className="row">
                  <input type="checkbox" checked={settings.useCalendar} onChange={(e) => api.setSettings({ useCalendar: e.target.checked })} data-testid="use-calendar" /> Find free time in my Calendar
                </label>
              </div>
              <label className="field" style={{ margin: 0 }}>
                <span>Topics the trend radar watches</span>
                <textarea className="textarea" rows={2} style={{ minHeight: 50 }} defaultValue={settings.trendTopics} onBlur={(e) => e.target.value.trim() && api.setSettings({ trendTopics: e.target.value.trim() })} />
              </label>
            </div>
            <div className="section-title">Description footer</div>
            <div className="card">
              <div className="tiny muted" style={{ marginBottom: 6 }}>Leave empty to build it from links marked “footer”.</div>
              <textarea
                className="textarea"
                rows={4}
                defaultValue={settings.footerTemplate}
                placeholder={'Website: https://…\nX: https://…'}
                onBlur={(e) => api.setSettings({ footerTemplate: e.target.value })}
              />
            </div>
            <div className="section-title">AI model</div>
            <div className="card">
              <select className="select" value={settings.aiModel} onChange={(e) => api.setSettings({ aiModel: e.target.value })}>
                <option value="claude-opus-5-5">Claude Opus 5.5 (best quality)</option>
                <option value="claude-sonnet-5-5">Claude Sonnet 5.5 (faster, cheaper)</option>
              </select>
            </div>
          </>
        )}
      </div>
    </>
  )
}
