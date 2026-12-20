<div align="center">

# 遗迹文字墙 · Nomai Ruin Wall

**「对宇宙的好奇让我们相聚。」**

一座在浏览器里苏醒的 **《星际拓荒》（Outer Wilds）** 致敬网页体验。  
穿过引力透镜黑洞，降落于木炉星卫星上的八边形挪麦石室，举起哈斯便携翻译器，一束束破译玄武岩壁上盘旋生长的紫色螺旋文字。

<p>
  <a href="https://outer-wilds.choicelab.me"><strong>🚀 在线体验</strong></a>
  ·
  <a href="#-实机画面">实机画面</a>
  ·
  <a href="#-快速开始">快速开始</a>
  ·
  <a href="#-定制你的文字墙">定制文字墙</a>
</p>

<p>
  <img alt="Three.js" src="https://img.shields.io/badge/Three.js-0.181-000000?style=flat-square&logo=threedotjs" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript&logoColor=white" />
  <img alt="Vite" src="https://img.shields.io/badge/Vite-7.2-646CFF?style=flat-square&logo=vite&logoColor=white" />
  <img alt="WebGL 2" src="https://img.shields.io/badge/WebGL_2-Custom_GLSL-1F7A8C?style=flat-square" />
  <img alt="Cloudflare Workers" src="https://img.shields.io/badge/Cloudflare-Workers_%2B_D1-F38020?style=flat-square&logo=cloudflare&logoColor=white" />
</p>

<br />

<img src="./验收截图/00_进入遗迹.png" alt="遗迹文字墙入场画面" width="100%" />

</div>

---

## 🌌 这是什么？

这不是一张静态的“表白/祝福页”，而是一间可以**走进去、抬头看、伸手译**的 3D 挪麦遗迹石室：

- **🌌 黑洞坠落开场**：打开页面即进入由自定义 GLSL 着色器实时渲染的**史瓦西黑洞**——光线弯曲、爱因斯坦环、旋转引力羽丝与相对论时间膨胀等待；资源就绪后穿过白洞光芒，伴随 `0.4x` 低重力轻坠落稳稳踏入遗迹大厅。
- **🏛️ 还原度拉满的 3D 石室**：6 个通过 Blender 建模并导出的 glTF 2.0 模型（八边形遗迹大厅、缺角玄武岩文字墙、散落碎石、金色菱形壁灯、左侧壁“宇宙之眼”深古铜放射浮雕、哈斯便携翻译器），配合 PBR 法线/粗糙度贴图与环境反射。
- **🌀 会呼吸的挪麦螺旋笔迹**：基于羊角螺线（Clothoid-to-Logarithmic Spiral）与伪随机手写扰动生成的分枝文字墙。未读部分泛着幽暗蓝紫微光，扫描时亮起垂直于笔迹的青色扫描光条；译完后褪为温润银白，留下底部那一颗紫色起点。
- **📟 哈斯便携 CRT 翻译器**：独立双场景叠加渲染的 3D 手持设备，带视角晃动、磁带卷轴转速反馈、指示灯泡高亮与 **2048×484 动态 Canvas CRT 屏幕**——从 `<!>未翻译的挪麦文字<!>` 到乱码滚动破译，再到高亮关键词的中文译文。
- **🔊 完整的声场与交互**：Web Audio API 驱动的环境低鸣、脚步声、装备/收起、光束锁定、扫描循环、破译完成与螺旋生长音效；首次译出文字后自动淡入背景音乐。
- **💾 零门槛改字 & 本地存档**：所有文案、说话者、关键词、分枝结构都抽离在 `public/wall-config.js` 中，支持 **4～15 段**任意树状分枝（未指定布局时自动排版），阅读进度自动保存在 `localStorage`。
- **☁️ 可选 Cloudflare 部署与数据回传**：内置 Cloudflare Workers + D1 访问统计与构建期 GLB/贴图自动压缩脚本（`scripts/optimize-deploy-assets.py`）。

---

## 📸 实机画面

| 翻译器瞄准锁定 | 实时扫描破译 |
| :---: | :---: |
| <img src="./验收截图/02_翻译器锁定.png" alt="翻译器锁定未译文字" /> | <img src="./验收截图/05_扫描乱码.png" alt="扫描中的乱码破译" /> |
| **中文译文与关键词高亮** | **七段全译 · 银白全墙** |
| <img src="./验收截图/06_中文译文.png" alt="中文译文与高亮关键词" /> | <img src="./验收截图/04_银白全墙.png" alt="银白全墙全景" /> |
| **左壁“宇宙之眼”浮雕与壁灯** | **墙脚六边砖缝与宇航服 HUD** |
| <img src="./验收截图/03_左壁浮雕.png" alt="左壁宇宙之眼浮雕" /> | <img src="./验收截图/01_墙脚与地砖.png" alt="墙脚碎石与六边地砖" /> |

> 另附：[手电筒照亮纹理](./验收截图/07_手电筒纹理.png) · [实机与模型对照](./实机与模型对照.jpg) · [完整实机验收记录](./实机验收.md)

---

## 🎮 操作方式

| 按键 / 操作 | 功能 |
| :--- | :--- |
| `W` `A` `S` `D` | 在石室内行走 |
| `鼠标移动` / `↑ ↓ ← →` | 环顾四周、瞄准墙面文字（支持指针锁定失败时拖动兜底） |
| `Space` | `0.4x` 低重力轻跳（联动喷气燃料 HUD） |
| `E` | 装备翻译器 |
| `Q` / `鼠标右键` | 收起翻译器 |
| `按住左键` | 扫描并破译当前锁定的挪麦笔迹 |
| `F` | 开关手电筒（近距离照亮玄武岩与地砖细节） |
| `Esc` | 暂停 / 呼出设置（鼠标灵敏度、音乐与音效音量、重置进度） |

> 💡 **小提示**：移动端会给出键鼠体验建议提示，最佳沉浸感推荐在支持 **WebGL 2** 的桌面端浏览器体验。  
> 访问 URL 后追加 `?preview=1` 可进入**作者校验模式**，一键展开全墙、切换银白/未译配色并逐段检查文案（不影响普通存档）。

---

## 🗂️ 项目结构

```text
├── public/
│   ├── wall-config.js          # 文案、分枝结构、HUD 与 UI 文字配置（改字只改它）
│   ├── assets/
│   │   ├── models/             # 6 个 Blender 导出的 glTF 2.0 模型 (.glb)
│   │   ├── textures/           # 玄武岩 / 六边地砖 / 砂岩 / 檐带 PBR 贴图
│   │   └── lighting/           # 石室反射环境贴图
│   └── audio/
│       ├── bgm/                # 背景音乐目录（仓库不含版权音轨，需自行放入）
│       └── sfx/                # 11 个交互音效与 manifest.json
├── src/
│   ├── main.ts                 # 主循环、交互状态机与场景编排
│   ├── intro.ts                # 自定义 GLSL 史瓦西黑洞 / 白洞入场着色器
│   ├── scene.ts                # 模型/贴图加载、重试与八边形石室灯光
│   ├── layout.ts               # 7 段经典轮廓与 4~15 段通用分枝自动排版
│   ├── wall.ts                 # 挪麦手写笔迹生成、生长动画与颜色渐变
│   ├── translator.ts           # 双场景 3D 翻译器与 2048×484 CRT 动态绘制
│   ├── controller.ts           # 第一人称漫游、碰撞边界与 0.4x 低重力跳跃
│   ├── hud.ts                  # 宇航服氧气/燃料/重力/飞船距离 HUD 与设置面板
│   ├── audio.ts                # Web Audio API 音效与音乐淡入控制
│   ├── config.ts               # 配置校验与 localStorage 持久化
│   └── telemetry.ts            # 可选访问统计上报
├── worker/                     # Cloudflare Workers 服务端与后台视图
├── migrations/                 # Cloudflare D1 数据库迁移 SQL
├── scripts/
│   └── optimize-deploy-assets.py  # 构建期自动压缩 GLB 内嵌贴图与粗糙度贴图
├── 验收截图/                    # 1920×1200 实机验收截图
├── 眼信号定位器遗迹.blend        # 原始 Blender 场景工程文件
├── 2D美术生成提示词.md          # 美术素材生成工作流记录
├── 3D建模指令集.md              # Blender 建模规范与验收标准
├── 网站搭建详细计划书.md        # 完整设计与搭建文档
└── 实机验收.md                  # 实机测试与参考机位核对记录
```

---

## 🚀 快速开始

### 环境要求

- Node.js 18+
- Python 3 + Pillow（可选，构建时自动执行 `optimize-deploy-assets.py` 优化模型与贴图体积）
- 支持 WebGL 2 的现代浏览器

### 本地运行

```bash
# 1. 克隆仓库
git clone https://github.com/choice-whu/outer-wilds-wall.git
cd outer-wilds-wall

# 2. 安装依赖
npm ci

# 3. 启动本地开发服务器
npm run dev
```

### 生产构建与预览

```bash
npm run build
npm run preview -- --host 127.0.0.1 --port 4173
```

### 部署到 Cloudflare Workers

项目已配置好 `cloudflare.config.ts` 与 D1 迁移文件。`/admin` 与 `/api/admin/*` 默认启用 `ADMIN_TOKEN` 鉴权（未配置密钥时拒绝访问并返回 `503`），部署前请先配置密钥：

```bash
# 为 Worker 设置管理台访问口令（Secret）
cf workers secrets update ADMIN_TOKEN

# 部署 Worker 与静态资源
npm run deploy
```

> 管理台支持浏览器登录（签发 `HttpOnly` + `SameSite=Strict` + HMAC-SHA-256 签名会话 Cookie），也支持接口携带 `Authorization: Bearer <ADMIN_TOKEN>` 请求头。  
> 若只部署静态页面，直接将构建生成的 `dist/` 目录托管至任意静态站点服务（如 GitHub Pages、Cloudflare Pages、Netlify、Vercel）即可。

---

## ✍️ 定制你的文字墙

想把这面墙送给你心里的那位探险家？只需要编辑 [`public/wall-config.js`](./public/wall-config.js)：

```js
{
  id: 'arrival',                  // 唯一存档键，发布后请保持稳定
  parentId: null,                 // 指向上一段 id；整棵树只能有一个根
  speaker: '留信的挪麦人',          // CRT 上显示的署名
  text: '尊敬的哈斯人探险家，你终于来到了这里。',
  highlights: ['哈斯人探险家'],     // 在 CRT 中高亮的关键词
}
```

- 支持 **4～15 段**任意树状分枝（单链、扇形、平衡树均可）。
- 可选 `layout` 字段微调单枝几何参数：`side`（`-1` / `1`）、`size`、`turns`、`branchAt`（`0～1`）、`angleOffset`（弧度）。省略时自动排版。
- **关于背景音乐**：因版权原因，本仓库未包含 *Andrew Prahlow - Travelers' encore* 原声音轨。你可以将自己的音频文件放入 `public/audio/bgm/`，并在 `public/wall-config.js` 中修改 `bgmUrl`（例如 `'./audio/bgm/your-music.mp3'`）。

---

## 🙏 致敬与声明

- 本项目为个人非商业同人致敬作品，灵感与美术/交互原型致敬 **Mobius Digital** 开发的神作 **《星际拓荒》（Outer Wilds）**。
- *Outer Wilds* 及其相关设定、概念与原声版权归其各自权利人所有。
- 欢迎点一颗 ⭐ **Star**，愿你在亿万次循环之后，依然保持对宇宙的好奇、对生活的热爱，以及爱人和被爱的能力。

<div align="center">
  <sub>Made with curiosity, Three.js, and a borrowed Hearthian translator.</sub>
</div>
