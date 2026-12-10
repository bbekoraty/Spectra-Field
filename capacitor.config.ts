import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.spectrainspec.field',
  appName: 'SPECTRA Field',
  webDir: 'dist',
  // the app's own origin inside the WebView (nothing is served from this address); Cloudflare Turnstile checks it
  server: { androidScheme: 'https', hostname: 'field.spectra-inspec.com' },
  android: { allowMixedContent: false },
}

export default config
