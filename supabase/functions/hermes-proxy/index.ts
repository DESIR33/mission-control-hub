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

// ----------------------------------------------------------------------------
// MCC snapshot caching
// ----------------------------------------------------------------------------
const MCC_CACHE_TTL_MS = 15_000
const MCC_CACHE_MAX_ENTRIES = 200
const mccCache = new Map<string, { value: string; expiresAt: number }>()

function getCachedMcc(userId: string): string | undefined {
  const hit = mccCache.get(userId)
  if (!hit) return undefined
  if (hit.expiresAt < Date.now()) { mccCache.delete(userId); return undefined }
  return hit.value
}
function setCachedMcc(userId: string, value: string) {
  if (mccCache.size >= MCC_CACHE_MAX_ENTRIES) {
    const oldest = mccCache.keys().next().value
    if (oldest) mccCache.delete(oldest)
  }
  mccCache.set(userId, { value, expiresAt: Date.now() + MCC_CACHE_TTL_MS })
}

async function buildMccSnapshot(supabase: any): Promise<string> {
  let mccContext = ''
  try {
    const { data: tasks } = await supabase
      .from('tasks')
      .select('id, title, status, priority, due_date, task_projects(name)')
      .not('status', 'in', '(done,completed,cancelled,archived)')
      .order('due_date', { ascending: true, nullsFirst: false })
      .limit(25)
    if (tasks && tasks.length > 0) {
      const lines = tasks.map((t: any) => {
        const proj = t.task_projects?.name ? ` [${t.task_projects.name}]` : ''
        const due = t.due_date ? ` (due ${String(t.due_date).slice(0, 10)})` : ''
        const pri = t.priority ? ` <${t.priority}>` : ''
        return `- ${t.title || 'Untitled'} {id:${t.id}}${proj}${pri}${due} — ${t.status}`
      })
      mccContext = `Open tasks (${tasks.length}):\n${lines.join('\n')}`
    }
  } catch (_e) {}

  let contactFollowUps = ''
  try {
    const todayIso = new Date().toISOString().slice(0, 10)
    const { data: contacts } = await supabase
      .from('contacts')
      .select('id, first_name, last_name, next_follow_up_date, vip_tier, company:companies(name)')
      .not('next_follow_up_date', 'is', null)
      .gte('next_follow_up_date', todayIso)
      .is('deleted_at', null)
      .order('next_follow_up_date', { ascending: true })
      .limit(15)
    if (contacts && contacts.length > 0) {
      const lines = contacts.map((c: any) => {
        const name = [c.first_name, c.last_name].filter(Boolean).join(' ') || 'Unnamed'
        const co = c.company?.name ? ` @ ${c.company.name}` : ''
        const vip = c.vip_tier && c.vip_tier !== 'none' ? ` <${c.vip_tier}>` : ''
        return `- ${name} {id:${c.id}}${co}${vip} (follow up ${String(c.next_follow_up_date).slice(0, 10)})`
      })
      contactFollowUps = `Upcoming contact follow-ups:\n${lines.join('\n')}`
    }
  } catch (_e) {}

  let openDeals = ''
  let revenueSnapshot = ''
  try {
    const { data: deals } = await supabase
      .from('deals')
      .select('title, stage, value, currency, expected_close_date')
      .not('stage', 'in', '(closed_won,closed_lost)')
      .is('deleted_at', null)
      .order('expected_close_date', { ascending: true, nullsFirst: false })
      .limit(50)
    if (deals && deals.length > 0) {
      const totals: Record<string, number> = {}
      let nextDate: string | null = null
      for (const d of deals as any[]) {
        if (d.value) totals[d.stage] = (totals[d.stage] || 0) + Number(d.value)
        if (d.expected_close_date && (!nextDate || d.expected_close_date < nextDate)) nextDate = d.expected_close_date
      }
      const pipelineTotal = Object.values(totals).reduce((a, b) => a + b, 0)
      const next = nextDate ? ` (next expected ${String(nextDate).slice(0, 10)})` : ''
      revenueSnapshot = `Revenue pipeline: $${Math.round(pipelineTotal).toLocaleString()} across ${deals.length} open deals${next}`
    }
  } catch (_e) {}

  const sections = [mccContext, contactFollowUps, openDeals, revenueSnapshot].filter(Boolean)
  let combined = sections.join('\n\n')
  if (combined.length > 4000) combined = combined.slice(0, 3997) + '...'
  return combined
}

// ----------------------------------------------------------------------------
// Agent tool definition
// ----------------------------------------------------------------------------
// We expose ONE umbrella tool `mcc_action` that takes `{action, params}`. This
// keeps the upstream tool schema compact while letting us extend the action
// catalog without redeploying the model.

const AGENT_ACTIONS = [
  'task_create', 'task_update', 'task_delete_request',
  'contact_create', 'contact_update', 'contact_delete_request',
  'company_create', 'company_update', 'company_delete_request',
  'weekly_report_delete_request',
  'skill_create', 'skill_update', 'skill_delete',
  'memory_create', 'memory_update', 'memory_delete',
  'agent_profile_create', 'agent_profile_update', 'agent_profile_delete',
] as const

const MCC_TOOL = {
  type: 'function',
  name: 'mcc_action',
  description:
    'Create, update, or request deletion of records in the user\'s Mission Command Center. ' +
    'Writes (create/update) execute immediately. Delete REQUESTS (action ending in _delete_request) ' +
    'queue an approval — the user must approve from the AI Hub before the row is touched. ' +
    'Always pass the entity id when updating. Use ids surfaced in the snapshot above whenever possible.',
  parameters: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: AGENT_ACTIONS as unknown as string[] },
      params: { type: 'object', description: 'Action-specific parameters; for updates include `id`.' },
    },
    required: ['action', 'params'],
    additionalProperties: false,
  },
}

async function callAgentAction(authHeader: string, action: string, params: any) {
  const url = `${Deno.env.get('SUPABASE_URL')!.replace(/\/$/, '')}/functions/v1/agent-actions`
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: authHeader },
    body: JSON.stringify({ action, params }),
  })
  return await res.json().catch(() => ({ ok: false, error: 'Invalid response' }))
}

// ----------------------------------------------------------------------------
// SSE proxy + tool dispatch loop
// ----------------------------------------------------------------------------

interface PendingCall {
  call_id: string
  name: string
  args: string
}

async function streamUpstream(
  baseUrl: string,
  apiKey: string,
  payload: any,
  authHeader: string,
  writer: WritableStreamDefaultWriter<Uint8Array>,
  encoder: TextEncoder,
  depth = 0,
): Promise<void> {
  if (depth > 4) {
    await writer.write(encoder.encode(`event: error\ndata: ${JSON.stringify({ message: 'Tool depth exceeded' })}\n\n`))
    return
  }

  const upstream = await fetch(`${baseUrl.replace(/\/$/, '')}/v1/responses`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(payload),
  })
  if (!upstream.ok || !upstream.body) {
    const text = await upstream.text().catch(() => '')
    await writer.write(encoder.encode(`event: error\ndata: ${JSON.stringify({ message: 'Agent error', status: upstream.status, body: text.slice(0, 500) })}\n\n`))
    return
  }

  const reader = upstream.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let responseId: string | null = null
  const pendingCalls = new Map<string, PendingCall>()

  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })

    // Tee everything to the client AS-IS so existing UI rendering still works.
    await writer.write(value)

    // Parse SSE events to catch function_call lifecycle.
    let idx
    while ((idx = buffer.indexOf('\n\n')) !== -1) {
      const raw = buffer.slice(0, idx)
      buffer = buffer.slice(idx + 2)
      const lines = raw.split('\n')
      let dataStr = ''
      for (const l of lines) if (l.startsWith('data:')) dataStr += l.slice(5).trim()
      if (!dataStr || dataStr === '[DONE]') continue
      let evt: any
      try { evt = JSON.parse(dataStr) } catch { continue }
      if (!evt?.type) continue

      if (evt.type === 'response.created' && evt.response?.id) {
        responseId = evt.response.id
      }
      if (evt.type === 'response.output_item.added' && evt.item?.type === 'function_call') {
        pendingCalls.set(evt.item.id, { call_id: evt.item.call_id, name: evt.item.name, args: '' })
      }
      if (evt.type === 'response.function_call_arguments.delta' && evt.item_id) {
        const pc = pendingCalls.get(evt.item_id)
        if (pc) pc.args += evt.delta || ''
      }
      if (evt.type === 'response.function_call_arguments.done' && evt.item_id) {
        const pc = pendingCalls.get(evt.item_id)
        if (pc) pc.args = evt.arguments ?? pc.args
      }
    }
  }

  if (pendingCalls.size === 0) return

  // Execute each pending call and feed the results back via a follow-up
  // /v1/responses request using previous_response_id + function_call_output input.
  const followInput: any[] = []
  for (const pc of pendingCalls.values()) {
    if (pc.name !== 'mcc_action') {
      followInput.push({
        type: 'function_call_output',
        call_id: pc.call_id,
        output: JSON.stringify({ ok: false, error: `Unknown tool ${pc.name}` }),
      })
      continue
    }
    let parsed: any = {}
    try { parsed = JSON.parse(pc.args || '{}') } catch {}
    const result = await callAgentAction(authHeader, parsed.action, parsed.params ?? {})

    // Emit a synthetic SSE so the client can render a tool-result card.
    await writer.write(encoder.encode(
      `event: mcc_action.result\ndata: ${JSON.stringify({ call_id: pc.call_id, action: parsed.action, result })}\n\n`,
    ))

    followInput.push({
      type: 'function_call_output',
      call_id: pc.call_id,
      output: JSON.stringify(result).slice(0, 4000),
    })
  }

  await streamUpstream(
    baseUrl, apiKey,
    {
      model: payload.model,
      conversation: payload.conversation,
      previous_response_id: responseId,
      input: followInput,
      tools: payload.tools,
      store: true,
      stream: true,
    },
    authHeader, writer, encoder, depth + 1,
  )
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const authHeader = req.headers.get('Authorization')
  if (!authHeader?.startsWith('Bearer ')) return json({ error: 'Unauthorized' }, 401)

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    { global: { headers: { Authorization: authHeader } } },
  )
  const token = authHeader.replace('Bearer ', '')
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims(token)
  if (claimsError || !claimsData?.claims?.sub) return json({ error: 'Unauthorized' }, 401)

  const HERMES_BASE_URL = Deno.env.get('HERMES_BASE_URL')
  const HERMES_API_KEY = Deno.env.get('HERMES_API_KEY')
  if (!HERMES_BASE_URL || !HERMES_API_KEY) return json({ error: 'Server not configured' }, 500)

  let body: any
  try { body = await req.json() } catch { return json({ error: 'Invalid JSON' }, 400) }
  const parsed = RequestBodySchema.safeParse(body)
  if (!parsed.success) return json({ error: 'Invalid request body', details: parsed.error.issues.map((i: any) => i.message) }, 400)
  const { input, conversation } = parsed.data

  const userId = claimsData.claims.sub as string
  let combined = getCachedMcc(userId) ?? ''
  if (!combined) {
    combined = await buildMccSnapshot(supabase)
    setCachedMcc(userId, combined)
  }

  const instructions =
    (combined
      ? `You are assisting the user with their business operations. Current Mission Command Center snapshot — use when relevant, don't repeat it verbatim unless asked:\n\n${combined}\n\n`
      : '') +
    `You have a tool called \`mcc_action\` that can create/update Tasks, Contacts, Companies, Skills, Memories, and Agent Profiles, and can request deletions (which require user approval). ` +
    `Use it whenever the user asks you to add, edit, archive, or delete things. For destructive operations on tasks/contacts/companies/reports, ALWAYS use the corresponding *_delete_request action. ` +
    `Pass the entity id from the snapshot when updating an existing row.`

  const stream = new TransformStream<Uint8Array, Uint8Array>()
  const writer = stream.writable.getWriter()
  const encoder = new TextEncoder()

  // Kick off the streaming pipeline asynchronously so we can return the
  // ReadableStream immediately.
  ;(async () => {
    try {
      await streamUpstream(
        HERMES_BASE_URL,
        HERMES_API_KEY,
        {
          model: 'hustling-labs-orchestrator',
          input,
          conversation,
          store: true,
          stream: true,
          instructions,
          tools: [MCC_TOOL],
        },
        authHeader,
        writer,
        encoder,
      )
    } catch (err: any) {
      try {
        await writer.write(encoder.encode(`event: error\ndata: ${JSON.stringify({ message: err?.message || 'Stream error' })}\n\n`))
      } catch (_e) {}
    } finally {
      try { await writer.close() } catch (_e) {}
    }
  })()

  return new Response(stream.readable, {
    status: 200,
    headers: {
      ...corsHeaders,
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  })
})
