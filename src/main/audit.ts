import type { AuditIssue, Video } from '@shared/types'

const CHAPTER_RE = /^\s*\(?\d{1,2}:\d{2}(?::\d{2})?\)?\s+\S/m
const LINK_RE = /https?:\/\/\S+/g

/** Scores how much a published video would benefit from a metadata refresh. Higher = weaker. */
export function auditVideo(v: Pick<Video, 'title' | 'description' | 'tags' | 'durationS' | 'kind'>): {
  issues: AuditIssue[]
  score: number
} {
  const issues: AuditIssue[] = []
  const desc = v.description.trim()
  const links = desc.match(LINK_RE) ?? []
  const body = desc.replace(LINK_RE, '').replace(/^(website|x|twitter|dribbble|github)\s*:?\s*$/gim, '').trim()

  if (body.length < 80) issues.push({ code: 'empty_description', label: 'Description is basically empty', autoFixable: false })
  if (v.kind === 'long' && (v.durationS ?? 0) >= 180 && !CHAPTER_RE.test(desc))
    issues.push({ code: 'no_chapters', label: 'No chapters', autoFixable: true })
  if (links.length === 0) issues.push({ code: 'no_links', label: 'No links in description', autoFixable: true })
  if (v.tags.length === 0) issues.push({ code: 'no_tags', label: 'No tags', autoFixable: false })
  if (v.title.length < 25) issues.push({ code: 'short_title', label: 'Title is very short', autoFixable: false })
  if (/^(cap|test|untitled|screen recording)\b/i.test(v.title) || /\d{4} \d{2} \d{2}/.test(v.title))
    issues.push({ code: 'weak_title', label: 'Title looks like a file name', autoFixable: false })

  const weights: Record<AuditIssue['code'], number> = {
    empty_description: 25,
    no_chapters: 15,
    no_links: 10,
    no_tags: 10,
    short_title: 10,
    weak_title: 20
  }
  return { issues, score: issues.reduce((s, i) => s + weights[i.code], 0) }
}

/** Refresh priority: weak metadata on videos people still find is worth fixing first. */
export function refreshPriority(v: Video): number {
  return v.auditScore * Math.log10(10 + v.views)
}
