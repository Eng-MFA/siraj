import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './index.css'

// Auto-update PWA when a new version is deployed without interrupting active video/audio/recording
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  let hasExistingController = Boolean(navigator.serviceWorker.controller)
  let reloadingForUpdate = false
  let pendingReload = false

  const isUserBusyWithMedia = (): boolean => {
    const mediaEls = document.querySelectorAll<HTMLMediaElement>('video, audio')
    for (const el of mediaEls) {
      if (!el.paused && !el.ended) return true
    }
    return false
  }

  const safeReloadForUpdate = () => {
    if (reloadingForUpdate) return
    if (isUserBusyWithMedia()) {
      pendingReload = true
      return
    }
    reloadingForUpdate = true
    window.location.reload()
  }

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hasExistingController) {
      hasExistingController = true
      return
    }
    safeReloadForUpdate()
  })

  const checkForSwUpdate = () => {
    if (pendingReload) {
      safeReloadForUpdate()
      return
    }
    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => {
        registrations.forEach((reg) => {
          void reg.update().catch(() => {})
        })
      })
      .catch(() => {})
  }

  window.addEventListener('load', () => {
    checkForSwUpdate()
    window.setInterval(checkForSwUpdate, 5 * 60 * 1000)
  })

  window.addEventListener('hashchange', () => {
    if (pendingReload) safeReloadForUpdate()
  })

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkForSwUpdate()
    }
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
