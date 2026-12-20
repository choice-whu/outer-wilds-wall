import * as T from 'three'
import './style.css'
import { cfg, orderedNodes, retrieve, persist, settingsKey, loadSettings, type WallNode } from './config'
import { AudioManager } from './audio'
import { loadScene } from './scene'
import { Walker } from './controller'
import { WritingWall, type InkBranch } from './wall'
import { Scanner, Translator } from './translator'
import { Hud } from './hud'
import { BlackHoleIntro } from './intro'
import { createTracker, fetchWallStats } from './telemetry'
import { WallEditor, copyText } from './editor'
import {
  buildWallShareUrl,
  cloneNodes,
  getWallTemplates,
  loadDraft,
  progressKeyFor,
  readWallFromLocation,
  type CustomWallData,
} from './wallCodec'

const app = document.querySelector<HTMLElement>('#app')!
const settings = loadSettings()
const preview = new URLSearchParams(location.search).get('preview') === '1'
const hud = new Hud(app, settings, preview)
document.title = cfg.title

type LoadedScene = Awaited<ReturnType<typeof loadScene>>
type PreparedClips = Awaited<ReturnType<AudioManager['prepare']>>

function createRenderer(canvas: HTMLCanvasElement) {
  try {
    return new T.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    })
  } catch {
    return new T.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'default',
    })
  }
}

function classifyError(error: unknown): { code: string; message: string } {
  const msg = String(error)
  if (msg.includes('WebGL')) return { code: 'fail:webgl', message: cfg.ui.webgl }
  if (msg.includes('wall nodes')) return { code: 'fail:config', message: cfg.ui.configError }
  return {
    code: 'fail:network',
    message: '遗迹资源加载失败，当前网络波动较大。请点击重试，或尝试切换手机 4G/5G 流量 / 系统浏览器打开。',
  }
}

interface ActiveWallState extends CustomWallData {
  isCustom: boolean
  wallId: string | null
  encoded: string | null
}

async function run() {
  const defaultNodes = orderedNodes(cfg.nodes)
  const initialRoute = readWallFromLocation()
  const activeWall: ActiveWallState = initialRoute.wall
    ? {
        title: initialRoute.wall.title,
        location: initialRoute.wall.location,
        allowRemix: initialRoute.wall.allowRemix,
        nodes: initialRoute.wall.nodes,
        isCustom: true,
        wallId: initialRoute.wall.wallId,
        encoded: initialRoute.wall.encoded,
      }
    : {
        title: cfg.title,
        location: cfg.location,
        allowRemix: true,
        nodes: defaultNodes,
        isCustom: false,
        wallId: null,
        encoded: null,
      }
  document.title = activeWall.title
  hud.setWallMeta({
    title: activeWall.title,
    location: activeWall.location,
    isCustom: activeWall.isCustom,
    allowRemix: activeWall.allowRemix,
  })
  if (preview) hud.refreshPreviewOptions(activeWall.nodes)

  const read = new Set<string>()
  const loadReadProgress = (wallId: string | null, nodes: WallNode[]) => {
    read.clear()
    if (preview) return
    const saved = retrieve(progressKeyFor(wallId))
    if (Array.isArray(saved)) {
      for (const n of nodes)
        if (saved.includes(n.id) && (!n.parentId || read.has(n.parentId))) read.add(n.id)
    }
  }
  loadReadProgress(activeWall.wallId, activeWall.nodes)

  const skipIntro = preview || initialRoute.openEditor
  let touchMode = matchMedia('(pointer: coarse)').matches
  hud.setTouch(touchMode)
  if (/(WindowsWechat|MacWechat|UnifiedPCWindowsWechat)/i.test(navigator.userAgent)) {
    hud.showDesktopWechatTip()
  }
  const tracker = createTracker(preview, read.size, touchMode, activeWall.wallId)

  let renderer: T.WebGLRenderer
  try {
    renderer = createRenderer(hud.viewport)
  } catch (error) {
    tracker.setState('fail:webgl')
    throw error
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.autoClear = false

  const audio = new AudioManager(settings)
  const intro = skipIntro ? undefined : new BlackHoleIntro(hud.viewport.clientWidth, hud.viewport.clientHeight)

  let phase: 'intro' | 'loading' | 'playing' | 'paused' | 'editing' = skipIntro ? 'loading' : 'intro'
  let fallback = false
  let wasLocked = false
  let flashOpacity = 0
  let target: InkBranch | undefined
  let scan: InkBranch | undefined
  let scanStart = 0
  let pinned: InkBranch | undefined
  let ignoreUntil = 0
  let lastHud = ''
  let lastGauge = ''
  let lastMouse: { x: number; y: number } | undefined
  let edgeYaw = 0
  let time = 0
  let last = performance.now()
  let completeBannerTimer = 0
  let editorInset = { left: 0, bottom: 0 }
  let savedPose: { pos: T.Vector3; yaw: number; pitch: number; equipped: boolean } | null = null

  let sceneObj: LoadedScene | undefined
  let clipsObj: PreparedClips | undefined
  let walker: Walker | undefined
  let wall: WritingWall | undefined
  let rig: Translator | undefined
  let scanner: Scanner | undefined
  let ambientStarted = false
  let lastTouchTime = 0
  let touchHintTimer = 0
  let lookPointerId: number | null = null
  let lookStart = { x: 0, y: 0, t: 0 }
  let lookLast = { x: 0, y: 0 }
  let lookMoved = false
  let stickPointerId: number | null = null
  let scanPointerId: number | null = null

  const enableTouch = () => {
    lastTouchTime = performance.now()
    if (!touchMode) {
      touchMode = true
      hud.setTouch(true)
      tracker.update(read.size, touchMode)
    }
  }
  const resetStick = () => {
    stickPointerId = null
    hud.touchKnob.style.transform = 'translate(0px, 0px)'
    if (walker) {
      walker.moveX = 0
      walker.moveZ = 0
    }
  }
  const capture = (el: Element, id: number) => {
    try {
      el.setPointerCapture(id)
    } catch {
      /* Synthetic pointer events may have no active pointer ID. */
    }
  }

  const applyCameraOffset = () => {
    if (!sceneObj) return
    const w = Math.max(1, hud.viewport.clientWidth)
    const h = Math.max(1, hud.viewport.clientHeight)
    if (phase === 'editing' && (editorInset.left > 0 || editorInset.bottom > 0)) {
      // Shift optical center into the unobstructed region (right of desktop drawer or above mobile sheet)
      const shiftX = -editorInset.left * 0.5
      const shiftY = editorInset.bottom * 0.5
      sceneObj.camera.setViewOffset(w, h, shiftX, shiftY, w, h)
    } else {
      sceneObj.camera.clearViewOffset()
    }
    sceneObj.camera.updateProjectionMatrix()
  }

  const bufSize = new T.Vector2()
  const resize = () => {
    const w = hud.viewport.clientWidth
    const h = hud.viewport.clientHeight
    const aspect = w / Math.max(1, h)
    renderer.setSize(w, h, false)
    renderer.getDrawingBufferSize(bufSize)
    intro?.resize(bufSize.x, bufSize.y)
    if (sceneObj && rig) {
      sceneObj.camera.fov = aspect < 1 ? Math.min(82, 60 + (1 - aspect) * 42) : 60
      for (const cam of [sceneObj.camera, rig.camera]) {
        cam.aspect = aspect
        cam.updateProjectionMatrix()
      }
      applyCameraOffset()
    }
  }
  resize()
  window.addEventListener('resize', resize)

  async function tryAudioGesture() {
    const running = await audio.unlockContext()
    if (running && clipsObj && !audio.ready) {
      await audio.decodeClips(clipsObj)
    }
    if (audio.ready && phase === 'playing' && !ambientStarted) {
      ambientStarted = true
      audio.play('ruin_ambience')
    }
    if (running && phase === 'playing' && read.size) {
      audio.music(true)
    }
  }
  void tryAudioGesture()

  function cancel() {
    scan = undefined
    audio.stop('translator_scan_loop')
  }

  function equip(yes: boolean) {
    if (!rig || rig.equipped === yes) return
    rig.equipped = yes
    audio.play(yes ? 'translator_equip' : 'translator_stow')
    if (!yes) {
      cancel()
      target = undefined
      pinned = undefined
      hud.pick.value = ''
    }
  }

  function lock() {
    if (preview || touchMode) {
      fallback = true
      return
    }
    try {
      if (!hud.viewport.requestPointerLock) {
        fallback = true
        return
      }
      const request = hud.viewport.requestPointerLock()
      if (request)
        request.catch(() => {
          fallback = true
        })
    } catch {
      fallback = true
    }
  }

  function pause() {
    if (phase !== 'playing' || !walker) return
    phase = 'paused'
    cancel()
    lastMouse = undefined
    edgeYaw = 0
    lookPointerId = null
    scanPointerId = null
    resetStick()
    walker.keys.clear()
    if (document.pointerLockElement) document.exitPointerLock()
    hud.pause.showModal()
  }

  function resume() {
    if (phase !== 'paused') return
    hud.pause.close()
    phase = 'playing'
    lastMouse = undefined
    edgeYaw = 0
    ignoreUntil = performance.now() + 150
    hud.viewport.focus()
    lock()
  }

  const refreshStats = () => {
    if (!activeWall.isCustom || !activeWall.wallId) {
      hud.setWallStats('')
      return
    }
    const id = activeWall.wallId
    void fetchWallStats(id, activeWall.nodes.length).then((stats) => {
      if (activeWall.wallId !== id) return
      if (!stats) {
        hud.setWallStats('')
        return
      }
      hud.setWallStats(`${stats.uniqueVisitors} 人抵达 · ${stats.completed} 人全部破译`)
    })
  }

  const copyCurrentWallUrl = async () => {
    if (!activeWall.encoded) return
    const url = buildWallShareUrl(activeWall.encoded)
    const ok = await copyText(url)
    hud.notice(ok ? '已复制当前文字墙分享链接' : '复制失败，请从地址栏复制')
  }

  const editor = new WallEditor(app, {
    onChange: (draft, selectedId) => {
      if (!wall || phase !== 'editing') return
      try {
        const ordered = orderedNodes(draft.nodes)
        wall.rebuild(ordered, { preview: true, animate: false, selectedId })
      } catch {
        /* Wait until tree is valid before redrawing 3D wall. */
      }
    },
    onSelectNode: (id) => {
      if (!wall || phase !== 'editing') return
      wall.setSelected(id)
    },
    onInsetChange: (inset) => {
      editorInset = inset
      applyCameraOffset()
    },
    onPreviewPlay: (data, encodedInfo) => {
      editor.close()
      applyWall(data, encodedInfo, { resetRead: true, animate: true })
      exitEditor(false)
      hud.notice(`已载入「${data.title.trim() || cfg.title}」，举起翻译器开始破译`)
    },
    onClose: () => {
      editor.close()
      exitEditor(true)
    },
    onOpenUrl: (url) => {
      const idx = url.indexOf('#w=')
      if (idx < 0) {
        location.href = url
        return
      }
      location.hash = url.slice(idx)
      location.reload()
    },
    onNotice: (text) => hud.notice(text),
  })

  function applyWall(
    data: CustomWallData,
    encodedInfo: { encoded: string; wallId: string; url: string } | null,
    opts: { resetRead: boolean; animate: boolean },
  ) {
    const cleanNodes = orderedNodes(data.nodes)
    activeWall.title = data.title.trim() || cfg.title
    activeWall.location = data.location.trim() || cfg.location
    activeWall.allowRemix = data.allowRemix
    activeWall.nodes = cleanNodes
    activeWall.isCustom = Boolean(encodedInfo)
    activeWall.wallId = encodedInfo?.wallId ?? null
    activeWall.encoded = encodedInfo?.encoded ?? null

    document.title = activeWall.title
    hud.setWallMeta({
      title: activeWall.title,
      location: activeWall.location,
      isCustom: activeWall.isCustom,
      allowRemix: activeWall.allowRemix,
    })
    hud.refreshPreviewOptions(activeWall.nodes)
    clearTimeout(completeBannerTimer)
    hud.hideCompleteBanner()

    try {
      const targetUrl = encodedInfo
        ? new URL(location.pathname, location.origin).href + '#w=' + encodedInfo.encoded
        : new URL(location.pathname, location.origin).href
      history.replaceState(null, '', targetUrl)
    } catch {
      /* Ignore history errors. */
    }

    cancel()
    target = undefined
    pinned = undefined
    if (opts.resetRead) {
      read.clear()
      if (!preview) persist(progressKeyFor(activeWall.wallId), [])
      audio.music(false)
    } else {
      loadReadProgress(activeWall.wallId, activeWall.nodes)
    }

    wall?.rebuild(activeWall.nodes, {
      preview,
      animate: opts.animate,
      selectedId: null,
    })
    tracker.setWall(activeWall.wallId, read.size)
    refreshStats()
    if (opts.animate) audio.play('spiral_grow')
  }

  function enterEditor(mode: 'fresh' | 'remix' | 'current') {
    if (!sceneObj || !walker || !wall || !rig) return
    clearTimeout(completeBannerTimer)
    hud.hideCompleteBanner()
    if (hud.pause.open) hud.pause.close()
    if (document.pointerLockElement) document.exitPointerLock()
    cancel()
    target = undefined
    pinned = undefined
    lastMouse = undefined
    edgeYaw = 0
    lookPointerId = null
    scanPointerId = null
    resetStick()
    walker.keys.clear()

    if (phase !== 'editing') {
      savedPose = {
        pos: walker.camera.position.clone(),
        yaw: walker.yaw,
        pitch: walker.pitch,
        equipped: rig.equipped,
      }
    }
    rig.equipped = false
    phase = 'editing'
    hud.setHudHidden(true)

    // Frame full basalt wall clearly for live editing
    walker.camera.position.set(0, 1.72, 1.85)
    walker.yaw = 0
    walker.pitch = -0.015
    walker.camera.rotation.set(walker.pitch, walker.yaw, 0, 'YXZ')

    let initial: CustomWallData
    if (mode === 'remix' || mode === 'current') {
      initial = {
        title: activeWall.title,
        location: activeWall.location,
        allowRemix: activeWall.allowRemix,
        nodes: cloneNodes(activeWall.nodes),
      }
    } else {
      const draft = loadDraft()
      initial = draft ?? getWallTemplates()[0].data
    }
    editor.open(initial)
    applyCameraOffset()
  }

  function exitEditor(restoreActiveWall: boolean) {
    if (!sceneObj || !walker || !wall || !rig) return
    editorInset = { left: 0, bottom: 0 }
    sceneObj.camera.clearViewOffset()
    sceneObj.camera.updateProjectionMatrix()
    hud.setHudHidden(false)
    if (savedPose) {
      walker.camera.position.copy(savedPose.pos)
      walker.yaw = savedPose.yaw
      walker.pitch = savedPose.pitch
      walker.camera.rotation.set(walker.pitch, walker.yaw, 0, 'YXZ')
      rig.equipped = restoreActiveWall ? savedPose.equipped : false
      savedPose = null
    }
    if (restoreActiveWall) {
      wall.rebuild(activeWall.nodes, { preview, animate: false, selectedId: null })
    } else {
      wall.setSelected(null)
    }
    lastMouse = undefined
    edgeYaw = 0
    ignoreUntil = performance.now() + 150
    phase = 'playing'
    hud.viewport.focus()
  }

  function enterChamber(isPreview: boolean) {
    if (!sceneObj) return
    hud.setIntroStatus('', false)
    const { world, camera } = sceneObj
    walker = new Walker(camera, () => audio.step())
    wall = new WritingWall(activeWall.nodes, sceneObj.anchor, read, world)
    rig = new Translator(sceneObj.translator, sceneObj.reflection)
    scanner = new Scanner(world)
    resize()

    if (isPreview) {
      walker.spawn()
      wall.begin(true, false)
      flashOpacity = 0
      hud.setFlash(0)
    } else {
      walker.startLanding()
      wall.begin(false, true)
      flashOpacity = 1
      hud.setFlash(1)
    }

    intro?.dispose()
    audio.updateIntroSound(1, false)
    phase = 'playing'
    tracker.setState('entered')
    hud.enter(isPreview)
    refreshStats()
    if (initialRoute.invalid) {
      hud.notice('分享链接已损坏或被截断，已为你打开默认遗迹文字墙')
    }
    if (touchMode) {
      clearTimeout(touchHintTimer)
      touchHintTimer = window.setTimeout(() => hud.hideTouchHint(), 5500)
    }
    hud.viewport.focus()

    if (!isPreview && audio.contextRunning) audio.playWhiteHole()
    if (audio.ready) {
      ambientStarted = true
      audio.play('ruin_ambience')
      if (!isPreview) audio.play('spiral_grow')
    }
    if (audio.contextRunning && read.size) audio.music(true)

    if (initialRoute.openEditor) {
      walker.spawn()
      flashOpacity = 0
      hud.setFlash(0)
      enterEditor(activeWall.isCustom ? 'current' : 'fresh')
    }
  }

  document.addEventListener('pointerlockchange', () => {
    lastMouse = undefined
    edgeYaw = 0
    if (document.pointerLockElement === hud.viewport) {
      wasLocked = true
      fallback = false
      hud.updateCompleteBannerLock(true)
    } else {
      const hadLock = wasLocked
      wasLocked = false
      hud.updateCompleteBannerLock(false)
      if (hadLock && phase === 'playing') pause()
      else fallback = true
    }
  })
  document.addEventListener('pointerlockerror', () => {
    fallback = true
  })

  hud.bind('.resume', resume)
  hud.pause.addEventListener('cancel', (ev) => {
    ev.preventDefault()
    resume()
  })
  hud.settingsChanged((name, value) => {
    settings[name] = value
    if (!preview) persist(settingsKey, settings)
    audio.volume()
  })
  hud.bind('.reset', () => {
    if (!wall) return
    cancel()
    read.clear()
    pinned = undefined
    target = undefined
    hud.pick.value = ''
    clearTimeout(completeBannerTimer)
    hud.hideCompleteBanner()
    if (!preview) persist(progressKeyFor(activeWall.wallId), [])
    audio.music(false)
    wall.begin(preview, true)
    equip(false)
    resume()
    audio.play('spiral_grow')
  })
  hud.bind('.open-editor', () => enterEditor('fresh'))
  hud.bind('.remix-wall', () => enterEditor('remix'))
  hud.bind('.copy-wall', () => void copyCurrentWallUrl())
  hud.bind('.cb-open-editor', () => enterEditor('fresh'))
  hud.bind('.cb-remix', () => enterEditor('remix'))
  hud.bind('.cb-share', () => void copyCurrentWallUrl())
  hud.pick.onchange = () => {
    if (!wall) return
    cancel()
    pinned = wall.branches.find((b) => b.node.id === hud.pick.value)
    if (pinned) equip(true)
  }
  hud.bind('.author button', () => {
    if (!wall) return
    hud.author.querySelector('button')!.textContent = wall.recolor() ? cfg.ui.allUnread : cfg.ui.allRead
  })

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause()
  })
  window.addEventListener('blur', () => {
    lastMouse = undefined
    edgeYaw = 0
    pause()
  })
  hud.viewport.addEventListener('mouseleave', () => {
    lastMouse = undefined
    edgeYaw = 0
  })

  window.addEventListener('keydown', (ev) => {
    void tryAudioGesture()
    if (
      phase !== 'playing' ||
      !walker ||
      !sceneObj ||
      (ev.target instanceof HTMLElement && ev.target.closest('.author') && ev.code !== 'Escape')
    )
      return
    if (
      ![
        'KeyW',
        'KeyA',
        'KeyS',
        'KeyD',
        'Space',
        'KeyE',
        'KeyQ',
        'KeyF',
        'KeyM',
        'Escape',
        'ArrowLeft',
        'ArrowRight',
        'ArrowUp',
        'ArrowDown',
      ].includes(ev.code)
    )
      return
    ev.preventDefault()
    walker.keys.add(ev.code)
    if (ev.repeat) return
    switch (ev.code) {
      case 'Space':
        walker.jump()
        break
      case 'KeyE':
        equip(true)
        break
      case 'KeyQ':
        equip(false)
        break
      case 'KeyF':
        sceneObj.torch.visible = !sceneObj.torch.visible
        audio.play('flashlight_toggle')
        break
      case 'KeyM':
        settings.muted = !settings.muted
        if (!preview) persist(settingsKey, settings)
        audio.volume()
        hud.notice(settings.muted ? cfg.ui.muted : cfg.ui.live)
        break
      case 'Escape':
        pause()
        break
    }
  })
  window.addEventListener('keyup', (ev) => walker?.keys.delete(ev.code))
  hud.viewport.addEventListener('contextmenu', (ev) => ev.preventDefault())

  window.addEventListener(
    'pointerdown',
    (ev) => {
      if (ev.pointerType === 'touch') enableTouch()
      void tryAudioGesture()
    },
    { passive: true },
  )

  hud.viewport.addEventListener('pointerdown', (ev) => {
    if (ev.pointerType !== 'touch') return
    enableTouch()
    void tryAudioGesture()
    if (lookPointerId !== null) return
    lookPointerId = ev.pointerId
    lookStart = { x: ev.clientX, y: ev.clientY, t: performance.now() }
    lookLast = { x: ev.clientX, y: ev.clientY }
    lookMoved = false
    capture(hud.viewport, ev.pointerId)
  })
  hud.viewport.addEventListener('pointermove', (ev) => {
    if (ev.pointerType !== 'touch' || ev.pointerId !== lookPointerId) return
    const dx = ev.clientX - lookLast.x
    const dy = ev.clientY - lookLast.y
    lookLast = { x: ev.clientX, y: ev.clientY }
    if (Math.hypot(ev.clientX - lookStart.x, ev.clientY - lookStart.y) > 9) lookMoved = true
    if (phase === 'intro' && intro) {
      const xn = ev.clientX / Math.max(1, window.innerWidth) - 0.5
      const yn = ev.clientY / Math.max(1, window.innerHeight) - 0.5
      intro.setLook(xn * 0.5, -yn * 0.4)
      return
    }
    if (phase === 'playing' && walker) {
      hud.hideTouchHint()
      walker.rotate(dx * 0.0042 * settings.sensitivity, dy * 0.0042 * settings.sensitivity)
    }
  })
  const endLookTouch = (ev: PointerEvent) => {
    if (ev.pointerType !== 'touch' || ev.pointerId !== lookPointerId) return
    lookPointerId = null
    if (
      ev.type === 'pointerup' &&
      !lookMoved &&
      performance.now() - lookStart.t < 280 &&
      phase === 'playing' &&
      rig &&
      wall &&
      sceneObj &&
      !rig.equipped &&
      wall.wallPoint(sceneObj.camera)
    ) {
      equip(true)
    }
  }
  hud.viewport.addEventListener('pointerup', endLookTouch)
  hud.viewport.addEventListener('pointercancel', endLookTouch)

  const updateStick = (ev: PointerEvent) => {
    if (!walker) return
    const rect = hud.touchStick.getBoundingClientRect()
    const maxR = rect.width * 0.36
    const ox = ev.clientX - (rect.left + rect.width * 0.5)
    const oy = ev.clientY - (rect.top + rect.height * 0.5)
    const dist = Math.hypot(ox, oy)
    const clamped = Math.min(dist, maxR)
    const scale = dist > 0 ? clamped / dist : 0
    const cx = ox * scale
    const cy = oy * scale
    hud.touchKnob.style.transform = `translate(${cx}px, ${cy}px)`
    walker.moveX = cx / maxR
    walker.moveZ = cy / maxR
  }
  hud.touchStick.addEventListener('pointerdown', (ev) => {
    if (ev.pointerType !== 'touch' && !touchMode) return
    ev.preventDefault()
    ev.stopPropagation()
    enableTouch()
    void tryAudioGesture()
    hud.hideTouchHint()
    stickPointerId = ev.pointerId
    capture(hud.touchStick, ev.pointerId)
    updateStick(ev)
  })
  hud.touchStick.addEventListener('pointermove', (ev) => {
    if (ev.pointerId !== stickPointerId) return
    ev.preventDefault()
    updateStick(ev)
  })
  const endStick = (ev: PointerEvent) => {
    if (ev.pointerId === stickPointerId) resetStick()
  }
  hud.touchStick.addEventListener('pointerup', endStick)
  hud.touchStick.addEventListener('pointercancel', endStick)

  hud.touchMain.addEventListener('pointerdown', (ev) => {
    ev.preventDefault()
    ev.stopPropagation()
    enableTouch()
    void tryAudioGesture()
    if (phase !== 'playing' || !rig || !wall) return
    if (!rig.equipped) {
      equip(true)
      return
    }
    if (target && !read.has(target.node.id) && !pinned) {
      scanPointerId = ev.pointerId
      capture(hud.touchMain, ev.pointerId)
      scan = target
      scanStart = performance.now()
      audio.play('translator_scan_loop')
    }
  })
  const endScanTouch = (ev: PointerEvent) => {
    if (ev.pointerId === scanPointerId) {
      scanPointerId = null
      cancel()
    }
  }
  hud.touchMain.addEventListener('pointerup', endScanTouch)
  hud.touchMain.addEventListener('pointercancel', endScanTouch)

  hud.touchSub.addEventListener('pointerdown', (ev) => {
    ev.preventDefault()
    ev.stopPropagation()
    enableTouch()
    void tryAudioGesture()
    if (phase !== 'playing' || !walker || !rig) return
    if (rig.equipped) equip(false)
    else walker.jump()
  })

  hud.touchTorch.addEventListener('pointerdown', (ev) => {
    ev.preventDefault()
    ev.stopPropagation()
    enableTouch()
    void tryAudioGesture()
    if (phase !== 'playing' || !sceneObj) return
    sceneObj.torch.visible = !sceneObj.torch.visible
    audio.play('flashlight_toggle')
  })

  hud.touchMenu.addEventListener('pointerdown', (ev) => {
    ev.preventDefault()
    ev.stopPropagation()
    enableTouch()
    pause()
  })

  hud.viewport.addEventListener('mousedown', (ev) => {
    if (performance.now() - lastTouchTime < 700) return
    void tryAudioGesture()
    if (phase !== 'playing' || !rig || !wall || !sceneObj || performance.now() < ignoreUntil) return
    ev.preventDefault()
    hud.viewport.focus()
    if (ev.button === 2) {
      equip(false)
      return
    }
    if (ev.button !== 0) return
    if (!preview && !document.pointerLockElement) lock()
    if (!rig.equipped && wall.wallPoint(sceneObj.camera)) {
      equip(true)
      return
    }
    if (rig.equipped && target && !read.has(target.node.id) && !pinned) {
      scan = target
      scanStart = performance.now()
      audio.play('translator_scan_loop')
    }
  })

  window.addEventListener('mousemove', (ev) => {
    if (performance.now() - lastTouchTime < 700) return
    if (phase === 'intro' && intro) {
      const xn = ev.clientX / Math.max(1, window.innerWidth) - 0.5
      const yn = ev.clientY / Math.max(1, window.innerHeight) - 0.5
      intro.setLook(xn * 0.45, -yn * 0.35)
      return
    }
    if (phase !== 'playing' || !walker) return
    if (document.pointerLockElement === hud.viewport) {
      const dx = ev.movementX
      const dy = ev.movementY
      if (Math.abs(dx) > 250 || Math.abs(dy) > 250) return
      walker.rotate(dx * 0.002 * settings.sensitivity, dy * 0.002 * settings.sensitivity)
      return
    }
    if (ev.target instanceof HTMLElement && ev.target.closest('.author, dialog, .fatal, .touch-ui, .wall-editor, .complete-banner')) {
      lastMouse = undefined
      edgeYaw = 0
      return
    }
    const x = ev.clientX
    const y = ev.clientY
    const xn = x / Math.max(1, window.innerWidth)
    if (xn < 0.09) edgeYaw = -((0.09 - xn) / 0.09)
    else if (xn > 0.91) edgeYaw = (xn - 0.91) / 0.09
    else edgeYaw = 0
    if (!lastMouse) {
      lastMouse = { x, y }
      return
    }
    const dx = x - lastMouse.x
    const dy = y - lastMouse.y
    lastMouse = { x, y }
    if (Math.abs(dx) > 250 || Math.abs(dy) > 250) return
    walker.rotate(dx * 0.0028 * settings.sensitivity, dy * 0.0028 * settings.sensitivity)
  })
  window.addEventListener('mouseup', (ev) => {
    if (performance.now() - lastTouchTime < 700) return
    if (ev.button === 0) cancel()
  })

  const readout = document.createElement('output')
  readout.className = 'sr-only'
  readout.setAttribute('aria-live', 'polite')
  app.append(readout)

  // Start 3D scene download immediately while the Brittle Hollow black hole plays.
  // SFX download starts slightly after so it never blocks leaving the black hole, yet finishes in time for landing.
  const manager = new T.LoadingManager()
  const introStartMs = performance.now()
  let loadProgress = 0
  let loadStatus = ''
  window.setTimeout(() => {
    audio
      .prepare()
      .then((preparedClips) => {
        clipsObj = preparedClips
        void tryAudioGesture()
      })
      .catch(() => {})
  }, 400)
  loadScene(manager, (ratio, status) => {
    loadProgress = ratio
    if (status) loadStatus = status
  })
    .then((loadedScene) => {
      sceneObj = loadedScene
      hud.setIntroStatus('', false)
      if (skipIntro) enterChamber(preview)
    })
    .catch((error) => {
      console.error(error)
      const info = classifyError(error)
      tracker.setState(info.code)
      intro?.dispose()
      hud.setIntroStatus('', false)
      audio.updateIntroSound(0, false)
      hud.fail(info.message)
    })

  function frame(now: number) {
    const elapsed = Math.max(0, (now - last) / 1000)
    const dt = Math.min(0.08, elapsed)
    last = now

    if (phase === 'intro' && intro) {
      const assetsReady = Boolean(sceneObj)
      if (!assetsReady && now - introStartMs > 3500) {
        hud.setIntroStatus(loadStatus || `正在穿越虫洞 · ${Math.round(loadProgress * 100)}%`, true)
      } else {
        hud.setIntroStatus('', false)
      }
      const state = intro.update(dt, assetsReady)
      audio.updateIntroSound(state.fall, true)
      intro.render(renderer)
      if (state.done && assetsReady) enterChamber(false)
    } else if (phase === 'editing') {
      if (sceneObj && wall) {
        time += elapsed
        if (flashOpacity > 0) {
          flashOpacity = Math.max(0, flashOpacity - dt / 0.95)
          hud.setFlash(flashOpacity ** 1.6)
        }
        wall.update(Math.min(elapsed, 0.25), time)
        sceneObj.violet.intensity = 0.65 + 0.16 * Math.sin(time * 2.6)
        sceneObj.dust.rotation.y = Math.sin(time * 0.06) * 0.04
        renderer.clear()
        renderer.render(sceneObj.world, sceneObj.camera)
      }
    } else if (phase === 'playing' || phase === 'paused') {
      if (phase !== 'paused' && sceneObj && walker && wall && rig && scanner) {
        time += elapsed
        if (flashOpacity > 0) {
          flashOpacity = Math.max(0, flashOpacity - dt / 0.95)
          hud.setFlash(flashOpacity ** 1.6)
        }
        if (!document.pointerLockElement && edgeYaw !== 0) {
          walker.rotate(edgeYaw * dt * 1.45 * settings.sensitivity, 0)
        }
        walker.update(dt)
        sceneObj.camera.updateMatrixWorld(true)
        wall.update(Math.min(elapsed, 0.25), time)
        const next = rig.equipped ? wall.hit(wall.wallPoint(sceneObj.camera), target) : undefined
        if (next !== target) {
          cancel()
          target = next
          if (target) audio.play('beam_lock')
        }
        if (scan && now - scanStart >= 850) {
          const id = scan.node.id
          const prevSize = read.size
          cancel()
          read.add(id)
          tracker.update(read.size, touchMode)
          if (!preview) persist(progressKeyFor(activeWall.wallId), [...read])
          audio.play('translator_decode_done')
          if (activeWall.nodes.some((n) => n.parentId === id)) audio.play('spiral_grow')
          if (read.size === 1) audio.music(true)
          if (prevSize < activeWall.nodes.length && read.size === activeWall.nodes.length) {
            clearTimeout(completeBannerTimer)
            completeBannerTimer = window.setTimeout(() => {
              if (phase === 'playing' || phase === 'paused') {
                hud.showCompleteBanner(Boolean(document.pointerLockElement))
                refreshStats()
              }
            }, 1600)
          }
        }
        const active = pinned || target
        const isRead = !!active && (!!pinned || read.has(active.node.id))
        rig.update(Math.min(elapsed, 0.25), time, walker, active?.node, isRead, !!scan)
        scanner.update(dt, rig, sceneObj.camera, target, !!scan)
        const text = active
          ? isRead
            ? active.node.speaker + '：' + active.node.text
            : cfg.ui.unread
          : ''
        if (readout.value !== text) readout.value = text
        app.dataset.target = active?.node.id || ''
        app.dataset.scanning = String(!!scan)
        const status = [rig.equipped, !!target].join()
        if (status !== lastHud) {
          hud.mode(rig.equipped, !!target)
          lastHud = status
        }
        if (touchMode) {
          const canScan = !!target && !read.has(target.node.id) && !pinned
          hud.touchState(
            rig.equipped,
            !!target,
            canScan,
            !!scan,
            scan ? Math.min(1, (now - scanStart) / 850) : 0,
            sceneObj.torch.visible,
          )
        }
        const gauge = [walker.fuel.toFixed(3), walker.height > 0, walker.yaw.toFixed(2)].join()
        if (gauge !== lastGauge) {
          hud.gauges(walker.fuel, walker.height > 0, walker.yaw)
          lastGauge = gauge
        }
        sceneObj.violet.intensity = 0.65 + 0.16 * Math.sin(time * 2.6)
        sceneObj.dust.rotation.y = Math.sin(time * 0.06) * 0.04
        renderer.clear()
        renderer.render(sceneObj.world, sceneObj.camera)
        if (rig.equipped || sceneObj.translator.visible) {
          renderer.clearDepth()
          renderer.render(rig.world, rig.camera)
        }
      }
    }
    requestAnimationFrame(frame)
  }
  frame(performance.now())
}

run().catch((error) => {
  console.error(error)
  hud.fail(classifyError(error).message)
})
