import { orderedNodes, type WallNode } from './config'
import { fetchWallStats } from './telemetry'
import {
  cloneNodes,
  decodeWall,
  encodeWall,
  getWallTemplates,
  loadWallHistory,
  removeWallHistory,
  saveDraft,
  saveWallHistory,
  type CustomWallData,
  type WallHistoryItem,
} from './wallCodec'

export interface EditorCallbacks {
  onChange: (data: CustomWallData, selectedId: string | null) => void
  onSelectNode: (id: string | null) => void
  onInsetChange: (inset: { left: number; bottom: number }) => void
  onPreviewPlay: (
    data: CustomWallData,
    encodedInfo: { encoded: string; wallId: string; url: string } | null,
  ) => void
  onClose: () => void
  onOpenUrl: (url: string) => void
  onNotice: (text: string) => void
}

function esc(s: string): string {
  return String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  )
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* Fallback below. */
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.left = '-9999px'
    ta.style.top = '0'
    ta.setAttribute('readonly', '')
    document.body.appendChild(ta)
    ta.select()
    ta.setSelectionRange(0, text.length)
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch {
    return false
  }
}

function buildDepthMap(nodes: WallNode[]): Map<string, number> {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const depth = new Map<string, number>()
  const get = (id: string): number => {
    const cached = depth.get(id)
    if (cached !== undefined) return cached
    const n = byId.get(id)
    const d = !n || n.parentId === null ? 0 : get(n.parentId) + 1
    depth.set(id, d)
    return d
  }
  for (const n of nodes) get(n.id)
  return depth
}

function collectDescendants(nodes: WallNode[], rootId: string): Set<string> {
  const result = new Set<string>()
  const stack = [rootId]
  while (stack.length) {
    const cur = stack.pop()!
    for (const n of nodes) {
      if (n.parentId === cur && !result.has(n.id)) {
        result.add(n.id)
        stack.push(n.id)
      }
    }
  }
  return result
}

function renderCrtHtml(node: WallNode | undefined): string {
  if (!node) return '<span class="we-crt-empty">点击下方任意分枝开始刻写</span>'
  const full = `${node.speaker || '留信的挪麦人'}：${node.text || '…'}`
  const words = [...node.highlights].filter(Boolean).sort((a, b) => b.length - a.length)
  if (!words.length) return esc(full)
  let out = ''
  for (let i = 0; i < full.length; ) {
    const hit = words.find((w) => full.startsWith(w, i))
    if (hit) {
      out += `<mark>${esc(hit)}</mark>`
      i += hit.length
    } else {
      out += esc(full[i])
      i++
    }
  }
  return out
}

function formatDate(ms: number): string {
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(ms))
  } catch {
    return ''
  }
}

export class WallEditor {
  readonly el: HTMLElement
  private isOpen = false
  private tab: 'edit' | 'history' = 'edit'
  private mobileCollapsed = false
  private data: CustomWallData
  private selectedId: string | null = null
  private metaOpen = false
  private lastShare: { encoded: string; wallId: string; url: string } | null = null
  private errorMsg = ''
  private nextSeq = 1
  private templates = getWallTemplates()
  private statsCache = new Map<string, string>()

  private bodyEl: HTMLElement
  private footerEl: HTMLElement
  private foldBtn: HTMLButtonElement
  private resizeHandler = () => {
    if (this.isOpen) this.emitInset()
  }

  constructor(
    parent: HTMLElement,
    private callbacks: EditorCallbacks,
  ) {
    this.data = this.templates[0].data
    this.selectedId = this.data.nodes[0]?.id ?? null

    this.el = document.createElement('aside')
    this.el.className = 'wall-editor'
    this.el.hidden = true
    this.el.setAttribute('aria-label', '挪麦文字墙编辑器')
    this.el.innerHTML = `
      <div class="we-header">
        <div class="we-head-left">
          <span class="we-sigil" aria-hidden="true">▽</span>
          <div class="we-titles">
            <strong>刻写我的文字墙</strong>
            <span class="we-sub">实时预览 · 纯链接分享</span>
          </div>
        </div>
        <div class="we-head-actions">
          <button type="button" class="we-btn-ghost we-fold-btn">收起看全墙</button>
          <button type="button" class="we-btn-icon we-close-btn" aria-label="关闭编辑器">×</button>
        </div>
      </div>
      <div class="we-tabs" role="tablist">
        <button type="button" class="we-tab active" data-tab="edit" role="tab" aria-selected="true">刻写文字墙</button>
        <button type="button" class="we-tab" data-tab="history" role="tab" aria-selected="false">我的刻写记录</button>
      </div>
      <div class="we-body"></div>
      <div class="we-footer"></div>
    `

    this.bodyEl = this.el.querySelector('.we-body')!
    this.footerEl = this.el.querySelector('.we-footer')!
    this.foldBtn = this.el.querySelector('.we-fold-btn')!

    // Isolate all input inside the editor from the 3D camera & game hotkeys
    for (const evtName of ['pointerdown', 'mousedown', 'wheel', 'touchstart', 'keydown', 'keyup']) {
      this.el.addEventListener(evtName, (ev) => ev.stopPropagation())
    }

    this.el.querySelector('.we-close-btn')!.addEventListener('click', () => {
      this.callbacks.onClose()
    })

    this.foldBtn.addEventListener('click', () => {
      this.mobileCollapsed = !this.mobileCollapsed
      this.el.classList.toggle('collapsed', this.mobileCollapsed)
      this.foldBtn.textContent = this.mobileCollapsed ? '展开编辑' : '收起看全墙'
      this.emitInset()
    })

    this.el.querySelectorAll<HTMLButtonElement>('.we-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = btn.dataset.tab as 'edit' | 'history'
        if (t === this.tab) return
        this.tab = t
        this.render()
        if (t === 'history') this.loadHistoryStats()
      })
    })

    parent.append(this.el)
    window.addEventListener('resize', this.resizeHandler)
  }

  get openState() {
    return this.isOpen
  }

  getCurrentData(): CustomWallData {
    return {
      title: this.data.title,
      location: this.data.location,
      allowRemix: this.data.allowRemix,
      nodes: cloneNodes(this.data.nodes),
    }
  }

  getSelectedId(): string | null {
    return this.selectedId
  }

  open(initial: CustomWallData, opts?: { tab?: 'edit' | 'history' }) {
    this.isOpen = true
    this.tab = opts?.tab ?? 'edit'
    this.mobileCollapsed = false
    this.lastShare = null
    this.errorMsg = ''
    this.el.classList.remove('collapsed')
    this.foldBtn.textContent = '收起看全墙'
    this.data = {
      title: initial.title,
      location: initial.location,
      allowRemix: initial.allowRemix,
      nodes: cloneNodes(initial.nodes),
    }
    this.normalizeIds()
    this.selectedId = this.data.nodes[0]?.id ?? null
    this.el.hidden = false
    this.render()
    requestAnimationFrame(() => this.emitInset())
    if (this.tab === 'history') this.loadHistoryStats()
    this.callbacks.onChange(this.getCurrentData(), this.selectedId)
  }

  close() {
    if (!this.isOpen) return
    this.isOpen = false
    this.el.hidden = true
    this.callbacks.onInsetChange({ left: 0, bottom: 0 })
  }

  private normalizeIds() {
    let maxIdx = 0
    for (const n of this.data.nodes) {
      const m = n.id.match(/(\d+)$/)
      if (m) maxIdx = Math.max(maxIdx, Number(m[1]))
    }
    this.nextSeq = maxIdx + 1
  }

  private emitInset() {
    if (!this.isOpen) {
      this.callbacks.onInsetChange({ left: 0, bottom: 0 })
      return
    }
    const mobile = window.innerWidth < 860
    if (mobile) {
      this.callbacks.onInsetChange({ left: 0, bottom: this.el.offsetHeight || 0 })
    } else {
      this.callbacks.onInsetChange({ left: this.el.offsetWidth || 0, bottom: 0 })
    }
  }

  private syncAndSave(rebuildWall = true) {
    saveDraft(this.getCurrentData())
    if (rebuildWall) {
      this.callbacks.onChange(this.getCurrentData(), this.selectedId)
    }
  }

  private ordered(): WallNode[] {
    try {
      return orderedNodes(this.data.nodes)
    } catch {
      return this.data.nodes
    }
  }

  private getNode(id: string | null): WallNode | undefined {
    return this.data.nodes.find((n) => n.id === id)
  }

  private updateCrtPreview() {
    const crt = this.bodyEl.querySelector('.we-crt-text')
    if (crt) {
      crt.innerHTML = renderCrtHtml(this.getNode(this.selectedId))
    }
  }

  private render() {
    this.el.querySelectorAll<HTMLButtonElement>('.we-tab').forEach((btn) => {
      const active = btn.dataset.tab === this.tab
      btn.classList.toggle('active', active)
      btn.setAttribute('aria-selected', String(active))
    })

    if (this.tab === 'edit') {
      this.renderEditTab()
      this.renderEditFooter()
    } else {
      this.renderHistoryTab()
      this.footerEl.innerHTML = `
        <div class="we-footer-row">
          <button type="button" class="we-btn-primary" data-action="back-edit">返回刻写文字墙</button>
        </div>
      `
      this.footerEl.querySelector('[data-action="back-edit"]')?.addEventListener('click', () => {
        this.tab = 'edit'
        this.render()
      })
    }
  }

  private renderEditTab() {
    const nodes = this.ordered()
    const depthMap = buildDepthMap(nodes)
    const activeNode = this.getNode(this.selectedId) ?? nodes[0]
    if (activeNode) this.selectedId = activeNode.id

    const templateButtons = this.templates
      .map(
        (t) =>
          `<button type="button" class="we-tpl-btn" data-tpl="${esc(t.id)}" title="${esc(t.desc)}">${esc(t.name)}</button>`,
      )
      .join('')

    const nodeCards = nodes
      .map((node, idx) => {
        const depth = depthMap.get(node.id) ?? 0
        const isRoot = node.parentId === null
        const expanded = node.id === this.selectedId
        const indentPx = Math.min(depth, 5) * 14
        const marker = isRoot ? '▽' : '└'
        const preview = node.text.trim() || '（空文字，点击填写）'
        const badges = [
          node.gold ? '<span class="we-badge gold">金色</span>' : '',
          node.highlights.length
            ? `<span class="we-badge orange">${node.highlights.length} 高亮</span>`
            : '',
        ].join('')

        if (!expanded) {
          return `
            <div class="we-node" data-id="${esc(node.id)}" style="--indent:${indentPx}px">
              <button type="button" class="we-node-head" data-select="${esc(node.id)}">
                <span class="we-marker">${marker}</span>
                <span class="we-node-idx">#${idx + 1}</span>
                <span class="we-node-preview">${esc(preview)}</span>
                <span class="we-badges">${badges}</span>
              </button>
            </div>
          `
        }

        const descendants = collectDescendants(nodes, node.id)
        const parentOptions = nodes
          .filter((cand) => cand.id !== node.id && !descendants.has(cand.id))
          .map((cand) => {
            const label = cand.text.trim().slice(0, 14) || cand.id
            return `<option value="${esc(cand.id)}" ${cand.id === node.parentId ? 'selected' : ''}>${esc(label)}</option>`
          })
          .join('')

        const siblings = nodes.filter((n) => n.parentId === node.parentId)
        const sibIdx = siblings.findIndex((n) => n.id === node.id)
        const canUp = !isRoot && sibIdx > 0
        const canDown = !isRoot && sibIdx >= 0 && sibIdx < siblings.length - 1
        const canDelete = !isRoot && nodes.length > 4
        const canAddChild = nodes.length < 15

        const hlChips = node.highlights
          .map(
            (word, wi) =>
              `<span class="we-hl-chip">${esc(word)}<button type="button" data-rm-hl="${wi}" aria-label="移除高亮 ${esc(word)}">×</button></span>`,
          )
          .join('')

        const textLen = node.text.length
        const softHint = textLen > 90 ? '<span class="we-hint-warn">字数较多，CRT 屏幕会自动缩小字号</span>' : ''

        return `
          <div class="we-node expanded ${node.gold ? 'is-gold' : ''}" data-id="${esc(node.id)}" style="--indent:${indentPx}px">
            <button type="button" class="we-node-head" data-select="${esc(node.id)}">
              <span class="we-marker">${marker}</span>
              <span class="we-node-idx">#${idx + 1}${isRoot ? ' · 起点' : ''}</span>
              <span class="we-node-preview">${esc(node.speaker || '留信的挪麦人')}</span>
              <span class="we-badges">${badges}</span>
            </button>
            <div class="we-node-body">
              ${
                isRoot
                  ? ''
                  : `<label class="we-field">
                      <span>挂接父分枝</span>
                      <select data-field="parentId">${parentOptions}</select>
                    </label>`
              }
              <div class="we-row-2">
                <label class="we-field">
                  <span>署名</span>
                  <input type="text" data-field="speaker" maxlength="16" value="${esc(node.speaker)}" placeholder="如：留信的挪麦人" />
                </label>
                <div class="we-field we-toggle-wrap">
                  <span>笔迹色彩</span>
                  <label class="we-toggle">
                    <input type="checkbox" data-field="gold" ${node.gold ? 'checked' : ''} />
                    <span>金色特别笔迹</span>
                  </label>
                </div>
              </div>
              <label class="we-field">
                <div class="we-label-row">
                  <span>正文</span>
                  <span class="we-counter">${textLen}/140</span>
                </div>
                <textarea data-field="text" maxlength="140" rows="3" placeholder="在这里刻下你的话语…">${esc(node.text)}</textarea>
                ${softHint}
              </label>
              <div class="we-field">
                <div class="we-label-row">
                  <span>橙色高亮词（${node.highlights.length}/8）</span>
                  <button type="button" class="we-btn-mini" data-action="hl-selection">标亮选中文字</button>
                </div>
                <div class="we-hl-list">${hlChips || '<span class="we-hl-empty">暂无高亮词</span>'}</div>
                <div class="we-hl-add">
                  <input type="text" data-role="hl-input" maxlength="24" placeholder="输入正文中出现的词语" />
                  <button type="button" class="we-btn-mini" data-action="add-hl">+ 添加</button>
                </div>
              </div>
              <div class="we-node-actions">
                <button type="button" class="we-btn-mini primary" data-action="add-child" ${canAddChild ? '' : 'disabled'}>+ 添加子分枝</button>
                <button type="button" class="we-btn-mini" data-action="move-up" ${canUp ? '' : 'disabled'}>上移</button>
                <button type="button" class="we-btn-mini" data-action="move-down" ${canDown ? '' : 'disabled'}>下移</button>
                <button type="button" class="we-btn-mini danger" data-action="delete" ${canDelete ? '' : 'disabled'}>删除</button>
              </div>
            </div>
          </div>
        `
      })
      .join('')

    const shareHtml = this.lastShare
      ? `
        <div class="we-share-card">
          <div class="we-share-head">
            <strong>分享链接已生成</strong>
            <span class="we-len-badge">${this.lastShare.url.length} 字符</span>
          </div>
          <input type="text" class="we-share-url" readonly value="${esc(this.lastShare.url)}" />
          <div class="we-share-actions">
            <button type="button" class="we-btn-mini primary" data-action="copy-url">复制链接</button>
            <button type="button" class="we-btn-mini" data-action="copy-text">复制分享文案</button>
            <button type="button" class="we-btn-mini" data-action="play-shared">亲自试玩此墙</button>
          </div>
        </div>
      `
      : ''

    this.bodyEl.innerHTML = `
      <section class="we-section">
        <div class="we-sec-title">快捷模板</div>
        <div class="we-tpl-row">${templateButtons}</div>
      </section>

      <details class="we-meta" ${this.metaOpen ? 'open' : ''}>
        <summary>遗迹标题、坐标与二创设置</summary>
        <div class="we-meta-body">
          <label class="we-field">
            <span>遗迹标题</span>
            <input type="text" data-meta="title" maxlength="28" value="${esc(this.data.title)}" />
          </label>
          <label class="we-field">
            <span>地点坐标</span>
            <input type="text" data-meta="location" maxlength="32" value="${esc(this.data.location)}" />
          </label>
          <div class="we-meta-row">
            <label class="we-toggle">
              <input type="checkbox" data-meta="allowRemix" ${this.data.allowRemix ? 'checked' : ''} />
              <span>允许读者「再刻一面」二创</span>
            </label>
            <button type="button" class="we-btn-mini" data-action="unify-speaker">统一署名</button>
          </div>
        </div>
      </details>

      <section class="we-crt" aria-label="翻译器屏幕预览">
        <div class="we-crt-label">CRT 翻译器预览</div>
        <div class="we-crt-text">${renderCrtHtml(activeNode)}</div>
      </section>

      <section class="we-section">
        <div class="we-sec-row">
          <span class="we-sec-title">挪麦笔迹树（${nodes.length} / 15 支）</span>
          <span class="we-sec-tip">点击分枝在石壁上高亮定位</span>
        </div>
        <div class="we-tree">${nodeCards}</div>
      </section>

      ${shareHtml}
    `

    this.bindEditEvents()
  }

  private renderEditFooter() {
    const emptyCount = this.data.nodes.filter((n) => !n.text.trim()).length
    const warn = this.errorMsg || (emptyCount ? `还有 ${emptyCount} 段文字为空，请填写后再生成链接` : '')
    this.footerEl.innerHTML = `
      ${warn ? `<div class="we-error" role="alert">${esc(warn)}</div>` : ''}
      <div class="we-footer-row">
        <button type="button" class="we-btn-secondary" data-action="preview-play">3D 试玩预览</button>
        <button type="button" class="we-btn-primary" data-action="generate">生成并复制分享链接</button>
      </div>
    `
    this.footerEl.querySelector('[data-action="preview-play"]')?.addEventListener('click', () => {
      this.errorMsg = ''
      let encodedInfo: { encoded: string; wallId: string; url: string } | null = null
      try {
        encodedInfo = encodeWall(this.data)
      } catch (err) {
        this.errorMsg = err instanceof Error ? err.message : '请检查文字墙内容'
        this.renderEditFooter()
        return
      }
      this.callbacks.onPreviewPlay(this.getCurrentData(), encodedInfo)
    })

    this.footerEl.querySelector('[data-action="generate"]')?.addEventListener('click', async () => {
      this.errorMsg = ''
      let result: { encoded: string; wallId: string; url: string }
      try {
        result = encodeWall(this.data)
      } catch (err) {
        this.errorMsg = err instanceof Error ? err.message : '请检查文字墙内容'
        this.renderEditFooter()
        return
      }
      this.lastShare = result
      saveWallHistory({
        wallId: result.wallId,
        title: this.data.title.trim() || '遗迹文字墙',
        location: this.data.location.trim() || '木炉星卫星 ／ 眼信号定位器',
        nodeCount: this.data.nodes.length,
        url: result.url,
        createdAt: Date.now(),
      })
      const copied = await copyText(result.url)
      this.callbacks.onNotice(
        copied ? '已生成并复制专属分享链接' : '链接已生成，请点击下方复制',
      )
      this.render()
      this.bodyEl.scrollTop = this.bodyEl.scrollHeight
    })
  }

  private bindEditEvents() {
    // Template buttons
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-tpl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tpl = this.templates.find((t) => t.id === btn.dataset.tpl)
        if (!tpl) return
        this.data = {
          title: tpl.data.title,
          location: tpl.data.location,
          allowRemix: tpl.data.allowRemix,
          nodes: cloneNodes(tpl.data.nodes),
        }
        this.normalizeIds()
        this.selectedId = this.data.nodes[0]?.id ?? null
        this.lastShare = null
        this.errorMsg = ''
        this.syncAndSave(true)
        this.render()
        this.callbacks.onNotice(`已切换为「${tpl.name}」模板`)
      })
    })

    // Metadata collapsible
    const metaDetails = this.bodyEl.querySelector<HTMLDetailsElement>('.we-meta')
    metaDetails?.addEventListener('toggle', () => {
      this.metaOpen = metaDetails.open
    })

    this.bodyEl.querySelector<HTMLInputElement>('[data-meta="title"]')?.addEventListener('input', (ev) => {
      this.data.title = (ev.target as HTMLInputElement).value
      this.lastShare = null
      this.syncAndSave(false)
    })
    this.bodyEl.querySelector<HTMLInputElement>('[data-meta="location"]')?.addEventListener('input', (ev) => {
      this.data.location = (ev.target as HTMLInputElement).value
      this.lastShare = null
      this.syncAndSave(false)
    })
    this.bodyEl.querySelector<HTMLInputElement>('[data-meta="allowRemix"]')?.addEventListener('change', (ev) => {
      this.data.allowRemix = (ev.target as HTMLInputElement).checked
      this.lastShare = null
      this.syncAndSave(false)
    })
    this.bodyEl.querySelector('[data-action="unify-speaker"]')?.addEventListener('click', () => {
      const cur = this.getNode(this.selectedId)
      const name = (cur?.speaker || '').trim()
      if (!name) {
        this.callbacks.onNotice('请先在当前分枝填写署名')
        return
      }
      for (const n of this.data.nodes) n.speaker = name
      this.lastShare = null
      this.syncAndSave(false)
      this.render()
      this.callbacks.onNotice(`已将全部 ${this.data.nodes.length} 支署名统一为「${name}」`)
    })

    // Select node card
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-select]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.select!
        if (this.selectedId === id) return
        this.selectedId = id
        this.callbacks.onSelectNode(id)
        this.renderEditTab()
      })
    })

    // Active node controls
    const active = this.getNode(this.selectedId)
    if (active) {
      this.bodyEl.querySelector<HTMLSelectElement>('[data-field="parentId"]')?.addEventListener('change', (ev) => {
        const nextParent = (ev.target as HTMLSelectElement).value
        const desc = collectDescendants(this.data.nodes, active.id)
        if (!nextParent || nextParent === active.id || desc.has(nextParent)) return
        active.parentId = nextParent
        this.lastShare = null
        this.syncAndSave(true)
        this.renderEditTab()
      })

      this.bodyEl.querySelector<HTMLInputElement>('[data-field="speaker"]')?.addEventListener('input', (ev) => {
        active.speaker = (ev.target as HTMLInputElement).value
        this.lastShare = null
        this.syncAndSave(false)
        this.updateCrtPreview()
        const headPreview = this.bodyEl.querySelector('.we-node.expanded .we-node-preview')
        if (headPreview) headPreview.textContent = active.speaker || '留信的挪麦人'
      })

      this.bodyEl.querySelector<HTMLInputElement>('[data-field="gold"]')?.addEventListener('change', (ev) => {
        active.gold = (ev.target as HTMLInputElement).checked || undefined
        this.lastShare = null
        this.syncAndSave(true)
        this.renderEditTab()
      })

      const textarea = this.bodyEl.querySelector<HTMLTextAreaElement>('[data-field="text"]')
      textarea?.addEventListener('input', () => {
        active.text = textarea.value
        this.lastShare = null
        this.errorMsg = ''
        this.syncAndSave(false)
        this.updateCrtPreview()
        const counter = this.bodyEl.querySelector('.we-node.expanded .we-counter')
        if (counter) counter.textContent = `${active.text.length}/140`
        this.renderEditFooter()
      })

      // Highlight chips removal
      this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-rm-hl]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = Number(btn.dataset.rmHl)
          active.highlights.splice(idx, 1)
          this.lastShare = null
          this.syncAndSave(false)
          this.renderEditTab()
        })
      })

      const addHighlight = (raw: string) => {
        const word = raw.trim().slice(0, 24)
        if (!word) return
        if (!active.text.includes(word)) {
          this.callbacks.onNotice('高亮词必须出现在本段正文中')
          return
        }
        if (active.highlights.includes(word)) {
          this.callbacks.onNotice('该词已在高亮列表中')
          return
        }
        if (active.highlights.length >= 8) {
          this.callbacks.onNotice('每段最多添加 8 个高亮词')
          return
        }
        active.highlights.push(word)
        this.lastShare = null
        this.syncAndSave(false)
        this.renderEditTab()
      }

      this.bodyEl.querySelector('[data-action="add-hl"]')?.addEventListener('click', () => {
        const input = this.bodyEl.querySelector<HTMLInputElement>('[data-role="hl-input"]')
        if (!input) return
        addHighlight(input.value)
      })

      this.bodyEl.querySelector<HTMLInputElement>('[data-role="hl-input"]')?.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') {
          ev.preventDefault()
          addHighlight((ev.target as HTMLInputElement).value)
        }
      })

      this.bodyEl.querySelector('[data-action="hl-selection"]')?.addEventListener('click', () => {
        if (!textarea) return
        const start = textarea.selectionStart ?? 0
        const end = textarea.selectionEnd ?? 0
        if (end <= start) {
          this.callbacks.onNotice('请先在正文框内拖动选中要标亮的词语')
          return
        }
        addHighlight(textarea.value.slice(start, end))
      })

      // Add child branch
      this.bodyEl.querySelector('[data-action="add-child"]')?.addEventListener('click', () => {
        if (this.data.nodes.length >= 15) return
        const newId = `c${this.nextSeq++}`
        this.data.nodes.push({
          id: newId,
          parentId: active.id,
          speaker: active.speaker || '留信的挪麦人',
          text: '写下新的螺旋笔迹…',
          highlights: [],
        })
        this.selectedId = newId
        this.lastShare = null
        this.syncAndSave(true)
        this.render()
        const newCard = this.bodyEl.querySelector(`[data-id="${newId}"]`)
        newCard?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      })

      // Move up / down among siblings
      const moveSibling = (dir: -1 | 1) => {
        if (active.parentId === null) return
        const sibIndices = this.data.nodes
          .map((n, i) => (n.parentId === active.parentId ? i : -1))
          .filter((i) => i >= 0)
        const pos = sibIndices.indexOf(this.data.nodes.findIndex((n) => n.id === active.id))
        const swapPos = pos + dir
        if (pos < 0 || swapPos < 0 || swapPos >= sibIndices.length) return
        const a = sibIndices[pos]
        const b = sibIndices[swapPos]
        const tmp = this.data.nodes[a]
        this.data.nodes[a] = this.data.nodes[b]
        this.data.nodes[b] = tmp
        this.lastShare = null
        this.syncAndSave(true)
        this.renderEditTab()
      }
      this.bodyEl.querySelector('[data-action="move-up"]')?.addEventListener('click', () => moveSibling(-1))
      this.bodyEl.querySelector('[data-action="move-down"]')?.addEventListener('click', () => moveSibling(1))

      // Delete node (re-parent direct children to deleted node's parent)
      this.bodyEl.querySelector('[data-action="delete"]')?.addEventListener('click', () => {
        if (active.parentId === null || this.data.nodes.length <= 4) return
        const fallbackParent = active.parentId
        for (const n of this.data.nodes) {
          if (n.parentId === active.id) n.parentId = fallbackParent
        }
        this.data.nodes = this.data.nodes.filter((n) => n.id !== active.id)
        this.selectedId = fallbackParent
        this.lastShare = null
        this.syncAndSave(true)
        this.render()
      })
    }

    // Share card actions
    if (this.lastShare) {
      const share = this.lastShare
      this.bodyEl.querySelector('[data-action="copy-url"]')?.addEventListener('click', async () => {
        const ok = await copyText(share.url)
        this.callbacks.onNotice(ok ? '链接已复制到剪贴板' : '请手动全选输入框复制')
      })
      this.bodyEl.querySelector('[data-action="copy-text"]')?.addEventListener('click', async () => {
        const msg = `我在挪麦遗迹石壁上刻下了一封信《${this.data.title.trim() || '遗迹文字墙'}》，举起翻译器来破译吧：\n${share.url}`
        const ok = await copyText(msg)
        this.callbacks.onNotice(ok ? '分享文案已复制' : '复制失败，请手动复制链接')
      })
      this.bodyEl.querySelector('[data-action="play-shared"]')?.addEventListener('click', () => {
        this.callbacks.onPreviewPlay(this.getCurrentData(), share)
      })
    }
  }

  private renderHistoryTab() {
    const list = loadWallHistory()
    if (!list.length) {
      this.bodyEl.innerHTML = `
        <div class="we-empty">
          <div class="we-empty-sigil">▽</div>
          <p>还没有生成过自定义文字墙</p>
          <span>在「刻写文字墙」中完成创作并生成分享链接后，会自动记录在这里，方便你随时查看访问与破译人数。</span>
        </div>
      `
      return
    }

    this.bodyEl.innerHTML = `<div class="we-history">${list
      .map((item) => {
        const statText = this.statsCache.get(item.wallId) || '正在读取匿名信号…'
        return `
          <div class="we-hist-card" data-hid="${esc(item.wallId)}">
            <div class="we-hist-top">
              <strong>${esc(item.title)}</strong>
              <span class="we-hist-count">${item.nodeCount} 支</span>
            </div>
            <div class="we-hist-meta">${esc(item.location)} · ${esc(formatDate(item.createdAt))}</div>
            <div class="we-hist-stat" data-stat-for="${esc(item.wallId)}">${esc(statText)}</div>
            <div class="we-hist-actions">
              <button type="button" class="we-btn-mini primary" data-h-open="${esc(item.wallId)}">打开体验</button>
              <button type="button" class="we-btn-mini" data-h-copy="${esc(item.wallId)}">复制链接</button>
              <button type="button" class="we-btn-mini" data-h-edit="${esc(item.wallId)}">载入编辑</button>
              <button type="button" class="we-btn-mini danger" data-h-del="${esc(item.wallId)}">删除</button>
            </div>
          </div>
        `
      })
      .join('')}</div>`

    const byId = new Map<string, WallHistoryItem>(list.map((i) => [i.wallId, i]))

    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-h-open]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = byId.get(btn.dataset.hOpen!)
        if (item) this.callbacks.onOpenUrl(item.url)
      })
    })
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-h-copy]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const item = byId.get(btn.dataset.hCopy!)
        if (!item) return
        const ok = await copyText(item.url)
        this.callbacks.onNotice(ok ? '已复制该墙分享链接' : '复制失败')
      })
    })
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-h-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = byId.get(btn.dataset.hEdit!)
        if (!item) return
        const idx = item.url.indexOf('#w=')
        if (idx < 0) return
        const decoded = decodeWall(item.url.slice(idx + 3))
        if (!decoded) {
          this.callbacks.onNotice('无法解析该记录')
          return
        }
        this.data = {
          title: decoded.title,
          location: decoded.location,
          allowRemix: decoded.allowRemix,
          nodes: cloneNodes(decoded.nodes),
        }
        this.normalizeIds()
        this.selectedId = this.data.nodes[0]?.id ?? null
        this.tab = 'edit'
        this.lastShare = null
        this.syncAndSave(true)
        this.render()
        this.callbacks.onNotice(`已载入「${decoded.title}」`)
      })
    })
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-h-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.hDel!
        removeWallHistory(id)
        this.renderHistoryTab()
        this.callbacks.onNotice('已从本地记录移除')
      })
    })
  }

  private loadHistoryStats() {
    const list = loadWallHistory()
    for (const item of list) {
      void fetchWallStats(item.wallId, item.nodeCount).then((stats) => {
        if (!this.isOpen || this.tab !== 'history') return
        const text = stats
          ? `${stats.uniqueVisitors} 人抵达 · ${stats.completed} 人全部破译`
          : '暂无云端统计'
        this.statsCache.set(item.wallId, text)
        const el = this.bodyEl.querySelector(`[data-stat-for="${item.wallId}"]`)
        if (el) el.textContent = text
      })
    }
  }
}
