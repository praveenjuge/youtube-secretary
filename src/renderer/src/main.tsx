import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { SettingsWindow } from './SettingsWindow'
import './styles.css'

import { api } from './api'

const isSettings = window.location.hash === '#settings'

/** Follow the macOS accent color (System Settings › Appearance). */
function applyAccent(hex: string): void {
  const n = parseInt(hex.slice(1), 16)
  const rgb = `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`
  document.documentElement.style.setProperty('--accent', hex)
  document.documentElement.style.setProperty('--accent-soft', `rgba(${rgb}, 0.14)`)
}
void api.accentColor().then(applyAccent)
window.bridge.onEvent((e) => e.type === 'accent' && applyAccent(e.color))
document.documentElement.dataset.window = isSettings ? 'settings' : 'main'

createRoot(document.getElementById('root')!).render(<StrictMode>{isSettings ? <SettingsWindow /> : <App />}</StrictMode>)
