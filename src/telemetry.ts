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

export interface WallStats {
  visits: number
  uniqueVisitors: number
  completed: number
}

export async function fetchWallStats(wallId: string, total: number): Promise<WallStats | null> {
  if (!/^w_[a-z0-9]{6,20}$/.test(wallId)) return null
  try {
    const res = await fetch(
      `/api/wall-stats?id=${encodeURIComponent(wallId)}&total=${Math.min(15, Math.max(4, Math.floor(total)))}`,
      { cache: 'no-store' },
    )
    if (!res.ok) return null
    const data = (await res.json()) as Partial<WallStats>
    return {
      visits: Number(data.visits ?? 0),
      uniqueVisitors: Number(data.uniqueVisitors ?? 0),
      completed: Number(data.completed ?? 0),
    }
  } catch {
    return null
  }
}

export interface Tracker {
  update(readCount: number, touchMode: boolean): void
  setState(state: string): void
  setWall(wallId: string | null, readCount: number): void
}

function composeTag(wallId: string | null, urlTag: string): string {
  const combined = wallId ? (urlTag ? `${wallId}|${urlTag}` : wallId) : urlTag
  return combined.trim().slice(0, 64)
}

export function createTracker(
  preview: boolean,
  initialReadCount: number,
  initialTouch: boolean,
  initialWallId: string | null = null,
): Tracker {
  if (preview || location.pathname.startsWith('/admin')) {
    return { update() {}, setState() {}, setWall() {} }
  }

  const visitorId = getVisitorId()
  const params = new URLSearchParams(location.search)
  const urlTag = (params.get('from') || params.get('to') || '').trim().slice(0, 64)

  let visitId = makeId()
  let startMs = performance.now()
  let tag = composeTag(initialWallId, urlTag)
  let lastWallId = initialWallId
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
    setWall(wallId: string | null, readCount: number) {
      if (wallId === lastWallId) return
      flush()
      lastWallId = wallId
      visitId = makeId()
      startMs = performance.now()
      tag = composeTag(wallId, urlTag)
      lastRead = Math.max(0, readCount)
      send(lastRead, lastTouch, lastState, false)
    },
  }
}
