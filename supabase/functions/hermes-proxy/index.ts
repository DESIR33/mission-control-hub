import { createClient } from 'npm:@supabase/supabase-js@2'
import { z }  from 'npm:zod@3'

const MAX_MESSAGE_LENGTH = 400 0
const MAX_MESSAGES_PER_REQUEST = 50

const MessageSchema = z.object({
  role: z.enum(['user', 'assistant', 'system']),
  content: z.string().min(1).max(MAX_MESSAGE_LENGTH),
})

const RequestBodySchema = z.object({
  messages: z.array(MessageSchema).min(1).max(MAX_MESSAGES_PER_REQUEST),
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

  const messages = body?.messages
  if (!Array.isArray(messages) || messages.length === 0) {
    return json({ error: 'messages array required' }, 400)
  }
  for (const m of messages) {
    if (!m || typeof m.role !== 'string' || typeof m.content !== 'string') {
      return json({ error: 'invalid message shape' }, 400)
    }
  }

  const url = `${HERMES_BASE_URL.replace(/\/$/, '')}/v1/chat/completions`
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
        messages,
        stream: false,
      }),
    })
  } catch (_e) {
    return json({ error: 'Agent unreachable', status: 502 }, 502)
  }

  if (!upstream.ok) {
    return json({ error: 'Agent error', status: upstream.status }, 502)
  }

  let data: any
  try {
    data = await upstream.json()
  } catch {
    return json({ error: 'Invalid agent response', status: 502 }, 502)
  }

  const reply = data?.choices?.[0]?.message?.content
  if (typeof reply !== 'string') {
    return json({ error: 'Missing reply', status: 502 }, 502)
  }

  return json({ reply })
})
