const VISITOR_KEY = 'attlerock.visitor.id.v1'

function makeId(): string {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  } catch {
    /* Fallback when randomUUID is unavailable. */
  }
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10)
}

function getVisitorId(): string {
  try {
    const saved = localStorage.getItem(VISITOR_KEY)
    if (saved) return saved
    const fresh = makeId()
    localStorage.setItem(VISITOR_KEY, fresh)
    return fresh
  } catch {
    return makeId()
  }
}

export interface Tracker {
  update(readCount: number, touchMode: boolean): void
  setState(state: string): void
}

export function createTracker(
  preview: boolean,
  initialReadCount: number,
  initialTouch: boolean,
): Tracker {
  if (preview || location.pathname.startsWith('/admin')) {
    return { update() {}, setState() {} }
  }

  const visitorId = getVisitorId()
  const visitId = makeId()
  const startMs = performance.now()
  const params = new URLSearchParams(location.search)
  const tag = (params.get('from') || params.get('to') || '').trim().slice(0, 64)
  let lastRead = initialReadCount
  let lastTouch = initialTouch
  let lastState = 'loading'

  const buildPayload = (readCount: number, touchMode: boolean, loadState: string) =>
    JSON.stringify({
      visitId,
      visitorId,
      tag,
      inputMode: touchMode ? '触屏' : '键鼠',
      screen: `${window.screen?.width || 0}x${window.screen?.height || 0}`,
      viewport: `${window.innerWidth}x${window.innerHeight}`,
      language: navigator.language || '',
      referrer: document.referrer || '',
      readCount,
      durationSec: Math.max(0, Math.round((performance.now() - startMs) / 1000)),
      loadState,
    })

  const send = (readCount: number, touchMode: boolean, loadState: string, beacon: boolean) => {
    const payload = buildPayload(readCount, touchMode, loadState)
    try {
      if (beacon && navigator.sendBeacon) {
        const ok = navigator.sendBeacon(
          '/api/visit',
          new Blob([payload], { type: 'application/json' }),
        )
        if (ok) return
      }
      void fetch('/api/visit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      }).catch(() => {})
    } catch {
      /* Never interrupt wall experience if telemetry fails. */
    }
  }

  send(lastRead, lastTouch, lastState, false)

  const flush = () => send(lastRead, lastTouch, lastState, true)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flush()
  })
  window.addEventListener('pagehide', flush)

  return {
    update(readCount: number, touchMode: boolean) {
      if (readCount <= lastRead && touchMode === lastTouch) return
      lastRead = Math.max(lastRead, readCount)
      lastTouch = touchMode
      send(lastRead, lastTouch, lastState, false)
    },
    setState(state: string) {
      if (!state || state === lastState) return
      lastState = state
      send(lastRead, lastTouch, lastState, false)
    },
  }
}
