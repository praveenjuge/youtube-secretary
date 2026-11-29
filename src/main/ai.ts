import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import type { z } from 'zod'
import { getSettings } from './db'

let client: Anthropic | null = null

/**
 * Zero-arg client: uses ANTHROPIC_API_KEY if set, otherwise the `ant auth login`
 * profile in ~/.config/anthropic (OAuth, refreshed automatically). No key needed.
 */
export function anthropic(): Anthropic {
  if (!client) client = new Anthropic()
  return client
}

export async function anthropicStatus(): Promise<{ ok: boolean; detail: string }> {
  try {
    const model = await anthropic().models.retrieve(getSettings().aiModel)
    return { ok: true, detail: `Connected · ${model.display_name}` }
  } catch (err) {
    client = null
    if (err instanceof Anthropic.AuthenticationError)
      return { ok: false, detail: 'Not signed in. Run `ant auth login` in Terminal, then reopen Settings.' }
    return { ok: false, detail: (err as Error).message }
  }
}

/**
 * One structured call. The system prompt is cached (channel voice + context are reused
 * across calls), and server-side fallback keeps a refused request from dead-ending.
 */
export async function structured<S extends z.ZodType>(opts: {
  system: string
  prompt: string
  schema: S
  effort?: 'low' | 'medium' | 'high'
  maxTokens?: number
}): Promise<z.infer<S>> {
  const stream = anthropic().beta.messages.stream({
    model: getSettings().aiModel,
    max_tokens: opts.maxTokens ?? 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    thinking: { type: 'adaptive' },
    output_config: { effort: opts.effort ?? 'medium', format: betaZodOutputFormat(opts.schema) },
    system: [{ type: 'text', text: opts.system, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: opts.prompt }]
  })
  const msg = await stream.finalMessage()
  if (msg.stop_reason === 'refusal') throw new Error('Claude declined this request.')
  if (msg.stop_reason === 'max_tokens') throw new Error('The response was cut off. Try again.')
  const text = msg.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')
  return opts.schema.parse(JSON.parse(text))
}
