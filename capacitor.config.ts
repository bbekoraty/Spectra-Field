import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.spectrainspec.field',
  appName: 'SPECTRA Field',
  webDir: 'dist',
  // the app's own origin inside the WebView (nothing is served from this address); Cloudflare Turnstile checks it
  server: { androidScheme: 'https', hostname: 'field.spectra-inspec.com' },
  // Android 15 draws apps under the status bar; the WebView does not report that inset, so Capacitor keeps the app clear of it
  android: { allowMixedContent: false, adjustMarginsForEdgeToEdge: 'auto' },
}

export default config
