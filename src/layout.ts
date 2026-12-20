import type { WallNode } from './config'

export interface Point {
  x: number
  y: number
}

export interface Branch {
  node: WallNode
  points: Point[]
}

export const at = (p: Point[], t: number) =>
  p[Math.round(Math.min(1, Math.max(0, t)) * (p.length - 1))]

export function tangentAt(p: Point[], t: number) {
  const i = Math.round(Math.min(1, Math.max(0, t)) * (p.length - 1))
  const i0 = Math.max(0, i - 2)
  const i1 = Math.min(p.length - 1, i + 2)
  return Math.atan2(p[i1].y - p[i0].y, p[i1].x - p[i0].x)
}

export function seedFor(id: string) {
  let h = 2166136261
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return () => {
    h = (Math.imul(1664525, h) + 1013904223) >>> 0
    return h / 4294967296
  }
}

function resample(points: Point[], count = 241) {
  const lengths = [0]
  for (let i = 1; i < points.length; i++)
    lengths.push(
      lengths[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y),
    )
  let j = 1
  return Array.from({ length: count }, (_, i) => {
    const distance = (lengths.at(-1)! * i) / (count - 1)
    while (j < points.length - 1 && lengths[j] < distance) j++
    const t = (distance - lengths[j - 1]) / (lengths[j] - lengths[j - 1] || 1)
    return {
      x: points[j - 1].x + (points[j].x - points[j - 1].x) * t,
      y: points[j - 1].y + (points[j].y - points[j - 1].y) * t,
    }
  })
}

interface SpiralSpec {
  length: number
  startAngle: number
  turnDir: 1 | -1
  k0: number
  kEnd: number
  power?: number
  leadBend?: number
}

// Smooth C2 clothoid-to-logarithmic spiral: opens in a sweeping botanical arch,
// then accelerates naturally into a tightening Nomai coil.
function organicSpiral(start: Point, spec: SpiralSpec): Point[] {
  const steps = 260
  const ds = spec.length / steps
  const power = spec.power ?? 2.3
  const leadBend = spec.leadBend ?? 0
  const points: Point[] = [{ x: start.x, y: start.y }]
  let angle = spec.startAngle
  let x = start.x
  let y = start.y
  for (let i = 1; i <= steps; i++) {
    const u = i / steps
    const k = spec.turnDir * (spec.k0 + (spec.kEnd - spec.k0) * u ** power) + leadBend * Math.exp(-u * 8)
    angle += k * ds
    x += Math.cos(angle) * ds
    y += Math.sin(angle) * ds
    points.push({ x, y })
  }
  return resample(points)
}

type CubicSeg = [number, number, number, number, number, number]

// 1:1 pixel-faithful Outer Wilds 7-branch basalt silhouette traced directly from the in-game screenshot:
// arrival -> curiosity -> (scale / fear) -> connection -> cycles -> love
const ARTWORK_ORIGIN: Point = { x: -0.226, y: 0.892 }
const ARTWORK_ROOT_OFFSET: Point = { x: 0.185, y: 0.137 }
const ARTWORK_BRANCHES: { t: number; segs: CubicSeg[] }[] = [
  {
    t: 0,
    segs: [
      [0.147, 1.361, 0.087, 1.873, -0.335, 2.031],
      [-0.681, 2.174, -0.938, 1.813, -0.757, 1.579],
      [-0.636, 1.436, -0.471, 1.632, -0.599, 1.707],
      [-0.629, 1.722, -0.659, 1.692, -0.636, 1.662],
    ],
  },
  {
    t: 0.66,
    segs: [
      [-0.922, 2.069, -1.103, 2.596, -0.742, 2.792],
      [-0.425, 2.95, -0.169, 2.701, -0.32, 2.46],
      [-0.418, 2.325, -0.576, 2.415, -0.531, 2.528],
    ],
  },
  {
    t: 0.32,
    segs: [
      [-1.178, 2.701, -1.66, 2.792, -1.992, 2.52],
      [-2.293, 2.264, -2.218, 1.692, -1.856, 1.624],
      [-1.525, 1.572, -1.374, 1.963, -1.615, 2.084],
      [-1.736, 2.144, -1.796, 2.038, -1.758, 1.978],
    ],
  },
  {
    t: 0.64,
    segs: [
      [-0.184, 3.002, 0.267, 3.123, 0.523, 2.852],
      [0.734, 2.626, 0.569, 2.279, 0.297, 2.302],
      [0.117, 2.317, 0.132, 2.566, 0.282, 2.566],
      [0.32, 2.566, 0.343, 2.543, 0.328, 2.52],
    ],
  },
  {
    t: 0.77,
    segs: [
      [0.305, 2.069, 0.358, 1.722, 0.689, 1.692],
      [0.975, 1.677, 1.096, 1.993, 0.9, 2.106],
      [0.825, 2.144, 0.757, 2.099, 0.749, 2.054],
    ],
  },
  {
    t: 0.79,
    segs: [
      [1.246, 2.219, 1.788, 2.295, 2.075, 1.903],
      [2.3, 1.602, 2.105, 1.18, 1.773, 1.18],
      [1.502, 1.18, 1.487, 1.526, 1.713, 1.541],
      [1.803, 1.549, 1.788, 1.421, 1.713, 1.421],
    ],
  },
  {
    t: 0.72,
    segs: [
      [1.819, 0.924, 1.683, 0.487, 1.276, 0.487],
      [0.885, 0.487, 0.749, 0.924, 0.96, 1.112],
      [1.141, 1.27, 1.367, 1.06, 1.246, 0.894],
      [1.186, 0.819, 1.111, 0.849, 1.111, 0.894],
    ],
  },
]

function sampleBeziers(start: Point, segs: CubicSeg[], dx: number, dy: number, perSeg = 40): Point[] {
  const pts: Point[] = [start]
  let p0 = start
  for (const [c1x, c1y, c2x, c2y, ex, ey] of segs) {
    const x1 = c1x + dx
    const y1 = c1y + dy
    const x2 = c2x + dx
    const y2 = c2y + dy
    const x3 = ex + dx
    const y3 = ey + dy
    for (let i = 1; i <= perSeg; i++) {
      const t = i / perSeg
      const mt = 1 - t
      pts.push({
        x: mt ** 3 * p0.x + 3 * mt ** 2 * t * x1 + 3 * mt * t ** 2 * x2 + t ** 3 * x3,
        y: mt ** 3 * p0.y + 3 * mt ** 2 * t * y1 + 3 * mt * t ** 2 * y2 + t ** 3 * y3,
      })
    }
    p0 = { x: x3, y: y3 }
  }
  return resample(pts)
}

// Balanced 8-branch bilateral Nomai composition (-1,0,1,2,1,4,5,6):
// arrival -> curiosity -> (left: scale -> fear | right: connection -> cycles -> love -> confession)
// Lifted cleanly above the bottom-right translator rig so all 8 spirals remain unobstructed.
const SYMMETRIC_8_BRANCHES: { t: number; segs: CubicSeg[] }[] = [
  {
    t: 0,
    segs: [
      [0.32, 0.78, 0.45, 1.38, 0.02, 1.65],
      [-0.45, 1.94, -0.74, 1.54, -0.57, 1.32],
      [-0.43, 1.14, -0.22, 1.41, -0.39, 1.44],
      [-0.44, 1.45, -0.47, 1.41, -0.46, 1.38],
    ],
  },
  {
    t: 0.56,
    segs: [
      [-0.72, 1.85, -0.84, 2.38, -0.48, 2.58],
      [-0.14, 2.76, 0.1, 2.48, -0.06, 2.28],
      [-0.18, 2.14, -0.33, 2.22, -0.28, 2.34],
    ],
  },
  {
    t: 0.44,
    segs: [
      [-1.02, 2.66, -1.66, 2.78, -2.02, 2.32],
      [-2.3, 1.94, -2.14, 1.48, -1.72, 1.54],
      [-1.34, 1.6, -1.36, 2.04, -1.62, 1.99],
      [-1.68, 1.98, -1.71, 1.93, -1.7, 1.89],
    ],
  },
  {
    t: 0.54,
    segs: [
      [-2.193, 1.648, -2.02, 0.9, -1.48, 0.72],
      [-0.96, 0.56, -0.78, 0.98, -1.04, 1.2],
      [-1.24, 1.36, -1.5, 1.16, -1.36, 1.02],
      [-1.31, 0.98, -1.26, 1.0, -1.26, 1.04],
    ],
  },
  {
    t: 0.62,
    segs: [
      [-0.25, 2.86, 0.32, 3.06, 0.72, 2.78],
      [1.06, 2.54, 0.92, 2.16, 0.65, 2.1],
      [0.46, 2.06, 0.36, 2.22, 0.46, 2.31],
      [0.5, 2.35, 0.55, 2.35, 0.58, 2.33],
    ],
  },
  {
    t: 0.26,
    segs: [
      [0.739, 2.908, 1.62, 3.04, 2.04, 2.54],
      [2.38, 2.14, 2.24, 1.64, 1.8, 1.7],
      [1.44, 1.75, 1.46, 2.18, 1.72, 2.13],
      [1.78, 2.12, 1.8, 2.07, 1.79, 2.03],
    ],
  },
  {
    t: 0.58,
    segs: [
      [2.241, 1.777, 1.96, 1.18, 1.52, 1.22],
      [1.14, 1.26, 1.12, 1.62, 1.34, 1.7],
      [1.5, 1.76, 1.64, 1.56, 1.52, 1.49],
      [1.48, 1.46, 1.44, 1.48, 1.45, 1.52],
    ],
  },
  {
    t: 0.5,
    segs: [
      [1.209, 1.24, 0.76, 1.2, 0.54, 1.52],
      [0.38, 1.8, 0.64, 2.04, 0.9, 1.92],
      [1.08, 1.84, 1.02, 1.58, 0.84, 1.64],
      [0.78, 1.66, 0.78, 1.72, 0.82, 1.74],
    ],
  },
]

function bespokeTree(
  nodes: WallNode[],
  origin: Point,
  specs: { t: number; segs: CubicSeg[] }[],
  refOrigin: Point = { x: 0, y: 0.56 },
  rootOffset: Point = { x: 0.03, y: 0.05 },
): Branch[] {
  const built: Branch[] = []
  const dx = origin.x - refOrigin.x
  const dy = origin.y - refOrigin.y
  const rootStart = { x: origin.x + rootOffset.x, y: origin.y + rootOffset.y }
  for (const [i, node] of nodes.entries()) {
    const spec = specs[i]
    const parent = built.find((b) => b.node.id === node.parentId)
    const start = parent ? at(parent.points, spec.t) : rootStart
    built.push({ node, points: sampleBeziers(start, spec.segs, dx, dy) })
  }
  return built
}

export function layoutWall(nodes: WallNode[], origin: Point = { x: 0, y: 0.56 }): Branch[] {
  const signature = nodes.map((n) => nodes.findIndex((p) => p.id === n.parentId)).join(',')
  if (signature === '-1,0,1,2,1,4,5,6' && nodes.every((n) => !n.layout))
    return bespokeTree(nodes, origin, SYMMETRIC_8_BRANCHES)
  if (signature === '-1,0,1,1,3,4,5' && nodes.every((n) => !n.layout))
    return bespokeTree(nodes, origin, ARTWORK_BRANCHES, ARTWORK_ORIGIN, ARTWORK_ROOT_OFFSET)

  const branches: Branch[] = []
  const occupied: Point[] = []
  const rootStart = { x: origin.x + 0.04, y: origin.y + 0.06 }

  for (const node of nodes) {
    const parent = branches.find((b) => b.node.id === node.parentId)
    const spec = node.layout || {}
    const siblings = nodes.filter((n) => n.parentId === node.parentId)
    const index = siblings.indexOf(node)
    const random = seedFor(node.id)
    const textFactor = Math.min(1.22, Math.max(0.84, 0.78 + node.text.length / 90))
    let best = -Infinity
    let chosen: Point[] = []

    for (let attempt = 0; attempt < 420; attempt++) {
      const pos =
        spec.branchAt ?? 0.24 + 0.52 * (((index + random()) / siblings.length + attempt * 0.381966) % 1)
      const start = parent ? at(parent.points, pos) : rootStart
      const parentAngle = parent ? tangentAt(parent.points, pos) : Math.PI * 0.42
      const turnDir: 1 | -1 = spec.side ? (spec.side > 0 ? 1 : -1) : attempt % 2 ? 1 : -1
      const deflection = spec.angleOffset ?? (attempt % 4 - 1.5) * 0.28 + (random() - 0.5) * 0.35
      const scaleSize = (spec.size ?? 0.92 * Math.sqrt(7 / nodes.length)) * textFactor
      const length = (1.85 + random() * 0.95) * scaleSize
      const turns = spec.turns ?? 1.05 + random() * 0.22
      const points = organicSpiral(start, {
        length,
        startAngle: parentAngle + deflection,
        turnDir,
        k0: (0.42 + random() * 0.55) / Math.max(0.55, scaleSize),
        kEnd: (7.5 + turns * 2.8) / Math.max(0.55, scaleSize),
        power: 2.25,
        leadBend: (random() - 0.5) * 0.3,
      })

      let score = 0
      let clearance = 0
      for (let j = 8; j < points.length; j += 4) {
        const p = points[j]
        const margin = Math.min(2.38 - Math.abs(p.x), p.y - 0.46, 3.04 - p.y)
        score -= Math.max(0, -margin) * 1200 + Math.max(0, 0.1 - margin) * 4
        let near = 1
        for (const q of occupied) near = Math.min(near, (p.x - q.x) ** 2 + (p.y - q.y) ** 2)
        const distance = Math.sqrt(near)
        if (j > 16) {
          score -= Math.max(0, 0.22 - distance) * 24
          clearance += Math.min(distance, 0.55)
        }
      }
      score += length * 1.1 + clearance * 0.8
      if (score > best) {
        best = score
        chosen = points
      }
    }
    for (let i = 0; i < chosen.length; i += 3) occupied.push(chosen[i])
    branches.push({ node, points: chosen })
  }

  let scale = 1
  for (const b of branches)
    for (const p of b.points) {
      const xScale =
        p.x > origin.x
          ? (2.38 - origin.x) / (p.x - origin.x)
          : p.x < origin.x
            ? (origin.x + 2.38) / (origin.x - p.x)
            : 1
      const yScale =
        p.y > origin.y
          ? (3.04 - origin.y) / (p.y - origin.y)
          : p.y < origin.y
            ? (origin.y - 0.46) / (origin.y - p.y)
            : 1
      scale = Math.min(scale, xScale, yScale)
    }
  for (const b of branches)
    for (const p of b.points) {
      p.x = origin.x + (p.x - origin.x) * scale
      p.y = origin.y + (p.y - origin.y) * scale
    }
  return branches
}
