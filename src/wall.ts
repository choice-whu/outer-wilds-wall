import * as T from 'three'
import { at, layoutWall, seedFor, type Point, type Branch } from './layout'
import type { WallNode } from './config'
import { wallZ, halo } from './scene'

export interface InkSample {
  x: number
  y: number
  gap: boolean
}

export interface InkFlourish {
  t: number
  points: Point[]
}

export interface InkBranch extends Branch {
  ink: InkSample[]
  flourishes: InkFlourish[]
  grow: number
  silver: number
}

// Generate natural Nomai cursive handwriting clusters, micro-flourishes, and
// occasional subtle pen-lift breaks so spirals look inscribed rather than mechanical.
function glyphs(branch: Branch): { ink: InkSample[]; flourishes: InkFlourish[] } {
  const rng = seedFor(branch.node.id)
  const pts = branch.points
  const ink: InkSample[] = []
  const flourishes: InkFlourish[] = []

  let length = 0
  for (let i = 1; i < pts.length; i++)
    length += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y)

  const count = Math.ceil(length * 980)
  let phase = rng() * 6
  let pitch = 1
  let clusterAmp = 1

  // 2 subtle pen-lift breaks along mid-sections on longer spirals
  const gapCenters = length > 2.15 ? [0.34 + rng() * 0.14, 0.64 + rng() * 0.12] : [0.48 + rng() * 0.14]

  for (let i = 0; i <= count; i++) {
    const u = i / count
    const f = u * (pts.length - 1)
    const k = Math.min(pts.length - 2, Math.floor(f))
    const a = pts[k]
    const b = pts[k + 1]

    if (i % 15 === 0) {
      pitch = 0.55 + rng() * 1.15
      clusterAmp = 0.45 + rng() * 0.95
    }
    phase += pitch * 0.62

    const dx = b.x - a.x
    const dy = b.y - a.y
    const len = Math.hypot(dx, dy) || 1
    const tx = dx / len
    const ty = dy / len
    const nx = -ty
    const ny = tx

    // Smooth flare-in at branch root + delicate taper toward inner coil center
    const entry = Math.min(1, u / 0.045)
    const tipTaper = 1 - 0.58 * u ** 1.4
    const scale = entry * tipTaper * clusterAmp

    const tangent =
      (Math.sin(phase) * 0.009 + Math.sin(phase * 2.37 + 0.8) * 0.004) * scale
    const normal =
      (Math.cos(phase * 0.92) * 0.0112 +
        Math.sin(phase * 0.31) * 0.0085 +
        Math.cos(phase * 2.81 + 1.2) * 0.004) *
      scale

    const px = a.x + dx * (f - k) + tx * tangent + nx * normal
    const py = a.y + dy * (f - k) + ty * tangent + ny * normal

    const inGap = gapCenters.some((g) => Math.abs(u - g) < 0.0045)
    ink.push({ x: px, y: py, gap: inGap })

    // Occasional delicate calligraphic side tick / hook inside dense clusters
    if (i > 25 && i < count - 45 && i % 38 === 0 && rng() > 0.36 && !inGap) {
      const side = rng() > 0.5 ? 1 : -1
      const tickLen = (0.013 + rng() * 0.015) * tipTaper
      const sweep = (0.006 + rng() * 0.008) * (rng() > 0.5 ? 1 : -1)
      flourishes.push({
        t: u,
        points: [
          { x: px, y: py },
          {
            x: px + nx * side * tickLen * 0.55 + tx * sweep * 0.45,
            y: py + ny * side * tickLen * 0.55 + ty * sweep * 0.45,
          },
          {
            x: px + nx * side * tickLen + tx * sweep,
            y: py + ny * side * tickLen + ty * sweep,
          },
        ],
      })
    }
  }
  return { ink, flourishes }
}

export class WritingWall {
  branches: InkBranch[]
  readonly mesh: T.Mesh
  private canvas = document.createElement('canvas')
  private ctx: CanvasRenderingContext2D
  private tex: T.CanvasTexture
  private glow = halo('#7771ff')
  private ray = new T.Raycaster()
  private dirty = true
  private full = false
  private colors = false
  private preview = false
  private selectedId: string | null = null
  private origin: Point

  constructor(
    nodes: WallNode[],
    origin: T.Vector3,
    private read: Set<string>,
    scene: T.Scene,
  ) {
    this.branches = layoutWall(nodes, origin).map((b) => {
      const g = glyphs(b)
      return { ...b, ink: g.ink, flourishes: g.flourishes, grow: 0, silver: 0 }
    })
    this.canvas.width = 2048
    this.canvas.height = 1280
    this.ctx = this.canvas.getContext('2d')!
    this.tex = new T.CanvasTexture(this.canvas)
    this.tex.colorSpace = T.SRGBColorSpace
    this.mesh = new T.Mesh(
      new T.PlaneGeometry(5.4, 3.4),
      new T.MeshBasicMaterial({
        map: this.tex,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    )
    this.mesh.position.set(0, 1.7, wallZ + 0.007)
    scene.add(this.mesh)
    this.glow.position.set(origin.x, origin.y, wallZ + 0.014)
    scene.add(this.glow)
    this.origin = { x: origin.x, y: origin.y }
  }

  begin(preview: boolean, animate: boolean) {
    this.full = preview
    this.preview = preview
    this.colors = false
    this.dirty = true
    for (const b of this.branches) {
      const visible = this.visible(b)
      b.grow = visible && (!animate || this.read.size > 0) ? 1 : 0
      b.silver = this.read.has(b.node.id) ? 1 : 0
    }
  }

  tour() {
    this.full = true
    this.colors = true
    this.preview = true
    this.dirty = true
    for (const b of this.branches) {
      b.grow = 1
      b.silver = 1
    }
  }

  recolor() {
    this.colors = !this.colors
    return this.colors
  }

  setSelected(id: string | null) {
    if (this.selectedId === id) return
    this.selectedId = id
    this.dirty = true
  }

  rebuild(
    nodes: WallNode[],
    opts: { preview: boolean; animate: boolean; selectedId?: string | null },
  ) {
    this.branches = layoutWall(nodes, this.origin).map((b) => {
      const g = glyphs(b)
      return { ...b, ink: g.ink, flourishes: g.flourishes, grow: 0, silver: 0 }
    })
    this.selectedId = opts.selectedId ?? null
    this.begin(opts.preview, opts.animate)
  }

  private visible(b: Branch) {
    return this.full || b.node.parentId === null || this.read.has(b.node.parentId)
  }

  private shown(b: InkBranch) {
    return 1 - (1 - b.grow) ** 3
  }

  update(dt: number, time: number) {
    this.glow.scale.setScalar(0.38 + 0.045 * Math.sin(time * 2.6))
    for (const b of this.branches) {
      const old = b.grow
      const white = b.silver
      if (this.visible(b)) b.grow = Math.min(1, b.grow + dt / 0.9)
      const target = (this.preview ? this.colors : this.read.has(b.node.id)) ? 1 : 0
      b.silver = T.MathUtils.clamp(b.silver + (Math.sign(target - b.silver) * dt) / 0.35, 0, 1)
      if (old !== b.grow || white !== b.silver) this.dirty = true
    }
    if (this.dirty) {
      this.draw()
      this.dirty = false
    }
  }

  wallPoint(camera: T.PerspectiveCamera) {
    this.ray.setFromCamera(new T.Vector2(), camera)
    const point = this.ray.ray.intersectPlane(
      new T.Plane(new T.Vector3(0, 0, 1), -this.mesh.position.z),
      new T.Vector3(),
    )
    return point && Math.abs(point.x) < 2.7 && point.y >= 0 && point.y <= 3.4 ? point : null
  }

  hit(p: Point | null, prior?: InkBranch): InkBranch | undefined {
    if (!p) return
    let winner: InkBranch | undefined
    let best = Infinity
    for (const b of this.branches) {
      if (b.grow < 0.45) continue
      let d = Infinity
      const end = Math.floor(this.shown(b) * (b.points.length - 1))
      for (let i = 0; i <= end; i += 2) {
        const q = b.points[i]
        d = Math.min(d, (q.x - p.x) ** 2 + (q.y - p.y) ** 2)
      }
      const score = Math.sqrt(d) - (b === prior ? 0.045 : 0)
      if (score <= 0.26 && score < best) {
        winner = b
        best = score
      }
    }
    return winner
  }

  private draw() {
    const ctx = this.ctx
    const w = this.canvas.width
    const h = this.canvas.height
    const px = (x: number) => (x / 5.4 + 0.5) * w
    const py = (y: number) => (1 - y / 3.4) * h
    ctx.clearRect(0, 0, w, h)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    const rgb = (a: number[], b: number[], t: number) =>
      'rgb(' + a.map((c, i) => Math.round(c + (b[i] - c) * t)).join(',') + ')'

    for (const b of this.branches) {
      if (!b.grow) continue
      const progress = this.shown(b)
      const limit = Math.floor((b.ink.length - 1) * progress)
      const isGold = Boolean(b.node.gold)
      const hasSelection = this.selectedId !== null
      const isSelected = hasSelection && b.node.id === this.selectedId
      const dim = hasSelection && !isSelected ? 0.48 : 1
      const haloCol = isSelected
        ? isGold
          ? 'rgb(255,204,72)'
          : 'rgb(96,228,255)'
        : isGold
          ? rgb([245, 168, 36], [218, 154, 48], b.silver)
          : rgb([84, 88, 242], [141, 155, 152], b.silver)
      const coreCol = isSelected
        ? isGold
          ? 'rgb(255,248,196)'
          : 'rgb(228,252,255)'
        : isGold
          ? rgb([255, 238, 154], [255, 224, 138], b.silver)
          : rgb([166, 174, 255], [220, 228, 225], b.silver)

      // Render in 14 tapered chunks from root to inner curl tip
      const chunks = 14
      for (let c = 0; c < chunks; c++) {
        const i0 = Math.floor((c / chunks) * limit)
        const i1 = Math.min(limit, Math.floor(((c + 1) / chunks) * limit) + 1)
        if (i1 <= i0) continue
        const uMid = ((i0 + i1) * 0.5) / (b.ink.length - 1)
        const taper = 1 - 0.45 * uMid ** 1.3

        ctx.beginPath()
        let drawing = false
        for (let i = i0; i <= i1; i++) {
          const s = b.ink[i]
          if (s.gap) {
            drawing = false
            continue
          }
          if (!drawing) {
            ctx.moveTo(px(s.x), py(s.y))
            drawing = true
          } else {
            ctx.lineTo(px(s.x), py(s.y))
          }
        }

        ctx.strokeStyle = haloCol
        ctx.shadowColor = haloCol
        ctx.shadowBlur =
          (isSelected
            ? 22
            : isGold
              ? 13 * (1 - b.silver) + 6
              : 9 * (1 - b.silver) + 2.5) * taper
        ctx.lineWidth = (isSelected ? 5.6 : isGold ? 3.8 : 3.4) * taper
        ctx.globalAlpha = (isSelected ? 0.94 : isGold ? 0.78 : 0.65) * dim
        ctx.stroke()

        ctx.globalAlpha = 0.96 * dim
        ctx.shadowBlur = isSelected ? 4 : 0
        ctx.lineWidth = (isSelected ? 2.8 : isGold ? 2.1 : 1.85) * taper
        ctx.strokeStyle = coreCol
        ctx.stroke()
      }

      // Delicate side calligraphic flourishes along clusters
      ctx.strokeStyle = coreCol
      ctx.shadowColor = haloCol
      ctx.shadowBlur = isSelected ? 8 : isGold ? 5.5 : 4 * (1 - b.silver)
      for (const fl of b.flourishes) {
        if (fl.t > progress) break
        const taper = 1 - 0.45 * fl.t ** 1.3
        ctx.globalAlpha = (isSelected ? 0.96 : 0.82) * dim
        ctx.lineWidth = (isSelected ? 1.8 : 1.35) * taper
        ctx.beginPath()
        ctx.moveTo(px(fl.points[0].x), py(fl.points[0].y))
        ctx.lineTo(px(fl.points[1].x), py(fl.points[1].y))
        ctx.lineTo(px(fl.points[2].x), py(fl.points[2].y))
        ctx.stroke()
      }
      ctx.shadowBlur = 0
      ctx.globalAlpha = 1

      if (b.grow < 1) {
        const tip = at(b.ink, progress)
        ctx.fillStyle = isGold ? '#fff4bd' : '#eef0ff'
        ctx.beginPath()
        ctx.arc(px(tip.x), py(tip.y), 2.8, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    // Crisp symmetric upright Nomai broken inverted triangle (▽) at origin
    ctx.save()
    ctx.translate(px(this.origin.x), py(this.origin.y))
    ctx.beginPath()
    ctx.moveTo(-13, 16)
    ctx.lineTo(-34, -24)
    ctx.lineTo(34, -24)
    ctx.lineTo(0, 36)
    ctx.strokeStyle = '#6f7bff'
    ctx.shadowColor = '#5d65ff'
    ctx.shadowBlur = 18
    ctx.lineWidth = 7.2
    ctx.stroke()
    ctx.shadowBlur = 6
    ctx.strokeStyle = '#d4dcff'
    ctx.lineWidth = 4.2
    ctx.stroke()
    ctx.restore()

    this.tex.needsUpdate = true
  }
}
