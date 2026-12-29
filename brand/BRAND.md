# SoloLexis · 品牌手册 v7

> **现行品牌名：SoloLexis**（读音 /ˈsoʊloʊ ˈlɛksɪs/；Solo + Lexis）。Bantora / 伴叨 / Zantela 为历史名称，见 §0 沿革；图标与几何符号（茶话泡）沿用 v7 定稿，本次只改品牌文字层。
>
> 一句话：**碎片时间里的安静语言自习角落 —— 用打字练表达，把一句句话说顺、写稳。**
>
> **v7（2026-12-25）标识改向「茶话泡 Bubble Bars」**：名称、叙事、场景体系沿用 v6，视觉符号从「三条孤杠」换成 **一个正在说话的对话气泡 + 里面三条正在打字的圆头杠**；应用图标同时重做——满幅品牌渐变底板 + 白色气泡 + 柔和投影 + 三色条杠（最下一条暖橙）。起因是 v6 的图标**精简但无感**：三条横杠在任何图标集里都只是「菜单 / 加载中」的通用符号，用户记不住。v7 给条杠一个载体（说话这件事本身），尾巴那个向下的钩子是唯一的记忆点。轻条纹 Ease Bars 不删除，**降级为模块化零件系统**（打字节奏 / 进度 / 里程碑）。引擎（rubric 打分、错题本、轨迹、学习工作台）不动。
>
> **技术标识与资产已分家**：品牌资产文件名统一为 `sololexis-*`，仓库 slug 为 `sky-jiangcheng/sololexis`（本地目录同名）；bundle id `app.zantela.desktop`、主二进制 `zantela`、配置目录 `zantela`、crate 名 `zantela-*`、前端包名 `zantela-frontend` 仍保留旧值——它们属于实现层，改一次要动构建产物与用户配置路径，风险大于收益。

## 0. 沿革

| 版本 | 名称 | 视觉 | 定位 |
|---|---|---|---|
| v1–v2 | OpenSay | 气泡声波 / 扁平矢量 | 口语陪练，「开口」 |
| v3（2026-12-24） | OpenSay | 批改橙 + 暖纸，批改痕符号 | 写一句、改一句 |
| v4（2026-12-24） | SentenceCraft / 磨句 | 同上，字标换名 | 英文表达练习（打字） |
| v5（2026-12-25） | Bantora / 伴叨 | 森林绿 → 天青蓝，B 双气泡 | 茶水间职场闲聊（首次换名） |
| v6（2026-12-25） | Bantora / 伴叨 | 轻条纹 Ease Bars（三条圆头杠）+ 蓝底反白图标 | 茶水间职场闲聊（标识换向） |
| **v7（2026-12-25）** | Bantora / 伴叨 | **茶话泡 Bubble Bars（气泡 + 三条打字杠）+ 渐变底板应用图标** | **茶水间职场闲聊（标识再换向）** |
| 改名（2026-12-29） | **SoloLexis** | 符号几何不变；资产改名 `sololexis-*`，字标重排为 `SoloLexis` | 碎片时间安静自习，多语言打字练表达 |

v3/v4 的资产与决策记录保留在 `brand/BRAND-v3-PROPOSAL.md`、`brand/sentencraft-lockup*.svg`、`brand/v3-concepts/`，按历史理解，不再作为现行口径。

## 1. 命名

| 层 | 取值 | 说明 |
|---|---|---|
| 现行英文名 | **SoloLexis** | *Solo* 表示独自、按自己的节奏；*Lexis* 表示词汇与表达，贴合先写后说的练习方式 |
| 历史名称 | Bantora / 伴叨 | 上一版品牌，仅用于沿革与旧资产追溯，不做日常称呼 |
| 技术标识 | `zantela` | 见文首，不随品牌改 |

**查重状态（必须如实标注）**：SoloLexis 的商标第 9 / 41 / 42 类、域名实时 WHOIS、各地区商店近形、社媒账号**尚未正式确认**；公开网页检索干净 ≠ 商标可注册，终审前不得视为已获品牌安全。

## 2. 定位

- **品类**：职场英语闲聊练习（不是口语课，不是 AI 聊天，不是背单词）。
- **核心承诺**：每天三五分钟，跟一个 AI 同事在茶水间聊两句；聊完你就知道哪句该换个说法。
- **差异点**：场景是**办公室的真实三五分钟**（茶水间、电梯、会前破冰、周五下班），不是泛化的「日常英语」。练习方式是「先写下来、被指出一句最值得改的、照抄一句更好的、再读出来」——文字可打分、可对比、可回滚，语音是出口不是入口。
- **人群**：外企 / 出海团队里「想得出、说不出」的中级学习者；需要英文寒暄与破冰的职场人；雅思托福口语里卡在 small talk 的备考者。
- **人格**：圆润、往返、陪伴、轻快——一个「愿意跟你多聊两句」的同事。默认鼓励型，可切严谨批改。

### 2.1 为什么品牌层换、引擎层不换

「茶水间」是**场景层**，负责情感共鸣；商标安全、视觉识别是**品牌层**；rubric 打分、错题归档、连续学习是**引擎层**。三层解耦，所以这次重构只动前两层：场景表加五个茶水间任务，视觉换色与标识，文案换口径。引擎与数据结构保持兼容，旧会话、旧评分、旧学习单元全部继续可读。

## 3. Slogan

- 英文主：**Practice quietly, say it steadily.**
- 中文主：**碎片时间，安静练表达。**
- 组合式（主组合）：`SoloLexis ｜ Practice quietly, say it steadily. ／ 碎片时间，安静练表达。`
- 备选（英）：Type your line, get it refined, then say it out loud. / A quiet corner for language practice in spare moments.
- 备选（中）：独处碎片时间的语言自习角。 / 先写下来，再顺成一句能开口的话。
- 社媒：`#SoloLexis` ／ `#安静学语言`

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

**茶话泡（v7 符号）自身两色**：气泡底 + 条杠负形，成对出现——浅底版 `#0F62FE` 气泡 + `#FFFFFF` 条杠；深底版 `#4589FF` 气泡 + `#0B1220` 条杠（界面内由 `--brand-mark` / `--brand-mark-bar` 两个 CSS 变量承载，深浅主题自动跟随）。**应用图标底板**另有一组渐变与暖光，见 §7.4；底板不属于符号，符号永远纯色。

## 6. 字体

- 拉丁字标：**SoloLexis**，字标用 **Quicksand SemiBold**（SIL OFL，几何圆头，端点与茶话泡同血脉），字距 +2%，全部转曲——构建期不需要字体文件，也没有授权问题。
- 字标与符号的关系：符号在左、字样在右（横排）；竖排时符号在上、字样在下。字样光学中心对齐气泡本体中心，符号与字样间距 = 2.6 × 首条线宽。
- 中文名：SoloLexis 暂不设日常称呼中文；如需商店展示副标题，使用场景描述（「碎片时间的语言自习角」），不沿用旧名「伴叨」。
- UI 正文：系统字体栈（PingFang SC / SF Pro / Segoe UI）不变——界面要快、要稳。
- 分数 / 数字：等宽字体（JetBrains Mono / SF Mono），保留「测量感」。

## 7. 标识：茶话泡 Bubble Bars

### 7.1 概念

**一个正在说话的对话气泡，里面是三条正在打字的 Ease Bars。**

v6 的轻条纹极简、克制，但三条孤零零的横杠在任何图标集里都只是「菜单 / 加载中」的通用符号——没有故事、没有钩子，用户记不住。v7 给这三条杠一个**载体**：对话气泡就是「说话这件事本身」，三色条杠于是从装饰变成「他正在回你一句」。气泡左下那个向下扫出的软尾巴是整枚标识唯一的记忆点，也是它在 16px 仍然认得出来的原因。

轻条纹 Ease Bars **不删除**：它降级为**模块化零件系统**，负责打字指示、进度条、等级里程碑；凡是需要「SoloLexis 的脸」的地方，一律用茶话泡。

| 规格 | 构成 | 使用尺寸 | 场景 |
|---|---|---|---|
| 完整版 Full | 气泡 + 3 条杠（条宽 12/10/8，条长 60/43/26） | ≥48px | 首屏、字标、应用图标、印刷物料 |
| 紧凑版 Compact | 气泡 + 2 条杠（条宽 13/11，条长 54/38） | 20–48px | 窗口标题栏、favicon(32)、名片 |
| 超小版 Mini | 气泡 + 1 条杠（条宽 14，条长 46） | <20px | 托盘、通知、行内、列表头像 |

**几何模数（128 视框）**：

- 气泡身体：x 16→116、y 16→92；顶部 / 右侧圆角 28，左下角 6（尾巴从那儿长出来）。
- 尾巴：外缘与身体左缘**齐平**（x = 16），向左下扫出，尖端圆润，落在 (12, 108)。**外缘不得内缩**——内缩会在身体与尾巴之间留一个凹口，缩到 32px 就成了脏边。
- 条杠：左对齐 x = 34，条宽 12/10/8，条长 60/43/26，圆头；条距恒 24 / 23。
- 紧凑版：x = 34，条宽 13/11，条长 54/38。超小版：条宽 14，条长 46。
- **≥48px 必须三色齐上，20–48px 换紧凑版，<20px 换超小版**——不许把完整版硬缩到 24px 以下。

### 7.2 八条红线（v7 修订）

1. 不旋转（条杠恒水平左对齐）；2. **符号本体**不描边 / 不投影（应用图标底板除外，见 §7.4）；3. 不加条、不换序；4. 不等长等粗；5. **符号内**三色各自纯色、禁止渐变（应用图标底板除外）；6. 不拉伸变形（圆头端点不可压扁）；7. 不自创浅色（只取 §5.1 色表）；8. 不拿暖橙做主底。

一句话：**「水平、纯色、三条、渐进、左对齐；再加一个正在说话的气泡」**。

### 7.3 资产与生成

| 资产 | 文件 |
|---|---|
| 符号 · 浅底版 | `brand/sololexis-mark.svg`（信心蓝气泡 + 白色条杠） |
| 符号 · 深底版 | `brand/sololexis-mark-dark.svg`（天蓝气泡 + 墨色条杠） |
| 紧凑版 / 超小版 | `brand/sololexis-mark-compact.svg`、`-compact-dark.svg`、`sololexis-mark-mini.svg`、`-mini-dark.svg` |
| 单色版（商标注册 / 单色印刷 / 雕刻 / 深底角标） | `brand/sololexis-mark-mono-black.svg`、`-white.svg`、`-gray.svg`（mask 真镂空，可叠任意底） |
| 横排字标（正式场合） | `brand/sololexis-lockup.svg`、`sololexis-lockup-dark.svg` |
| 竖排字标（社媒 / 周边 / 贴纸） | `brand/sololexis-lockup-stacked.svg`、`-stacked-dark.svg` |
| 应用图标源 | `brand/sololexis-appicon.svg` → `sololexis-appicon-source.png`（1024 满幅，无自带圆角） |
| favicon | `frontend/public/favicon.svg`（32px 档用紧凑版） |
| **零件系统（v6 遗存）** | `brand/sololexis-bars-*.svg`：打字指示 / 进度 / 里程碑，不承担品牌识别 |

生成脚本：

| 脚本 | 负责 | 说明 |
|---|---|---|
| `scripts/render-bubble.py` | 符号（茶话泡）+ 应用图标源 + favicon | **几何唯一权威**；界面内联版 `frontend/src/ui/brand-mark.ts` 必须逐值一致，`check-brand.mjs` 会校验 |
| `scripts/render-wordmark.py` | 四个 lockup（横/竖 × 浅/深） | 导入 bubble 的几何生成符号，再用 Quicksand 转曲字样 |
| `scripts/render-bars.py` | `sololexis-bars-*` 零件系统 | 只出零件，不写字标 / 图标 / favicon，避免互相覆盖 |

```bash
/tmp/brandenv/bin/python scripts/render-bubble.py       # 符号 + 图标源 + favicon
/tmp/brandenv/bin/python scripts/render-wordmark.py     # 字标
python3 scripts/render-bars.py                          # 零件系统
PYTHON=/tmp/brandenv/bin/python node scripts/render-brand.mjs
PYTHON=/tmp/brandenv/bin/python node scripts/build-appicon.mjs
```

字标组合规则：标题栏只允许紧凑版符号（20–48px），不放字样；单语言场合可用「符号 + SoloLexis」横排，不叠加副标题。

### 7.4 应用图标

- **满幅底板 + 白色气泡 + 三色条杠**。底板是 135° 品牌渐变（`#4A93FF → #1467FE → #0C50D6`），右下角一抹极淡暖橙（`#FFB27F` 24%）——「茶水间的暖意」，不破主色、不抢形状。
- 气泡有柔和投影（dy 18 / σ 26 / `#06245C` 30%），从底板上浮起来；这是**唯一**允许在图标里出现的投影。
- 条杠用**三色职务原色**（`#0F62FE` / `#4C8DFF` / `#F28C5A`）。最下面那条暖橙是全图标唯一的暖点，也是记忆点。
- 满幅无内边距：圆角由系统遮罩生成；iOS 必须无 alpha（App Store 拒收带 alpha 的营销图）。
- 平台变体由 `scripts/render-brand.mjs` 出（Windows / Linux / Android / iOS / `.ico`），macOS 分层图标由 `scripts/build-appicon.mjs` 用 `actool` 编 `Assets.car` + `AppIcon.icns`。

### 7.5 标识分层：品牌符号 vs 应用内角色

| 载体 | 用什么 | 原因 |
|---|---|---|
| 应用图标 / Dock / 商店 / README / 官网 | **茶话泡标识** | 品牌识别第一层，几何、可缩、可单色 |
| 界面内品牌位 | **茶话泡**（`--brand-mark` / `--brand-mark-bar` 取色，深浅自动跟随） | 与图标同一枚符号 |
| 应用内角色头像（24–96px） | **角色徽章**（SVG 圆形徽章 + 角色专属色 + 浅色剪影 + 一个识别特征件） | 矢量小尺寸不糊；不再出现方形白底 |
| 应用内大插画（≥64px） | 茶水间同事插画（家族资产，**按原比例 + 圆角**显示） | 界面里说话的是「人」，需要温度；方形裁切会露出背景方块 |
| 打字指示 / 进度 / 里程碑 | **轻条纹 Ease Bars** | 零件系统，不承担品牌识别 |

角色家族（阿叩、格瑞、克莱尔、艾玛、文森、丹尼尔、小卡、妈妈、爸爸、噗噜、小译）沿用，称呼为**自习角落同伴 / SoloLexis crew**，造型规范见 [`FAMILY.md`](FAMILY.md)。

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
- 名称：`SoloLexis — 碎片时间的语言自习角`
- 副标题：用打字练表达，独处碎片时间安静练口语与写作
- 首句：选一个场景，写下你开口想说的那句；它会指出最值得改的一点，陪你改到能说出口。

**一句话介绍**
> SoloLexis 是一个本地优先的桌面语言练习台：碎片时间、独处安静，先写后说，逐句打磨口语句子与作文。

**空状态**
- 还没有练习 →「今天还没叨。写一句，就算开场。」
- 意思到了但不地道 →「意思到了，就差一点地道。这句可以这样说。」
- 达标 →「这句能开口了。读一遍，再叨下一句？」

**Onboarding**
- 标题：「今天去茶水间叨两句？」
- 正文：「选一个场景，写下你开口想说的那句；我指出最值得改的一点，再给你一句能直接照抄的说法。」
- 更多入口：「换搭子 · 逛场景 · 语音开口」

## 10. 落地清单（待办）

- [ ] 注册商确认并注册 SoloLexis 可用域名（`.app` / `.ai` / `.com` 等，以实时 WHOIS 为准）
- [ ] USPTO 第 9 / 41 类实测（SoloLexis）
- [ ] CNIPA 第 9 / 42 类实测（SoloLexis）
- [ ] App Store / Google Play 搜「SoloLexis」确认无同名近形
- [ ] 口播测试：让 3 位非英语专业朋友听写 "SoloLexis"
- [ ] 品牌片 / 商店截图模板按 §7.2 字标与 §5.1 渐变重做

## 11. v6 → v7 迁移记录

| 层 | 改了什么 | 文件 |
|---|---|---|
| 标识 | 三条孤杠 → **茶话泡**（气泡 + 三条打字杠）；新增紧凑 / 超小 / 单色（真镂空）共 11 个 SVG；字标换新符号 | `brand/sololexis-mark*.svg`、`brand/sololexis-lockup*.svg`、`scripts/render-bubble.py` |
| 图标 | 蓝底反白平涂 → **满幅品牌渐变底板 + 白色气泡 + 柔和投影 + 三色条杠**，最下一条暖橙 | `brand/sololexis-appicon.svg`、`brand/sololexis-appicon-source.png`、`src-tauri/icons/**`（`Assets.car` / `AppIcon.icns` 重编） |
| 零件系统 | Ease Bars 保留但**降级**为零件（打字节奏 / 进度 / 里程碑），不再承担品牌识别 | `brand/sololexis-bars-*.svg`、`frontend/src/ui/brand-mark.ts` |
| 界面 | 品牌符号位改用茶话泡（`brandMark()`），颜色走 `--brand-mark` / `--brand-mark-bar`；首屏主视觉改按原比例 + 圆角显示，不再方形裁切 | `frontend/src/ui/brand-mark.ts`、`frontend/src/ui/messages.ts`、`frontend/src/styles.css`、`frontend/src/styles/tokens.css` |
| 角色标识 | 方形 PNG 照片 → **设计化 SVG 角色徽章**（圆形 + 专属色 + 浅色剪影 + 识别特征件） | `frontend/public/roles/*.svg`、`frontend/src/mascots.ts`、`frontend/src/ui/roles.ts`、`brand/FAMILY.md` |
| 门禁 | 巡检新增茶话泡资产、符号与界面内联几何一致性、渐变红线（仅底板允许）校验 | `scripts/check-brand.mjs` |

**没动**：`core/` `model/` `store/` `app/` `eval/` 的业务规则与数据结构、会话库 schema、rubric 维度、学习工作台流程、bundle id `app.zantela.desktop`、主二进制 `zantela`、配置目录 `zantela`。

## 12. v7 → SoloLexis 收口记录（2026-12-29）

| 层 | 改了什么 | 文件 |
|---|---|---|
| 资产命名 | `brand/zantela-*` → `brand/sololexis-*`（27 个文件：符号 9 / 零件 10 / 字标 4 / 图标 2 / 板 1 / logo 1） | `brand/**`、`scripts/render-*.py`、`scripts/render-brand.mjs`、`scripts/build-appicon.mjs`、`scripts/check-brand.mjs` |
| 字标 | 旧字母字形 → **SoloLexis**（Quicksand SemiBold 转曲，字距 +2%），横排 / 竖排 × 浅 / 深共 4 版由 `render-wordmark.py` 统一生成 | `brand/sololexis-lockup*.svg`、`scripts/render-wordmark.py`（新增）|
| 生成分工 | bubble 只管符号 / 图标 / favicon；wordmark 只管字标；render-bars 降级为纯零件，三者不再互相覆盖 | `scripts/render-bubble.py`、`scripts/render-wordmark.py`、`scripts/render-bars.py` |
| 图标 | 底板与几何不变，随符号资产改名重出全套平台图标与 `Assets.car` / `AppIcon.icns` | `brand/sololexis-appicon-source.png`、`src-tauri/icons/**` |
| 文档 | README 双语、FAMILY、QUICKSTART 的资产路径与仓库链接改到 `sololexis` | `README*.md`、`FAMILY.md`、`docs/QUICKSTART*.md` |
| 仓库 | 本地目录 `bantora` → `sololexis`，GitHub `sky-jiangcheng/zantela` → `sky-jiangcheng/sololexis`，remote 同步改名 | git / GitHub |

**组件标题口径**：所有 SVG 的 `<title>` / `aria-label` 统一为 `SoloLexis …`，不再出现旧名；`check-brand.mjs` 会扫 `brand/*.svg` 与 favicon，发现旧名即失败。

**文件名提示**：v5 的 B 双气泡资产曾用过 `brand/sololexis-mark*.svg` 这一族文件名（已删除，git 历史里仍可取回）。v7 的茶话泡沿用同一族文件名，但含义已完全改变——看历史时别把两者当成同一件东西。
