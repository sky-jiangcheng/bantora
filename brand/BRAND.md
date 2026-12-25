# Bantora 伴叨 · 品牌手册 v5

> 一句话：**办公室里的英语搭子 —— 每天去茶水间叨五分钟，把闲聊练成底气。**
>
> **v5（2026-12-25）品牌外壳切换**：展示名从 `SentenceCraft / 磨句` 换成 **`Bantora / 伴叨`**，视觉从「批改橙 + 暖纸」换成 **「森林绿 → 天青蓝」**，产品叙事从「写一句、改一句」换成 **「茶水间闲聊」**。依据是同日产出的《Bantora 品牌深化方案（平行版）》。引擎（rubric 打分、错题本、轨迹、学习工作台）不动，换的是品牌层与场景层。
>
> **技术标识不随品牌改名**：bundle id `app.opensay.desktop`、主二进制 `opensay`、配置目录 `opensay`、crate 名 `opensay-*`、仓库名一律保留。它们属于实现层，不属于展示层。

## 0. 沿革

| 版本 | 名称 | 视觉 | 定位 |
|---|---|---|---|
| v1–v2 | OpenSay | 气泡声波 / 扁平矢量 | 口语陪练，「开口」 |
| v3（2026-12-24） | OpenSay | 批改橙 + 暖纸，批改痕符号 | 写一句、改一句 |
| v4（2026-12-24） | SentenceCraft / 磨句 | 同上，字标换名 | 英文表达练习（打字） |
| **v5（2026-12-25）** | **Bantora / 伴叨** | **森林绿 → 天青蓝，B 双气泡** | **茶水间职场闲聊** |

v3/v4 的资产与决策记录保留在 `brand/BRAND-v3-PROPOSAL.md`、`brand/sentencraft-lockup*.svg`、`brand/v3-concepts/`，按历史理解，不再作为现行口径。

## 1. 命名

| 层 | 取值 | 说明 |
|---|---|---|
| 英文名 | **Bantora** | banter（同事间轻松调侃）+ -ora 国际感后缀；生造词，检索天然干净 |
| 中文名 | **伴叨**（Bàn Dāo） | 伴 = 陪伴式英语搭子，叨 = 轻松唠嗑；发音与 Bant- 衔接 |
| 备选 / 防御注册 | 班托拉 | 标准音译，作为商标防御性第二名称，不做日常称呼 |
| 域名 | `bantora.app` / `.ai`（待注册） | `.com` 为墨西哥建筑公司持有，跨行业可谈 |
| 技术标识 | `opensay` | 见文首，不随品牌改 |

**查重状态（必须如实标注）**：全网检索未见同名产品；`bantora.app/.ai` 可注册；**USPTO / CNIPA 官方库实测尚未做**——中文名属生造词，第 9 / 41 类近似查询终审前不得视为已获商标安全。

## 2. 定位

- **品类**：职场英语闲聊练习（不是口语课，不是 AI 聊天，不是背单词）。
- **核心承诺**：每天三五分钟，跟一个 AI 同事在茶水间聊两句；聊完你就知道哪句该换个说法。
- **差异点**：场景是**办公室的真实三五分钟**（茶水间、电梯、会前破冰、周五下班），不是泛化的「日常英语」。练习方式是「先写下来、被指出一句最值得改的、照抄一句更好的、再读出来」——文字可打分、可对比、可回滚，语音是出口不是入口。
- **人群**：外企 / 出海团队里「想得出、说不出」的中级学习者；需要英文寒暄与破冰的职场人；雅思托福口语里卡在 small talk 的备考者。
- **人格**：圆润、往返、陪伴、轻快——一个「愿意跟你多聊两句」的同事。默认鼓励型，可切严谨批改。

### 2.1 为什么品牌层换、引擎层不换

「茶水间」是**场景层**，负责情感共鸣；商标安全、视觉识别是**品牌层**；rubric 打分、错题归档、连续学习是**引擎层**。三层解耦，所以这次重构只动前两层：场景表加五个茶水间任务，视觉换色与标识，文案换口径。引擎与数据结构保持兼容，旧会话、旧评分、旧学习单元全部继续可读。

## 3. Slogan

- 英文主：**Banter on.**
- 中文主：**把闲聊，练成底气。**
- 组合式（主组合）：`Bantora ／ 伴叨 ｜ Banter on. ／ 把闲聊，练成底气。`
- 备选（英）：Turn small talk into your edge. / Chat like a colleague. Learn like a pro.
- 备选（中）：办公室里的英语搭子。 / 聊着聊着，英语就顺了。
- 社媒：`#BanterOn` ／ `#办公室英语搭子`

## 4. 语气（Voice & Tone）

1. **像同事说话，不像老师训话**——写「这句换个说法更顺」，不写「您应当注意」。
2. **先接住，再改一句**——每次反馈最多指出一个最值得改的点，其余放过。
3. **不制造焦虑**——不说「你还差得远」，说「这句已经能听懂了，再顺一点」。
4. **短句、动词开头**——「叨一句」「换个说法」「读一下」。
5. **办公室边界感**——话题落在工作日常：项目、周五安排、会前寒暄；不探隐私、不聊八卦是非。

## 5. 色彩

> **全站唯一来源是 `frontend/src/styles/tokens.css`**，本表与它逐值对齐。对比度为本机实测（WCAG 相对亮度），不达标的值不许进代码。

### 5.1 品牌基色

| 角色 | 名称 | HEX | 用途 |
|---|---|---|---|
| 深林 | 森林绿 | `#064E3B` | 渐变起点、深色装饰底、锁定色 |
| 主色 | 茶水绿 | `#0E9F6E` | 主按钮底、强调、当前态、标识主色 |
| 副色 | 天青蓝 | `#0EA5E9` | 渐变终点、达标 / 正反馈、链接强调 |
| 点缀 | 暖黄 | `#FFD76E` | 茶水间那盏灯：成就、热榜、稀疏点缀 |
| 纸底 | 雾绿纸 | `#F3F8F6` | 浅色主题页面底色 |
| 墨色 | 深林墨 | `#12211C` | 浅色主题正文 |

**渐变用法**：`linear-gradient(135deg, #064E3B, #0E9F6E 56%, #0EA5E9)` 只用于**装饰面**（欢迎 hero、空状态、应用图标、品牌板）。**可交互控件一律实色**——白字压 `#0E9F6E` 只有 3.39，按钮文字必须用深墨 `#032019`（5.07 ✓）。

### 5.2 UI 令牌（暗色主题，默认）

| 令牌 | 值 | 实测 |
|---|---|---|
| `--bg` | `#0F1512` | — |
| `--bg-side` | `#0B100E` | — |
| `--bg-panel` | `#151E1A` | — |
| `--accent` | `#0E9F6E` | 对面板 5.03 ✓ |
| `--accent-strong` | `#12B77F` | 7.13 ✓ |
| `--on-accent` | `#032019` | 压主色 5.07 ✓ |
| `--good` | `#35C6E8` | 9.15 ✓ |
| `--warn` | `#E9B949` | 10.12 ✓ |
| `--bad` | `#E4675C` | 5.63 ✓ |
| `--text` | `#ECF5F0` | 15.9 ✓ |
| `--text-dim` | `#B7C7BF` | 10.50 ✓ |
| `--text-faint` | `#83958C` | 5.85 ✓ |

### 5.3 UI 令牌（浅色主题）

| 令牌 | 值 | 实测 |
|---|---|---|
| `--bg` | `#F3F8F6` | — |
| `--bg-side` | `#E9F2EE` | — |
| `--bg-panel` | `#FFFFFF` | — |
| `--accent` | `#067A55`（深茶水绿） | 底 4.99 / 白 5.35 ✓ |
| `--accent-strong` | `#056247` | 7.1 ✓ |
| `--good` | `#0B7285` | 5.20 ✓ |
| `--warn` | `#8A5A00` | 5.93 ✓ |
| `--bad` | `#C0392F` | 5.43 ✓ |
| `--text` | `#12211C` | 15.53 ✓ |
| `--text-dim` | `#5C6B62` | 5.24 ✓ |

> **`#0EA5E9` 不能直接当浅色主题的文字色**（白底 2.77 ✗），浅色主题里只做渐变与装饰；需要「像链接」时用 `--accent`。

### 5.4 标识色板

只服务标识与应用图标，与 UI 色板不混用：

| 角色 | 值 |
|---|---|
| 标识主色 | `#0E9F6E` |
| 标识墨（压渐变时） | `#FFFFFF` |
| 灯点 | `#FFD76E` |
| 底板渐变 | `#064E3B → #0E9F6E 56% → #0EA5E9` |

## 6. 字体

- 拉丁：**Quicksand**（SemiBold 600，OFL）——几何圆体，圆弧呼应 B 的双气泡。备选 Nunito。
- 中文：**思源黑体 / Noto Sans SC**（OFL）；「叨」允许手写体点缀（仅限活动物料，不进 UI）。
- UI 正文：系统字体栈（PingFang SC / SF Pro / Segoe UI）不变——界面要快、要稳。
- 分数 / 数字：等宽字体（JetBrains Mono / SF Mono），保留「测量感」。

## 7. 标识

### 7.1 概念

一个 **B = 两个相扣的对话气泡**（你一句、我一句）：上下两个半圆来自 Quicksand 的 B，腰线的凹弧本身就是那道「微笑」的负空间；右上角一枚暖黄点是茶水间那盏灯。两个气泡尾巴分别朝右上与右下挑出，强调「往返」——这是与单气泡 logo 的差异点。

- 矢量源：[`brand/bantora-mark.svg`](bantora-mark.svg)；压渐变用单色版 [`brand/bantora-mark-mono.svg`](bantora-mark-mono.svg)
- **≤32px 简化版**：绿色圆角底 + 白色 B + 灯点，去掉尾巴（小尺寸会糊成一团）→ `frontend/public/favicon.svg`
- 生成脚本：[`scripts/render-mark.py`](../scripts/render-mark.py)（字形转曲 + 几何追加，无字体运行时依赖）

### 7.2 字标

- 横版 lockup：B 标识 + `Bantora`（Quicksand 600）+ `伴叨`（Noto Sans SC 500），全轮廓转曲，下方一条 1.2px 分隔线。
- 定稿：[`brand/bantora-lockup.svg`](bantora-lockup.svg)；深色：[`brand/bantora-lockup-dark.svg`](bantora-lockup-dark.svg)
- 生成：[`scripts/render-lockup-v5.py`](../scripts/render-lockup-v5.py)，改文案或字号后重跑即可。
- 应用位：README 头部、官网、App Store 截图模板、品牌板；单 mark 用于 favicon、水印、加载动画。

### 7.3 应用图标

- 源图：[`brand/bantora-appicon.svg`](bantora-appicon.svg) → 1024 PNG [`brand/bantora-appicon-source.png`](bantora-appicon-source.png)（满幅渐变 + 白色 B，无自带圆角）。
- 平台变体：`scripts/render-brand.mjs` 出 Windows / Linux / Android / iOS 全套与 `.ico`；macOS 分层图标由 `scripts/build-appicon.mjs` 用 Xcode `actool` 编译 `Assets.car` + `AppIcon.icns`。
- 两条铁律不变：**iOS 必须无 alpha**；**满幅源图不能自带圆角/底板**。
- 重跑命令：
  ```bash
  /path/to/python3 scripts/render-mark.py
  sips -s format png -Z 1024 brand/bantora-appicon.svg --out brand/bantora-appicon-source.png
  PYTHON=/path/to/python3 node scripts/render-brand.mjs
  node scripts/build-appicon.mjs
  ```

### 7.4 标识分层：品牌 mark vs 应用内角色

| 载体 | 用什么 | 原因 |
|---|---|---|
| 应用图标 / Dock / 商店 / README / 官网 | **B 标识** | 品牌识别第一层，几何、可缩、可单色 |
| 应用内大插画（≥64px） | 茶水间同事插画（家族资产） | 界面里说话的是「人」，需要温度 |
| 应用内小头像（32–34px） | 同事简化头像 | 小尺寸缩插画只会糊 |

角色家族（阿叩、格瑞、克莱尔、艾玛、文森、丹尼尔、小卡、妈妈、爸爸、噗噜、小译）沿用，改称呼为**茶水间同事 / Bantora crew**，造型规范仍见 [`FAMILY.md`](FAMILY.md)。品牌 mark 与角色插画是两层，不要求同形。

## 8. 「茶水间」场景体系

品牌层负责商标安全，场景层负责情感共鸣。App 内五个核心场景（`frontend/src/lib/scenarios.ts` 已落地，按此顺序排在场景列表最前）：

| 场景 | id | 开放度 | 一句话 |
|---|---|---|---|
| ☕️ 茶水间闲聊 | `pantry-chat` | 1 | 跟 AI 同事 3–5 分钟碎片闲聊，练开场白 |
| 🛗 电梯寒暄 30 秒 | `elevator-30s` | 1 | 30 秒电梯 Social 微对话 |
| 🧊 会议破冰 | `icebreaker` | 2 | 会前 2 分钟破冰话术 |
| 🍻 周五下班前 | `friday-plan` | 2 | weekend plan / 边界感闲聊 |
| 🔥 茶水间热榜 | `pantry-hot` | 3 | 本周热门话题，自由展开 |

场景 id 与界面文案键一一对应：`pantry-chat`↔`scene.pantryChat`、`elevator-30s`↔`scene.elevator30`、`icebreaker`↔`scene.icebreaker`、`friday-plan`↔`scene.fridayPlan`、`pantry-hot`↔`scene.pantryHot`（五语齐全，`node scripts/check-brand.mjs` 会校验 id 是否落地）。

用户路径文案：**「今天去茶水间叨两句？」** —— 把产品动词化（「叨两句」），让中文名长进用户日常用语。原职场任务（站会、客户跟进、延误致歉、周报）保留为「工位任务」，排在其后。

## 9. 产品文案

**App Store**
- 名称：`伴叨 — 办公室里的英语搭子`
- 副标题：每天叨五分钟，把闲聊练成底气
- 首句：选一个茶水间场景，写下你开口想说的那句；它会指出最值得改的一点，陪你改到能说出口。

**一句话介绍**
> Bantora 伴叨 是一个把办公室闲聊练成英语底气的桌面练习台。

**空状态**
- 还没有练习 →「今天还没叨。写一句，就算开场。」
- 意思到了但不地道 →「意思到了，就差一点地道。这句可以这样说。」
- 达标 →「这句能开口了。读一遍，再叨下一句？」

**Onboarding**
- 标题：「今天去茶水间叨两句？」
- 正文：「选一个场景，写下你开口想说的那句；我指出最值得改的一点，再给你一句能直接照抄的说法。」
- 更多入口：「换搭子 · 逛场景 · 语音开口」

## 10. 落地清单（待办）

- [x] `bantora.app` / `.ai` 初查可注册（同日方案）
- [ ] 注册商确认并注册 `bantora.app` / `.ai` / `.io`；`.com` 询价
- [ ] USPTO 第 9 / 41 类实测（Bantora）
- [ ] CNIPA 第 9 / 42 类实测（Bantora / 伴叨 / 班托拉）
- [ ] App Store / Google Play 搜「Bantora」「伴叨」确认无同名
- [ ] 口播测试：让 3 位非英语专业朋友听写 "Bantora"
- [ ] 品牌片 / 商店截图模板按 §7.2 字标与 §5.1 渐变重做

## 11. v4 → v5 迁移记录

| 层 | 改了什么 | 文件 |
|---|---|---|
| 名称 | 展示名 `SentenceCraft 磨句` → `Bantora 伴叨` | `tauri.conf.json`、`index.html`、`i18n/*.ts`（`app.title`）、`config.rs` 默认 `app.name` |
| 视觉 | 批改橙暖纸 → 森林绿/天青/暖黄 | `frontend/src/styles/tokens.css`（唯一来源）、`styles.css`、`components.css` |
| 标识 | 批改痕 + 吉祥物图标 → B 双气泡 | `brand/bantora-*.svg`、`frontend/public/favicon.*`、`src-tauri/icons/**` |
| 场景 | 工位任务为主 → 茶水间五景在前 | `frontend/src/lib/scenarios.ts`、`i18n` 的 `scene.*` |
| 文案 | 写作口径 → 闲聊口径 | `i18n/zh.ts`、`en.ts`、`family.ts`、`README*` |
| 角色 | 磨句家族 → 茶水间同事 | `i18n/family.ts`、`mascots.ts`、`ui/roles.ts` 注释 |
| 门禁 | 巡检改查新名 | `scripts/check-brand.mjs` |

**没动**：`core/` `model/` `store/` `app/` `eval/` 的业务规则与数据结构、会话库 schema、rubric 维度、学习工作台流程、bundle id 与配置目录。
