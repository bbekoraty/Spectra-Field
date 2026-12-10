const v = (k: string) => String((import.meta.env as Record<string, string | undefined>)[k] ?? '').trim()

export const env = {
  supabaseUrl: v('VITE_SUPABASE_URL'),
  supabaseKey: v('VITE_SUPABASE_PUBLISHABLE_KEY'),
  gatewayUrl: v('VITE_SUPABASE_GATEWAY_URL') || null,
  turnstileSiteKey: v('VITE_TURNSTILE_SITE_KEY') || null,
  basemap: v('VITE_BASEMAP_STYLE_URL') || 'https://tiles.openfreemap.org/styles/liberty',
}
export const configured = Boolean(env.supabaseUrl && env.supabaseKey)
