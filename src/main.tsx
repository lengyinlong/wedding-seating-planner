import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { openFile, startPersistence } from './io/persist'
import { applyPrefs } from './store/prefs'

applyPrefs()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// When the installed app is opened by double-clicking a .seatplan / .seatvenue file (Chromium).
interface LaunchParams {
  files: { getFile(): Promise<File> }[]
}
const lq = (window as unknown as { launchQueue?: { setConsumer(fn: (p: LaunchParams) => void): void } }).launchQueue
lq?.setConsumer(async (params) => {
  const handle = params.files[0]
  if (!handle) return
  await startPersistence() // make sure the saved plan has loaded first, so the file wins
  await openFile(await handle.getFile())
})
