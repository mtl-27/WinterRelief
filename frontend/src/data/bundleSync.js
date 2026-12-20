export async function refreshAfterActiveRequest(refresh, getActiveRequest) {
  const activeRequest = getActiveRequest()
  if (activeRequest) {
    try { await activeRequest } catch { /* Follow with a fresh request after a failed background refresh. */ }
  }
  return refresh()
}

export function createBundleSynchronizer(refresh, onError = () => {}, {
  intervalMs = 10_000,
  timer = globalThis,
  documentTarget = globalThis.document,
  windowTarget = globalThis.window,
} = {}) {
  let intervalId
  let started = false
  let active = true
  let inFlight = false

  const refreshSafely = async () => {
    if (!active || inFlight) return false
    inFlight = true
    try {
      await refresh()
      return true
    } catch (error) {
      onError(error)
      return false
    } finally {
      inFlight = false
    }
  }

  const onVisibilityChange = () => {
    if (!documentTarget || documentTarget.visibilityState !== 'hidden') void refreshSafely()
  }
  const onFocus = () => { void refreshSafely() }

  const stop = () => {
    if (!started) return
    active = false
    started = false
    timer.clearInterval(intervalId)
    documentTarget?.removeEventListener('visibilitychange', onVisibilityChange)
    windowTarget?.removeEventListener('focus', onFocus)
  }

  return {
    refresh: refreshSafely,
    start() {
      if (started) return stop
      active = true
      started = true
      intervalId = timer.setInterval(() => { void refreshSafely() }, intervalMs)
      documentTarget?.addEventListener('visibilitychange', onVisibilityChange)
      windowTarget?.addEventListener('focus', onFocus)
      return stop
    },
    stop,
  }
}
