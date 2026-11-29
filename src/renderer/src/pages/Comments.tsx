import { Sparkles, RefreshCw, MessageSquareText } from 'vadivam-react'
import { useState } from 'react'
import type { CommentItem } from '@shared/types'
import { api, useData, cleanError } from '../api'
import { relDays } from '../utils'

export function Comments(): React.JSX.Element {
  const [status, setStatus] = useState<CommentItem['status']>('open')
  const { data: comments } = useData(() => api.listComments(status), ['comments'], [status])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const sync = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      await api.syncComments()
    } catch (e) {
      setError(cleanError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="toolbar">
        <h1>Comments</h1>
        <div className="segmented">
          {(['open', 'replied', 'skipped'] as const).map((s) => (
            <button key={s} className={status === s ? 'on' : ''} onClick={() => setStatus(s)}>
              {s === 'open' ? 'To answer' : s === 'replied' ? 'Replied' : 'Skipped'}
            </button>
          ))}
        </div>
        <div className="spacer" />
        <button className="btn" onClick={sync} disabled={busy} data-testid="sync-comments">
          <RefreshCw />
          {busy ? 'Checking…' : 'Check for new comments'}
        </button>
      </div>
      <div className="content" style={{ maxWidth: 860 }}>
        {error && <div className="error">{error}</div>}
        {comments?.length === 0 && <div className="empty"><MessageSquareText size={28} />{status === 'open' ? 'All caught up. No comments waiting.' : 'Nothing here.'}</div>}
        <div className="stack" data-testid="comment-list">
          {comments?.map((c) => <CommentCard key={c.id} c={c} />)}
        </div>
      </div>
    </>
  )
}

function CommentCard({ c }: { c: CommentItem }): React.JSX.Element {
  const [reply, setReply] = useState(c.draftReply)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const run = async (label: string, fn: () => Promise<void>): Promise<void> => {
    setBusy(label)
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(cleanError(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="card" data-testid="comment">
      <div className="row tiny muted" style={{ marginBottom: 4 }}>
        {c.isQuestion && <span className="pill blue">Question</span>}
        <strong style={{ color: 'var(--text)' }}>{c.author}</strong>
        <span>on “{c.videoTitle}”</span>
        <span>· {relDays(c.publishedAt)}</span>
        {c.likeCount > 0 && <span>· {c.likeCount} likes</span>}
        <span style={{ flex: 1 }} />
        <button className="btn ghost small" onClick={() => api.openExternal(`https://www.youtube.com/watch?v=${c.videoYoutubeId}&lc=${c.id}`)}>
          Open
        </button>
      </div>
      <div className="selectable" style={{ fontSize: 14, whiteSpace: 'pre-wrap' }}>{c.text}</div>
      {error && <div className="error" style={{ marginTop: 8 }}>{error}</div>}
      {c.status === 'open' ? (
        <div style={{ marginTop: 10 }}>
          <textarea
            className="textarea"
            rows={2}
            value={reply}
            placeholder="Your reply"
            onChange={(e) => setReply(e.target.value)}
            onBlur={() => api.saveDraftReply(c.id, reply)}
            data-testid="reply-box"
          />
          <div className="row" style={{ marginTop: 6 }}>
            <button className="btn small" disabled={!!busy} onClick={() => run('draft', async () => setReply(await api.draftReply(c.id)))} data-testid="draft-reply">
              <Sparkles size={14} />
              {busy === 'draft' ? 'Writing…' : reply ? 'Rewrite with Claude' : 'Draft with Claude'}
            </button>
            <button
              className="btn primary small"
              disabled={!!busy || !reply.trim()}
              onClick={() => run('send', async () => (confirm('Post this reply on YouTube?') ? api.sendReply(c.id, reply) : undefined))}
            >
              {busy === 'send' ? 'Posting…' : 'Post reply'}
            </button>
            <span style={{ flex: 1 }} />
            <button className="btn ghost small" onClick={() => api.skipComment(c.id)}>
              Skip
            </button>
          </div>
        </div>
      ) : (
        <div className="row tiny muted" style={{ marginTop: 8 }}>
          {c.status === 'replied' && c.draftReply && <span className="selectable">You: {c.draftReply}</span>}
          <span style={{ flex: 1 }} />
          {c.status === 'skipped' && (
            <button className="btn ghost small" onClick={() => api.skipComment(c.id, false)}>
              Move back
            </button>
          )}
        </div>
      )}
    </div>
  )
}
