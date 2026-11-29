import { useCallback, useEffect, useState } from 'react'
import { VadivamProvider, Sun, Kanban, MessageSquareText, Library as LibraryIcon, RefreshCw, ChartColumn, Activity as ActivityIcon, Settings, Search, Telescope, Hash, FlaskConical, Radar } from 'vadivam-react'
import { Trends } from './pages/Trends'
import { Competitors, Keywords, Tests } from './pages/Growth'
import type { AppEvent } from '@shared/types'
import { api, useData, useEvent } from './api'
import { Jobs } from './components/Jobs'
import { CommandPalette } from './components/CommandPalette'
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

type IconType = typeof Sun

export const NAV: { page: string; label: string; icon: IconType; section: string; badge?: 'comments' | 'ideas' | 'refresh' | 'trends' }[] = [
  { page: 'today', label: 'Today', icon: Sun, section: 'Secretary' },
  { page: 'pipeline', label: 'Pipeline', icon: Kanban, section: 'Secretary', badge: 'ideas' },
  { page: 'trends', label: 'Trend radar', icon: Radar, section: 'Secretary', badge: 'trends' },
  { page: 'comments', label: 'Comments', icon: MessageSquareText, section: 'Secretary', badge: 'comments' },
  { page: 'library', label: 'Library', icon: LibraryIcon, section: 'Channel' },
  { page: 'refresh', label: 'Refresh old videos', icon: RefreshCw, section: 'Channel', badge: 'refresh' },
  { page: 'analytics', label: 'Analytics', icon: ChartColumn, section: 'Channel' },
  { page: 'competitors', label: 'Competitors', icon: Telescope, section: 'Growth' },
  { page: 'keywords', label: 'Keywords', icon: Hash, section: 'Growth' },
  { page: 'tests', label: 'A/B tests', icon: FlaskConical, section: 'Growth' },
  { page: 'activity', label: 'Activity', icon: ActivityIcon, section: 'App' },
  { page: 'settings', label: 'Settings', icon: Settings, section: 'App' }
]

export function App(): React.JSX.Element {
  const [route, setRoute] = useState<Route>({ page: 'today' })
  const [palette, setPalette] = useState(false)
  const go = useCallback((r: Route) => setRoute(r), [])
  const nav: Nav = { route, go }
  const { data: channel } = useData(() => api.getChannel(), ['auth', 'videos'])
  const { data: counts } = useData(() => api.sidebarCounts(), ['videos', 'comments'])

  useEvent(
    useCallback((e: AppEvent) => {
      if (e.type === 'navigate') {
        const [page, id] = e.path.split('/')
        setRoute({ page, id })
      }
    }, [])
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPalette((p) => !p)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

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
    case 'trends':
      body = <Trends />
      break
    case 'competitors':
      body = <Competitors />
      break
    case 'keywords':
      body = <Keywords />
      break
    case 'tests':
      body = <Tests nav={nav} />
      break
    default:
      body = <Library nav={nav} />
  }

  const active = route.page === 'video' ? 'library' : route.page
  let lastSection = ''
  return (
    <VadivamProvider size={16} strokeWidth={1.75} color="currentColor">
      <div className="app">
        <nav className="sidebar">
          <button className="side-search" onClick={() => setPalette(true)} data-testid="open-palette">
            <Search size={14} />
            <span>Search</span>
            <kbd>⌘K</kbd>
          </button>
          {NAV.map((n) => {
            const heading = n.section !== lastSection ? n.section : null
            lastSection = n.section
            const badge = n.badge && counts ? counts[n.badge] : 0
            const Icon = n.icon
            return (
              <div key={n.page}>
                {heading && <div className="side-heading">{heading}</div>}
                <button className={`side-item ${active === n.page ? 'active' : ''}`} data-testid={`nav-${n.page}`} onClick={() => go({ page: n.page })}>
                  <span className="icon">
                    <Icon />
                  </span>
                  {n.label}
                  {badge > 0 && <span className="count">{badge > 99 ? '99+' : badge}</span>}
                </button>
              </div>
            )
          })}
          <div className="side-footer">
            {channel ? (
              <div className="row" style={{ gap: 8 }}>
                {channel.thumbnailUrl && <img src={channel.thumbnailUrl} alt="" className="avatar" />}
                <div style={{ minWidth: 0 }}>
                  <strong>{channel.title}</strong>
                  <div className="muted">{channel.subscribers.toLocaleString()} subscribers</div>
                </div>
              </div>
            ) : (
              'Not connected to YouTube'
            )}
          </div>
        </nav>
        <main className="main">{body}</main>
        <Jobs />
        {palette && <CommandPalette nav={nav} onClose={() => setPalette(false)} />}
      </div>
    </VadivamProvider>
  )
}
