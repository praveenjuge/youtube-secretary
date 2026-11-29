import { RefreshCw } from 'vadivam-react'
import { useEffect, useMemo, useState } from 'react'
import type { Video } from '@shared/types'
import { STAGE_LABELS } from '@shared/types'
import { api, useData, cleanError } from '../api'
import type { Nav } from '../App'
import { VideoThumb } from '../components/VideoThumb'
import { fmtDate, fmtDuration, fmtNum } from '../utils'

type Filter = 'all' | 'long' | 'short' | 'drafts'

export function Library({ nav }: { nav: Nav }): React.JSX.Element {
  const { data: videos, error } = useData(() => api.listVideos(), ['videos'])
  const [filter, setFilter] = useState<Filter>('all')
  const [q, setQ] = useState('')
  const [syncError, setSyncError] = useState<string | null>(null)
  const [syncing, setSyncing] = useState(false)
  // File › Sync Channel (⌘R)
  useEffect(() => {
    if (nav.route.id === 'sync') void sync()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nav.route])

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return (videos ?? []).filter((v: Video) => {
      if (filter === 'long' && (v.kind !== 'long' || !v.youtubeId)) return false
      if (filter === 'short' && v.kind !== 'short') return false
      if (filter === 'drafts' && v.youtubeId) return false
      return !needle || v.title.toLowerCase().includes(needle)
    })
  }, [videos, filter, q])

  const counts = useMemo(() => {
    const vs = videos ?? []
    return {
      long: vs.filter((v) => v.kind === 'long' && v.youtubeId).length,
      short: vs.filter((v) => v.kind === 'short').length,
      drafts: vs.filter((v) => !v.youtubeId).length
    }
  }, [videos])

  const sync = async (): Promise<void> => {
    setSyncing(true)
    setSyncError(null)
    try {
      await api.syncChannel()
    } catch (e) {
      setSyncError(cleanError(e))
    } finally {
      setSyncing(false)
    }
  }

  return (
    <>
      <div className="toolbar">
        <h1>Library</h1>
        <div className="segmented">
          {(
            [
              ['all', `All ${videos?.length ?? 0}`],
              ['long', `Long ${counts.long}`],
              ['short', `Shorts ${counts.short}`],
              ['drafts', `Drafts ${counts.drafts}`]
            ] as [Filter, string][]
          ).map(([k, label]) => (
            <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>
              {label}
            </button>
          ))}
        </div>
        <div className="spacer" />
        <input className="input" style={{ width: 200 }} placeholder="Search titles" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn" onClick={sync} disabled={syncing} data-testid="sync">
          <RefreshCw />
          {syncing ? 'Syncing…' : 'Sync from YouTube'}
        </button>
      </div>
      <div className="content">
        {(error || syncError) && <div className="error">{error ?? syncError}</div>}
        {videos && videos.length === 0 && (
          <div className="empty">
            No videos yet. Connect YouTube in Settings, then press <strong>Sync from YouTube</strong>.
          </div>
        )}
        {list.length > 0 && (
          <table className="table" data-testid="video-table">
            <thead>
              <tr>
                <th style={{ width: 110 }} />
                <th>Title</th>
                <th>Status</th>
                <th>Date</th>
                <th className="num">Length</th>
                <th className="num">Views</th>
                <th className="num">Fixes</th>
              </tr>
            </thead>
            <tbody>
              {list.map((v) => (
                <tr key={v.id} className="click" onClick={() => nav.go({ page: 'video', id: v.id })} onContextMenu={(e) => (e.preventDefault(), api.videoMenu(v.id))}>
                  <td>
                    <VideoThumb video={v} />
                  </td>
                  <td>
                    <div style={{ fontWeight: 500 }}>{v.title || 'Untitled'}</div>
                    <div className="tiny muted">{v.kind === 'short' ? 'Short' : 'Long-form'}</div>
                  </td>
                  <td>
                    <span className={`pill ${v.stage === 'published' ? 'green' : v.stage === 'scheduled' ? 'blue' : ''}`}>
                      {v.stage === 'published' && v.privacy !== 'public' ? v.privacy : STAGE_LABELS[v.stage]}
                    </span>
                  </td>
                  <td className="muted">{fmtDate(v.publishedAt ?? v.scheduledAt ?? v.createdAt)}</td>
                  <td className="num muted">{fmtDuration(v.durationS)}</td>
                  <td className="num">{v.youtubeId ? fmtNum(v.views) : ''}</td>
                  <td className="num">{v.audit.length > 0 && <span className="pill orange">{v.audit.length}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  )
}
