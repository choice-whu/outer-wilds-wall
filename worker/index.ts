import { renderAdminHtml } from './admin'

export interface Env {
  ASSETS: Fetcher
  DB: D1Database
}

const NOINDEX_HEADERS = {
  'X-Robots-Tag': 'noindex, nofollow',
  'Cache-Control': 'no-store',
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...NOINDEX_HEADERS,
    },
  })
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
      const readCount = Math.min(7, Math.max(0, Math.floor(Number(body.readCount) || 0)))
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

    if (request.method === 'GET' && (url.pathname === '/admin' || url.pathname === '/admin/')) {
      return new Response(renderAdminHtml(), {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          ...NOINDEX_HEADERS,
        },
      })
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

    return env.ASSETS.fetch(request)
  },
}
