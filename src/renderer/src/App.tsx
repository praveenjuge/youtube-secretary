import { useCallback, useState } from 'react'
import type { AppEvent } from '@shared/types'
import { api, useData, useEvent } from './api'
import { Jobs } from './components/Jobs'
import { Library } from './pages/Library'
import { VideoDetail } from './pages/VideoDetail'
import { SettingsPage } from './pages/Settings'
import { Today } from './pages/Today'
import { Pipeline } from './pages/Pipeline'
import { Comments } from './pages/Comments'
import { Analytics } from './pages/Analytics'
import { Refresh, Activity } from './pages/Refresh'

export type Route = { page: string; id?: string; tab?: string }

export interface Nav {
  route: Route
  go: (r: Route) => void
}

const NAV: { page: string; label: string; icon: string; section?: string }[] = [
  { page: 'today', label: 'Today', icon: '☀', section: 'Secretary' },
  { page: 'pipeline', label: 'Pipeline', icon: '▦', section: 'Secretary' },
  { page: 'comments', label: 'Comments', icon: '✉', section: 'Secretary' },
  { page: 'library', label: 'Library', icon: '▤', section: 'Channel' },
  { page: 'refresh', label: 'Refresh old videos', icon: '↻', section: 'Channel' },
  { page: 'analytics', label: 'Analytics', icon: '◔', section: 'Channel' },
  { page: 'activity', label: 'Activity', icon: '☰', section: 'App' },
  { page: 'settings', label: 'Settings', icon: '⚙', section: 'App' }
]

export function App(): React.JSX.Element {
  const [route, setRoute] = useState<Route>({ page: 'today' })
  const go = useCallback((r: Route) => setRoute(r), [])
  const nav: Nav = { route, go }
  const { data: channel } = useData(() => api.getChannel(), ['auth', 'videos'])

  useEvent(
    useCallback((e: AppEvent) => {
      if (e.type === 'navigate') {
        const [page, id] = e.path.split('/')
        setRoute({ page, id })
      }
    }, [])
  )

  let body: React.JSX.Element
  switch (route.page) {
    case 'video':
      body = <VideoDetail nav={nav} id={route.id!} />
      break
    case 'settings':
      body = <SettingsPage />
      break
    case 'today':
      body = <Today nav={nav} />
      break
    case 'pipeline':
      body = <Pipeline nav={nav} />
      break
    case 'comments':
      body = <Comments />
      break
    case 'analytics':
      body = <Analytics />
      break
    case 'refresh':
      body = <Refresh nav={nav} />
      break
    case 'activity':
      body = <Activity />
      break
    default:
      body = <Library nav={nav} />
  }

  let lastSection = ''
  return (
    <div className="app">
      <nav className="sidebar">
        {NAV.map((n) => {
          const heading = n.section && n.section !== lastSection ? n.section : null
          if (n.section) lastSection = n.section
          return (
            <div key={n.page}>
              {heading && <div className="side-heading">{heading}</div>}
              <button
                className={`side-item ${route.page === n.page ? 'active' : ''}`}
                data-testid={`nav-${n.page}`}
                onClick={() => go({ page: n.page })}
              >
                <span className="icon">{n.icon}</span>
                {n.label}
              </button>
            </div>
          )
        })}
        <div className="side-footer">
          {channel ? (
            <>
              <strong>{channel.title}</strong>
              <div>
                {channel.handle} · {channel.subscribers.toLocaleString()} subscribers
              </div>
            </>
          ) : (
            'Not connected to YouTube'
          )}
        </div>
      </nav>
      <main className="main">{body}</main>
      <Jobs />
    </div>
  )
}
