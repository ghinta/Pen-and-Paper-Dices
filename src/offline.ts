/// <reference types="vite/client" />

export type OfflineState = 'ready' | 'installing' | 'error' | 'update'

/**
 * Register from the document URL so the same build works at a Pages project
 * path or at the origin root. A waiting worker activates after all windows
 * using the old release close. No automatic reload can interrupt a roll.
 */
export function registerOffline(callback: (state: OfflineState) => void): void {
  if (!('serviceWorker' in navigator) || !window.isSecureContext || import.meta.env.DEV) {
    callback('error')
    return
  }
  callback('installing')
  navigator.serviceWorker
    .register('./sw.js', { updateViaCache: 'none' })
    .then((registration) => {
      const status = () => {
        if (registration.waiting && registration.active) callback('update')
        else if (registration.active?.state === 'activated') callback('ready')
        else if (registration.installing || registration.active || registration.waiting)
          callback('installing')
        else callback('error')
      }
      const watch = () => {
        const worker = registration.installing ?? registration.waiting ?? registration.active
        worker?.addEventListener('statechange', status)
        status()
      }
      registration.addEventListener('updatefound', watch)
      watch()
    })
    .catch(() => callback('error'))
}
