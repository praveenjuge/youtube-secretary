import { z } from 'zod'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import type { BetaMessageParam } from '@anthropic-ai/sdk/resources/beta/messages/messages'
import * as db from './db'
import { anthropic } from './ai'
import { channelSystemPrompt } from './metadata'
import { changed, runJob } from './events'
import type { TrendItem } from '@shared/types'

const TrendSchema = z.object({
  items: z
    .array(
      z.object({
        title: z.string().describe('what happened, as a short headline'),
        summary: z.string().describe('1-2 sentences, plain'),
        url: z.string().describe('the source URL you found it at'),
        source: z.string().describe('site name, e.g. Figma blog, GitHub, Hacker News'),
        ideaTitle: z.string().describe('a video title I could make about it, in my style'),
        ideaKind: z.enum(['long', 'short']),
        why: z.string().describe('one line on why my audience would care now')
      })
    )
    .describe('5 to 8 items from the last 7 days, newest and most relevant first')
})

type Row = { id: string; title: string; summary: string; url: string; source: string; idea_title: string; idea_kind: string; why: string; status: string; found_at: string }
const toItem = (r: Row): TrendItem => ({
  id: r.id,
  title: r.title,
  summary: r.summary,
  url: r.url,
  source: r.source,
  ideaTitle: r.idea_title,
  ideaKind: r.idea_kind as TrendItem['ideaKind'],
  why: r.why,
  status: r.status as TrendItem['status'],
  foundAt: r.found_at
})

export function listTrends(status: TrendItem['status'] | 'all' = 'new'): TrendItem[] {
  const rows = db
    .getDb()
    .prepare(`SELECT * FROM trends ${status === 'all' ? '' : 'WHERE status = ?'} ORDER BY found_at DESC LIMIT 100`)
    .all(...(status === 'all' ? [] : [status])) as Row[]
  return rows.map(toItem)
}

/**
 * Asks Claude to search the web for this week's news in my topics and turn each item into a video idea.
 * Uses the server-side web search tool, so results have real source links.
 */
export async function scanTrends(): Promise<TrendItem[]> {
  return runJob('Scanning for news in your topics', async (report) => {
    const topics = db.getSettings().trendTopics
    const seen = listTrends('all')
      .slice(0, 40)
      .map((t) => t.title)
    const messages: BetaMessageParam[] = [
      {
        role: 'user',
        content: `Today is ${new Date().toDateString()}. Search the web for news from the last 7 days in these topics: ${topics}.
Look at official changelogs and blogs (Figma, shadcn/ui, Tailwind, Anthropic, Cursor, OpenAI, Vercel), GitHub releases and Hacker News.
Only include things that actually happened this week and that a designer-developer audience would want a video about. Skip anything in this list I already have: ${seen.join(' | ') || 'none'}.`
      }
    ]
    report(0.1, 'Searching the web')
    // Server tools can pause long turns; continue until Claude finishes.
    for (let i = 0; i < 4; i++) {
      const msg = await anthropic()
        .beta.messages.stream({
          model: db.getSettings().aiModel,
          max_tokens: 32000,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          thinking: { type: 'adaptive' },
          output_config: { effort: 'medium', format: betaZodOutputFormat(TrendSchema) },
          system: [{ type: 'text', text: channelSystemPrompt(), cache_control: { type: 'ephemeral' } }],
          tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: 8 }],
          messages
        })
        .finalMessage()
      if (msg.stop_reason === 'pause_turn') {
        messages.push({ role: 'assistant', content: msg.content })
        report(0.3 + i * 0.15, 'Still reading')
        continue
      }
      if (msg.stop_reason === 'refusal') throw new Error('Claude declined this search.')
      const text = msg.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')
      const parsed = TrendSchema.parse(JSON.parse(text))
      const insert = db.getDb().prepare(
        'INSERT INTO trends (id, title, summary, url, source, idea_title, idea_kind, why, found_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      )
      const exists = db.getDb().prepare('SELECT 1 FROM trends WHERE url = ? OR title = ?')
      let added = 0
      for (const t of parsed.items) {
        if (!/^https?:\/\//.test(t.url) || exists.get(t.url, t.title)) continue
        insert.run(db.uid(), t.title, t.summary, t.url, t.source, t.ideaTitle, t.ideaKind, t.why, db.now())
        added++
      }
      db.setKv('lastTrendScan', db.now())
      changed('videos')
      report(1, `${added} new`)
      return listTrends('new')
    }
    throw new Error('The search took too long. Try again.')
  })
}

export function setTrendStatus(id: string, status: TrendItem['status']): void {
  db.getDb().prepare('UPDATE trends SET status = ? WHERE id = ?').run(status, id)
  changed('videos')
}

export function trendToIdea(id: string): void {
  const t = listTrends('all').find((x) => x.id === id)
  if (!t) throw new Error('Not found')
  db.createVideo({ title: t.ideaTitle, kind: t.ideaKind, stage: 'idea', notes: `${t.title}\n${t.summary}\nSource: ${t.url}\n\nWhy now: ${t.why}` })
  setTrendStatus(id, 'used')
}
