import { asset, cfg, type Settings } from './config'
interface Clip {
  id: string
  file: string
  loop: boolean
  defaultVolume: number
}
export class AudioManager {
  private context?: AudioContext
  private effects?: GainNode
  private musicGain?: GainNode
  private player = new Audio()
  private buffers = new Map<string, { buffer: AudioBuffer; clip: Clip }>()
  private loops = new Map<string, AudioBufferSourceNode>()
  private musicOn = false
  private unlocked?: Promise<boolean>
  private lastStep = 0
  private introDrone?: { osc1: OscillatorNode; osc2: OscillatorNode; gain: GainNode; filter: BiquadFilterNode }
  private decoded = false
  constructor(private settings: Settings) {
    this.player.loop = true
    this.player.preload = 'none'
  }
  get contextRunning() {
    return this.context?.state === 'running'
  }
  get ready() {
    return this.decoded && this.context?.state === 'running'
  }
  async prepare() {
    const fetchClip = async (url: string, retries = 1): Promise<ArrayBuffer> => {
      for (let attempt = 0; attempt <= retries; attempt++) {
        const controller = new AbortController()
        const timer = window.setTimeout(() => controller.abort(), 15000)
        try {
          const r = await fetch(url, { signal: controller.signal })
          if (!r.ok) throw new Error(url)
          return await r.arrayBuffer()
        } catch (err) {
          if (attempt >= retries) throw err
        } finally {
          window.clearTimeout(timer)
        }
      }
      throw new Error(url)
    }

    const response = await fetch(asset('audio/sfx/manifest.json'))
    if (!response.ok) throw new Error('SFX manifest')
    const clips: Clip[] = await response.json()
    const settled = await Promise.allSettled(
      clips.map(async (clip) => ({
        clip,
        bytes: await fetchClip(asset('audio/sfx/' + clip.file)),
      })),
    )
    return settled
      .filter((r): r is PromiseFulfilledResult<{ clip: Clip; bytes: ArrayBuffer }> => r.status === 'fulfilled')
      .map((r) => r.value)
  }
  async unlockContext(): Promise<boolean> {
    if (!this.context) {
      const ctx = (this.context = new AudioContext())
      this.effects = ctx.createGain()
      this.musicGain = ctx.createGain()
      this.musicGain.gain.value = 0
      this.effects.connect(ctx.destination)
      this.musicGain.connect(ctx.destination)
      ctx.createMediaElementSource(this.player).connect(this.musicGain)
      this.player.src = asset(cfg.bgmUrl)
      this.volume()
    }
    if (this.context.state === 'suspended') {
      await this.context.resume().catch(() => {})
    }
    return this.context.state === 'running'
  }
  async decodeClips(files: Awaited<ReturnType<AudioManager['prepare']>>): Promise<boolean> {
    await this.unlockContext()
    const ctx = this.context
    if (!ctx) return false
    if (!this.unlocked) {
      this.unlocked = Promise.allSettled(
        files.map(async ({ clip, bytes }) => {
          this.buffers.set(clip.id, { clip, buffer: await ctx.decodeAudioData(bytes.slice(0)) })
        }),
      ).then(() => {
        this.decoded = true
        return ctx.state === 'running'
      })
    }
    await this.unlocked
    return this.contextRunning
  }
  async unlock(files: Awaited<ReturnType<AudioManager['prepare']>>) {
    await this.unlockContext()
    return this.decodeClips(files)
  }
  updateIntroSound(fall: number, active: boolean) {
    const ctx = this.context
    if (!ctx || !this.effects || ctx.state !== 'running') return
    if (!active) {
      if (this.introDrone) {
        const d = this.introDrone
        const t = ctx.currentTime
        d.gain.gain.setTargetAtTime(0, t, 0.08)
        setTimeout(() => {
          try {
            d.osc1.stop()
            d.osc2.stop()
            d.osc1.disconnect()
            d.osc2.disconnect()
            d.filter.disconnect()
            d.gain.disconnect()
          } catch {
            /* already stopped */
          }
        }, 350)
        this.introDrone = undefined
      }
      return
    }
    if (!this.introDrone) {
      const osc1 = ctx.createOscillator()
      const osc2 = ctx.createOscillator()
      const filter = ctx.createBiquadFilter()
      const gain = ctx.createGain()
      osc1.type = 'sine'
      osc2.type = 'triangle'
      osc1.frequency.value = 52
      osc2.frequency.value = 78
      filter.type = 'lowpass'
      filter.frequency.value = 130
      gain.gain.value = 0.0001
      osc1.connect(filter)
      osc2.connect(filter)
      filter.connect(gain)
      gain.connect(this.effects)
      osc1.start()
      osc2.start()
      this.introDrone = { osc1, osc2, gain, filter }
    }
    const t = ctx.currentTime
    const d = this.introDrone
    d.osc1.frequency.setTargetAtTime(52 - fall * 10, t, 0.08)
    d.osc2.frequency.setTargetAtTime(78 + fall * 26, t, 0.08)
    d.filter.frequency.setTargetAtTime(120 + fall * 320, t, 0.08)
    d.gain.gain.setTargetAtTime(0.06 + fall * 0.14, t, 0.1)
  }
  playWhiteHole() {
    const ctx = this.context
    if (!ctx || !this.effects || ctx.state !== 'running') return
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    const osc2 = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc2.type = 'sine'
    osc.frequency.setValueAtTime(340, t)
    osc.frequency.exponentialRampToValueAtTime(118, t + 0.95)
    osc2.frequency.setValueAtTime(528, t)
    osc2.frequency.exponentialRampToValueAtTime(264, t + 1.1)
    gain.gain.setValueAtTime(0.001, t)
    gain.gain.linearRampToValueAtTime(0.22, t + 0.06)
    gain.gain.exponentialRampToValueAtTime(0.0005, t + 1.2)
    osc.connect(gain)
    osc2.connect(gain)
    gain.connect(this.effects)
    osc.start(t)
    osc2.start(t)
    osc.stop(t + 1.25)
    osc2.stop(t + 1.25)
    osc.onended = () => {
      osc.disconnect()
      osc2.disconnect()
      gain.disconnect()
    }
  }
  play(id: string) {
    const item = this.buffers.get(id),
      ctx = this.context
    if (!item || !ctx || !this.effects || this.loops.has(id)) return
    const source = ctx.createBufferSource(),
      gain = ctx.createGain()
    source.buffer = item.buffer
    source.loop = item.clip.loop
    gain.gain.value = item.clip.defaultVolume
    source.connect(gain).connect(this.effects)
    if (source.loop) this.loops.set(id, source)
    source.onended = () => {
      source.disconnect()
      gain.disconnect()
    }
    source.start()
  }
  step() {
    this.lastStep = (this.lastStep + 1 + Math.floor(Math.random() * 2)) % 3
    this.play('footstep_' + (this.lastStep + 1))
  }
  stop(id: string) {
    this.loops.get(id)?.stop()
    this.loops.delete(id)
  }
  music(start: boolean) {
    if (start === this.musicOn) return
    this.musicOn = start
    if (!start) {
      this.player.pause()
      this.player.currentTime = 0
      this.volume()
      return
    }
    void this.player
      .play()
      .then(() => this.volume(2.5))
      .catch(() => {
        this.musicOn = false
      })
  }
  volume(fade = 0.08) {
    if (!this.context || !this.effects || !this.musicGain) return
    const t = this.context.currentTime,
      gain = this.musicGain.gain
    this.effects.gain.setTargetAtTime(this.settings.sounds, t, 0.015)
    gain.cancelScheduledValues(t)
    gain.setValueAtTime(gain.value, t)
    gain.linearRampToValueAtTime(
      this.musicOn && !this.settings.muted ? this.settings.music : 0,
      t + fade,
    )
  }
}
