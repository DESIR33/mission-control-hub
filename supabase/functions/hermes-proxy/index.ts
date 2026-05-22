import { createClient } from 'npm:@supabase/supabase-js@2'
import { z } from 'npm:zod@3'

const MAX_INPUT_LENGTH = 8000

const RequestBodySchema = z.object({
  input: z.string().min(1).max(MAX_INPUT_LENGTH),
  conversation: z.string().min(1).max(200),
})

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

// Lightweight in-memory per-user cache for the MCC snapshot. Survives across
// requests within the same warm isolate; cold starts simply rebuild it.
const MCC_CACHE_TTL_MS = 15_000
const MCC_CACHE_MAX_ENTRIES = 200
const mccCache = new Map<string, { value: string; expiresAt: number }>()

function getCachedMcc(userId: string): string | undefined {
  const hit = mccCache.get(userId)
  if (!hit) return undefined
  if (hit.expiresAt < Date.now()) {
    mccCache.delete(userId)
    return undefined
  }
  return hit.value
}

function setCachedMcc(userId: string, value: string) {
  if (mccCache.size >= MCC_CACHE_MAX_ENTRIES) {
    const oldestKey = mccCache.keys().next().value
    if (oldestKey) mccCache.delete(oldestKey)
  }
  mccCache.set(userId, { value, expiresAt: Date.now() + MCC_CACHE_TTL_MS })
}

async function buildMccSnapshot(supabase: any): Promise<string> {
  let mccContext = ''
  try {
    const { data: tasks, error: tasksErr } = await supabase
      .from('tasks')
      .select('title, status, priority, due_date, task_projects(name)')
      .not('status', 'in', '(done,completed,cancelled,archived)')
      .order('due_date', { ascending: true, nullsFirst: false })
      .limit(25)

    if (tasksErr) {
      console.warn('[hermes-proxy] MCC tasks query failed:', tasksErr.message)
    } else if (tasks && tasks.length > 0) {
      const lines = tasks.map((t: any) => {
        const proj = t.task_projects?.name ? ` [${t.task_projects.name}]` : ''
        const due = t.due_date ? ` (due ${String(t.due_date).slice(0, 10)})` : ''
        const pri = t.priority ? ` <${t.priority}>` : ''
        return `- ${t.title || 'Untitled'}${proj}${pri}${due} — ${t.status}`
      })
      let block = `Open tasks (${tasks.length}):\n${lines.join('\n')}`
      if (block.length > 1500) block = block.slice(0, 1497) + '...'
      mccContext = block
    }
  } catch (e: any) {
    console.warn('[hermes-proxy] MCC snapshot error:', e?.message || e)
  }

  let contactFollowUps = ''
  try {
    const todayIso = new Date().toISOString().slice(0, 10)
    const { data: contacts, error: contactsErr } = await supabase
      .from('contacts')
      .select('first_name, last_name, next_follow_up_date, last_outreach_date, vip_tier, company:companies(name)')
      .not('next_follow_up_date', 'is', null)
      .gte('next_follow_up_date', todayIso)
      .is('deleted_at', null)
      .order('next_follow_up_date', { ascending: true })
      .limit(15)

    if (contactsErr) {
      console.warn('[hermes-proxy] MCC contacts query failed:', contactsErr.message)
    } else if (contacts && contacts.length > 0) {
      const lines = contacts.map((c: any) => {
        const name = [c.first_name, c.last_name].filter(Boolean).join(' ') || 'Unnamed'
        const co = c.company?.name ? ` @ ${c.company.name}` : ''
        const vip = c.vip_tier && c.vip_tier !== 'none' ? ` <${c.vip_tier}>` : ''
        const due = ` (follow up ${String(c.next_follow_up_date).slice(0, 10)})`
        const last = c.last_outreach_date ? `, last reached ${String(c.last_outreach_date).slice(0, 10)}` : ''
        return `- ${name}${co}${vip}${due}${last}`
      })
      contactFollowUps = `Upcoming contact follow-ups (${contacts.length}):\n${lines.join('\n')}`
    }
  } catch (e: any) {
    console.warn('[hermes-proxy] MCC contact follow-ups error:', e?.message || e)
  }

  let openDeals = ''
  let revenueSnapshot = ''
  try {
    const { data: deals, error: dealsErr } = await supabase
      .from('deals')
      .select('title, stage, value, currency, expected_close_date, company:companies(name), contact:contacts(first_name, last_name)')
      .not('stage', 'in', '(closed_won,closed_lost)')
      .is('deleted_at', null)
      .order('expected_close_date', { ascending: true, nullsFirst: false })
      .limit(50)

    if (dealsErr) {
      console.warn('[hermes-proxy] MCC deals query failed:', dealsErr.message)
    } else if (deals && deals.length > 0) {
      const top = deals.slice(0, 15)
      const lines = top.map((d: any) => {
        const val = d.value ? ` ${d.currency || '$'}${d.value}` : ''
        const close = d.expected_close_date ? ` (close ${String(d.expected_close_date).slice(0, 10)})` : ''
        const who = d.company?.name
          ? ` — ${d.company.name}`
          : d.contact ? ` — ${[d.contact.first_name, d.contact.last_name].filter(Boolean).join(' ')}` : ''
        return `- ${d.title || 'Untitled'}${who} <${d.stage}>${val}${close}`
      })
      openDeals = `Open deals (${top.length}):\n${lines.join('\n')}`

      const totalsByStage: Record<string, number> = {}
      let nextDate: string | null = null
      for (const d of deals as any[]) {
        if (d.value) totalsByStage[d.stage] = (totalsByStage[d.stage] || 0) + Number(d.value)
        if (d.expected_close_date && (!nextDate || d.expected_close_date < nextDate)) {
          nextDate = d.expected_close_date
        }
      }
      const stageLines = Object.entries(totalsByStage)
        .map(([stage, total]) => `- ${stage}: $${Math.round(total).toLocaleString()}`)
        .join('\n')
      const pipelineTotal = Object.values(totalsByStage).reduce((a, b) => a + b, 0)
      const next = nextDate ? ` (next expected ${String(nextDate).slice(0, 10)})` : ''
      revenueSnapshot = `Revenue pipeline: $${Math.round(pipelineTotal).toLocaleString()} across ${deals.length} open deals${next}${stageLines ? '\n' + stageLines : ''}`
    }
  } catch (e: any) {
    console.warn('[hermes-proxy] MCC deals/revenue error:', e?.message || e)
  }

  const sections = [mccContext, contactFollowUps, openDeals, revenueSnapshot].filter(Boolean)
  let combined = sections.join('\n\n')
  if (combined.length > 4000) combined = combined.slice(0, 3997) + '...'
  return combined
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const authHeader = req.headers.get('Authorization')
  if (!authHeader?.startsWith('Bearer ')) {
    return json({ error: 'Unauthorized' }, 401)
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    { global: { headers: { Authorization: authHeader } } }
  )
  const token = authHeader.replace('Bearer ', '')
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims(token)
  if (claimsError || !claimsData?.claims?.sub) {
    return json({ error: 'Unauthorized' }, 401)
  }

  const HERMES_BASE_URL = Deno.env.get('HERMES_BASE_URL')
  const HERMES_API_KEY = Deno.env.get('HERMES_API_KEY')
  if (!HERMES_BASE_URL || !HERMES_API_KEY) {
    return json({ error: 'Server not configured', status: 500 }, 500)
  }

  let body: any
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Invalid JSON' }, 400)
  }

  const parsed = RequestBodySchema.safeParse(body)
  if (!parsed.success) {
    return json({ error: 'Invalid request body', details: parsed.error.issues.map((i: any) => i.message) }, 400)
  }
  const { input, conversation } = parsed.data

  // Build a compact Mission Command Center snapshot under the caller's RLS
  // context. Never use the service role here — only the caller's own rows.
  let mccContext = ''
  try {
    const { data: tasks, error: tasksErr } = await supabase
      .from('tasks')
      .select('title, status, priority, due_date, task_projects(name)')
      .not('status', 'in', '(done,completed,cancelled,archived)')
      .order('due_date', { ascending: true, nullsFirst: false })
      .limit(25)

    if (tasksErr) {
      console.warn('[hermes-proxy] MCC tasks query failed:', tasksErr.message)
    } else if (tasks && tasks.length > 0) {
      const lines = tasks.map((t: any) => {
        const proj = t.task_projects?.name ? ` [${t.task_projects.name}]` : ''
        const due = t.due_date ? ` (due ${String(t.due_date).slice(0, 10)})` : ''
        const pri = t.priority ? ` <${t.priority}>` : ''
        return `- ${t.title || 'Untitled'}${proj}${pri}${due} — ${t.status}`
      })
      let block = `Open tasks (${tasks.length}):\n${lines.join('\n')}`
      if (block.length > 1500) block = block.slice(0, 1497) + '...'
      mccContext = block
    }
  } catch (e: any) {
    console.warn('[hermes-proxy] MCC snapshot error:', e?.message || e)
  }

  // Upcoming contact follow-ups (RLS-scoped to caller)
  let contactFollowUps = ''
  try {
    const todayIso = new Date().toISOString().slice(0, 10)
    const { data: contacts, error: contactsErr } = await supabase
      .from('contacts')
      .select('first_name, last_name, next_follow_up_date, last_outreach_date, vip_tier, company:companies(name)')
      .not('next_follow_up_date', 'is', null)
      .gte('next_follow_up_date', todayIso)
      .is('deleted_at', null)
      .order('next_follow_up_date', { ascending: true })
      .limit(15)

    if (contactsErr) {
      console.warn('[hermes-proxy] MCC contacts query failed:', contactsErr.message)
    } else if (contacts && contacts.length > 0) {
      const lines = contacts.map((c: any) => {
        const name = [c.first_name, c.last_name].filter(Boolean).join(' ') || 'Unnamed'
        const co = c.company?.name ? ` @ ${c.company.name}` : ''
        const vip = c.vip_tier && c.vip_tier !== 'none' ? ` <${c.vip_tier}>` : ''
        const due = ` (follow up ${String(c.next_follow_up_date).slice(0, 10)})`
        const last = c.last_outreach_date ? `, last reached ${String(c.last_outreach_date).slice(0, 10)}` : ''
        return `- ${name}${co}${vip}${due}${last}`
      })
      contactFollowUps = `Upcoming contact follow-ups (${contacts.length}):\n${lines.join('\n')}`
    }
  } catch (e: any) {
    console.warn('[hermes-proxy] MCC contact follow-ups error:', e?.message || e)
  }

  // Open deals nearing close (RLS-scoped to caller)
  let openDeals = ''
  try {
    const { data: deals, error: dealsErr } = await supabase
      .from('deals')
      .select('title, stage, value, currency, expected_close_date, company:companies(name), contact:contacts(first_name, last_name)')
      .not('stage', 'in', '(closed_won,closed_lost)')
      .is('deleted_at', null)
      .order('expected_close_date', { ascending: true, nullsFirst: false })
      .limit(15)

    if (dealsErr) {
      console.warn('[hermes-proxy] MCC deals query failed:', dealsErr.message)
    } else if (deals && deals.length > 0) {
      const lines = deals.map((d: any) => {
        const val = d.value ? ` ${d.currency || '$'}${d.value}` : ''
        const close = d.expected_close_date ? ` (close ${String(d.expected_close_date).slice(0, 10)})` : ''
        const who = d.company?.name
          ? ` — ${d.company.name}`
          : d.contact ? ` — ${[d.contact.first_name, d.contact.last_name].filter(Boolean).join(' ')}` : ''
        return `- ${d.title || 'Untitled'}${who} <${d.stage}>${val}${close}`
      })
      openDeals = `Open deals (${deals.length}):\n${lines.join('\n')}`
    }
  } catch (e: any) {
    console.warn('[hermes-proxy] MCC deals error:', e?.message || e)
  }

  // Revenue snapshot — totals by stage + next expected payment (RLS-scoped to caller)
  let revenueSnapshot = ''
  try {
    const { data: stageTotals, error: stageErr } = await supabase
      .from('deals')
      .select('stage, value, expected_close_date')
      .not('stage', 'in', '(closed_won,closed_lost)')
      .is('deleted_at', null)

    if (stageErr) {
      console.warn('[hermes-proxy] MCC revenue query failed:', stageErr.message)
    } else if (stageTotals && stageTotals.length > 0) {
      const totalsByStage: Record<string, number> = {}
      let nextDate: string | null = null
      for (const d of stageTotals) {
        if (d.value) {
          totalsByStage[d.stage] = (totalsByStage[d.stage] || 0) + Number(d.value)
        }
        if (d.expected_close_date) {
          if (!nextDate || d.expected_close_date < nextDate) nextDate = d.expected_close_date
        }
      }
      const stageLines = Object.entries(totalsByStage)
        .map(([stage, total]) => `- ${stage}: $${Math.round(total).toLocaleString()}`)
        .join('\n')
      const pipelineTotal = Object.values(totalsByStage).reduce((a, b) => a + b, 0)
      const next = nextDate ? ` (next expected ${String(nextDate).slice(0, 10)})` : ''
      revenueSnapshot = `Revenue pipeline: $${Math.round(pipelineTotal).toLocaleString()} across ${stageTotals.length} open deals${next}${stageLines ? '\n' + stageLines : ''}`
    }
  } catch (e: any) {
    console.warn('[hermes-proxy] MCC revenue snapshot error:', e?.message || e)
  }

  const sections = [mccContext, contactFollowUps, openDeals, revenueSnapshot].filter(Boolean)
  let combined = sections.join('\n\n')
  if (combined.length > 4000) combined = combined.slice(0, 3997) + '...'

  const instructions = combined
    ? `You are assisting the user with their business operations. Current Mission Command Center snapshot — use when relevant, don't repeat it verbatim unless asked:\n\n${combined}`
    : undefined

  const url = `${HERMES_BASE_URL.replace(/\/$/, '')}/v1/responses`
  let upstream: Response
  try {
    upstream = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${HERMES_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'hustling-labs-orchestrator',
        input,
        conversation,
        store: true,
        stream: true,
        ...(instructions ? { instructions } : {}),
      }),
    })
  } catch (_e) {
    return json({ error: 'Agent unreachable', status: 502 }, 502)
  }

  if (!upstream.ok || !upstream.body) {
    return json({ error: 'Agent error', status: upstream.status }, 502)
  }

  return new Response(upstream.body, {
    status: 200,
    headers: {
      ...corsHeaders,
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  })
})
