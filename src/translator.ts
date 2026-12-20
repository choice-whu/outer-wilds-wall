import * as T from 'three'
import { cfg, type WallNode } from './config'
import type { Walker } from './controller'
import { at } from './layout'
import type { InkBranch } from './wall'
import { wallZ } from './scene'

export class Translator {
  readonly world = new T.Scene()
  readonly camera = new T.PerspectiveCamera(52, 1, 0.02, 5)
  readonly nozzle: T.Object3D
  private reel: T.Object3D
  private bulbs: T.MeshStandardMaterial[] = []
  private canvas = document.createElement('canvas')
  private ctx: CanvasRenderingContext2D
  private texture: T.CanvasTexture
  private lastKey = ''
  private speed = 0
  private lift = 0
  equipped = false
  constructor(
    private rig: T.Object3D,
    reflection: T.Texture,
  ) {
    this.world.add(rig)
    this.world.environment = reflection
    this.world.environmentIntensity = 1.0
    this.world.add(new T.HemisphereLight('#c4bcb2', '#50485b', 0.87))
    const key = new T.DirectionalLight('#ffe2b4', 1.32)
    key.position.set(-2, 3, 2)
    this.world.add(key)
    this.nozzle = rig.getObjectByName('Scanner_Nozzle')!
    this.reel = rig.getObjectByName('Tape_Reel')!
    for (const id of ['Bulb_Left', 'Bulb_Right']) {
      const b = rig.getObjectByName(id) as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
      b.material = b.material.clone()
      this.bulbs.push(b.material)
    }
    this.canvas.width = 2048
    this.canvas.height = 484
    this.ctx = this.canvas.getContext('2d')!
    this.texture = new T.CanvasTexture(this.canvas)
    this.texture.flipY = false
    this.texture.colorSpace = T.SRGBColorSpace
    const screen = rig.getObjectByName('CRT_Screen') as T.Mesh
    screen.material = new T.MeshBasicMaterial({ map: this.texture, toneMapped: false })
  }
  update(
    dt: number,
    time: number,
    walker: Walker,
    look: WallNode | undefined,
    read: boolean,
    scanning: boolean,
  ) {
    this.lift = T.MathUtils.clamp(this.lift + ((this.equipped ? 1 : -1) * dt) / 0.42, 0, 1)
    this.rig.visible = this.lift > 0
    if (!this.rig.visible) return
    const eased = this.lift * this.lift * (3 - 2 * this.lift),
      aspect = this.camera.aspect
    const distance = Math.max(0.43, 0.69 / (2 * Math.tan(T.MathUtils.degToRad(26)) * aspect)) + 0.028
    const halfH = (distance - 0.027) * Math.tan(T.MathUtils.degToRad(26))
    this.rig.position.set(
      -0.055 + walker.swayX * 0.052,
      -halfH * 0.62 -
        0.006 -
        (1 - eased) * 0.37 +
        Math.sin(time * 1.65) * 0.0015 +
        (walker.walking ? Math.sin(walker.stride) * 0.0022 : 0) +
        walker.swayY * 0.05,
      -distance,
    )
    this.rig.rotation.set(
      -0.035 - (1 - eased) * 0.4 + walker.swayY * 0.16,
      -0.025 + walker.swayX * 0.18,
      -0.021,
      'YXZ',
    )
    this.speed = T.MathUtils.damp(this.speed, scanning ? 9.5 : look ? 1.4 : 0, 11, dt)
    this.reel.rotation.z += this.speed * dt
    for (const m of this.bulbs) m.emissiveIntensity = scanning ? 3.6 : 1.0
    this.rig.updateMatrixWorld(true)
    const state = scanning ? 'scan' : look ? (read ? 'read' : 'lock') : 'blank'
    const k = [state, look?.id, scanning ? Math.floor(time / 0.045) : 0].join('|')
    if (k !== this.lastKey) {
      this.paint(state, look)
      this.lastKey = k
    }
  }
  private paint(state: string, node?: WallNode) {
    const c = this.ctx,
      w = this.canvas.width,
      h = this.canvas.height
    c.save()
    c.scale(1, 0.38)
    const g = c.createRadialGradient(w / 2, h / 0.76, 0, w / 2, h / 0.76, w * 0.65)
    g.addColorStop(0, '#266c60')
    g.addColorStop(0.6, '#143e36')
    g.addColorStop(1, '#04110e')
    c.fillStyle = g
    c.fillRect(0, 0, w, h / 0.38)
    c.restore()
    c.fillStyle = '#00110f30'
    for (let y = 0; y < h; y += 5) c.fillRect(0, y, w, 1)
    c.textAlign = 'left'
    c.textBaseline = 'middle'
    c.fillStyle = '#cdfff3'
    c.shadowColor = '#95ffef'
    c.shadowBlur = 3
    if (state === 'lock') {
      c.font = '600 58px "Microsoft YaHei",sans-serif'
      c.textAlign = 'center'
      c.fillText(cfg.ui.unread, w / 2, h * 0.32)
    } else if (node && (state === 'scan' || state === 'read')) {
      const text = node.speaker + '：' + node.text,
        highlights = node.highlights.filter(Boolean)
      // Keep each highlighted phrase and its following punctuation on the same line.
      const tokens: { text: string; orange: boolean }[][] = []
      const words = [...highlights].sort((a, b) => b.length - a.length)
      for (let i = 0; i < text.length;) {
        const word = words.find((word) => text.startsWith(word, i))
        const part = word || String.fromCodePoint(text.codePointAt(i)!)
        const glyph = { text: part, orange: Boolean(word) }
        if (tokens.length && /^[，。！？：；、…）》」』]/u.test(part)) tokens.at(-1)!.push(glyph)
        else tokens.push([glyph])
        i += part.length
      }
      let size = 68,
        lines: { c: string; x: number; orange: boolean; width: number }[][] = []
      for (; size >= 48; size -= 2) {
        c.font = '500 ' + size + 'px "Microsoft YaHei", "PingFang SC", sans-serif'
        lines = [[]]
        let width = 0
        for (const token of tokens) {
          const tokenWidth = token.reduce((sum, g) => sum + c.measureText(g.text).width, 0)
          if (width && width + tokenWidth > w - 178) {
            lines.push([])
            width = 0
          }
          for (const part of token)
            for (const char of part.text) {
              const cw = c.measureText(char).width
              lines.at(-1)!.push({ c: char, x: width, width: cw, orange: part.orange })
              width += cw
            }
        }
        if (lines.length * size * 1.32 <= h - 65) break
      }
      const charset = 'x]X4n|}1v0YF=cAhHgwSXR:7$+#'
      for (const [j, line] of lines.entries()) {
        for (const glyph of line) {
          const x = 89 + glyph.x,
            y = h / 2 + (j - (lines.length - 1) / 2) * size * 1.32
          if (state === 'scan') {
            c.font = size + 'px Consolas,monospace'
            c.fillStyle = '#b7f2e6'
            c.fillText(charset[Math.floor(Math.random() * charset.length)], x, y, glyph.width)
          } else {
            c.fillStyle = glyph.orange ? '#ff9c3b' : '#c7f8ed'
            c.shadowColor = c.fillStyle
            c.fillText(glyph.c, x, y)
          }
        }
      }
    }
    c.shadowBlur = 0
    this.texture.needsUpdate = true
  }
}

function lightStrip(width: number) {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 128
  const ctx = c.getContext('2d')!,
    g = ctx.createLinearGradient(0, 0, 64, 0)
  g.addColorStop(0, '#79aaff00')
  g.addColorStop(0.35, '#68b5ff99')
  g.addColorStop(0.5, '#d9fbff')
  g.addColorStop(0.65, '#68b5ff99')
  g.addColorStop(1, '#79aaff00')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 128)
  const mat = new T.MeshBasicMaterial({
    map: new T.CanvasTexture(c),
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    side: T.DoubleSide,
    opacity: width,
  })
  return mat
}
export class Scanner {
  private group = new T.Group()
  private rays: { beam: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>; mark: T.Mesh }[] = []
  private phase = 0
  constructor(scene: T.Scene) {
    const markMat = lightStrip(0.95)
    markMat.color.set(0x9beaff)
    for (let i = 0; i < 5; i++) {
      const geo = new T.BufferGeometry()
      geo.setAttribute(
        'position',
        new T.BufferAttribute(new Float32Array(12), 3).setUsage(T.DynamicDrawUsage),
      )
      geo.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2))
      geo.setIndex([0, 1, 2, 2, 1, 3])
      const beam = new T.Mesh(geo, lightStrip(0.23))
      beam.frustumCulled = false
      beam.material.color.set(0x78caff)
      const mark = new T.Mesh(new T.PlaneGeometry(0.045, 0.23), markMat)
      this.group.add(beam, mark)
      this.rays.push({ beam, mark })
    }
    scene.add(this.group)
  }
  update(
    dt: number,
    rig: Translator,
    cam: T.PerspectiveCamera,
    target: InkBranch | undefined,
    scan: boolean,
  ) {
    this.group.visible = !!target && rig.equipped
    if (!target || !this.group.visible) return
    this.phase += dt * (scan ? 1.15 : 0.16)
    const projected = rig.nozzle.getWorldPosition(new T.Vector3()).project(rig.camera)
    const nozzle = new T.Vector3(projected.x, projected.y, 0.5)
      .unproject(cam)
      .sub(cam.position)
      .normalize()
    const forward = cam.getWorldDirection(new T.Vector3())
    nozzle.multiplyScalar(0.55 / nozzle.dot(forward)).add(cam.position)
    for (const [i, { beam, mark }] of this.rays.entries()) {
      let t = (this.phase + i * 0.395) % 2
      t = 0.05 + 0.9 * (1 - Math.abs(1 - t))
      const p = at(target.points, t),
        q = at(target.points, t + 0.009)
      const normal = new T.Vector3(p.y - q.y, q.x - p.x, 0).normalize()
      mark.position.set(p.x, p.y, wallZ + 0.019)
      mark.rotation.z = Math.atan2(normal.y, normal.x) - Math.PI / 2
      const a = beam.geometry.getAttribute('position')
      for (let j = 0; j < 4; j++) {
        const base = j < 2 ? nozzle : mark.position,
          spread = (j < 2 ? 0.007 : 0.095) * (j % 2 ? 1 : -1)
        a.setXYZ(j, base.x + normal.x * spread, base.y + normal.y * spread, base.z)
      }
      a.needsUpdate = true
      beam.material.opacity = scan ? 0.42 : 0.23
    }
  }
}
