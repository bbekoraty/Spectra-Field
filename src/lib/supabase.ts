import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { env } from './env'

/*
 * The same Supabase project and accounts as SPECTRA (publishable key + the person's own session; RLS decides what
 * they see). Behind the Cloudflare gateway the data API goes through it and sign-in stays on the project's address,
 * as in spectra-frontend (src/lib/supabase/gateway.ts).
 */
function routeThroughGateway(input: string, gatewayUrl: string, projectUrl: string): string {
  const u = new URL(input)
  if (u.host !== new URL(gatewayUrl).host || !u.pathname.startsWith('/auth/v1/')) return input
  const p = new URL(projectUrl)
  u.protocol = p.protocol
  u.host = p.host
  return u.toString()
}
const gatewayFetch = (gatewayUrl: string, projectUrl: string): typeof fetch => (input, init) => {
  if (typeof input === 'string') return fetch(routeThroughGateway(input, gatewayUrl, projectUrl), init)
  if (input instanceof URL) return fetch(routeThroughGateway(input.toString(), gatewayUrl, projectUrl), init)
  const to = routeThroughGateway(input.url, gatewayUrl, projectUrl)
  return fetch(to === input.url ? input : new Request(to, input), init)
}

let client: SupabaseClient | null = null
export function db(): SupabaseClient {
  if (!env.supabaseUrl || !env.supabaseKey) throw new Error('Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY (.env)')
  const storageKey = `sb-${new URL(env.supabaseUrl).hostname.split('.')[0]}-auth-token`
  client ??= createClient(env.gatewayUrl ?? env.supabaseUrl, env.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey },
    ...(env.gatewayUrl ? { global: { fetch: gatewayFetch(env.gatewayUrl, env.supabaseUrl) } } : {}),
  })
  return client
}

export const must = <T>(r: { data: T; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message)
  return r.data
}
