import { cfg, type Settings } from './config'
const u = cfg.ui,
  h = cfg.hud
export const escapeHtml = (s: string) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  )
const e = escapeHtml
const key = (s: string) => '<kbd>' + e(s) + '</kbd>'
function ticks(cx: number, cy: number, r: number, count: number, a: number, b: number) {
  let lines = ''
  for (let i = 0; i < count; i++) {
    const angle = ((a + ((b - a) * i) / (count - 1)) * Math.PI) / 180,
      end = r - (i % 5 === 0 ? 7 : 3)
    lines +=
      '<path d="M ' +
      (cx + r * Math.cos(angle)) +
      ' ' +
      (cy + r * Math.sin(angle)) +
      ' L ' +
      (cx + end * Math.cos(angle)) +
      ' ' +
      (cy + end * Math.sin(angle)) +
      '"/>'
  }
  return lines
}
const compass =
  '<svg viewBox="0 0 60 60" class="crest" aria-hidden="true"><g fill="none" stroke="currentColor"><circle cx="30" cy="30" r="24" stroke-dasharray="30 5 2 4"/><circle cx="30" cy="30" r="19" opacity=".4"/><path d="M 30 4 L 32 12 M 30 49 L 30 56 M 4 30 H 11 M 49 30 H 56 M 17 40 L 29 15 L 42 40 L 30 32 Z"/><path d="M 29 15 L 30 32 L 17 40"/></g></svg>'
function instrument() {
  return (
    '<svg class="meter" viewBox="0 0 253 165"><g fill="none" stroke="currentColor"><circle cx="88" cy="78" r="56" stroke-width="1.2" opacity=".43"/><path d="M 32 83 A 57 57 0 0 1 65 27" stroke-width="12" stroke="#89e4df"/><path d="M 144 76 A 56 56 0 0 1 105 131" stroke-width="13" stroke="#354a44"/><path id="fuelArc" pathLength="100" d="M 144 76 A 56 56 0 0 1 105 131" stroke-width="11" stroke="#ccce8b"/><path d="M 159 72 A 72 72 0 0 1 102 149" stroke-width="2"/><g opacity=".64">' +
    ticks(88, 78, 73, 37, 173, 255) +
    ticks(88, 78, 66, 25, -2, 76) +
    '</g><g stroke-width="1.8" fill="#9ccbc322"><path d="M 80 58 Q 78 45 88 45 Q 99 44 98 58 L 103 64 L 111 71 L 121 81 L 118 84 L 105 79 L 99 73 L 99 88 L 96 94 L 97 120 L 92 120 L 89 97 L 86 119 L 81 119 L 82 94 L 78 88 L 79 73 L 69 81 L 58 84 L 57 81 L 70 69 Z"/></g></g><g fill="currentColor" font-family="monospace"><text x="19" y="102" font-size="13">' +
    e(h.oxygen) +
    '</text><text x="119" y="61" font-size="12">' +
    e(h.fuel) +
    '</text><text id="fuelText" x="171" y="76" font-size="11">100.0%</text></g><path fill="currentColor" d="M164 72 l8 -3 -3 4 3 3z"/></svg>'
  )
}
function globe() {
  return '<svg class="globe" viewBox="0 0 140 118"><defs><clipPath id="sphere"><circle cx="67" cy="56" r="46"/></clipPath></defs><g transform="rotate(-16 67 56)" fill="none" stroke="#94c6c4"><circle cx="67" cy="56" r="46" fill="#2a535e" fill-opacity=".77"/><g clip-path="url(#sphere)" opacity=".78"><ellipse cx="67" cy="55" rx="25" ry="48"/><ellipse cx="67" cy="56" rx="46" ry="16"/><ellipse cx="67" cy="39" rx="43" ry="11"/><ellipse cx="67" cy="78" rx="42" ry="12"/><path d="M66 9v94"/></g><path id="globeTrail" d="M23 74 Q62 112 76 61 Q72 51 65 62" stroke="#7ee4ba" stroke-width="3" stroke-dasharray="2 4"/></g><circle cx="71" cy="61" r="2.8" fill="#fff0a1"/></svg>'
}
export class Hud {
  readonly viewport: HTMLCanvasElement
  readonly whitehole: HTMLElement
  readonly pause: HTMLDialogElement
  readonly author: HTMLElement
  readonly pick: HTMLSelectElement
  readonly touchStick: HTMLElement
  readonly touchKnob: HTMLElement
  readonly touchMain: HTMLButtonElement
  readonly touchSub: HTMLButtonElement
  readonly touchTorch: HTMLButtonElement
  readonly touchMenu: HTMLButtonElement
  readonly touchHint: HTMLElement
  private touchRing: SVGCircleElement
  private touchMainLabel: HTMLElement
  private introStatus: HTMLElement
  private locationText: HTMLElement
  private pauseMeta: HTMLElement
  private pauseMetaTitle: HTMLElement
  private pauseMetaStats: HTMLElement
  private remixWallBtn: HTMLButtonElement
  private copyWallBtn: HTMLButtonElement
  private completeBanner: HTMLElement
  private completeStats: HTMLElement
  private completeLockHint: HTMLElement
  private completeRemixBtn: HTMLButtonElement
  private completeShareBtn: HTMLButtonElement
  private lastTouchKey = ''
  private lastIntroKey = ''
  private q = <E extends HTMLElement = HTMLElement>(s: string) => this.root.querySelector<E>(s)!
  constructor(
    private root: HTMLElement,
    settings: Settings,
    preview: boolean,
  ) {
    const setting = (id: string, min: number, max: number, value: number, step: number) =>
      '<label><span>' +
      e(u[id]) +
      '</span><output for="' +
      id +
      '"></output><input id="' +
      id +
      '" type="range" min="' +
      min +
      '" max="' +
      max +
      '" step="' +
      step +
      '" value="' +
      value +
      '"></label>'
    root.innerHTML = `<canvas id="world" tabindex="0" aria-label="${e(cfg.title)}"></canvas><div class="visor"></div><div class="whitehole" aria-hidden="true"></div><div class="intro-status" aria-live="polite"></div>
    <div class="wx-tip" role="status" hidden><span>检测到电脑版微信内置浏览器，可能卡顿或无法转动视角；建议点右上角「在默认浏览器中打开」</span><button type="button" class="wx-tip-close" aria-label="关闭提示">×</button></div>
    <div class="hud" hidden>${instrument()}${globe()}<div class="lower"><span>${e(h.gravityLabel)}</span><b>${e(h.gravity)}</b>
    <svg class="jet" viewBox="0 0 100 100"><circle cx="50" cy="50" r="36" fill="none" stroke="currentColor" stroke-width="4" stroke-dasharray="2 7"/><path d="M10 50h30m20 0h30M31 18l13 24m12 15 14 25M69 18 56 42M44 57 31 82" stroke="currentColor" stroke-width="2"/><path class="thrust" d="m45 32 5 -9 5 9m-10 38 5 9 5 -9M50 36v28" fill="none" stroke="currentColor" stroke-width="3"/></svg></div>
    <div class="ship">${e(h.shipLabel)} ${e(h.shipDistance)}<i>⌄</i></div><div class="reticle"></div><div class="keys"></div><div class="toast" role="status"></div>
    <div class="complete-banner" hidden role="status">
      <div class="cb-top">
        <span class="cb-title">✦ 全部挪麦笔迹已破译</span>
        <button type="button" class="cb-close" aria-label="关闭提示">×</button>
      </div>
      <div class="cb-stats" hidden></div>
      <div class="cb-lock-hint" hidden>按 <kbd>Esc</kbd> 释放光标即可点击</div>
      <div class="cb-actions">
        <button type="button" class="cb-btn primary cb-open-editor">刻写我的文字墙</button>
        <button type="button" class="cb-btn cb-remix" hidden>再刻一面</button>
        <button type="button" class="cb-btn cb-share" hidden>分享此墙</button>
      </div>
    </div>
    <div class="touch-ui"><div class="t-top-actions"><button type="button" class="t-pill t-torch">手电</button><button type="button" class="t-pill t-menu">菜单</button></div>
    <div class="touch-hint">单指划动转视角 · 左摇杆移动</div>
    <div class="t-stick" aria-label="移动摇杆"><div class="t-knob"></div></div>
    <div class="t-actions"><button type="button" class="t-sub">跳跃</button><button type="button" class="t-main"><svg class="t-ring" viewBox="0 0 80 80"><circle class="t-ring-bg" cx="40" cy="40" r="36"/><circle class="t-ring-fill" cx="40" cy="40" r="36" pathLength="100"/></svg><span class="t-main-label">装备翻译器</span></button></div></div></div>
    <section class="fatal" hidden><div class="entry"><p class="dedication"></p><button class="enter"><span>${e(u.retry)}</span><i aria-hidden="true">↻</i></button></div></section>
    <dialog class="pause"><div class="location">${compass}<span class="location-text">${e(cfg.location)}</span></div><h2>${e(u.pause)}</h2>
    <div class="pause-wall-meta" hidden>
      <div class="pwm-row"><span class="pwm-badge">自定义遗迹墙</span><strong class="pwm-title"></strong></div>
      <div class="pwm-stats" hidden></div>
      <a class="pwm-back" href="./">← 返回原版遗迹</a>
    </div>
    <fieldset><legend>${e(u.settings)}</legend>${setting('sensitivity', 0.3, 2.5, settings.sensitivity, 0.05)}${setting('music', 0, 1, settings.music, 0.01)}${setting('sounds', 0, 1, settings.sounds, 0.01)}</fieldset>
    <div class="pause-create-row">
      <button type="button" class="btn-outline open-editor">刻写我的文字墙</button>
      <button type="button" class="btn-outline remix-wall" hidden>基于此墙再刻一面</button>
      <button type="button" class="btn-outline copy-wall" hidden>复制此墙链接</button>
    </div>
    <div class="actions"><button class="resume">${e(u.resume)}</button><button class="reset">${e(u.reset)}</button></div></dialog>
    <div class="author" hidden><label>${e(u.preview)} <select aria-label="${e(u.preview)}"><option value="">${e(u.free)}</option></select></label><button>${e(u.allRead)}</button></div>`
    this.viewport = this.q('#world')
    this.whitehole = this.q('.whitehole')
    this.pause = this.q('dialog')
    this.author = this.q('.author')
    this.pick = this.q('select')
    this.touchStick = this.q('.t-stick')
    this.touchKnob = this.q('.t-knob')
    this.touchMain = this.q<HTMLButtonElement>('.t-main')
    this.touchSub = this.q<HTMLButtonElement>('.t-sub')
    this.touchTorch = this.q<HTMLButtonElement>('.t-torch')
    this.touchMenu = this.q<HTMLButtonElement>('.t-menu')
    this.touchHint = this.q('.touch-hint')
    this.touchRing = this.root.querySelector<SVGCircleElement>('.t-ring-fill')!
    this.touchMainLabel = this.q('.t-main-label')
    this.introStatus = this.q('.intro-status')
    this.locationText = this.q('.location-text')
    this.pauseMeta = this.q('.pause-wall-meta')
    this.pauseMetaTitle = this.q('.pwm-title')
    this.pauseMetaStats = this.q('.pwm-stats')
    this.remixWallBtn = this.q<HTMLButtonElement>('.remix-wall')
    this.copyWallBtn = this.q<HTMLButtonElement>('.copy-wall')
    this.completeBanner = this.q('.complete-banner')
    this.completeStats = this.q('.cb-stats')
    this.completeLockHint = this.q('.cb-lock-hint')
    this.completeRemixBtn = this.q<HTMLButtonElement>('.cb-remix')
    this.completeShareBtn = this.q<HTMLButtonElement>('.cb-share')
    this.q('.cb-close').addEventListener('click', () => this.hideCompleteBanner())
    if (preview)
      for (const n of cfg.nodes) this.pick.add(new Option(n.id + ' · ' + n.text.slice(0, 12), n.id))
    for (const input of root.querySelectorAll<HTMLInputElement>('input')) {
      const update = () => {
        const o = input.parentElement!.querySelector('output')!
        o.textContent =
          input.id === 'sensitivity'
            ? Number(input.value).toFixed(2) + '×'
            : Math.round(+input.value * 100) + '%'
      }
      input.oninput = update
      update()
    }
  }
  bind(selector: string, fn: () => void) {
    this.q(selector).addEventListener('click', fn)
  }
  settingsChanged(fn: (name: 'sensitivity' | 'music' | 'sounds', v: number) => void) {
    this.root
      .querySelectorAll<HTMLInputElement>('input')
      .forEach((i) => i.addEventListener('input', () => fn(i.id as 'music', +i.value)))
  }
  fail(message: string) {
    const fatal = this.q('.fatal')
    fatal.hidden = false
    this.q('.fatal .dedication').textContent = message
    this.q('.fatal .enter').onclick = () => location.reload()
  }
  enter(preview: boolean) {
    const hud = this.q('.hud')
    hud.hidden = false
    requestAnimationFrame(() => hud.classList.add('visible'))
    this.author.hidden = !preview
  }
  setFlash(opacity: number) {
    this.whitehole.style.opacity = String(Math.max(0, Math.min(1, opacity)))
  }
  setIntroStatus(text: string, visible: boolean) {
    const k = visible ? text : ''
    if (k === this.lastIntroKey) return
    this.lastIntroKey = k
    this.introStatus.textContent = text
    this.introStatus.classList.toggle('visible', visible)
  }
  showDesktopWechatTip() {
    const tip = this.q('.wx-tip')
    tip.hidden = false
    this.q('.wx-tip-close').onclick = () => {
      tip.hidden = true
    }
  }
  setTouch(yes: boolean) {
    this.root.classList.toggle('touch', yes)
  }
  hideTouchHint() {
    this.touchHint.classList.add('gone')
  }
  touchState(
    equipped: boolean,
    locked: boolean,
    canScan: boolean,
    scanning: boolean,
    progress: number,
    torchOn: boolean,
  ) {
    if (scanning) {
      this.touchRing.style.strokeDashoffset = String(
        100 - Math.max(0, Math.min(1, progress)) * 100,
      )
    }
    const key = [equipped, locked, canScan, scanning, torchOn].join()
    if (key === this.lastTouchKey) return
    this.lastTouchKey = key
    if (!scanning) this.touchRing.style.strokeDashoffset = '100'
    this.touchMainLabel.textContent = equipped
      ? scanning
        ? '破译中'
        : canScan
          ? '按住翻译'
          : '瞄准文字'
      : '装备'
    this.touchMain.classList.toggle('ready', !equipped || canScan)
    this.touchMain.classList.toggle('scanning', scanning)
    this.touchMain.classList.toggle('equipped', equipped)
    this.touchSub.textContent = equipped ? '收起' : '跳跃'
    this.touchTorch.classList.toggle('active', torchOn)
  }
  mode(equipped: boolean, locked: boolean) {
    this.root.classList.toggle('equipped', equipped)
    this.root.classList.toggle('locked', locked)
    const row = (text: string, k: string, note = '') =>
      '<div>' + e(text) + ' ' + key(k) + (note ? ' <strong>' + e(note) + '</strong>' : '') + '</div>'
    this.q('.keys').innerHTML = equipped
      ? row(u.stow, 'Q / ' + u.right) + row(u.translate, u.left, u.hold)
      : row(u.equip, 'E') + row(u.flashlight, 'F')
  }
  gauges(fuel: number, jump: boolean, yaw: number) {
    this.q('#fuelText').textContent = (fuel * 100).toFixed(1) + '%'
    this.q('#fuelArc').setAttribute('stroke-dasharray', fuel * 100 + ' 100')
    this.root.classList.toggle('jump', jump)
    this.q('#globeTrail').setAttribute('transform', 'rotate(' + yaw * 12 + ' 67 56)')
  }
  notice(text: string) {
    const n = this.q('.toast')
    n.textContent = text
    n.animate([{ opacity: 1 }, { opacity: 1, offset: 0.65 }, { opacity: 0 }], {
      duration: 1600,
      fill: 'forwards',
    })
  }
  setWallMeta(meta: { title: string; location: string; isCustom: boolean; allowRemix: boolean }) {
    this.locationText.textContent = meta.location
    this.pauseMeta.hidden = !meta.isCustom
    this.pauseMetaTitle.textContent = meta.title
    this.remixWallBtn.hidden = !(meta.isCustom && meta.allowRemix)
    this.copyWallBtn.hidden = !meta.isCustom
    this.completeRemixBtn.hidden = !(meta.isCustom && meta.allowRemix)
    this.completeShareBtn.hidden = !meta.isCustom
    if (!meta.isCustom) {
      this.pauseMetaStats.hidden = true
      this.completeStats.hidden = true
    }
  }
  setWallStats(text: string) {
    const show = Boolean(text)
    this.pauseMetaStats.textContent = text
    this.pauseMetaStats.hidden = !show
    this.completeStats.textContent = text
    this.completeStats.hidden = !show
  }
  showCompleteBanner(locked: boolean) {
    this.completeBanner.hidden = false
    this.completeLockHint.hidden = !locked
  }
  updateCompleteBannerLock(locked: boolean) {
    if (!this.completeBanner.hidden) {
      this.completeLockHint.hidden = !locked
    }
  }
  hideCompleteBanner() {
    this.completeBanner.hidden = true
  }
  refreshPreviewOptions(nodes: { id: string; text: string }[]) {
    this.pick.length = 1
    for (const n of nodes) this.pick.add(new Option(n.id + ' · ' + n.text.slice(0, 12), n.id))
    this.pick.value = ''
  }
  setHudHidden(hidden: boolean) {
    this.q('.hud').classList.toggle('editor-hidden', hidden)
  }
}
