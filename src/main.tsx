import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/anuphan/300.css'
import '@fontsource/anuphan/400.css'
import '@fontsource/anuphan/500.css'
import '@fontsource/anuphan/600.css'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import './styles.css'
import { App } from './App'
import { sendOutbox } from './lib/data'
import { initTyping } from './lib/typing'

initTyping()

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)

// whatever waited to be sent goes when the signal comes back
window.addEventListener('online', () => { void sendOutbox() })
