/**
 * Обновление service worker: при активации нового SW перезагружаем страницу,
 * чтобы она сразу получила свежий бандл, а не оставалась на старом из кэша.
 */
export function setupPwaUpdates(reload: () => void = () => window.location.reload()): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
  const sw = navigator.serviceWorker
  const hadController = Boolean(sw.controller)
  let reloading = false

  sw.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return
    reloading = true
    reload()
  })

  window.addEventListener('load', () => {
    sw.register('./sw.js', { scope: './', updateViaCache: 'none' }).catch(() => { /* офлайн-запуск */ })
  })
}
