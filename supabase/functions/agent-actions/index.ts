// Unified write/delete surface for the chat agent.
// All operations execute under the caller's JWT (RLS enforced).
// Deletes on tasks/contacts/companies/weekly_reports never delete directly —
// they insert into pending_deletions for human approval.

import { createClient } from 'npm:@supabase/supabase-js@2'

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

// Whitelist of actions and the fields each accepts. Keeping this in code (not
// reflected from the DB) gives us a clear contract for the agent's tool schema.
type ActionHandler = (
  supabase: any,
  workspaceId: string,
  userId: string,
  params: any,
) => Promise<any>

async function getCallerWorkspace(supabase: any, userId: string): Promise<string | null> {
  // Prefer the active workspace cookie if the client sent one, otherwise the
  // user's first workspace_members row. Agent calls always include the JWT.
  const { data } = await supabase
    .from('workspace_members')
    .select('workspace_id')
    .eq('user_id', userId)
    .limit(1)
    .maybeSingle()
  return data?.workspace_id ?? null
}

async function snapshot(supabase: any, table: string, id: string) {
  const { data } = await supabase.from(table).select('*').eq('id', id).maybeSingle()
  return data ?? {}
}

const handlers: Record<string, ActionHandler> = {
  // ---------------- Tasks ----------------
  task_create: async (supabase, workspaceId, userId, p) => {
    const { data, error } = await supabase
      .from('tasks')
      .insert({
        workspace_id: workspaceId,
        created_by: userId,
        title: String(p.title || '').slice(0, 500),
        description: p.description ?? null,
        status: p.status ?? 'todo',
        priority: p.priority ?? 'medium',
        due_date: p.due_date ?? null,
        project_id: p.project_id ?? null,
        domain_id: p.domain_id ?? null,
      })
      .select()
      .single()
    if (error) throw error
    return { id: data.id, title: data.title, status: data.status }
  },
  task_update: async (supabase, workspaceId, _userId, p) => {
    const patch: any = {}
    for (const k of ['title', 'description', 'status', 'priority', 'due_date', 'project_id', 'domain_id']) {
      if (k in p) patch[k] = p[k]
    }
    patch.updated_at = new Date().toISOString()
    const { data, error } = await supabase
      .from('tasks').update(patch).eq('id', p.id).eq('workspace_id', workspaceId).select().single()
    if (error) throw error
    return { id: data.id, title: data.title, status: data.status }
  },
  task_delete_request: async (supabase, workspaceId, userId, p) => {
    const snap = await snapshot(supabase, 'tasks', p.id)
    const { data, error } = await supabase.from('pending_deletions').insert({
      workspace_id: workspaceId, entity_type: 'task', entity_id: p.id,
      entity_snapshot: snap, reason: p.reason ?? null,
      requested_by: userId, requested_by_label: 'agent',
    }).select().single()
    if (error) throw error
    return { pending_deletion_id: data.id, status: 'pending', entity: 'task', label: snap.title }
  },

  // ---------------- Contacts ----------------
  contact_create: async (supabase, workspaceId, userId, p) => {
    const { data, error } = await supabase
      .from('contacts')
      .insert({
        workspace_id: workspaceId, created_by: userId,
        first_name: String(p.first_name || '').slice(0, 200),
        last_name: p.last_name ?? '',
        email: p.email ?? null,
        phone: p.phone ?? null,
        company_id: p.company_id ?? null,
        vip_tier: p.vip_tier ?? 'none',
        notes: p.notes ?? null,
        next_follow_up_date: p.next_follow_up_date ?? null,
      })
      .select().single()
    if (error) throw error
    return { id: data.id, name: `${data.first_name} ${data.last_name || ''}`.trim() }
  },
  contact_update: async (supabase, workspaceId, _userId, p) => {
    const patch: any = {}
    for (const k of ['first_name', 'last_name', 'email', 'phone', 'company_id', 'vip_tier', 'notes', 'next_follow_up_date', 'last_outreach_date']) {
      if (k in p) patch[k] = p[k]
    }
    patch.updated_at = new Date().toISOString()
    const { data, error } = await supabase
      .from('contacts').update(patch).eq('id', p.id).eq('workspace_id', workspaceId).select().single()
    if (error) throw error
    return { id: data.id, name: `${data.first_name} ${data.last_name || ''}`.trim() }
  },
  contact_delete_request: async (supabase, workspaceId, userId, p) => {
    const snap = await snapshot(supabase, 'contacts', p.id)
    const { data, error } = await supabase.from('pending_deletions').insert({
      workspace_id: workspaceId, entity_type: 'contact', entity_id: p.id,
      entity_snapshot: snap, reason: p.reason ?? null,
      requested_by: userId, requested_by_label: 'agent',
    }).select().single()
    if (error) throw error
    return { pending_deletion_id: data.id, status: 'pending', entity: 'contact', label: `${snap.first_name || ''} ${snap.last_name || ''}`.trim() }
  },

  // ---------------- Companies ----------------
  company_create: async (supabase, workspaceId, userId, p) => {
    const { data, error } = await supabase
      .from('companies').insert({
        workspace_id: workspaceId, created_by: userId,
        name: String(p.name || '').slice(0, 300),
        website: p.website ?? null,
        industry: p.industry ?? null,
        description: p.description ?? null,
        vip_tier: p.vip_tier ?? null,
        notes: p.notes ?? null,
      }).select().single()
    if (error) throw error
    return { id: data.id, name: data.name }
  },
  company_update: async (supabase, workspaceId, _userId, p) => {
    const patch: any = {}
    for (const k of ['name', 'website', 'industry', 'description', 'vip_tier', 'notes', 'primary_email', 'location']) {
      if (k in p) patch[k] = p[k]
    }
    patch.updated_at = new Date().toISOString()
    const { data, error } = await supabase
      .from('companies').update(patch).eq('id', p.id).eq('workspace_id', workspaceId).select().single()
    if (error) throw error
    return { id: data.id, name: data.name }
  },
  company_delete_request: async (supabase, workspaceId, userId, p) => {
    const snap = await snapshot(supabase, 'companies', p.id)
    const { data, error } = await supabase.from('pending_deletions').insert({
      workspace_id: workspaceId, entity_type: 'company', entity_id: p.id,
      entity_snapshot: snap, reason: p.reason ?? null,
      requested_by: userId, requested_by_label: 'agent',
    }).select().single()
    if (error) throw error
    return { pending_deletion_id: data.id, status: 'pending', entity: 'company', label: snap.name }
  },

  // ---------------- Skills (no soft-delete; hard create/update/delete) ----------------
  skill_create: async (supabase, workspaceId, _userId, p) => {
    const slug = (p.slug || String(p.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')).slice(0, 80)
    const { data, error } = await supabase.from('agent_skills').insert({
      workspace_id: workspaceId,
      name: p.name, slug,
      description: p.description ?? '',
      input_schema: p.input_schema ?? {},
      skill_type: 'custom',
      tool_definitions: p.tool_definitions ?? [],
      handler_code: p.handler_code ?? null,
      category: p.category ?? 'general',
      enabled: p.enabled ?? true,
      is_system: false,
    }).select().single()
    if (error) throw error
    return { id: data.id, slug: data.slug, name: data.name }
  },
  skill_update: async (supabase, workspaceId, _userId, p) => {
    const patch: any = {}
    for (const k of ['name', 'description', 'category', 'enabled', 'input_schema', 'tool_definitions', 'handler_code']) {
      if (k in p) patch[k] = p[k]
    }
    patch.updated_at = new Date().toISOString()
    const { data, error } = await supabase.from('agent_skills')
      .update(patch).eq('id', p.id).eq('workspace_id', workspaceId).select().single()
    if (error) throw error
    return { id: data.id, name: data.name }
  },
  skill_delete: async (supabase, workspaceId, _userId, p) => {
    const { error } = await supabase.from('agent_skills')
      .delete().eq('id', p.id).eq('workspace_id', workspaceId).eq('is_system', false)
    if (error) throw error
    return { id: p.id, deleted: true }
  },

  // ---------------- Memories ----------------
  memory_create: async (supabase, workspaceId, _userId, p) => {
    const { data, error } = await supabase.from('assistant_memory').insert({
      workspace_id: workspaceId,
      content: String(p.content || '').slice(0, 4000),
      origin: p.origin ?? 'user',
      tags: p.tags ?? [],
      memory_type: p.memory_type ?? null,
      entity_type: p.entity_type ?? null,
      entity_id: p.entity_id ?? null,
      is_pinned: !!p.is_pinned,
      agent_id: 'agent',
      visibility: 'workspace',
      status: 'active',
      review_status: 'approved',
    }).select().single()
    if (error) throw error
    return { id: data.id, content: data.content.slice(0, 120) }
  },
  memory_update: async (supabase, workspaceId, _userId, p) => {
    const patch: any = {}
    for (const k of ['content', 'tags', 'memory_type', 'is_pinned', 'status', 'review_status']) {
      if (k in p) patch[k] = p[k]
    }
    patch.updated_at = new Date().toISOString()
    const { data, error } = await supabase.from('assistant_memory')
      .update(patch).eq('id', p.id).eq('workspace_id', workspaceId).select().single()
    if (error) throw error
    return { id: data.id }
  },
  memory_delete: async (supabase, workspaceId, _userId, p) => {
    const { error } = await supabase.from('assistant_memory')
      .delete().eq('id', p.id).eq('workspace_id', workspaceId)
    if (error) throw error
    return { id: p.id, deleted: true }
  },

  // ---------------- Agent profiles (agent_definitions) ----------------
  agent_profile_create: async (supabase, workspaceId, _userId, p) => {
    const slug = (p.slug || String(p.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-')).slice(0, 80)
    const { data, error } = await supabase.from('agent_definitions').insert({
      workspace_id: workspaceId,
      name: p.name, slug,
      description: p.description ?? '',
      system_prompt: p.system_prompt ?? '',
      model: p.model ?? 'google/gemini-2.5-flash',
      skills: p.skills ?? [],
      config: p.config ?? {},
      enabled: p.enabled ?? true,
      is_system: false,
    }).select().single()
    if (error) throw error
    return { id: data.id, slug: data.slug, name: data.name }
  },
  agent_profile_update: async (supabase, workspaceId, _userId, p) => {
    const patch: any = {}
    for (const k of ['name', 'description', 'system_prompt', 'model', 'skills', 'config', 'enabled']) {
      if (k in p) patch[k] = p[k]
    }
    patch.updated_at = new Date().toISOString()
    const { data, error } = await supabase.from('agent_definitions')
      .update(patch).eq('id', p.id).eq('workspace_id', workspaceId).select().single()
    if (error) throw error
    return { id: data.id, name: data.name }
  },
  agent_profile_delete: async (supabase, workspaceId, _userId, p) => {
    const { error } = await supabase.from('agent_definitions')
      .delete().eq('id', p.id).eq('workspace_id', workspaceId).eq('is_system', false)
    if (error) throw error
    return { id: p.id, deleted: true }
  },

  // ---------------- Reports (weekly_reports) ----------------
  weekly_report_delete_request: async (supabase, workspaceId, userId, p) => {
    const snap = await snapshot(supabase, 'weekly_reports', p.id)
    const { data, error } = await supabase.from('pending_deletions').insert({
      workspace_id: workspaceId, entity_type: 'weekly_report', entity_id: p.id,
      entity_snapshot: snap, reason: p.reason ?? null,
      requested_by: userId, requested_by_label: 'agent',
    }).select().single()
    if (error) throw error
    return { pending_deletion_id: data.id, status: 'pending', entity: 'weekly_report' }
  },
}

export const ACTION_NAMES = Object.keys(handlers)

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
  const { data: claims, error: claimsErr } = await supabase.auth.getClaims(token)
  if (claimsErr || !claims?.claims?.sub) return json({ error: 'Unauthorized' }, 401)
  const userId = claims.claims.sub as string

  let body: any
  try { body = await req.json() } catch { return json({ error: 'Invalid JSON' }, 400) }

  const action = body?.action as string | undefined
  const params = body?.params ?? {}
  const explicitWs = body?.workspace_id as string | undefined

  if (!action || !(action in handlers)) {
    return json({ error: 'Unknown action', allowed: Object.keys(handlers) }, 400)
  }

  const workspaceId = explicitWs ?? (await getCallerWorkspace(supabase, userId))
  if (!workspaceId) return json({ error: 'No workspace' }, 400)

  try {
    const result = await handlers[action](supabase, workspaceId, userId, params)
    return json({ ok: true, action, result })
  } catch (err: any) {
    console.error('[agent-actions]', action, err?.message || err)
    return json({ ok: false, action, error: err?.message || String(err) }, 400)
  }
})
