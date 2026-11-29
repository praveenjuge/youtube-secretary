import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { SettingsWindow } from './SettingsWindow'
import './styles.css'

const isSettings = window.location.hash === '#settings'
document.documentElement.dataset.window = isSettings ? 'settings' : 'main'

createRoot(document.getElementById('root')!).render(<StrictMode>{isSettings ? <SettingsWindow /> : <App />}</StrictMode>)
