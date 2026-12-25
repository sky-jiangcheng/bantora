# Bantora 伴叨 · 品牌手册 v6

> 一句话：**办公室里的英语搭子 —— 每天去茶水间叨五分钟，把闲聊练成底气。**
>
> **v6（2026-12-25）标识换向「轻条纹 Ease Bars」**：名称、叙事、场景体系沿用 v5，视觉符号从「B 双气泡 + 森林绿」换成 **三条圆头杠（蓝 → 天蓝 → 暖橙）＋ 蓝底反白应用图标**，配色改为 **信心蓝 / 天蓝 / 暖橙 / 银灰 / 墨黑**。依据是同日定稿的《Bantora 轻条纹品牌视觉规范（终稿 · 方向 C）》。引擎（rubric 打分、错题本、轨迹、学习工作台）不动。
>
> **技术标识不随品牌改名**：bundle id `app.opensay.desktop`、主二进制 `opensay`、配置目录 `opensay`、crate 名 `opensay-*` 一律保留。它们属于实现层，不属于展示层。仓库与本地工作目录已随品牌迁移（2026-12-25 用户决定）：GitHub 仓库为 `sky-jiangcheng/bantora`（旧地址 `sky-jiangcheng/opensay` 自动重定向），本地目录 `bantora`。

## 0. 沿革

| 版本 | 名称 | 视觉 | 定位 |
|---|---|---|---|
| v1–v2 | OpenSay | 气泡声波 / 扁平矢量 | 口语陪练，「开口」 |
| v3（2026-12-24） | OpenSay | 批改橙 + 暖纸，批改痕符号 | 写一句、改一句 |
| v4（2026-12-24） | SentenceCraft / 磨句 | 同上，字标换名 | 英文表达练习（打字） |
| v5（2026-12-25） | Bantora / 伴叨 | 森林绿 → 天青蓝，B 双气泡 | 茶水间职场闲聊（首次换名） |
| **v6（2026-12-25）** | **Bantora / 伴叨** | **轻条纹 Ease Bars（三条圆头杠）+ 蓝底反白图标** | **茶水间职场闲聊（标识换向）** |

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

### 5.1 三色职务（品牌常量，永不换序）

| 色条 | 名称 | HEX | 职务 | 配额 |
|---|---|---|---|---|
| 条 1 | 信心蓝 Talk 聊 | `#0F62FE` | 主色：主按钮底、当前态、标识第一条 | 55% |
| 条 2 | 天蓝 Learn 学 | `#4C8DFF` | 次层：达标 / 正反馈 / 学习进度 | 20% |
| 条 3 | 暖橙 Grow 进 | `#F28C5A` | 「成长时刻」唯一入口：里程碑、Lv 提升 | ≤10% |
| 墨黑 | Ink | `#17181C` | 正文、字标、深色底 | 10% |
| 银灰 | Silver | `#F5F5F7` | 浅色底、底板、留白 | 5% |

**深浅双版分开调校，禁止简单反色**：

| 位置 | 浅色版 | 深色专用 | 蓝底反白（Solid） |
|---|---|---|---|
| 条 1 | `#0F62FE` | `#4589FF` | `#FFFFFF` |
| 条 2 | `#4C8DFF` | `#6EA6FF` | `#BFD6FF` |
| 条 3 | `#F28C5A` | `#FFA06B` | `#FFC9AD` |
| 底色 | `#F5F5F7` / `#FFFFFF` | `#1D1D1F` / `#17181C` | `#0F62FE` |

蓝底反白的条 2、条 3 为浅色调，保证与蓝底对比 ≥3:1。**暖橙永不打底**；UI 大面积底色只用墨黑 / 银灰 / 白，三色条只出现在「进度、等级、里程碑」语境。

### 5.2 UI 令牌（暗色主题，默认）

| 令牌 | 值 | 实测（对 `--bg-panel #1F2125`） |
|---|---|---|
| `--bg` / `--bg-side` / `--bg-panel` | `#17181C` / `#101114` / `#1F2125` | — |
| `--accent` | `#4589FF` | 4.81 ✓（压底色 5.28） |
| `--accent-strong` | `#6EA6FF` | 6.57 ✓ |
| `--on-accent` | `#0B1220` | 压主色 5.56 ✓（白字仅 3.1 ✗） |
| `--good` | `#6EA6FF` | 6.57 ✓ |
| `--warn` | `#FFA06B` | 8.07 ✓ |
| `--bad` | `#FF7066` | 5.96 ✓ |
| `--text` | `#F0F1F4` | 14.33 ✓ |
| `--text-dim` | `#B9BCC4` | 8.50 ✓ |
| `--text-faint` | `#85888F` | 4.53 ✓ |
| `--hint` | `#9DB9F0` | 8.97 ✓（压底色） |

### 5.3 UI 令牌（浅色主题）

| 令牌 | 值 | 实测 |
|---|---|---|
| `--bg` / `--bg-side` / `--bg-panel` | `#F5F5F7` / `#ECEDF0` / `#FFFFFF` | — |
| `--accent` | `#0F62FE` | 银灰 4.61 / 白 5.03 ✓ |
| `--accent-strong` | `#0B62D6` | 5.66 ✓ |
| `--on-accent` | `#FFFFFF` | 压主色 5.03 ✓ |
| `--good` | `#1E5FCB`（天蓝压白只有 3.22，故正反馈走深一档） | 5.95 / 5.46 ✓ |
| `--warn` | `#A9581F` | 5.15 / 4.73 ✓ |
| `--bad` | `#C8342B` | 5.30 / 4.86 ✓ |
| `--text` | `#17181C` | 16.31 ✓ |
| `--text-dim` | `#55575E` | 6.68 ✓ |
| `--text-faint` | `#6C6E75` | 4.71 / 5.13 ✓ |
| `--hint` | `#3B57A8` | 6.24 ✓ |

### 5.4 标识色板

只服务标识与应用图标：浅色版 `#0F62FE / #4C8DFF / #F28C5A`；深色专用 `#4589FF / #6EA6FF / #FFA06B`；蓝底反白 `#FFFFFF / #BFD6FF / #FFC9AD`；单色版纯黑 `#17181C`、纯白、三档灰（`#17181C / #55565C / #AEAEB2`）。

## 6. 字体

- 拉丁字标：**手绘圆头几何无衬线**（全小写 `bantora`，13 单位等线，端点与条纹同为圆头——图形与文字同血脉）。资产里已全部转曲，构建期不需要字体文件，也就没有授权问题。
- 中文「伴叨」：**思源黑体 Medium / Noto Sans SC Medium**（SIL OFL，可商用可嵌入），字距 +14%。**PingFang SC 仅限 Apple 平台随系统调用，禁止嵌入可分发安装包或海报源文件。**
- UI 正文：系统字体栈（PingFang SC / SF Pro / Segoe UI）不变——界面要快、要稳。
- 分数 / 数字：等宽字体（JetBrains Mono / SF Mono），保留「测量感」。

## 7. 标识：轻条纹 Ease Bars

### 7.1 概念

**三条圆头杠 = 聊 Talk · 学 Learn · 进 Grow。** 由粗到细、由长到短、左对齐，同时读作「打字中的对话节奏」「学习进度条」「声波」；深→浅的推进感就是「从开口聊到有底气」的成长叙事。它是模数系统而非单个 logo：

| 规格 | 构成 | 使用尺寸 | 场景 |
|---|---|---|---|
| 完整版 Full | 3 条（蓝→天蓝→橙），条宽 18/15/12，条长 76/56/38，间距 24（128 视框） | ≥48px | 启动页、商店图标、印刷物料、首屏 |
| 紧凑版 Compact | 2 条（蓝→天蓝），条宽 22/18，条长 76/50 | 20–48px | 窗口标题栏、favicon(32)、名片 |
| 超小版 Mini | 2 条加粗，条宽 24/20，条长 76/46 | <20px | 托盘、通知、行内、列表头像 |

**模数宪法**：首条线宽的一半 = 圆头半径 R；条纹间距恒 = 1.33 × 首条线宽；三色顺序永不调换（蓝在最上）；深浅双版各自调校，禁止简单反色；最小安全留白 = 1 × 首条线宽。**≥48px 必须三色齐上，20–48px 换紧凑版，<20px 换超小版**——不许把完整版硬缩到 24px 以下。

### 7.2 八条红线

1. 不旋转（恒水平左对齐）；2. 不描边 / 不投影；3. 不加条、不换序（永远 3 条，蓝→天蓝→橙）；4. 不等长等粗；5. 不渐变（三色各自纯色）；6. 不拉伸变形（圆头端点不可压扁）；7. 不自创浅色（只取 §5.1 色表）；8. 不拿暖橙做主底。

一句话：**「水平、纯色、三条、渐进、左对齐」**。

### 7.3 资产与生成

| 资产 | 文件 |
|---|---|
| 完整版 | `brand/bantora-bars-full.svg`（浅色）/ `-dark.svg` / `-solid.svg` |
| 紧凑版 / 超小版 | `brand/bantora-bars-compact.svg`、`-compact-dark.svg`、`bantora-bars-mini.svg`、`-mini-dark.svg` |
| 单色版（商标注册 / 单色印刷 / 雕刻 / 深底角标） | `brand/bantora-bars-mono-black.svg`、`-white.svg`、`-gray.svg` |
| 横排字标（正式场合） | `brand/bantora-lockup.svg`、`bantora-lockup-dark.svg` |
| 竖排字标（社媒 / 周边 / 贴纸） | `brand/bantora-lockup-stacked.svg`、`-stacked-dark.svg` |
| 应用图标源 | `brand/bantora-appicon.svg` → `bantora-appicon-source.png`（1024 满幅蓝底反白，无自带圆角） |
| favicon | `frontend/public/favicon.svg`（32px 档用紧凑版两条杠） |

生成脚本：[`scripts/render-bars.py`](../scripts/render-bars.py)（几何 + 中文字形转曲，依赖 fontTools / brotli 的 venv 与 Noto Sans SC 子集）。

```bash
/tmp/brandenv/bin/python scripts/render-bars.py
sips -s format png -z 1024 1024 brand/bantora-appicon.svg --out brand/bantora-appicon-source.png
sips -s format png -z 32 32 frontend/public/favicon.svg --out frontend/public/favicon.png
PYTHON=/path/to/python3 node scripts/render-brand.mjs
PYTHON=/path/to/python3 node scripts/build-appicon.mjs
```

字标组合规则：符号与字标间距 = 2 × 首条线宽；`伴叨` 字高 ≈ 字标 x-height × 1.2，永不单独与符号组合（单语言场合只出纯 `bantora` 或纯 `伴叨`）。标题栏只允许紧凑版两条杠 + 小写 `bantora`，不放中文与竖线。

### 7.4 应用图标

- macOS 用 squircle（约 22.4% 圆角）+ **蓝底反白**：#0F62FE 满幅底板 + 白色 / 浅天蓝 / 浅橙三条杠；Windows 备圆形版。
- 16px 托盘档减为两条并加粗（见 Mini）。
- 平台变体由 `scripts/render-brand.mjs` 出（Windows / Linux / Android / iOS / `.ico`，iOS 必须无 alpha），macOS 分层图标由 `scripts/build-appicon.mjs` 用 `actool` 编 `Assets.car` + `AppIcon.icns`。

### 7.5 标识分层：品牌符号 vs 应用内角色

| 载体 | 用什么 | 原因 |
|---|---|---|
| 应用图标 / Dock / 商店 / README / 官网 | **轻条纹标识** | 品牌识别第一层，几何、可缩、可单色 |
| 应用内大插画（≥64px） | 茶水间同事插画（家族资产） | 界面里说话的是「人」，需要温度 |
| 应用内小头像（32–34px） | 同事简化头像 | 小尺寸缩插画只会糊 |
| 首屏品牌位 | 完整版三条杠（46px，CSS 变量取色） | 首屏是品牌落地最贵的一屏 |

角色家族（阿叩、格瑞、克莱尔、艾玛、文森、丹尼尔、小卡、妈妈、爸爸、噗噜、小译）沿用，称呼为**茶水间同事 / Bantora crew**，造型规范见 [`FAMILY.md`](FAMILY.md)。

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

## 11. v5 → v6 迁移记录

| 层 | 改了什么 | 文件 |
|---|---|---|
| 标识 | B 双气泡 + 灯点 → 三条圆头杠；新增紧凑/超小/单色/竖排共 16 个 SVG | `brand/bantora-bars-*.svg`、`brand/bantora-lockup*.svg`、`scripts/render-bars.py` |
| 图标 | 森林绿渐变 + 白 B → 蓝底反白条纹 | `brand/bantora-appicon.svg`、`brand/bantora-appicon-source.png`、`src-tauri/icons/**`（`Assets.car` / `AppIcon.icns` 重编） |
| 视觉 | 森林绿 → 信心蓝 / 天蓝 / 暖橙 / 银灰 / 墨黑 | `frontend/src/styles/tokens.css`（唯一来源）、`styles.css` |
| 页面元素 | 打字指示器改三色点（蓝→天蓝→橙）；首屏加完整版品牌符号；成长头像渐层转品牌蓝 | `frontend/src/ui/brand-mark.ts`（新增）、`ui/messages.ts`、`styles.css` |
| 门禁 | 巡检新增条纹资产、八条红线（禁渐变）与三色令牌校验 | `scripts/check-brand.mjs` |

v5 的 B 双气泡资产（`brand/bantora-mark*.svg`、`render-mark.py`、`render-lockup-v5.py`）已删除，git 历史里仍可取回。

**没动**：`core/` `model/` `store/` `app/` `eval/` 的业务规则与数据结构、会话库 schema、rubric 维度、学习工作台流程、bundle id `app.opensay.desktop`、主二进制 `opensay`、配置目录 `opensay`。
