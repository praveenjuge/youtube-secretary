import { z } from 'zod'
import * as db from './db'
import * as yt from './youtube'
import { structured } from './ai'
import { channelSystemPrompt } from './metadata'
import { cachedChannel, refreshChannel } from './channel'
import { changed } from './events'
import type { CommentItem } from '@shared/types'

const QUESTION_RE = /\?|^(how|what|why|which|where|when|can|could|does|do|is|are|will|would|should|any)\b/i

type Row = { id: string; video_youtube_id: string; author: string; text: string; published_at: string; like_count: number; is_question: number; status: string; draft_reply: string; title: string | null }

export function listComments(status: CommentItem['status'] | 'all' = 'open'): CommentItem[] {
  const rows = db
    .getDb()
    .prepare(
      `SELECT c.*, v.title FROM comments c LEFT JOIN videos v ON v.youtube_id = c.video_youtube_id
       ${status === 'all' ? '' : 'WHERE c.status = ?'} ORDER BY c.is_question DESC, c.published_at DESC LIMIT 300`
    )
    .all(...(status === 'all' ? [] : [status])) as Row[]
  return rows.map((r) => ({
    id: r.id,
    videoYoutubeId: r.video_youtube_id,
    videoTitle: r.title ?? r.video_youtube_id,
    author: r.author,
    text: r.text,
    publishedAt: r.published_at,
    likeCount: r.like_count,
    isQuestion: !!r.is_question,
    status: r.status as CommentItem['status'],
    draftReply: r.draft_reply
  }))
}

/** Pulls recent comment threads. Threads you already answered on YouTube are marked replied. Returns new open questions. */
export async function syncComments(): Promise<{ open: number; newQuestions: number }> {
  const channel = cachedChannel() ?? (await refreshChannel())
  const threads = await yt.fetchCommentThreads(channel.id)
  let newQuestions = 0
  const get = db.getDb().prepare('SELECT status FROM comments WHERE id = ?')
  const insert = db.getDb().prepare(
    'INSERT INTO comments (id, video_youtube_id, author, text, published_at, like_count, is_question, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  )
  for (const t of threads) {
    if (t.authorChannelId === channel.id) continue // my own comments
    const existing = get.get(t.id) as { status: string } | undefined
    const isQ = QUESTION_RE.test(t.text.trim())
    if (!existing) {
      insert.run(t.id, t.videoYoutubeId, t.author, t.text, t.publishedAt, t.likeCount, isQ ? 1 : 0, t.ownerReplied ? 'replied' : 'open')
      if (isQ && !t.ownerReplied) newQuestions++
    } else if (t.ownerReplied && existing.status === 'open') {
      db.getDb().prepare("UPDATE comments SET status = 'replied' WHERE id = ?").run(t.id)
    }
  }
  db.setKv('lastCommentSync', db.now())
  changed('comments')
  const open = (db.getDb().prepare("SELECT COUNT(*) n FROM comments WHERE status = 'open'").get() as { n: number }).n
  return { open, newQuestions }
}

export async function draftReply(commentId: string): Promise<string> {
  const c = listComments('all').find((x) => x.id === commentId)
  if (!c) throw new Error('Comment not found')
  const v = db.getVideoByYoutubeId(c.videoYoutubeId)
  const res = await structured({
    system: channelSystemPrompt(),
    prompt: `Draft my reply to this YouTube comment. Be warm, short (1-3 sentences), helpful and specific. If it's a question you can't answer from the context, say I'll look into it or point to a resource I mention in the description. No hashtags, no "Great question!".
Video: ${v?.title ?? c.videoTitle}
${v?.description ? `Video description:\n${v.description.slice(0, 1500)}` : ''}
Comment from ${c.author}: "${c.text}"`,
    schema: z.object({ reply: z.string() }),
    effort: 'low',
    maxTokens: 4000
  })
  db.getDb().prepare('UPDATE comments SET draft_reply = ? WHERE id = ?').run(res.reply, commentId)
  changed('comments')
  return res.reply
}

export function saveDraftReply(commentId: string, text: string): void {
  db.getDb().prepare('UPDATE comments SET draft_reply = ? WHERE id = ?').run(text, commentId)
}

export async function sendReply(commentId: string, text: string): Promise<void> {
  if (!text.trim()) throw new Error('Write a reply first.')
  await yt.replyToComment(commentId, text.trim())
  db.getDb().prepare("UPDATE comments SET status = 'replied', draft_reply = ? WHERE id = ?").run(text.trim(), commentId)
  const c = listComments('all').find((x) => x.id === commentId)
  db.logActivity('Replied to a comment', db.getVideoByYoutubeId(c?.videoYoutubeId ?? '')?.id ?? null, { comment: c?.text }, { reply: text.trim() }, false)
  changed('comments')
  changed('activity')
}

export function skipComment(commentId: string, skip = true): void {
  db.getDb().prepare('UPDATE comments SET status = ? WHERE id = ?').run(skip ? 'skipped' : 'open', commentId)
  changed('comments')
}
