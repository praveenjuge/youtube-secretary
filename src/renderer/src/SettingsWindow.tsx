import { useState } from 'react'
import { VadivamProvider, Settings as Gear, CircleUser, Video, PenLine, Radar, Download } from 'vadivam-react'
import type { Settings } from '@shared/types'
import { api, useData, cleanError } from './api'
import { LinksEditor, VoiceCard } from './components/LinksAndVoice'
import { RecordingsCard } from './components/RecordingsCard'
import { fmtDateTime } from './utils'

const PANES = [
  { key: 'general', label: 'General', icon: Gear },
  { key: 'accounts', label: 'Accounts', icon: CircleUser },
  { key: 'recordings', label: 'Recordings', icon: Video },
  { key: 'writing', label: 'Writing', icon: PenLine },
  { key: 'radar', label: 'Trend Radar', icon: Radar },
  { key: 'updates', label: 'Updates', icon: Download }
] as const

type Pane = (typeof PANES)[number]['key']

/** The ⌘, window: a toolbar of panes, grouped rows like System Settings. */
export function SettingsWindow(): React.JSX.Element {
  const [pane, setPane] = useState<Pane>('general')
  const { data: settings } = useData(() => api.getSettings(), ['settings'])
  return (
    <VadivamProvider size={22} strokeWidth={1.5} color="currentColor">
      <div className="prefs">
        <div className="prefs-toolbar">
          {PANES.map((p) => {
            const Icon = p.icon
            return (
              <button key={p.key} className={`prefs-tab ${pane === p.key ? 'on' : ''}`} onClick={() => setPane(p.key)} data-testid={`pane-${p.key}`}>
                <Icon />
                <span>{p.label}</span>
              </button>
            )
          })}
        </div>
        <div className="prefs-body">
          {settings && pane === 'general' && <General s={settings} />}
          {pane === 'accounts' && <Accounts />}
          {pane === 'recordings' && <RecordingsCard />}
          {settings && pane === 'writing' && <Writing s={settings} />}
          {settings && pane === 'radar' && <RadarPane s={settings} />}
          {pane === 'updates' && <Updates />}
        </div>
      </div>
    </VadivamProvider>
  )
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <div className="form-row">
      <div>
        <div>{label}</div>
        {hint && <div className="tiny muted">{hint}</div>}
      </div>
      <div className="form-control">{children}</div>
    </div>
  )
}

function Group({ title, children, testid }: { title?: string; children: React.ReactNode; testid?: string }): React.JSX.Element {
  return (
    <>
      {title && <div className="form-title">{title}</div>}
      <div className="form-group" data-testid={testid}>
        {children}
      </div>
    </>
  )
}

function General({ s }: { s: Settings }): React.JSX.Element {
  return (
    <>
      <Group title="Weekly goal" testid="goals">
        <Row label="Long videos per week">
          <input className="input num-input" type="number" min={0} max={14} value={s.weeklyGoalLong} onChange={(e) => api.setSettings({ weeklyGoalLong: Number(e.target.value) })} />
        </Row>
        <Row label="Shorts per week">
          <input className="input num-input" type="number" min={0} max={21} value={s.weeklyGoalShorts} onChange={(e) => api.setSettings({ weeklyGoalShorts: Number(e.target.value) })} />
        </Row>
      </Group>
      <Group title="Reminders" testid="reminder-settings">
        <Row label="Preferred recording time" hint="When the secretary nudges you to record">
          <input className="input" type="time" style={{ width: 110 }} value={s.recordingTime} onChange={(e) => api.setSettings({ recordingTime: e.target.value })} />
        </Row>
        <Row label="Find free time in Calendar" hint="Suggests your next free hour instead (asks for Calendar access once)">
          <input type="checkbox" className="switch" checked={s.useCalendar} onChange={(e) => api.setSettings({ useCalendar: e.target.checked })} data-testid="use-calendar" />
        </Row>
        <Row label="Notifications" hint="At most once a day for each kind of nudge">
          <input type="checkbox" className="switch" checked={s.notifications} onChange={(e) => api.setSettings({ notifications: e.target.checked })} />
        </Row>
      </Group>
      <Group title="Old videos">
        <Row label="Apply low-risk fixes automatically" hint="Chapters and link footer only. Every change can be undone in Activity.">
          <input type="checkbox" className="switch" checked={s.autoApplyLowRisk} onChange={(e) => api.setSettings({ autoApplyLowRisk: e.target.checked })} />
        </Row>
      </Group>
    </>
  )
}

function Accounts(): React.JSX.Element {
  const { data: auth } = useData(() => api.authStatus(), ['auth'])
  const { data: settings } = useData(() => api.getSettings(), ['settings'])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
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
      {error && <div className="error">{error}</div>}
      <Group title="YouTube" testid="google-card">
        <Row label="Google OAuth client" hint="The Desktop client JSON from Google Cloud Console">
          <span className={`pill ${auth?.googleClientConfigured ? 'green' : ''}`}>{auth?.googleClientConfigured ? 'Added' : 'Missing'}</span>
          <button className="btn" disabled={busy} onClick={() => run(() => api.importGoogleClient())}>
            {auth?.googleClientConfigured ? 'Replace…' : 'Choose File…'}
          </button>
        </Row>
        <Row label="Channel" hint={auth?.channel ? `${auth.channel.title} · ${auth.channel.handle}` : 'Pick your channel on the Google screen'}>
          {auth?.googleSignedIn ? (
            <>
              <span className="pill green">Connected</span>
              <button className="btn" disabled={busy} onClick={() => run(() => api.signOut())}>
                Sign Out
              </button>
            </>
          ) : (
            <button className="btn primary" disabled={busy || !auth?.googleClientConfigured} onClick={() => run(() => api.signIn())} data-testid="google-signin">
              {busy ? 'Waiting for browser…' : 'Sign In with Google'}
            </button>
          )}
        </Row>
      </Group>
      <Group title="Claude" testid="anthropic-card">
        <Row label="Anthropic" hint="Uses your `ant auth login` session, or ANTHROPIC_API_KEY if set">
          <span className="tiny muted">{auth?.anthropic.detail ?? 'Checking…'}</span>
          <span className={`pill ${auth?.anthropic.ok ? 'green' : 'red'}`}>{auth ? (auth.anthropic.ok ? 'Connected' : 'Not connected') : '…'}</span>
        </Row>
        {settings && (
          <Row label="Model">
            <select className="select" style={{ width: 230 }} value={settings.aiModel} onChange={(e) => api.setSettings({ aiModel: e.target.value })}>
              <option value="claude-opus-5-5">Claude Opus 5.5 (best)</option>
              <option value="claude-sonnet-5-5">Claude Sonnet 5.5 (faster)</option>
            </select>
          </Row>
        )}
      </Group>
    </>
  )
}

function Writing({ s }: { s: Settings }): React.JSX.Element {
  return (
    <>
      <div className="form-title">Channel voice</div>
      <VoiceCard />
      <div className="form-title">Links</div>
      <LinksEditor />
      <Group title="Description footer">
        <div style={{ padding: 12 }}>
          <div className="tiny muted" style={{ marginBottom: 6 }}>Leave empty to build it from links marked “footer”.</div>
          <textarea className="textarea" rows={4} defaultValue={s.footerTemplate} placeholder={'Website: https://…\nX: https://…'} onBlur={(e) => api.setSettings({ footerTemplate: e.target.value })} />
        </div>
      </Group>
    </>
  )
}

function RadarPane({ s }: { s: Settings }): React.JSX.Element {
  return (
    <Group title="Topics to watch">
      <div style={{ padding: 12 }}>
        <div className="tiny muted" style={{ marginBottom: 6 }}>Every day Claude searches the web for this week’s news in these topics and turns it into ideas.</div>
        <textarea className="textarea" rows={3} defaultValue={s.trendTopics} onBlur={(e) => e.target.value.trim() && api.setSettings({ trendTopics: e.target.value.trim() })} data-testid="trend-topics" />
      </div>
    </Group>
  )
}

function Updates(): React.JSX.Element {
  const { data: info } = useData(() => api.appInfo(), [])
  const { data: state, reload } = useData(() => api.updateState(), [])
  const [busy, setBusy] = useState(false)
  const label = { idle: 'Up to date', checking: 'Checking…', downloading: `Downloading ${state?.available ?? ''}… ${Math.round((state?.progress ?? 0) * 100)}%`, ready: `Version ${state?.available} is ready`, error: 'Couldn’t check' }
  return (
    <>
      <Group title="Software update" testid="updates">
        <Row label={`YouTube Secretary ${info?.version ?? ''}`} hint={state?.error ?? (state?.checkedAt ? `Last checked ${fmtDateTime(state.checkedAt)}` : 'Checks GitHub Releases every few hours')}>
          <span className="tiny muted">{state ? label[state.status] : ''}</span>
          <button
            className="btn"
            disabled={busy || state?.status === 'checking' || state?.status === 'downloading'}
            onClick={async () => {
              setBusy(true)
              await api.checkForUpdates()
              reload()
              setBusy(false)
            }}
            data-testid="check-updates"
          >
            {state?.status === 'ready' ? 'Restart to Update' : 'Check Now'}
          </button>
        </Row>
      </Group>
      <Group title="Data">
        <Row label="App data folder" hint={info?.dataFolder}>
          <button className="btn" onClick={() => api.revealDataFolder()}>
            Show in Finder
          </button>
        </Row>
      </Group>
    </>
  )
}
