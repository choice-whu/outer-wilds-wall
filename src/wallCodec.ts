import { cfg, orderedNodes, persist, progressKey, retrieve, type WallNode } from './config'

export interface CustomWallData {
  title: string
  location: string
  allowRemix: boolean
  nodes: WallNode[]
}

export interface DecodedWall extends CustomWallData {
  wallId: string
  encoded: string
}

export interface WallHistoryItem {
  wallId: string
  title: string
  location: string
  nodeCount: number
  url: string
  createdAt: number
}

export interface WallTemplate {
  id: string
  name: string
  desc: string
  data: CustomWallData
}

const DRAFT_KEY = 'attlerock.wall.draft.v1'
const HISTORY_KEY = 'attlerock.wall.history.v1'
const MAX_HISTORY = 20
const MAX_ENCODED_LEN = 12000
const MAX_DECOMPRESSED_LEN = 64000
const MAX_DECOMPRESS_STEPS = 120000

// Strictly link-safe Base64url alphabet (no +, /, =, $) so WeChat/QQ/Xiaohongshu never break URLs.
const URL_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const URL_REV: Record<string, number> = {}
for (let i = 0; i < URL_ALPHABET.length; i++) URL_REV[URL_ALPHABET[i]] = i

export function lzCompressUrl(uncompressed: string): string {
  if (!uncompressed) return ''
  const dict = new Map<string, number>()
  const dictToCreate = new Set<string>()
  const data: string[] = []
  let c = ''
  let wc = ''
  let w = ''
  let enlargeIn = 2
  let dictSize = 3
  let numBits = 2
  let dataVal = 0
  let dataPos = 0

  const writeBit = (bit: number) => {
    dataVal = (dataVal << 1) | (bit & 1)
    if (dataPos === 5) {
      dataPos = 0
      data.push(URL_ALPHABET[dataVal])
      dataVal = 0
    } else {
      dataPos++
    }
  }

  const writeBits = (value: number, bits: number) => {
    let v = value
    for (let i = 0; i < bits; i++) {
      writeBit(v & 1)
      v >>= 1
    }
  }

  const flushCreate = () => {
    if (dictToCreate.has(w)) {
      const code = w.charCodeAt(0)
      if (code < 256) {
        writeBits(0, numBits)
        writeBits(code, 8)
      } else {
        writeBits(1, numBits)
        writeBits(code, 16)
      }
      enlargeIn--
      if (enlargeIn === 0) {
        enlargeIn = 1 << numBits
        numBits++
      }
      dictToCreate.delete(w)
    } else {
      writeBits(dict.get(w)!, numBits)
    }
    enlargeIn--
    if (enlargeIn === 0) {
      enlargeIn = 1 << numBits
      numBits++
    }
  }

  for (let ii = 0; ii < uncompressed.length; ii++) {
    c = uncompressed.charAt(ii)
    if (!dict.has(c)) {
      dict.set(c, dictSize++)
      dictToCreate.add(c)
    }
    wc = w + c
    if (dict.has(wc)) {
      w = wc
    } else {
      flushCreate()
      dict.set(wc, dictSize++)
      w = c
    }
  }

  if (w !== '') flushCreate()
  writeBits(2, numBits)

  while (true) {
    dataVal <<= 1
    if (dataPos === 5) {
      data.push(URL_ALPHABET[dataVal])
      break
    }
    dataPos++
  }

  return data.join('')
}

export function lzDecompressUrl(compressed: string): string | null {
  if (!compressed) return null
  if (compressed.length > MAX_ENCODED_LEN) return null

  const firstVal = URL_REV[compressed.charAt(0)]
  if (firstVal === undefined) return null

  const data = {
    val: firstVal,
    position: 32,
    index: 1,
  }

  const readBits = (count: number): number | null => {
    let bits = 0
    let power = 1
    const maxpower = 1 << count
    while (power !== maxpower) {
      const resb = data.val & data.position
      data.position >>= 1
      if (data.position === 0) {
        if (data.index >= compressed.length) {
          // Allow reading remaining zero bits only if strictly at end
          data.val = 0
          data.position = 32
        } else {
          const next = URL_REV[compressed.charAt(data.index++)]
          if (next === undefined) return null
          data.val = next
          data.position = 32
        }
      }
      bits |= (resb > 0 ? 1 : 0) * power
      power <<= 1
    }
    return bits
  }

  const dictionary: string[] = ['0', '1', '2']
  let enlargeIn = 4
  let dictSize = 4
  let numBits = 3

  const next = readBits(2)
  if (next === null) return null

  let c: string
  if (next === 0) {
    const code = readBits(8)
    if (code === null) return null
    c = String.fromCharCode(code)
  } else if (next === 1) {
    const code = readBits(16)
    if (code === null) return null
    c = String.fromCharCode(code)
  } else if (next === 2) {
    return ''
  } else {
    return null
  }

  dictionary[3] = c
  let w = c
  const result: string[] = [c]
  let totalLen = c.length
  let steps = 0

  while (true) {
    if (++steps > MAX_DECOMPRESS_STEPS) return null
    if (data.index > compressed.length + 1) return null

    const code = readBits(numBits)
    if (code === null) return null

    let entry: string
    if (code === 0) {
      const ch = readBits(8)
      if (ch === null) return null
      dictionary[dictSize++] = String.fromCharCode(ch)
      const idx = dictSize - 1
      enlargeIn--
      if (enlargeIn === 0) {
        enlargeIn = 1 << numBits
        numBits++
      }
      entry = dictionary[idx]
    } else if (code === 1) {
      const ch = readBits(16)
      if (ch === null) return null
      dictionary[dictSize++] = String.fromCharCode(ch)
      const idx = dictSize - 1
      enlargeIn--
      if (enlargeIn === 0) {
        enlargeIn = 1 << numBits
        numBits++
      }
      entry = dictionary[idx]
    } else if (code === 2) {
      return result.join('')
    } else if (code < dictSize && dictionary[code] !== undefined) {
      entry = dictionary[code]
    } else if (code === dictSize) {
      entry = w + w.charAt(0)
    } else {
      return null
    }

    if (entry === undefined) return null
    totalLen += entry.length
    if (totalLen > MAX_DECOMPRESSED_LEN) return null
    result.push(entry)

    dictionary[dictSize++] = w + entry.charAt(0)
    enlargeIn--
    w = entry

    if (enlargeIn === 0) {
      enlargeIn = 1 << numBits
      numBits++
    }
  }
}

export function computeWallId(encoded: string): string {
  let h1 = 0x811c9dc5
  let h2 = 0x01000193 ^ 0x9e3779b9
  for (let i = 0; i < encoded.length; i++) {
    const ch = encoded.charCodeAt(i)
    h1 ^= ch
    h1 = Math.imul(h1, 0x01000193) >>> 0
    h2 ^= ch + ((i * 31) & 0xff)
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0
  }
  const s1 = h1.toString(36).padStart(6, '0').slice(-6)
  const s2 = h2.toString(36).padStart(4, '0').slice(-4)
  return `w_${s1}${s2}`
}

export function sanitizeWallData(data: CustomWallData): CustomWallData {
  const title = (data.title || '').trim().slice(0, 28) || cfg.title
  const location = (data.location || '').trim().slice(0, 32) || cfg.location
  const allowRemix = data.allowRemix !== false
  const ordered = orderedNodes(data.nodes)
  const nodes: WallNode[] = ordered.map((n) => {
    const speaker = (n.speaker || '').trim().slice(0, 16) || '留信的挪麦人'
    const text = (n.text || '').trim().slice(0, 140)
    if (!text) throw new Error('请填写每一段挪麦文字的正文内容')
    const seen = new Set<string>()
    const highlights: string[] = []
    for (const raw of n.highlights || []) {
      const word = String(raw || '').trim().slice(0, 24)
      if (!word || seen.has(word) || !text.includes(word)) continue
      seen.add(word)
      highlights.push(word)
      if (highlights.length >= 8) break
    }
    return {
      id: n.id,
      parentId: n.parentId,
      speaker,
      text,
      highlights,
      ...(n.gold ? { gold: true } : {}),
    }
  })
  return { title, location, allowRemix, nodes }
}

type NodeTuple =
  | [number, number, string]
  | [number, number, string, string[]]
  | [number, number, string, string[], 1]

type EncodedPayload = [1, string, string, 0 | 1, string[], NodeTuple[]]

export function buildWallShareUrl(encoded: string): string {
  const base =
    typeof window !== 'undefined'
      ? new URL(window.location.pathname, window.location.origin).href
      : 'https://outer-wilds.choicelab.me/'
  return `${base}#w=${encoded}`
}

export function encodeWall(data: CustomWallData): {
  encoded: string
  wallId: string
  url: string
} {
  const clean = sanitizeWallData(data)
  const idToIdx = new Map<string, number>()
  clean.nodes.forEach((n, i) => idToIdx.set(n.id, i))

  const speakers: string[] = []
  const speakerIdx = new Map<string, number>()
  const getSpeaker = (s: string) => {
    const existing = speakerIdx.get(s)
    if (existing !== undefined) return existing
    const idx = speakers.length
    speakers.push(s)
    speakerIdx.set(s, idx)
    return idx
  }

  const tuples: NodeTuple[] = clean.nodes.map((n) => {
    const pIdx = n.parentId === null ? -1 : idToIdx.get(n.parentId)!
    const sIdx = getSpeaker(n.speaker)
    if (n.gold) return [pIdx, sIdx, n.text, n.highlights, 1]
    if (n.highlights.length > 0) return [pIdx, sIdx, n.text, n.highlights]
    return [pIdx, sIdx, n.text]
  })

  const payload: EncodedPayload = [
    1,
    clean.title === cfg.title ? '' : clean.title,
    clean.location === cfg.location ? '' : clean.location,
    clean.allowRemix ? 1 : 0,
    speakers,
    tuples,
  ]

  const jsonStr = JSON.stringify(payload)
  const compressed = lzCompressUrl(jsonStr)
  const encoded = `v1_${compressed}`
  const wallId = computeWallId(encoded)
  return { encoded, wallId, url: buildWallShareUrl(encoded) }
}

export function decodeWall(raw: string): DecodedWall | null {
  try {
    const trimmed = String(raw || '').trim()
    if (!/^v1_[A-Za-z0-9_-]{8,12000}$/.test(trimmed)) return null
    const jsonStr = lzDecompressUrl(trimmed.slice(3))
    if (!jsonStr) return null
    const parsed = JSON.parse(jsonStr) as unknown
    if (!Array.isArray(parsed) || parsed.length !== 6) return null
    const [ver, rawTitle, rawLoc, rawRemix, rawSpeakers, rawNodes] = parsed
    if (ver !== 1) return null
    if (typeof rawTitle !== 'string' || typeof rawLoc !== 'string') return null
    if (rawRemix !== 0 && rawRemix !== 1) return null
    if (
      !Array.isArray(rawSpeakers) ||
      rawSpeakers.length < 1 ||
      rawSpeakers.length > 15 ||
      rawSpeakers.some((s) => typeof s !== 'string')
    ) {
      return null
    }
    if (!Array.isArray(rawNodes) || rawNodes.length < 4 || rawNodes.length > 15) return null

    const nodes: WallNode[] = []
    for (let i = 0; i < rawNodes.length; i++) {
      const t = rawNodes[i]
      if (!Array.isArray(t) || t.length < 3 || t.length > 5) return null
      const [parentIdx, spkIdx, text, rawHl, rawGold] = t
      if (typeof parentIdx !== 'number' || !Number.isInteger(parentIdx)) return null
      if (i === 0 ? parentIdx !== -1 : parentIdx < 0 || parentIdx >= i) return null
      if (
        typeof spkIdx !== 'number' ||
        !Number.isInteger(spkIdx) ||
        spkIdx < 0 ||
        spkIdx >= rawSpeakers.length
      ) {
        return null
      }
      if (typeof text !== 'string' || !text.trim()) return null
      const highlights: string[] = []
      if (rawHl !== undefined) {
        if (!Array.isArray(rawHl) || rawHl.some((h) => typeof h !== 'string')) return null
        for (const h of rawHl) {
          const w = h.trim().slice(0, 24)
          if (w && text.includes(w) && !highlights.includes(w)) highlights.push(w)
          if (highlights.length >= 8) break
        }
      }
      const gold = rawGold === 1
      nodes.push({
        id: `n${i}`,
        parentId: parentIdx === -1 ? null : `n${parentIdx}`,
        speaker: rawSpeakers[spkIdx].trim().slice(0, 16) || '留信的挪麦人',
        text: text.trim().slice(0, 140),
        highlights,
        ...(gold ? { gold: true } : {}),
      })
    }

    const ordered = orderedNodes(nodes)
    const wallId = computeWallId(trimmed)
    return {
      title: rawTitle.trim().slice(0, 28) || cfg.title,
      location: rawLoc.trim().slice(0, 32) || cfg.location,
      allowRemix: rawRemix === 1,
      nodes: ordered,
      wallId,
      encoded: trimmed,
    }
  } catch {
    return null
  }
}

export function readWallFromLocation(): {
  wall: DecodedWall | null
  invalid: boolean
  openEditor: boolean
} {
  const hashRaw = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash
  const search = new URLSearchParams(window.location.search)
  let rawWall: string | null = null
  let openEditor = hashRaw === 'edit' || search.get('edit') === '1'

  if (hashRaw.startsWith('w=')) {
    rawWall = hashRaw.slice(2)
  } else if (hashRaw.includes('=')) {
    const hashParams = new URLSearchParams(hashRaw)
    rawWall = hashParams.get('w')
    if (hashParams.get('edit') === '1') openEditor = true
  }
  if (!rawWall) rawWall = search.get('w')

  if (!rawWall) return { wall: null, invalid: false, openEditor }
  const decoded = decodeWall(decodeSafe(rawWall))
  return { wall: decoded, invalid: !decoded, openEditor }
}

function decodeSafe(v: string): string {
  try {
    return decodeURIComponent(v)
  } catch {
    return v
  }
}

export function cloneNodes(nodes: WallNode[]): WallNode[] {
  return nodes.map((n) => ({
    id: n.id,
    parentId: n.parentId,
    speaker: n.speaker,
    text: n.text,
    highlights: [...n.highlights],
    ...(n.gold ? { gold: true } : {}),
  }))
}

export function getWallTemplates(): WallTemplate[] {
  return [
    {
      id: 'default',
      name: '默认原版',
      desc: '眼信号定位器经典 7 段遗迹书信',
      data: {
        title: cfg.title,
        location: cfg.location,
        allowRemix: true,
        nodes: cloneNodes(cfg.nodes),
      },
    },
    {
      id: 'confession',
      name: '星际告白',
      desc: '经典 7 枝构图 · 末枝金色特别笔迹',
      data: {
        title: '群星与你的坐标',
        location: '无垠星海 ／ 彼此的轨道',
        allowRemix: true,
        nodes: [
          {
            id: 't0',
            parentId: null,
            speaker: '为你留信的人',
            text: '亲爱的探险家，你的飞船终于降落在这里了。',
            highlights: ['探险家'],
          },
          {
            id: 't1',
            parentId: 't0',
            speaker: '为你留信的人',
            text: '在漫长到几乎静止的轨道上，我一直在等待你的信号。',
            highlights: ['你的信号'],
          },
          {
            id: 't2',
            parentId: 't1',
            speaker: '为你留信的人',
            text: '黑洞会吞没光，超新星也会迎来终结。',
            highlights: ['超新星'],
          },
          {
            id: 't3',
            parentId: 't1',
            speaker: '为你留信的人',
            text: '我也曾担心过宇宙如此辽阔，我们会不会就此走散？',
            highlights: ['宇宙如此辽阔'],
          },
          {
            id: 't4',
            parentId: 't3',
            speaker: '为你留信的人',
            text: '后来我发现，只要听到你的回音，我就再也不害怕迷航。',
            highlights: ['你的回音'],
          },
          {
            id: 't5',
            parentId: 't4',
            speaker: '为你留信的人',
            text: '如果宇宙真的每二十二分钟重启一次，',
            highlights: ['二十二分钟'],
          },
          {
            id: 't6',
            parentId: 't5',
            speaker: '为你留信的人',
            text: '那每一次醒来，我依然会第一时间奔向你。',
            highlights: ['第一时间奔向你'],
            gold: true,
          },
        ],
      },
    },
    {
      id: 'birthday',
      name: '生日祝愿',
      desc: '篝火与公转主题 · 适合送给朋友或恋人',
      data: {
        title: '篝火旁的生日信',
        location: '木炉星营地 ／ 新的一年轨道',
        allowRemix: true,
        nodes: [
          {
            id: 'b0',
            parentId: null,
            speaker: '营地的伙伴',
            text: '快坐到篝火旁来，给你烤了刚出炉的棉花糖。',
            highlights: ['篝火旁', '棉花糖'],
          },
          {
            id: 'b1',
            parentId: 'b0',
            speaker: '营地的伙伴',
            text: '你的飞船又绕着太阳完成了一整圈漂亮的公转。',
            highlights: ['公转'],
          },
          {
            id: 'b2',
            parentId: 'b1',
            speaker: '营地的伙伴',
            text: '这一路也许穿过碎空星的坠落，也经历过雾气弥漫的星域。',
            highlights: ['碎空星'],
          },
          {
            id: 'b3',
            parentId: 'b1',
            speaker: '营地的伙伴',
            text: '但你依然把每一次未知都活成了闪光的冒险。',
            highlights: ['闪光的冒险'],
          },
          {
            id: 'b4',
            parentId: 'b3',
            speaker: '营地的伙伴',
            text: '在新的一年里，愿燃料永远充足，氧气永远温热。',
            highlights: ['燃料永远充足'],
          },
          {
            id: 'b5',
            parentId: 'b4',
            speaker: '营地的伙伴',
            text: '无论你飞向多远的星系，营地的班卓琴都会为你响起。',
            highlights: ['班卓琴'],
          },
          {
            id: 'b6',
            parentId: 'b5',
            speaker: '营地的伙伴',
            text: '生日快乐，我最珍贵的宇宙旅伴！',
            highlights: ['生日快乐'],
            gold: true,
          },
        ],
      },
    },
    {
      id: 'friend',
      name: '致挚友的信',
      desc: '22 分钟循环里的并肩与重逢',
      data: {
        title: '致并肩远航的你',
        location: '深巨星轨道 ／ 信号接力站',
        allowRemix: true,
        nodes: [
          {
            id: 'f0',
            parentId: null,
            speaker: '老友',
            text: '嘿，你的信号波段还是和当年一样清晰。',
            highlights: ['信号波段'],
          },
          {
            id: 'f1',
            parentId: 'f0',
            speaker: '老友',
            text: '时间像一场温柔的循环，把我们推向各自不同的星球。',
            highlights: ['温柔的循环'],
          },
          {
            id: 'f2',
            parentId: 'f1',
            speaker: '老友',
            text: '我们各自忙碌着，偶尔也会感叹重力越来越沉。',
            highlights: ['重力'],
          },
          {
            id: 'f3',
            parentId: 'f1',
            speaker: '老友',
            text: '但每次把探测器对准彼此的频道，距离就瞬间归零。',
            highlights: ['瞬间归零'],
          },
          {
            id: 'f4',
            parentId: 'f3',
            speaker: '老友',
            text: '谢谢你总是在我迷路的时候，轻轻敲响那段熟悉的旋律。',
            highlights: ['熟悉的旋律'],
          },
          {
            id: 'f5',
            parentId: 'f4',
            speaker: '老友',
            text: '愿我们都保持对远方的好奇，也不忘停下来吹吹晚风。',
            highlights: ['对远方的好奇'],
          },
          {
            id: 'f6',
            parentId: 'f5',
            speaker: '老友',
            text: '等下次星辰交汇，我们再一起数流星吧。',
            highlights: ['再一起数流星'],
          },
        ],
      },
    },
    {
      id: 'minimal',
      name: '空白极简',
      desc: '从 4 段精简骨架开始自由刻写',
      data: {
        title: '未命名的遗迹石壁',
        location: '未知星域 ／ 留言坐标',
        allowRemix: true,
        nodes: [
          {
            id: 'm0',
            parentId: null,
            speaker: '留信者',
            text: '当你举起翻译器看到这里时，我的信号已经抵达了。',
            highlights: ['翻译器'],
          },
          {
            id: 'm1',
            parentId: 'm0',
            speaker: '留信者',
            text: '在这里写下你想说的话，也可以选中词语点亮橙色高亮。',
            highlights: ['橙色高亮'],
          },
          {
            id: 'm2',
            parentId: 'm1',
            speaker: '留信者',
            text: '点击下方按钮可以继续长出新的螺旋分枝。',
            highlights: ['螺旋分枝'],
          },
          {
            id: 'm3',
            parentId: 'm2',
            speaker: '留信者',
            text: '刻写完成后，生成链接发给那个你想分享的人吧。',
            highlights: ['分享的人'],
            gold: true,
          },
        ],
      },
    },
  ]
}

export function progressKeyFor(wallId: string | null): string {
  return wallId ? `${progressKey}.${wallId}` : progressKey
}

export function loadDraft(): CustomWallData | null {
  const v = retrieve(DRAFT_KEY)
  if (!v || !Array.isArray(v.nodes)) return null
  try {
    const ordered = orderedNodes(v.nodes)
    return {
      title: typeof v.title === 'string' ? v.title : cfg.title,
      location: typeof v.location === 'string' ? v.location : cfg.location,
      allowRemix: v.allowRemix !== false,
      nodes: ordered,
    }
  } catch {
    return null
  }
}

export function saveDraft(data: CustomWallData) {
  persist(DRAFT_KEY, data)
}

export function clearDraft() {
  try {
    localStorage.removeItem(DRAFT_KEY)
  } catch {
    /* Storage can be disabled. */
  }
}

export function loadWallHistory(): WallHistoryItem[] {
  const v = retrieve(HISTORY_KEY)
  if (!Array.isArray(v)) return []
  return v
    .filter(
      (item): item is WallHistoryItem =>
        item &&
        typeof item.wallId === 'string' &&
        typeof item.title === 'string' &&
        typeof item.location === 'string' &&
        typeof item.nodeCount === 'number' &&
        typeof item.url === 'string' &&
        typeof item.createdAt === 'number',
    )
    .slice(0, MAX_HISTORY)
}

export function saveWallHistory(item: WallHistoryItem) {
  const list = loadWallHistory().filter((x) => x.wallId !== item.wallId)
  list.unshift(item)
  persist(HISTORY_KEY, list.slice(0, MAX_HISTORY))
}

export function removeWallHistory(wallId: string) {
  const list = loadWallHistory().filter((x) => x.wallId !== wallId)
  persist(HISTORY_KEY, list)
}
