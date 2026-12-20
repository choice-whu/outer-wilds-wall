import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { asset } from './config'

export const wallZ = -3.8
// Place the rear masonry immediately behind the tablet while preserving the full octagonal floor.
export const roomCenterZ = 3.12
export const roomRadius = 7.2
export function halo(color: string) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, '#ffffff')
  g.addColorStop(0.12, '#ffffffb0')
  g.addColorStop(0.4, '#ffffff3c')
  g.addColorStop(1, '#ffffff00')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  return new T.Sprite(
    new T.SpriteMaterial({
      map: new T.CanvasTexture(canvas),
      color,
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  )
}
export async function fetchArrayBufferWithRetry(
  url: string,
  retries = 3,
  timeouts = [10000, 14000, 18000],
  onRetry?: () => void,
): Promise<ArrayBuffer> {
  let lastError: unknown
  const delays = [400, 900, 1500]
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController()
    const timeoutMs = timeouts[Math.min(attempt, timeouts.length - 1)] ?? 18000
    const timer = window.setTimeout(() => controller.abort(), timeoutMs)
    const targetUrl =
      attempt > 0 ? `${url}${url.includes('?') ? '&' : '?'}_r=${attempt}` : url
    try {
      const res = await fetch(targetUrl, {
        signal: controller.signal,
        cache: attempt > 0 ? 'no-store' : 'default',
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${url}`)
      return await res.arrayBuffer()
    } catch (err) {
      lastError = err
      if (attempt < retries) {
        onRetry?.()
        await new Promise((r) => window.setTimeout(r, delays[attempt] ?? 1500))
      }
    } finally {
      window.clearTimeout(timer)
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError))
}

export async function loadScene(
  manager: T.LoadingManager,
  onProgress?: (ratio: number, status?: string) => void,
) {
  const world = new T.Scene()
  world.background = new T.Color('#19120d')
  const loader = new GLTFLoader(manager),
    tex = new T.TextureLoader(manager)
  const names = ['wall_basalt', 'floor_hex', 'wall_sandstone', 'frieze_zigzag']
  const total = 4
  let done = 0
  let retrying = false
  const bump = () => {
    done++
    onProgress?.(Math.min(1, done / total), retrying ? '网络较慢，正在重试资源…' : undefined)
  }
  const markRetry = () => {
    retrying = true
    onProgress?.(Math.min(1, done / total), '网络较慢，正在重试资源…')
  }
  const loadGlb = async (id: string, trackProgress: boolean) => {
    const buf = await fetchArrayBufferWithRetry(
      asset('assets/models/' + id + '.glb'),
      3,
      [10000, 14000, 18000],
      trackProgress ? markRetry : undefined,
    )
    const gltf = await loader.parseAsync(buf, '')
    if (trackProgress) bump()
    return gltf.scene
  }
  const loadTex = async (url: string, trackProgress: boolean) => {
    const buf = await fetchArrayBufferWithRetry(
      url,
      3,
      [10000, 14000, 18000],
      trackProgress ? markRetry : undefined,
    )
    const blobUrl = URL.createObjectURL(new Blob([buf]))
    try {
      const texture = await tex.loadAsync(blobUrl)
      if (trackProgress) bump()
      return texture
    } finally {
      URL.revokeObjectURL(blobUrl)
    }
  }

  // Critical Entry Batch (4 files only): let the visitor pass through the black hole as fast as possible.
  const [chamberScene, wallScene, translatorScene, reflection] = await Promise.all([
    loadGlb('ruin_chamber', true),
    loadGlb('nomai_wall_slab', true),
    loadGlb('nomai_translator', true),
    loadTex(asset('assets/lighting/chamber-reflection.png'), true),
  ])
  const [room, wall, translator] = [chamberScene, wallScene, translatorScene]
  const floorMesh = room.getObjectByName('Chamber_Floor')
  floorMesh?.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return
    for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) {
      if (mat instanceof T.MeshStandardMaterial && mat.map) {
        mat.color.multiply(new T.Color(0.72, 1.12, 0.88))
      }
    }
  })

  room.position.z = roomCenterZ
  wall.position.z = wallZ
  world.add(room, wall)
  // A baked CubeUV probe avoids compiling convolution shaders on each visit.
  // Atlas rows follow WebGL storage order and encode one quarter of the scene radiance.
  reflection.mapping = T.CubeUVReflectionMapping
  reflection.flipY = false
  reflection.colorSpace = T.SRGBColorSpace
  reflection.minFilter = T.LinearFilter
  reflection.generateMipmaps = false
  world.environment = reflection
  world.environmentIntensity = 0.88
  const sky = new T.HemisphereLight('#c2ba9c', '#524e3a', 0.85)
  const fill = new T.DirectionalLight('#f8ebc9', 1.04)
  fill.position.set(-3, 4, 4)
  world.add(sky, fill)
  for (const side of [-1, 1]) {
    const sx = side * 3.45,
      sy = side < 0 ? 2.35 : 2.42,
      sz = -3.55
    const light = new T.PointLight('#ffab4b', 4.4, 9, 1.6)
    light.position.set(sx - side * 0.23, sy, sz + 0.25)
    const glow = halo('#ff9f34')
    glow.scale.setScalar(1.35)
    glow.position.set(sx, sy, sz)
    glow.position.add(new T.Vector3(0, 0, 0.095).applyAxisAngle(new T.Vector3(0, 1, 0), (-side * Math.PI) / 4))
    world.add(light, glow)
  }
  const eyePos = new T.Vector3(-5.25, 1.76, roomCenterZ - (roomRadius * Math.SQRT2 - 5.25) + 0.036)
  const grazingLight = new T.PointLight('#ffe6b3', 2.4, 5, 1.5)
  grazingLight.position.copy(eyePos).add(new T.Vector3(0.95, 0.65, 0.7))
  world.add(grazingLight)

  // Background Enhancement Batch: props and roughness maps stream in silently after entry.
  void (async () => {
    const targets = ['Wall_Front_Face', 'Chamber_Floor', 'Chamber_Walls', 'Chamber_Frieze']
    await Promise.all([
      loadGlb('wall_rubble', false)
        .then((rubble) => {
          rubble.position.z = wallZ
          world.add(rubble)
        })
        .catch(() => {}),
      loadGlb('nomai_sconce', false)
        .then((sconce) => {
          for (const side of [-1, 1]) {
            const lamp = sconce.clone()
            lamp.position.set(side * 3.45, side < 0 ? 2.35 : 2.42, -3.55)
            lamp.rotation.y = (-side * Math.PI) / 4
            world.add(lamp)
          }
        })
        .catch(() => {}),
      loadGlb('nomai_eye_relief', false)
        .then((eye) => {
          eye.position.copy(eyePos)
          eye.rotation.y = Math.PI / 4
          world.add(eye)
        })
        .catch(() => {}),
      ...names.map((id, i) =>
        loadTex(asset('assets/textures/' + id + '_roughness.png'), false)
          .then((rough) => {
            const target = targets[i]
            const mesh = (i === 0 ? wall : room).getObjectByName(target)
            mesh?.traverse((obj) => {
              if (!(obj instanceof T.Mesh)) return
              for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) {
                if (!(mat instanceof T.MeshStandardMaterial) || !mat.map) continue
                const m = mat.map
                rough.flipY = m.flipY
                rough.wrapS = m.wrapS
                rough.wrapT = m.wrapT
                rough.repeat.copy(m.repeat)
                rough.offset.copy(m.offset)
                rough.center.copy(m.center)
                rough.rotation = m.rotation
                rough.channel = m.channel
                rough.colorSpace = T.NoColorSpace
                rough.needsUpdate = true
                mat.roughnessMap = rough
                mat.needsUpdate = true
              }
            })
          })
          .catch(() => {}),
      ),
    ])
  })()
  const anchor = wall.getObjectByName('Spiral_Origin_Anchor')!.getWorldPosition(new T.Vector3())
  anchor.x = -0.226
  anchor.y = 0.892
  const violet = new T.PointLight('#7771ff', 0.65, 2.3)
  violet.position.copy(anchor)
  violet.position.z += 0.25
  const dustGeo = new T.BufferGeometry()
  const dustPos = Float32Array.from({ length: 360 }, (_, i) =>
    i % 3 === 1 ? Math.random() * 4 : (Math.random() - 0.5) * 10,
  )
  dustGeo.setAttribute('position', new T.BufferAttribute(dustPos, 3))
  const dust = new T.Points(
    dustGeo,
    new T.PointsMaterial({
      color: '#f3cb93',
      size: 0.009,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    }),
  )
  world.add(dust, violet)
  const camera = new T.PerspectiveCamera(60, 1, 0.04, 45)
  camera.rotation.order = 'YXZ'
  const torch = new T.SpotLight('#fff4db', 6.5, 18, Math.PI * 0.18, 0.55, 1.4)
  torch.visible = false
  torch.position.set(0.12, -0.08, 0)
  torch.target.position.set(0, 0, -5)
  camera.add(torch, torch.target)
  world.add(camera)
  return { world, camera, torch, anchor, translator, reflection, dust, violet }
}
