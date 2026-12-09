// DSCPLN — delete-account
//
// Deletes the calling user's account and, through `on delete cascade`, every
// row they own (profiles, exercises, workouts, templates, programs,
// measurements, progress_pics, supplements, nutrition, …). Required by GDPR
// (Art. 17) and by the App Store / Google Play rules.
//
// Safety:
//   * The caller must send their own app session token (Authorization header)
//     AND their current password. A stolen or leaked token alone cannot
//     delete an account.
//   * Tokens issued to OAuth clients (e.g. the Claude connector) are refused,
//     so a connected AI client can never delete the account.
//   * The service role key is only used inside this function for the single
//     admin call auth.admin.deleteUser(<caller's own id>).
//
// Deploy (WITH gateway JWT verification, the default):
//   supabase functions deploy delete-account

import { createClient } from 'npm:@supabase/supabase-js@2'

const SUPABASE_URL = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/$/, '')
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function jwtPayload(token: string): Record<string, unknown> {
  try {
    const part = token.split('.')[1] ?? ''
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=')
    return JSON.parse(atob(b64))
  } catch {
    return {}
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  const token = (req.headers.get('Authorization') ?? '').match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) return json({ error: 'unauthorized' }, 401)

  // OAuth access tokens carry the client_id of the app they were issued to.
  if (jwtPayload(token).client_id) return json({ error: 'oauth_client_not_allowed' }, 403)

  let password = ''
  try {
    const body = await req.json()
    password = typeof body?.password === 'string' ? body.password : ''
  } catch { /* handled below */ }
  if (!password) return json({ error: 'password_required' }, 400)

  const anon = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: userData, error: userError } = await anon.auth.getUser(token)
  const user = userData?.user
  if (userError || !user || !user.email) return json({ error: 'unauthorized' }, 401)

  // Re-authenticate: the password must belong to this exact user.
  const { data: signIn, error: signInError } = await anon.auth.signInWithPassword({
    email: user.email,
    password,
  })
  if (signInError || signIn?.user?.id !== user.id) return json({ error: 'wrong_password' }, 403)

  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { error: deleteError } = await admin.auth.admin.deleteUser(user.id)
  if (deleteError) {
    console.error(JSON.stringify({ level: 'error', fn: 'delete-account', code: deleteError.code ?? deleteError.status }))
    return json({ error: 'delete_failed' }, 500)
  }

  console.log(JSON.stringify({ level: 'info', fn: 'delete-account', deleted: true }))
  return json({ deleted: true })
})
