import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './index.css'

// Auto-update PWA when a new version is deployed without interrupting active video/audio/recording
if (typeof window !== 'undefined') {
  // Gracefully catch benign timeout rejections (e.g. SW/browser-extension "timeouted") so they don't crash or pollute console
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason
    const msg =
      typeof reason === 'string'
        ? reason
        : reason instanceof Error
          ? reason.message
          : ''
    if (msg.toLowerCase() === 'timeouted') {
      event.preventDefault()
    }
  })
}

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  let hasExistingController = Boolean(navigator.serviceWorker.controller)
  let reloadingForUpdate = false
  let pendingReload = false

  const isUserBusyWithMedia = (): boolean => {
    if (document.body?.dataset?.sirajRecording === 'true') {
      return true
    }
    return Array.from(
      document.querySelectorAll<HTMLMediaElement>('video, audio')
    ).some((el) => !el.paused && !el.ended)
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
    try {
      void navigator.serviceWorker
        .getRegistrations()
        .then((registrations) =>
          Promise.allSettled(
            registrations.map((reg) =>
              Promise.resolve()
                .then(() => reg.update())
                .catch(() => undefined)
            )
          )
        )
        .catch(() => undefined)
    } catch {
      // Ignore service worker update errors
    }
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
