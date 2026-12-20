export interface WallNode {
  id: string
  parentId: string | null
  speaker: string
  text: string
  highlights: string[]
  gold?: boolean
  layout?: { side?: number; size?: number; turns?: number; branchAt?: number; angleOffset?: number }
}
export interface Config {
  title: string
  subtitle: string
  location: string
  bgmUrl: string
  hud: Record<string, string>
  ui: Record<string, string>
  nodes: WallNode[]
}
declare global {
  interface Window {
    WALL_CONFIG: Config
  }
}
export const cfg = window.WALL_CONFIG
export const asset = (path: string) => new URL(path, document.baseURI).href

export function orderedNodes(nodes: WallNode[]) {
  const ids = new Set(nodes.map((n) => n.id))
  if (
    ids.size !== nodes.length ||
    nodes.length < 4 ||
    nodes.length > 15 ||
    nodes.filter((n) => n.parentId === null).length !== 1 ||
    nodes.some(
      (n) =>
        !n.id ||
        typeof n.speaker !== 'string' ||
        typeof n.text !== 'string' ||
        !Array.isArray(n.highlights),
    )
  ) {
    throw new Error('Invalid wall nodes')
  }
  const result: WallNode[] = []
  const visit = (parent: string | null) => {
    for (const node of nodes.filter((n) => n.parentId === parent)) {
      result.push(node)
      visit(node.id)
    }
  }
  visit(null)
  if (result.length !== nodes.length) throw new Error('Disconnected wall nodes')
  return result
}

export interface Settings {
  sensitivity: number
  music: number
  sounds: number
  muted: boolean
}
export const progressKey = 'attlerock.wall.read.v1'
export const settingsKey = 'attlerock.suit.settings.v1'
export function retrieve(key: string) {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null')
  } catch {
    return null
  }
}
export function persist(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* Storage can be disabled. */
  }
}
export function loadSettings(): Settings {
  const v = retrieve(settingsKey)
  const number = (key: string, fallback: number, min: number, max: number) =>
    Number.isFinite(v?.[key]) ? Math.min(max, Math.max(min, v[key])) : fallback
  return {
    sensitivity: number('sensitivity', 1, 0.3, 2.5),
    music: number('music', 0.6, 0, 1),
    sounds: number('sounds', 0.73, 0, 1),
    muted: v?.muted === true,
  }
}
