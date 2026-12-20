import { renderAdminHtml, renderAdminLoginHtml } from './admin'

export interface Env {
  ASSETS: Fetcher
  DB: D1Database
  ADMIN_TOKEN?: string
}

const NOINDEX_HEADERS = {
  'X-Robots-Tag': 'noindex, nofollow',
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
}

const SESSION_COOKIE = 'ow_admin_session'
const SESSION_TTL_SEC = 7 * 24 * 60 * 60
const encoder = new TextEncoder()

function json(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...NOINDEX_HEADERS,
      ...extraHeaders,
    },
  })
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9\-_]+$/.test(value)) return null
  try {
    const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((value.length + 3) % 4)
    const binary = atob(padded)
    const buffer = new ArrayBuffer(binary.length)
    const out = new Uint8Array(buffer)
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i)
    }
    return out
  } catch {
    return null
  }
}

async function verifySecretToken(provided: string, expected: string): Promise<boolean> {
  if (!provided || !expected) return false
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(provided)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ])
  const va = new Uint8Array(a)
  const vb = new Uint8Array(b)
  let diff = va.length ^ vb.length
  for (let i = 0; i < va.length; i++) {
    diff |= va[i] ^ vb[i]
  }
  return diff === 0
}

async function getSessionKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  )
}

async function createSessionValue(secret: string): Promise<string> {
  const exp = String(Date.now() + SESSION_TTL_SEC * 1000)
  const key = await getSessionKey(secret)
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(`ow-admin-v1:${exp}`)))
  return `${exp}.${toBase64Url(sig)}`
}

async function verifySessionValue(cookieValue: string, secret: string): Promise<boolean> {
  const parts = cookieValue.split('.')
  if (parts.length !== 2) return false
  const [expStr, sigStr] = parts
  if (!/^\d{10,16}$/.test(expStr)) return false
  const exp = Number(expStr)
  if (!Number.isFinite(exp) || exp <= Date.now()) return false
  const sig = fromBase64Url(sigStr)
  if (!sig || sig.length !== 32) return false
  const key = await getSessionKey(secret)
  return crypto.subtle.verify('HMAC', key, sig, encoder.encode(`ow-admin-v1:${expStr}`))
}

function getCookie(request: Request, name: string): string {
  const header = request.headers.get('Cookie') || ''
  for (const part of header.split(';')) {
    const eq = part.indexOf('=')
    if (eq === -1) continue
    if (part.slice(0, eq).trim() === name) {
      return part.slice(eq + 1).trim()
    }
  }
  return ''
}

function getBearerToken(request: Request): string {
  const header = request.headers.get('Authorization') || ''
  const match = header.match(/^Bearer\s+(.+)$/i)
  return match ? match[1].trim() : ''
}

function isSameOriginIfPresent(request: Request, url: URL): boolean {
  const origin = request.headers.get('Origin')
  if (!origin) return true
  return origin === url.origin
}

function sessionCookieHeader(value: string, maxAge: number, url: URL): string {
  const secure = url.protocol === 'https:' ? '; Secure' : ''
  return `${SESSION_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${secure}`
}

async function checkAdminAuth(
  request: Request,
  secret: string,
): Promise<{ ok: boolean; viaCookie: boolean }> {
  const bearer = getBearerToken(request)
  if (bearer) {
    return { ok: await verifySecretToken(bearer, secret), viaCookie: false }
  }
  const cookieVal = getCookie(request, SESSION_COOKIE)
  if (!cookieVal) return { ok: false, viaCookie: false }
  return { ok: await verifySessionValue(cookieVal, secret), viaCookie: true }
}

function clip(value: unknown, maxLen: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLen) : ''
}

function countryName(code: string): string {
  if (!code) return ''
  try {
    return new Intl.DisplayNames(['zh-CN'], { type: 'region' }).of(code) || code
  } catch {
    return code
  }
}

function cleanHeaderQuote(value: string): string {
  return value.replace(/^"+|"+$/g, '').trim()
}

function parseDevice(ua: string, secPlatform: string, secModel: string, secMobile: string) {
  const isDesktopWechat = /WindowsWechat|MacWechat|UnifiedPCWindowsWechat/i.test(ua)
  let browser = '未知浏览器'
  if (isDesktopWechat) browser = '电脑版微信内置浏览器'
  else if (/MicroMessenger/i.test(ua)) browser = '微信内置浏览器'
  else if (/QQ\//i.test(ua) || /QQBrowser/i.test(ua)) browser = 'QQ / QQ浏览器'
  else if (/xhs|discover/i.test(ua)) browser = '小红书内置浏览器'
  else if (/Weibo/i.test(ua)) browser = '微博内置浏览器'
  else if (/Quark/i.test(ua)) browser = '夸克浏览器'
  else if (/EdgA?|EdgiOS/i.test(ua)) browser = 'Edge'
  else if (/OPR\//i.test(ua)) browser = 'Opera'
  else if (/CriOS|Chrome\//i.test(ua) && !/Edg/i.test(ua)) browser = 'Chrome'
  else if (/FxiOS|Firefox\//i.test(ua)) browser = 'Firefox'
  else if (/Safari\//i.test(ua) && !/Chrome|Chromium/i.test(ua)) browser = 'Safari'

  let os = cleanHeaderQuote(secPlatform) || '未知系统'
  if (/HarmonyOS|OpenHarmony/i.test(ua)) {
    os = 'HarmonyOS'
  } else if (/iPhone|iPad|iPod/i.test(ua)) {
    const m = ua.match(/OS (\d+[_\d]*)/i)
    os = 'iOS ' + (m ? m[1].replace(/_/g, '.') : '')
  } else if (/Android/i.test(ua)) {
    const m = ua.match(/Android\s*([\d.]+)?/i)
    os = m?.[1] ? `Android ${m[1]}` : 'Android'
  } else if (/Windows NT/i.test(ua)) {
    os = /Windows NT 10\.0/i.test(ua) ? 'Windows 10/11' : 'Windows'
  } else if (/Mac OS X/i.test(ua)) {
    os = 'macOS'
  } else if (/Linux/i.test(ua)) {
    os = 'Linux'
  }

  let deviceType = '电脑'
  if (
    /iPad|Tablet/i.test(ua) ||
    (/Android/i.test(ua) && !/Mobile/i.test(ua))
  ) {
    deviceType = '平板'
  } else if (
    !isDesktopWechat &&
    (secMobile === '?1' || /Mobi|iPhone|iPod|Android.*Mobile|MicroMessenger/i.test(ua))
  ) {
    deviceType = '手机'
  }

  let deviceModel = cleanHeaderQuote(secModel)
  if (!deviceModel) {
    if (/iPhone/i.test(ua)) deviceModel = 'iPhone'
    else if (/iPad/i.test(ua)) deviceModel = 'iPad'
    else if (/Macintosh/i.test(ua)) deviceModel = 'Mac'
    else if (/Android/i.test(ua)) {
      const m = ua.match(/Android[^;]*;\s*([^;)]+?)(?:\s+Build\/|;|\))/i)
      if (m?.[1] && !/wv|Mobile|Linux/i.test(m[1])) {
        deviceModel = m[1].trim().slice(0, 48)
      } else {
        deviceModel = 'Android 设备'
      }
    } else if (/Windows/i.test(ua)) {
      deviceModel = 'Windows PC'
    }
  }

  return { deviceType, deviceModel, os: os.trim(), browser }
}

interface VisitBody {
  visitId?: unknown
  visitorId?: unknown
  tag?: unknown
  inputMode?: unknown
  screen?: unknown
  viewport?: unknown
  language?: unknown
  referrer?: unknown
  readCount?: unknown
  durationSec?: unknown
  loadState?: unknown
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)

    if (request.method === 'POST' && url.pathname === '/api/visit') {
      const raw = await request.text()
      if (raw.length > 4096) return json({ error: 'Payload too large' }, 413)

      let body: VisitBody
      try {
        body = JSON.parse(raw) as VisitBody
      } catch {
        return json({ error: 'Invalid JSON' }, 400)
      }

      const visitId = clip(body.visitId, 80)
      const visitorId = clip(body.visitorId, 80)
      if (!visitId || !visitorId) return json({ error: 'Missing identifiers' }, 400)

      const cf = request.cf
      const rawCountry = clip(cf?.country, 16)
      const country = countryName(rawCountry)
      const region = clip(cf?.region, 80)
      const city = clip(cf?.city, 80)
      const timezone = clip(cf?.timezone, 64)
      const isp = clip(cf?.asOrganization, 120)
      const colo = clip(cf?.colo, 16)
      const latNum = Number(cf?.latitude)
      const lonNum = Number(cf?.longitude)
      const lat = Number.isFinite(latNum) ? latNum : null
      const lon = Number.isFinite(lonNum) ? lonNum : null

      const ip = clip(request.headers.get('CF-Connecting-IP'), 64)
      const ua = clip(request.headers.get('User-Agent'), 512)
      const secPlatform = clip(request.headers.get('Sec-CH-UA-Platform'), 64)
      const secModel = clip(request.headers.get('Sec-CH-UA-Model'), 64)
      const secMobile = clip(request.headers.get('Sec-CH-UA-Mobile'), 16)
      const parsed = parseDevice(ua, secPlatform, secModel, secMobile)

      const tag = clip(body.tag, 64)
      const inputMode = clip(body.inputMode, 16)
      const screen = clip(body.screen, 32)
      const viewport = clip(body.viewport, 32)
      const language = clip(body.language, 32)
      const referrer = clip(body.referrer, 256)
      const readCount = Math.min(15, Math.max(0, Math.floor(Number(body.readCount) || 0)))
      const durationSec = Math.min(86400, Math.max(0, Math.floor(Number(body.durationSec) || 0)))
      const loadState = clip(body.loadState, 32)
      const now = Date.now()

      await env.DB.prepare(
        `INSERT INTO visits (
          visit_id, visitor_id, tag, ip, country, region, city, timezone, isp, colo,
          lat, lon, device_type, device_model, os, browser, input_mode,
          screen, viewport, language, referrer, user_agent,
          read_count, duration_sec, load_state, created_at, last_seen_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(visit_id) DO UPDATE SET
          tag = CASE WHEN visits.tag = '' AND excluded.tag != '' THEN excluded.tag ELSE visits.tag END,
          input_mode = CASE WHEN excluded.input_mode != '' THEN excluded.input_mode ELSE visits.input_mode END,
          viewport = CASE WHEN excluded.viewport != '' THEN excluded.viewport ELSE visits.viewport END,
          read_count = MAX(visits.read_count, excluded.read_count),
          duration_sec = MAX(visits.duration_sec, excluded.duration_sec),
          load_state = CASE WHEN excluded.load_state != '' THEN excluded.load_state ELSE visits.load_state END,
          last_seen_at = excluded.last_seen_at`,
      )
        .bind(
          visitId,
          visitorId,
          tag,
          ip,
          country,
          region,
          city,
          timezone,
          isp,
          colo,
          lat,
          lon,
          parsed.deviceType,
          parsed.deviceModel,
          parsed.os,
          parsed.browser,
          inputMode,
          screen,
          viewport,
          language,
          referrer,
          ua,
          readCount,
          durationSec,
          loadState,
          now,
          now,
        )
        .run()

      return json({ ok: true })
    }

    const adminSecret = (env.ADMIN_TOKEN || '').trim()

    if (request.method === 'POST' && url.pathname === '/api/admin/login') {
      if (!isSameOriginIfPresent(request, url)) return json({ error: 'Forbidden' }, 403)
      if (!adminSecret) return json({ error: 'Admin authentication is not configured' }, 503)
      const raw = await request.text()
      if (raw.length > 2048) return json({ error: 'Payload too large' }, 413)
      let body: { token?: unknown }
      try {
        body = JSON.parse(raw) as { token?: unknown }
      } catch {
        return json({ error: 'Invalid JSON' }, 400)
      }
      const token = typeof body.token === 'string' ? body.token.trim() : ''
      if (!(await verifySecretToken(token, adminSecret))) {
        return json({ error: '口令错误' }, 401)
      }
      const sessionVal = await createSessionValue(adminSecret)
      return json({ ok: true }, 200, {
        'Set-Cookie': sessionCookieHeader(sessionVal, SESSION_TTL_SEC, url),
      })
    }

    if (request.method === 'POST' && url.pathname === '/api/admin/logout') {
      if (!isSameOriginIfPresent(request, url)) return json({ error: 'Forbidden' }, 403)
      return json({ ok: true }, 200, {
        'Set-Cookie': sessionCookieHeader('', 0, url),
      })
    }

    if (request.method === 'GET' && url.pathname === '/api/wall-stats') {
      const id = (url.searchParams.get('id') || '').trim()
      if (!/^w_[a-z0-9]{6,20}$/.test(id)) {
        return json({ error: 'Invalid wall id' }, 400)
      }
      const total = Math.min(15, Math.max(4, Math.floor(Number(url.searchParams.get('total')) || 7)))
      const row = await env.DB.prepare(
        `SELECT
          COUNT(*) AS visits,
          COUNT(DISTINCT visitor_id) AS uniqueVisitors,
          COUNT(DISTINCT CASE WHEN read_count >= ? THEN visitor_id END) AS completed
        FROM visits
        WHERE tag = ? OR tag LIKE ?`,
      )
        .bind(total, id, id + '|%')
        .first()
      return json({
        visits: Number(row?.visits ?? 0),
        uniqueVisitors: Number(row?.uniqueVisitors ?? 0),
        completed: Number(row?.completed ?? 0),
      })
    }

    if (request.method === 'GET' && (url.pathname === '/admin' || url.pathname === '/admin/')) {
      if (!adminSecret) {
        return new Response('管理台尚未配置 ADMIN_TOKEN 密钥，已拒绝访问。', {
          status: 503,
          headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            ...NOINDEX_HEADERS,
          },
        })
      }
      const auth = await checkAdminAuth(request, adminSecret)
      return new Response(auth.ok ? renderAdminHtml() : renderAdminLoginHtml(), {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          ...NOINDEX_HEADERS,
        },
      })
    }

    if (url.pathname.startsWith('/api/admin/')) {
      if (!adminSecret) return json({ error: 'Admin authentication is not configured' }, 503)
      const auth = await checkAdminAuth(request, adminSecret)
      if (!auth.ok) return json({ error: 'Unauthorized' }, 401)
      if (
        auth.viaCookie &&
        (request.method === 'POST' || request.method === 'DELETE' || request.method === 'PUT' || request.method === 'PATCH') &&
        !isSameOriginIfPresent(request, url)
      ) {
        return json({ error: 'Forbidden' }, 403)
      }
    }

    if (request.method === 'GET' && url.pathname === '/api/admin/visits') {
      const dayMs = 86_400_000
      const tzOffset = 8 * 3_600_000
      const todayStart = Math.floor((Date.now() + tzOffset) / dayMs) * dayMs - tzOffset
      const q = (url.searchParams.get('q') || '').trim()

      const statsRow = await env.DB.prepare(
        `SELECT
          COUNT(*) AS total,
          COUNT(DISTINCT visitor_id) AS uniqueVisitors,
          COALESCE(SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END), 0) AS today,
          COALESCE(SUM(CASE WHEN read_count >= 7 THEN 1 ELSE 0 END), 0) AS completed
        FROM visits`,
      )
        .bind(todayStart)
        .first()

      let rows
      if (q) {
        const like = '%' + q.replace(/[\\%_]/g, '\\$&') + '%'
        rows = await env.DB.prepare(
          `SELECT v.*, COALESCE(l.label, '') AS label
          FROM visits v
          LEFT JOIN visitor_labels l ON v.visitor_id = l.visitor_id
          WHERE (
            COALESCE(l.label, '') LIKE ? ESCAPE '\\'
            OR v.tag LIKE ? ESCAPE '\\'
            OR v.country LIKE ? ESCAPE '\\'
            OR v.region LIKE ? ESCAPE '\\'
            OR v.city LIKE ? ESCAPE '\\'
            OR v.ip LIKE ? ESCAPE '\\'
            OR v.isp LIKE ? ESCAPE '\\'
            OR v.device_model LIKE ? ESCAPE '\\'
            OR v.os LIKE ? ESCAPE '\\'
            OR v.browser LIKE ? ESCAPE '\\'
            OR v.load_state LIKE ? ESCAPE '\\'
            OR v.visitor_id LIKE ? ESCAPE '\\'
          )
          ORDER BY v.created_at DESC
          LIMIT 200`,
        )
          .bind(like, like, like, like, like, like, like, like, like, like, like, like)
          .all()
      } else {
        rows = await env.DB.prepare(
          `SELECT v.*, COALESCE(l.label, '') AS label
          FROM visits v
          LEFT JOIN visitor_labels l ON v.visitor_id = l.visitor_id
          ORDER BY v.created_at DESC
          LIMIT 200`,
        ).all()
      }

      return json({
        stats: {
          total: Number(statsRow?.total ?? 0),
          uniqueVisitors: Number(statsRow?.uniqueVisitors ?? 0),
          today: Number(statsRow?.today ?? 0),
          completed: Number(statsRow?.completed ?? 0),
        },
        visits: rows.results || [],
      })
    }

    if (request.method === 'POST' && url.pathname === '/api/admin/label') {
      let body: { visitorId?: unknown; label?: unknown }
      try {
        body = (await request.json()) as { visitorId?: unknown; label?: unknown }
      } catch {
        return json({ error: 'Invalid JSON' }, 400)
      }
      const visitorId = clip(body.visitorId, 80)
      const label = clip(body.label, 40)
      if (!visitorId) return json({ error: 'Missing visitorId' }, 400)

      if (!label) {
        await env.DB.prepare('DELETE FROM visitor_labels WHERE visitor_id = ?').bind(visitorId).run()
      } else {
        await env.DB.prepare(
          `INSERT INTO visitor_labels (visitor_id, label, updated_at) VALUES (?, ?, ?)
          ON CONFLICT(visitor_id) DO UPDATE SET label = excluded.label, updated_at = excluded.updated_at`,
        )
          .bind(visitorId, label, Date.now())
          .run()
      }
      return json({ ok: true })
    }

    if (request.method === 'DELETE' && url.pathname.startsWith('/api/admin/visits/')) {
      const id = Number(url.pathname.slice('/api/admin/visits/'.length))
      if (!Number.isInteger(id) || id <= 0) return json({ error: 'Invalid id' }, 400)
      await env.DB.prepare('DELETE FROM visits WHERE id = ?').bind(id).run()
      return json({ ok: true })
    }

    if (request.method === 'DELETE' && url.pathname === '/api/admin/visits') {
      await env.DB.prepare('DELETE FROM visits').run()
      return json({ ok: true })
    }

    if (url.pathname.startsWith('/api/admin/')) {
      return json({ error: 'Not found' }, 404)
    }

    return env.ASSETS.fetch(request)
  },
}
