import { useEffect, useState } from 'react'
import { Sparkles, Copy, FileText, FolderOpen, Share2 } from 'vadivam-react'
import type { CrossPost, Video } from '@shared/types'
import { api, cleanError } from '../api'

export function ShareTab({ video }: { video: Video }): React.JSX.Element {
  const [posts, setPosts] = useState<CrossPost[] | null>(null)
  const [blog, setBlog] = useState<{ folder: string; file: string } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)

  useEffect(() => {
    api.latestCrossPosts(video.id).then(setPosts)
    setBlog(null)
  }, [video.id])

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

  const copy = async (key: string, text: string): Promise<void> => {
    await navigator.clipboard.writeText(text)
    setCopied(key)
    setTimeout(() => setCopied(null), 1500)
  }

  return (
    <div className="stack" style={{ gap: 18, maxWidth: 980 }}>
      {error && <div className="error">{error}</div>}
      <div className="card">
        <div className="row" style={{ marginBottom: posts ? 12 : 0 }}>
          <Share2 />
          <div>
            <strong>Cross-post</strong>
            <div className="tiny muted">
              {video.kind === 'short' ? 'The exported 9:16 file works on Reels, TikTok, X and LinkedIn.' : 'Captions for sharing this video on other platforms.'}
            </div>
          </div>
          <span style={{ flex: 1 }} />
          {video.filePath && (
            <button className="btn" onClick={() => api.revealFile(video.filePath!)}>
              <FolderOpen /> Show video file
            </button>
          )}
          <button className="btn primary" disabled={!!busy} onClick={() => run('cross', async () => setPosts(await api.crossPost(video.id)))} data-testid="cross-post">
            <Sparkles /> {busy === 'cross' ? 'Writing…' : posts ? 'Write again' : 'Write captions'}
          </button>
        </div>
        {posts && (
          <div className="grid-2" data-testid="cross-posts">
            {posts.map((p) => {
              const full = `${p.text}${p.hashtags.length ? `\n\n${p.hashtags.join(' ')}` : ''}`
              return (
                <div key={p.platform} className="card" style={{ background: 'var(--bg-2)', boxShadow: 'none' }}>
                  <div className="row" style={{ marginBottom: 6 }}>
                    <strong>{p.platform}</strong>
                    <span className="muted tiny">{full.length} chars</span>
                    <span style={{ flex: 1 }} />
                    <button className="btn small" onClick={() => copy(p.platform, full)}>
                      <Copy size={13} /> {copied === p.platform ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <div className="selectable" style={{ whiteSpace: 'pre-wrap' }}>{full}</div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {video.kind === 'long' && (
        <div className="card row">
          <FileText />
          <div>
            <strong>Blog post</strong>
            <div className="tiny muted">Turns the transcript into a markdown post with screenshots from the video, saved to your blog folder.</div>
            {blog && (
              <div className="tiny selectable" style={{ marginTop: 4 }} data-testid="blog-result">
                Saved {blog.file}
              </div>
            )}
          </div>
          <span style={{ flex: 1 }} />
          {blog && (
            <button className="btn" onClick={() => api.revealFile(blog.file)}>
              <FolderOpen /> Show
            </button>
          )}
          <button className="btn primary" disabled={!!busy} onClick={() => run('blog', async () => setBlog(await api.blogPost(video.id)))} data-testid="blog-post">
            <Sparkles /> {busy === 'blog' ? 'Writing…' : 'Write blog post'}
          </button>
        </div>
      )}
    </div>
  )
}
