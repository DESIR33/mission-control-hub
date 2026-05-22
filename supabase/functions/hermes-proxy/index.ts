import { createClient } from 'npm:@supabase/supabase-js@2'
import { z }  from 'npm:zod@3'

const MAX_MESSAGE_LENGTH = 4000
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

  const parsed = RequestBodySchema.safeParse(body)
  if (!parsed.success) {
    return json({ error: 'Invalid request body', details: parsed.error.issues.map((i: any) => i.message) }, 400)
  }
  const { messages } = parsed.data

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
        stream: true,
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
