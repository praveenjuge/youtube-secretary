import { useCallback, useState } from 'react'
import type { AppEvent, Job } from '@shared/types'
import { useEvent } from '../api'

export function Jobs(): React.JSX.Element {
  const [jobs, setJobs] = useState<Record<string, Job>>({})
  useEvent(
    useCallback((e: AppEvent) => {
      if (e.type !== 'job') return
      setJobs((j) => ({ ...j, [e.job.id]: e.job }))
      if (e.job.status !== 'running')
        setTimeout(() => setJobs(({ [e.job.id]: _, ...rest }) => rest), e.job.status === 'error' ? 8000 : 2500)
    }, [])
  )
  const list = Object.values(jobs)
  if (!list.length) return <></>
  return (
    <div className="jobs">
      {list.map((j) => (
        <div className="job" key={j.id} data-testid="job">
          <div className="row">
            <strong>{j.label}</strong>
            <span className="muted tiny" style={{ marginLeft: 'auto' }}>
              {j.status === 'done' ? 'Done' : j.status === 'error' ? 'Failed' : `${Math.round(j.progress * 100)}%`}
            </span>
          </div>
          {j.detail && <div className={j.status === 'error' ? 'tiny' : 'muted tiny'} style={j.status === 'error' ? { color: 'var(--red)' } : undefined}>{j.detail}</div>}
          {j.status === 'running' && (
            <div className="bar">
              <div style={{ width: `${Math.max(4, j.progress * 100)}%` }} />
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
