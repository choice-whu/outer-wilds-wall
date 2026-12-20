import * as T from 'three'
import { roomRadius, roomCenterZ, wallZ } from './scene'
export class Walker {
  keys = new Set<string>()
  moveX = 0
  moveZ = 0
  yaw = 0
  pitch = 0
  height = 0
  vertical = 0
  fuel = 1
  stride = 0
  walking = false
  swayX = 0
  swayY = 0
  private stepTimer = 0
  private landing = -1
  constructor(
    readonly camera: T.PerspectiveCamera,
    private footstep: () => void,
  ) {
    this.spawn()
  }
  spawn() {
    this.landing = -1
    this.camera.position.set(0, 1.62, 1.4)
    this.pitch = -0.065
    this.yaw = 0
    this.rotate(0, 0)
  }
  startLanding() {
    this.landing = 0
    this.height = 0
    this.vertical = 0
    this.camera.position.set(0, 2.14, 1.78)
    this.pitch = 0.055
    this.yaw = 0
    this.rotate(0, 0)
  }
  rotate(dx: number, dy: number) {
    this.yaw -= dx
    this.pitch = T.MathUtils.clamp(this.pitch - dy, -1.187, 1.187)
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ')
    this.swayX = T.MathUtils.clamp(this.swayX + dx, -0.18, 0.18)
    this.swayY = T.MathUtils.clamp(this.swayY + dy, -0.13, 0.13)
  }
  jump() {
    if (this.landing >= 0) return
    if (this.height === 0 && this.vertical === 0) {
      this.vertical = 2.45
      this.fuel = Math.max(0, this.fuel - 0.065)
    }
  }
  update(dt: number) {
    if (this.landing >= 0) {
      this.landing = Math.min(1, this.landing + dt / 0.85)
      const t = this.landing
      const easeOut = 1 - (1 - t) ** 3
      // Subtle 0.4x low-gravity touchdown dip around t = 0.72
      const dip = -0.042 * Math.exp(-(((t - 0.72) / 0.16) ** 2)) * (1 - t) * 2.2
      this.camera.position.z = T.MathUtils.lerp(1.78, 1.4, easeOut)
      this.camera.position.y = T.MathUtils.lerp(2.14, 1.62, easeOut) + dip
      if (t < 0.7) {
        this.pitch = T.MathUtils.clamp(this.pitch - (0.095 * dt) / 0.85, -1.187, 1.187)
        this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ')
      }
      this.swayX *= Math.exp(-dt * 10)
      this.swayY *= Math.exp(-dt * 10)
      if (this.landing >= 1) this.landing = -1
      return
    }
    const key = (k: string) => +this.keys.has(k)
    const dx = T.MathUtils.clamp(key('KeyD') - key('KeyA') + this.moveX, -1, 1),
      dz = T.MathUtils.clamp(key('KeyS') - key('KeyW') + this.moveZ, -1, 1)
    const h = key('ArrowRight') - key('ArrowLeft'),
      v = key('ArrowDown') - key('ArrowUp')
    if (h || v) this.rotate(h * dt * 1.1, v * dt * 1.1)
    const p = this.camera.position
    const length = Math.hypot(dx, dz)
    this.walking = length > 0.05
    if (this.walking) {
      const d = (dt * 2.35 * Math.min(1, length)) / length
      p.x += (dx * Math.cos(this.yaw) + dz * Math.sin(this.yaw)) * d
      p.z += (dz * Math.cos(this.yaw) - dx * Math.sin(this.yaw)) * d
      const extent = roomRadius - 0.28
      p.x = T.MathUtils.clamp(p.x, -extent, extent)
      p.z = T.MathUtils.clamp(p.z, wallZ + 0.95, roomCenterZ + extent)
      const localZ = p.z - roomCenterZ,
        excess = Math.abs(p.x) + Math.abs(localZ) - extent * Math.SQRT2
      if (excess > 0) {
        p.x -= (Math.sign(p.x) * excess) / 2
        p.z -= (Math.sign(localZ) * excess) / 2
      }
      this.stride += dt * 10
      this.stepTimer += dt
      if (this.stepTimer >= 0.46 && this.height === 0) {
        this.footstep()
        this.stepTimer = 0
      }
    } else this.stepTimer = 0.24
    if (this.height > 0 || this.vertical > 0) {
      this.height = Math.max(0, this.height + this.vertical * dt - 1.95 * dt * dt)
      this.vertical = this.height > 0 ? this.vertical - 3.9 * dt : 0
    } else this.fuel = Math.min(1, this.fuel + dt * 0.024)
    p.y = 1.62 + this.height + (this.walking && this.height === 0 ? 0.018 * Math.sin(this.stride) : 0)
    this.swayX *= Math.exp(-dt * 10)
    this.swayY *= Math.exp(-dt * 10)
  }
}
