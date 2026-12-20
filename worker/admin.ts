export function renderAdminLoginHtml(): string {
  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <meta name="robots" content="noindex,nofollow" />
    <meta name="theme-color" content="#0b100f" />
    <title>挪麦遗迹 · 信号台鉴权</title>
    <style>
      :root {
        --bg: #0b0f10;
        --panel: #11181a;
        --border: #2c3f41;
        --ink: #eee9df;
        --muted: #98aba8;
        --amber: #f0b160;
        --teal: #88dfd6;
        --danger: #e57373;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        padding: 20px;
        background:
          radial-gradient(circle at 80% 10%, rgba(240, 177, 96, 0.09), transparent 34%),
          radial-gradient(circle at 15% 88%, rgba(136, 223, 214, 0.08), transparent 38%),
          var(--bg);
        color: var(--ink);
        font-family: 'Microsoft YaHei', 'PingFang SC', system-ui, sans-serif;
      }
      .card {
        width: 100%;
        max-width: 390px;
        background: rgba(17, 24, 26, 0.94);
        border: 1px solid var(--border);
        border-radius: 14px;
        padding: 28px 24px 24px;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
      }
      .brand {
        display: flex;
        align-items: center;
        gap: 12px;
        margin-bottom: 18px;
      }
      .brand svg {
        width: 32px;
        height: 32px;
        color: var(--amber);
        flex-shrink: 0;
      }
      h1 {
        margin: 0;
        font-size: 18px;
        letter-spacing: 0.04em;
      }
      .sub {
        margin: 3px 0 0;
        font-size: 12px;
        color: var(--muted);
      }
      label {
        display: block;
        font-size: 12px;
        color: var(--muted);
        margin-bottom: 6px;
      }
      input {
        width: 100%;
        height: 40px;
        padding: 0 12px;
        border-radius: 8px;
        border: 1px solid var(--border);
        background: #0d1416;
        color: var(--ink);
        font: inherit;
        outline: none;
      }
      input:focus {
        border-color: var(--teal);
      }
      button {
        margin-top: 14px;
        width: 100%;
        height: 40px;
        border-radius: 8px;
        border: 1px solid rgba(136, 223, 214, 0.42);
        background: rgba(136, 223, 214, 0.14);
        color: var(--teal);
        font: inherit;
        font-weight: 600;
        cursor: pointer;
        transition: background 0.15s ease;
      }
      button:hover:not(:disabled) {
        background: rgba(136, 223, 214, 0.24);
      }
      button:disabled {
        opacity: 0.55;
        cursor: default;
      }
      .err {
        min-height: 20px;
        margin-top: 10px;
        font-size: 12px;
        color: var(--danger);
      }
      .back {
        display: inline-block;
        margin-top: 8px;
        font-size: 12px;
        color: var(--muted);
        text-decoration: none;
      }
      .back:hover { color: var(--ink); }
    </style>
  </head>
  <body>
    <main class="card">
      <div class="brand">
        <svg viewBox="0 0 60 60" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="30" cy="30" r="24" stroke-dasharray="30 5 2 4"/>
          <path d="M30 4v8M30 48v8M4 30h8M48 30h8M17 40 29 15l13 25-12-8z"/>
        </svg>
        <div>
          <h1>挪麦遗迹 · 信号台</h1>
          <p class="sub">请输入管理口令以查看访客记录</p>
        </div>
      </div>
      <form id="loginForm">
        <label for="tokenInput">管理口令 (ADMIN_TOKEN)</label>
        <input id="tokenInput" type="password" autocomplete="current-password" placeholder="请输入访问口令" required autofocus />
        <button id="submitBtn" type="submit">验证进入</button>
        <div class="err" id="errBox" role="alert"></div>
      </form>
      <a class="back" href="/">← 返回遗迹文字墙</a>
    </main>
    <script>
      const form = document.getElementById('loginForm');
      const tokenInput = document.getElementById('tokenInput');
      const submitBtn = document.getElementById('submitBtn');
      const errBox = document.getElementById('errBox');
      form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        errBox.textContent = '';
        submitBtn.disabled = true;
        try {
          const res = await fetch('/api/admin/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: tokenInput.value.trim() }),
          });
          if (res.ok) {
            location.reload();
            return;
          }
          const data = await res.json().catch(() => ({}));
          errBox.textContent = data.error || ('验证失败 (' + res.status + ')');
          tokenInput.select();
        } catch {
          errBox.textContent = '网络异常，请稍后重试。';
        } finally {
          submitBtn.disabled = false;
        }
      });
    </script>
  </body>
</html>`;
}

export function renderAdminHtml(): string {
  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <meta name="robots" content="noindex,nofollow" />
    <meta name="theme-color" content="#0b100f" />
    <title>挪麦遗迹 · 访客信号台</title>
    <style>
      :root {
        --bg: #0b0f10;
        --panel: #11181a;
        --panel-2: #162022;
        --border: #2c3f41;
        --ink: #eee9df;
        --muted: #98aba8;
        --amber: #f0b160;
        --teal: #88dfd6;
        --violet: #a29bfe;
        --danger: #e57373;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        min-height: 100vh;
        background:
          radial-gradient(circle at 82% 8%, rgba(240, 177, 96, 0.08), transparent 32%),
          radial-gradient(circle at 12% 0%, rgba(136, 223, 214, 0.07), transparent 40%),
          var(--bg);
        color: var(--ink);
        font-family: 'Microsoft YaHei', 'PingFang SC', system-ui, sans-serif;
        line-height: 1.5;
      }
      .wrap {
        max-width: 1220px;
        margin: 0 auto;
        padding: 24px 18px 48px;
      }
      header {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 14px;
        margin-bottom: 20px;
      }
      .brand {
        display: flex;
        align-items: center;
        gap: 12px;
      }
      .brand svg {
        width: 34px;
        height: 34px;
        color: var(--amber);
        flex-shrink: 0;
      }
      .brand h1 {
        margin: 0;
        font-size: 20px;
        font-weight: 650;
        letter-spacing: 0.04em;
      }
      .brand p {
        margin: 2px 0 0;
        font-size: 12px;
        color: var(--muted);
      }
      .head-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      button, input {
        font: inherit;
      }
      .btn {
        border: 1px solid var(--border);
        background: var(--panel-2);
        color: var(--ink);
        padding: 7px 13px;
        border-radius: 8px;
        font-size: 13px;
        cursor: pointer;
        text-decoration: none;
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      .btn:hover { border-color: var(--teal); color: var(--teal); }
      .btn.primary {
        border-color: rgba(240, 177, 96, 0.6);
        color: #ffdfb0;
        background: rgba(240, 177, 96, 0.12);
      }
      .btn.danger:hover { border-color: var(--danger); color: var(--danger); }
      .kpis {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 12px;
        margin-bottom: 18px;
      }
      .kpi {
        background: var(--panel);
        border: 1px solid var(--border);
        border-radius: 12px;
        padding: 14px 16px;
      }
      .kpi span {
        display: block;
        font-size: 12px;
        color: var(--muted);
      }
      .kpi strong {
        display: block;
        margin-top: 6px;
        font-size: 26px;
        font-weight: 700;
        color: var(--teal);
        font-family: ui-monospace, Consolas, monospace;
      }
      .kpi.amber strong { color: var(--amber); }
      .toolbar {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 12px;
        margin-bottom: 16px;
      }
      .box {
        background: var(--panel);
        border: 1px solid var(--border);
        border-radius: 12px;
        padding: 12px 14px;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
      }
      .box label {
        font-size: 12px;
        color: var(--muted);
        white-space: nowrap;
      }
      .box input {
        flex: 1;
        min-width: 150px;
        background: #0b1112;
        border: 1px solid var(--border);
        color: var(--ink);
        padding: 7px 10px;
        border-radius: 7px;
        font-size: 13px;
        outline: none;
      }
      .box input:focus { border-color: var(--teal); }
      .table-card {
        background: var(--panel);
        border: 1px solid var(--border);
        border-radius: 12px;
        overflow: hidden;
      }
      .table-scroll {
        overflow-x: auto;
      }
      table {
        width: 100%;
        border-collapse: collapse;
        font-size: 13px;
        text-align: left;
      }
      th {
        background: var(--panel-2);
        color: var(--muted);
        font-weight: 600;
        font-size: 12px;
        padding: 11px 14px;
        border-bottom: 1px solid var(--border);
        white-space: nowrap;
      }
      td {
        padding: 12px 14px;
        border-bottom: 1px solid rgba(44, 63, 65, 0.55);
        vertical-align: top;
      }
      tr:last-child td { border-bottom: 0; }
      tr:hover td { background: rgba(136, 223, 214, 0.03); }
      .main-val {
        font-weight: 600;
        color: var(--ink);
      }
      .sub-val {
        font-size: 12px;
        color: var(--muted);
        margin-top: 2px;
        word-break: break-word;
      }
      .mono {
        font-family: ui-monospace, Consolas, monospace;
        font-size: 12px;
      }
      .pill {
        display: inline-block;
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 11px;
        border: 1px solid rgba(136, 223, 214, 0.35);
        background: rgba(136, 223, 214, 0.08);
        color: var(--teal);
        margin-right: 4px;
        margin-top: 3px;
      }
      .pill.amber {
        border-color: rgba(240, 177, 96, 0.45);
        background: rgba(240, 177, 96, 0.12);
        color: var(--amber);
      }
      .pill.violet {
        border-color: rgba(162, 155, 254, 0.45);
        background: rgba(162, 155, 254, 0.12);
        color: #c7c3ff;
      }
      .pill.ok {
        border-color: rgba(102, 217, 178, 0.45);
        background: rgba(102, 217, 178, 0.12);
        color: #7ee4ba;
      }
      .pill.err {
        border-color: rgba(229, 115, 115, 0.45);
        background: rgba(229, 115, 115, 0.14);
        color: #ff9c9c;
      }
      .label-btn {
        background: transparent;
        border: 1px dashed rgba(152, 171, 168, 0.4);
        color: var(--ink);
        padding: 2px 8px;
        border-radius: 6px;
        cursor: pointer;
        font-size: 12px;
        text-align: left;
      }
      .label-btn:hover { border-color: var(--amber); color: var(--amber); }
      .label-btn.empty { color: var(--muted); }
      .prog-wrap {
        width: 92px;
        height: 6px;
        background: #0a1011;
        border-radius: 999px;
        overflow: hidden;
        margin-top: 6px;
        border: 1px solid rgba(44, 63, 65, 0.7);
      }
      .prog-fill {
        height: 100%;
        background: linear-gradient(90deg, var(--teal), var(--amber));
      }
      .del-btn {
        background: transparent;
        border: 1px solid transparent;
        color: var(--muted);
        cursor: pointer;
        border-radius: 6px;
        padding: 3px 8px;
        font-size: 12px;
      }
      .del-btn:hover {
        color: var(--danger);
        border-color: rgba(229, 115, 115, 0.4);
      }
      .empty-box {
        padding: 48px 18px;
        text-align: center;
        color: var(--muted);
        font-size: 14px;
      }
      .toast {
        position: fixed;
        bottom: 20px;
        right: 20px;
        background: #172628;
        border: 1px solid var(--teal);
        color: var(--ink);
        padding: 9px 14px;
        border-radius: 8px;
        font-size: 13px;
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.2s ease;
      }
      .toast.show { opacity: 1; }
      @media (max-width: 820px) {
        .kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .toolbar { grid-template-columns: 1fr; }
      }
    </style>
  </head>
  <body>
    <div class="wrap">
      <header>
        <div class="brand">
          <svg viewBox="0 0 60 60" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="30" cy="30" r="24" stroke-dasharray="30 5 2 4"/>
            <path d="M30 4v8M30 48v8M4 30h8M48 30h8M17 40 29 15l13 25-12-8z"/>
          </svg>
          <div>
            <h1>挪麦遗迹 · 访客信号台</h1>
            <p>记录每次打开遗迹石壁的地理位置、设备终端、停留时长与破译进度</p>
          </div>
        </div>
        <div class="head-actions">
          <a class="btn" href="/" target="_blank" rel="noopener">打开石壁主页</a>
          <button class="btn primary" id="refreshBtn" type="button">刷新数据</button>
          <button class="btn danger" id="clearBtn" type="button">清空记录</button>
          <button class="btn" id="logoutBtn" type="button">退出登录</button>
        </div>
      </header>

      <section class="kpis">
        <div class="kpi"><span>总访问次数</span><strong id="kTotal">-</strong></div>
        <div class="kpi"><span>独立访客数</span><strong id="kUnique">-</strong></div>
        <div class="kpi amber"><span>今日访问</span><strong id="kToday">-</strong></div>
        <div class="kpi amber"><span>已全部破译 (7/7)</span><strong id="kCompleted">-</strong></div>
      </section>

      <section class="toolbar">
        <div class="box">
          <label for="searchInput">筛选</label>
          <input id="searchInput" type="search" placeholder="搜索备注名、城市、IP、设备、浏览器或标签…" />
        </div>
        <div class="box">
          <label for="tagInput">生成专属分享链接</label>
          <input id="tagInput" type="text" placeholder="输入朋友暗号，如 xiaoming" />
          <button class="btn primary" id="copyLinkBtn" type="button">复制链接</button>
        </div>
      </section>

      <section class="table-card">
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>访客与备注</th>
                <th>地理位置 / 运营商</th>
                <th>设备与输入方式</th>
                <th>访问时间 / 停留</th>
                <th>破译进度</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody id="rows">
              <tr><td colspan="6" class="empty-box">正在接收遥测信号…</td></tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>

    <div class="toast" id="toast"></div>

    <script>
      const rowsEl = document.getElementById('rows');
      const searchEl = document.getElementById('searchInput');
      const tagEl = document.getElementById('tagInput');
      const toastEl = document.getElementById('toast');
      let toastTimer = 0;

      function toast(msg) {
        toastEl.textContent = msg;
        toastEl.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
      }

      function esc(s) {
        return String(s ?? '').replace(/[&<>"']/g, (c) => ({
          '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[c]);
      }

      function fmtTime(ms) {
        if (!ms) return '-';
        try {
          return new Intl.DateTimeFormat('zh-CN', {
            timeZone: 'Asia/Shanghai',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false
          }).format(new Date(ms));
        } catch {
          return new Date(ms).toLocaleString();
        }
      }

      function relTime(ms) {
        const sec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
        if (sec < 60) return sec + ' 秒前';
        const min = Math.floor(sec / 60);
        if (min < 60) return min + ' 分钟前';
        const hr = Math.floor(min / 60);
        if (hr < 24) return hr + ' 小时前';
        return Math.floor(hr / 24) + ' 天前';
      }

      function fmtDuration(sec) {
        const s = Math.max(0, Number(sec) || 0);
        if (s < 60) return s + ' 秒';
        const m = Math.floor(s / 60);
        const rem = s % 60;
        return m + ' 分 ' + rem + ' 秒';
      }

      function handleUnauthorized(res) {
        if (res.status === 401) {
          location.reload();
          return true;
        }
        return false;
      }

      async function loadVisits() {
        const q = searchEl.value.trim();
        const url = '/api/admin/visits' + (q ? '?q=' + encodeURIComponent(q) : '');
        const res = await fetch(url, { cache: 'no-store' });
        if (handleUnauthorized(res)) return;
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        const s = data.stats || {};
        document.getElementById('kTotal').textContent = String(s.total ?? 0);
        document.getElementById('kUnique').textContent = String(s.uniqueVisitors ?? 0);
        document.getElementById('kToday').textContent = String(s.today ?? 0);
        document.getElementById('kCompleted').textContent = String(s.completed ?? 0);

        const list = data.visits || [];
        if (!list.length) {
          rowsEl.innerHTML = '<tr><td colspan="6" class="empty-box">暂无访客信号记录。发送主页链接（或带 ?from=暗号 的链接）给朋友打开后即可在此看到实时位置与设备信息。</td></tr>';
          return;
        }

        rowsEl.innerHTML = list.map((v) => {
          const locParts = [v.country, v.region, v.city].filter(Boolean);
          const locText = locParts.length ? locParts.join(' · ') : '未知位置';
          const shortId = (v.visitor_id || '').slice(0, 8);
          const readCount = Math.min(15, Math.max(0, Number(v.read_count) || 0));
          const isCustomWall = typeof v.tag === 'string' && v.tag.startsWith('w_');
          const denom = isCustomWall ? Math.max(7, readCount) : 7;
          const pct = Math.min(100, Math.round((readCount / denom) * 100));
          const labelText = v.label ? v.label : '+ 添加备注';
          const inputBadge = v.input_mode === '触屏'
            ? '<span class="pill violet">触屏操作</span>'
            : '<span class="pill">键鼠操作</span>';
          const tagBadge = v.tag
            ? isCustomWall
              ? '<span class="pill amber">自定义墙: ' + esc(v.tag) + '</span>'
              : '<span class="pill amber">暗号: ' + esc(v.tag) + '</span>'
            : '';
          const modelLine = [v.device_type, v.device_model, v.os].filter(Boolean).join(' · ');
          const browserLine = [v.browser, v.screen ? v.screen : '', v.language].filter(Boolean).join(' · ');
          const ls = String(v.load_state || '');
          let stateBadge = '';
          if (ls === 'entered' || readCount > 0) {
            stateBadge = '<span class="pill ok">已进入遗迹</span>';
          } else if (ls === 'loading') {
            stateBadge = '<span class="pill amber">黑洞加载中</span>';
          } else if (ls.startsWith('fail:')) {
            stateBadge = '<span class="pill err">失败: ' + esc(ls.slice(5)) + '</span>';
          }

          return '<tr>' +
            '<td>' +
              '<div><button type="button" class="label-btn ' + (v.label ? '' : 'empty') + '" data-vid="' + esc(v.visitor_id) + '" data-label="' + esc(v.label || '') + '">' + esc(labelText) + '</button></div>' +
              '<div class="sub-val mono">ID: ' + esc(shortId) + '</div>' +
              '<div>' + tagBadge + '</div>' +
            '</td>' +
            '<td>' +
              '<div class="main-val">' + esc(locText) + '</div>' +
              '<div class="sub-val">' + esc(v.isp || '未知运营商') + (v.colo ? ' · CF-' + esc(v.colo) : '') + '</div>' +
              '<div class="sub-val mono">' + esc(v.ip || '-') + '</div>' +
            '</td>' +
            '<td>' +
              '<div class="main-val">' + esc(modelLine || '未知设备') + '</div>' +
              '<div class="sub-val">' + esc(browserLine || '-') + '</div>' +
              '<div>' + inputBadge + '</div>' +
            '</td>' +
            '<td>' +
              '<div class="main-val">' + esc(fmtTime(v.created_at)) + '</div>' +
              '<div class="sub-val">' + esc(relTime(v.created_at)) + ' · 停留 ' + esc(fmtDuration(v.duration_sec)) + '</div>' +
            '</td>' +
            '<td>' +
              '<div class="main-val">' + (isCustomWall || readCount > 7 ? readCount + ' 支' : readCount + ' / 7 支' + (readCount >= 7 ? ' ✓' : '')) + '</div>' +
              '<div class="prog-wrap"><div class="prog-fill" style="width:' + pct + '%"></div></div>' +
              (stateBadge ? '<div>' + stateBadge + '</div>' : '') +
            '</td>' +
            '<td>' +
              '<button type="button" class="del-btn" data-del="' + esc(v.id) + '">删除</button>' +
            '</td>' +
          '</tr>';
        }).join('');
      }

      rowsEl.addEventListener('click', async (ev) => {
        const lblBtn = ev.target.closest('[data-vid]');
        if (lblBtn) {
          const visitorId = lblBtn.getAttribute('data-vid');
          const cur = lblBtn.getAttribute('data-label') || '';
          const next = prompt('给这位访客设置备注名（留空可清除）：', cur);
          if (next === null) return;
          const res = await fetch('/api/admin/label', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ visitorId, label: next.trim() })
          });
          if (handleUnauthorized(res)) return;
          if (res.ok) {
            toast('备注已保存');
            loadVisits();
          }
          return;
        }
        const delBtn = ev.target.closest('[data-del]');
        if (delBtn) {
          const id = delBtn.getAttribute('data-del');
          if (!confirm('确认删除这条访问记录？')) return;
          const res = await fetch('/api/admin/visits/' + encodeURIComponent(id), { method: 'DELETE' });
          if (handleUnauthorized(res)) return;
          if (res.ok) {
            toast('已删除记录');
            loadVisits();
          }
        }
      });

      document.getElementById('refreshBtn').addEventListener('click', () => {
        loadVisits().then(() => toast('已刷新')).catch(() => toast('刷新失败'));
      });

      document.getElementById('clearBtn').addEventListener('click', async () => {
        if (!confirm('确认清空全部访问记录吗？（保留备注映射）')) return;
        const res = await fetch('/api/admin/visits', { method: 'DELETE' });
        if (handleUnauthorized(res)) return;
        if (res.ok) {
          toast('记录已清空');
          loadVisits();
        }
      });

      document.getElementById('logoutBtn').addEventListener('click', async () => {
        await fetch('/api/admin/logout', { method: 'POST' }).catch(() => {});
        location.reload();
      });

      document.getElementById('copyLinkBtn').addEventListener('click', async () => {
        const tag = tagEl.value.trim();
        const url = location.origin + '/' + (tag ? '?from=' + encodeURIComponent(tag) : '');
        try {
          await navigator.clipboard.writeText(url);
          toast('已复制：' + url);
        } catch {
          prompt('请手动复制链接：', url);
        }
      });

      let searchTimer = 0;
      searchEl.addEventListener('input', () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => loadVisits(), 220);
      });

      loadVisits().catch(() => {
        rowsEl.innerHTML = '<tr><td colspan="6" class="empty-box">加载失败，请点击刷新重试。</td></tr>';
      });
    </script>
  </body>
</html>`;
}
