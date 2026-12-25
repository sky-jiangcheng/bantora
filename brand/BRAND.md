# SentenceCraft 磨句 · 品牌手册 v4

> 一句话：**给不敢开口的人，一个每天都想打开的英语陪练。**
>
> **v3（2026-12-24）定位升级落地**：UI 主色切换为批改橙 `#FF6B4A`（本手册 §5 自此与代码一致）、声波青复活为达标专用色、新增「批改痕」符号系统与字标、吉祥物改为「会改句子」姿态体系。决策记录见 [`BRAND-v3-PROPOSAL.md`](BRAND-v3-PROPOSAL.md)。
>
> **v4（2026-12-24）命名迁移**：展示名改为 **SentenceCraft / 磨句**。原因：OpenSay 的 “Say” 与中文「开口」都把第一预期指向口语，而产品优势是「写一句 → 逐句批改 → 改写」。TalkMe 已排除：同名 AI 口语产品已存在于 App Store 与 talkme.ai。技术标识保持 `opensay`（bundle id、配置目录、仓库、crate），不属于展示层；本手册 v3 章节中的旧名与旧资产文件名按历史记录理解。

## 1. 命名决策（含查重结论）

原推荐 **Parlo** 经线上核查已被占用，不能使用。核查结果：

| 候选 | 核查结果 | 结论 |
|---|---|---|
| Parlo | `parlo.io` 现属 ServiceNow（同名 AI 对话公司被收购） | ❌ 商标风险高 |
| Parley | `parley.app` 已有同名录音 App；`parley.ai` 挂牌 18 万美元 | ❌ 冲突 |
| Patter | `patter.com` 为真实公司；`patter.ai` 挂牌 28 万美元 | ❌ 冲突 |
| Voca | `voca.app` / `voca.ai` 均为待售域名 | ⚠️ 需高价收购 |
| **OpenSay** | `opensay.app` 无 DNS 解析，可注册 | ⚠️ v3 采用，v4 退役（名字偏口语） |
| **TalkMe** | 已有同名 AI 口语产品与 talkme.ai | ❌ 直接竞品，排除 |
| **SentenceCraft** | `sentencraft.com` / `.app` 初查无解析；GitHub/npm/PyPI 未占用 | ✅ **v4 采用** |

**最终命名（v4）：中文「磨句」 / 英文「SentenceCraft」 / 域名 `sentencraft.app`（待注册）**

> 商标仍需在**第 9 类（软件）+ 第 41 类（教育）**做正式检索，线上核查不能替代商标查询。

## 2. 品牌定位

- **品类**：英文表达练习（不是口语课，不是 AI 聊天，不是背单词）
- **核心承诺**：写一句，改一句；改完的句子，才说得出来。
- **差异点**：以**打字**为练习方式。文字是唯一能被逐句打分、逐句对比、逐句回滚的载体。AI 只做三件事——出题、指出一句最值得改的地方、给一句能直接照抄的表达。不做题库、不做打卡绑架、不做发音评分。
- **人群**：雅思 / 托福备考者（口语与写作共用同一套表达底子）、需要英文书面输出的职场人（邮件、汇报、面试）、被「想得出、说不出」卡住的中级学习者。
- **人格**：默认「鼓励型编辑」——先说这句哪里说对了，再指出一句最值得改的，可切换「严谨批改老师」。与产品的双 Persona 一致。

### 2.1 为什么是打字

口语的瓶颈通常不在发音，而在「想不到词、句子结构单一、说出来不地道」。发音评分这条赛道已经过度拥挤，且很难做到可信；文字批改则可以解释、可以对比、可以归档——这正是 `core/` 里 rubric 打分、错题本、轨迹三件事存在的前提。

**打字不是对说话的降级，而是把「表达」从「发音」里拆出来单独练**：先解决说什么、怎么说，再用朗读把这句话说出来。所以语音在产品里的位置是**出口**（朗读、跟读），不是入口。

这条决定 UI 的主屏形态：默认界面是「情境 + 稿纸 + 批改」，不是聊天窗口。聊天流退为其下的「这段对话」子视图。

## 3. Slogan

- 主：**先写对，再开口。**
- 英：**Write it right. Then say it.**
- 备选：写一句，改一句，会一句。 / 每一句都被改过。

## 4. 语气（Voice & Tone）

1. **说人话，不说教**——不写"您应当注意"，写"这句试试这样说"。
2. **先肯定，再纠错**——每次反馈先给一句"这句能听懂"，再指出问题。
3. **不制造焦虑**——不说"你还差得远"，说"这次比上次顺了"。
4. **短句、动词开头**——"改这一句""换个说法""读一下"。

## 5. 色彩

> **v3 起本表即 UI 现实**：`frontend/src/styles/tokens.css` 是唯一来源，本表与它逐值对齐（此前手册的开口橙从未进过代码，2026-12-24 起生效）。

| 角色 | 名称 | HEX | 用途 | 对比度实测 |
|---|---|---|---|---|
| 主色 | 批改橙 | `#FF6B4A` | 按钮底、强调、暗主题 accent 文字 | 暗背景 5.97 ✓ |
| 主色深 | 深橙 | `#F2502F` | 渐变、按压态 | 白字 3.52（仅大字号） |
| 亮主题主色 | 深批改橙 | `#C93A20` | 亮主题 accent 文字/链接 | 4.89 ✓（原色亮背景 2.70 ✗） |
| 按钮文字 | 墨蓝 | `#1B2A41` | **压橙底的按钮/徽章文字** | 5.13 ✓（白字 2.82 ✗ 已弃用） |
| 文字 | 墨蓝 | `#1B2A41` | 正文、深色背景 | — |
| 辅助 | 声波青 | `#3DD6C4` / 亮 `#0B7A6F` | 分数、达标、正反馈（`--good`） | 暗 9.31 / 亮 ≈4.9 ✓ |
| 背景 | 米白 | `#F6F4F1` | 页面底色（tokens 暖纸中性系不变） | — |
| 批改红 | 鲜红 | `#E8322A` | **仅批改痕语义**（删除线、红叉），不作通用错误色 | — |

橙色对应"开口/行动"，青色对应"被听见/正反馈"。错误提示仍走 tokens 的 `--bad`，红色只出现在批改语义（diff 删除痕、红笔叉）。**按钮一律橙底墨蓝字**——这条已写进 tokens 注释，不许改回白字。

### 5.1 标识色板（吉祥物专用，随 v2 标识新增）

产品 UI 色板与**标识色板**是两套，后者只服务于「开口 girl」这个形象，两者不要混用。

| 角色 | 名称 | HEX | 用途 |
|---|---|---|---|
| 底板 | 奶油米 | `#F3EDE1` | 圆角方形底板、整体留白 |
| 主服装 | 宝蓝 | `#2F62C4` | T 恤、品牌主色块 |
| 强调 | 明黄 | `#FFC93C` | 闪电徽章、视觉重音 |
| 点睛 | 鲜红 | `#E8322A` | 发绳、舌头、活力点缀 |
| 肤色 | 可可棕 | `#C08048` | 面部主色 |
| 发色 | 墨棕黑 | `#1A1210` | 头发 |

> 闪电徽章是标识里唯一的"品类符号"——"瞬间开口、话匣子一下打开"，比麦克风更轻，比字母 O 更专属。

## 6. 字体

- 中文：**PingFang SC**（macOS）/ 思源黑体（跨平台兜底）
- 英文：**Inter** 或 SF Pro
- 分数/数字：**等宽字体**（如 JetBrains Mono），让 85 / 92 这类数字对齐、有"测量感"

## 7. 标识概念

### 7.1 v3 标识：批改痕 + 会改句子的女孩（现行，2026-12-24 起）

> v2「捧脸说话」降级为次要表情（形象接替随家族资产批次重跑执行）；决策依据见 [`BRAND-v3-PROPOSAL.md`](BRAND-v3-PROPOSAL.md)。

**符号系统：批改痕（品牌第一记忆，先于吉祥物）**

- **删除线 / 红叉**（`#E8322A`）＝ 删掉错的 → UI diff 的删除标记
- **上扬下划线 + 箭头**（`#FF6B4A`）＝ 改对的往上走 → 「升级表达」标记、得分上升
- 矢量源：[`v3-concepts/mark-correction.svg`](v3-concepts/mark-correction.svg)；**≤32px 只用箭头**（64px 实测红叉糊、箭头可辨）
- 应用位：字标 lockup、favicon、加载动画（描边动画 = 批改笔写字）、diff 高亮、评分卡

**吉祥物 v3 姿态（角色设定不变，改姿态叙事）**

| 姿态 | 定位 | 用途 | 概念图 |
|---|---|---|---|
| **伏案改句** | 主姿态 | 欢迎页 hero、官网、App 图标 | [`v3-concepts/pose-desk.jpg`](v3-concepts/pose-desk.jpg) |
| **举笔宣言** | 达标时刻 | 达标庆祝、等级提升（接替 kou-cheer） | [`v3-concepts/pose-pencil.jpg`](v3-concepts/pose-pencil.jpg) |
| **探出稿纸** | 引导 | 空状态、批改面板装饰 | [`v3-concepts/pose-mark.jpg`](v3-concepts/pose-mark.jpg) |

**角色设定（不可改）**

- 暖深棕肤色，齐刘海，黑色头发扎成左右两个大圆丸子头，**各系一根鲜红发绳**
- 超大圆眼 + 大黑瞳孔 + 睫毛，眼神要"在认真听你说话"
- **张嘴大笑**：上排白牙 + 红舌头
- **双手抬起按住自己的脸颊**（标志性姿态 = 惊喜 + 鼓励）
- 宝蓝 T 恤，胸前一枚**明黄闪电徽章**

**渲染标准（豆包级细腻质感）**

- 黏土质感 3D：哑光圆润体积、大面积柔和高光、皮肤次表面散射
- 柔和全局光，左上主光 + 暖补光，无硬高光斑
- 微观细节：发丝逐根渲染、眼球双高光、脸颊腮红与暖渐变、T 恤织物纹理、闪电徽章柔倒角、指尖与脸颊的接触阴影

**构图规则（v3 更新）**

- App 图标 = **满幅奶油米 `#F3EDE1` 底 + 伏案半身**，人物占约 78%，丸子头/脸/铅笔/本子都收在中心 88% 圆内（平台遮罩安全）
- **≤32px 简化版** = 双丸子头剪影 + 橙色下划线箭头（去蓝盘、去红叉；64px 实测箭头可辨）
- 正面微俯镜头，无透视变形；无文字、无水印

### 7.2 v1 标识：「气泡里的声波」（已废弃，资产已删除）

- 圆角方形橙底，中央一个白色对话气泡；
- 气泡内嵌 4 根高低不一的珊瑚色声波柱，形成"正在说话"的节拍；
- 不用麦克风（太工具）、不用字母 O（Parlo 已占）、不用笑脸（太泛）。

> v1 的矢量资产、渲染脚本与品牌板（`opensay-icon.svg` / `opensay-icon.png` / `render_icon.py` / `brand-board.html`）已全部停用并从仓库移除，历史上可从 git 记录取回。

### 7.3 交付资产

| 文件 | 尺寸 | 用途 |
|---|---|---|
| `opensay-brand-mark-3d.png` | 2048×2048 | 主标识 / 品牌板里的 App 图标（自带圆角底板） |
| `opensay-brand-mascot-3d.png` | 1728×2304 | 吉祥物立绘：官网 Hero、贴纸、社媒头像 |
| `opensay-brand-board-3d.png` | 2624×1472 | 品牌应用板：横版锁定、尺寸阶梯、深色底变体 |
| `opensay-appicon-source.png` | 2048×2048 | **应用图标源图**：满幅奶油底、无自带底板 |
| `opensay-mascot-transparent.png` | 2048×2048 | 角色透明底图层（供 Icon Composer 分层图标用） |
| `opensay-logo.png` | 512×512 | **README / 网页标识**：与应用图标同源同遮罩，透明圆角（由 `scripts/render-brand.mjs` 生成） |
| `prompts/prompt_A~G_*.txt` | — | 可复现的生成提示词（英文，含全部材质与构图约束；D=应用图标源图、E/F/G=v3 三姿态） |
| `v3-concepts/pose-{desk,pencil,mark}.jpg` | 2048 | **v3 姿态概念图（评审用，带 Z.AI 水印）** |
| `v3-concepts/mark-correction.svg` | 矢量 | 批改痕标记 v1（定稿矢量源） |
| `v3-concepts/opensay-lockup-v1.png` | 2638×760 | 字标 lockup 初稿（已被 SVG 定稿取代，见 §7.6） |
| `v3-concepts/opensay-lockup.svg` | 矢量 | **字标定稿**：Inter SemiBold + 思源黑体 Medium 全轮廓转曲（`scripts/render-lockup.py`） |
| `opensay-mascot-v3-{desk,cheer,peek}.png` | 2048 | **v3 三姿态定稿**（伏案改句 / 举笔宣言 / 探出稿纸，无水印） |
| [`BRAND-v3-PROPOSAL.md`](BRAND-v3-PROPOSAL.md) | — | v3 定位升级决策记录（含方向 B 备选与对比度核算） |

生成执行（2026-12-24 起）：**不再预设 agnes**（脚本已移除），改由 AI 图像工具按提示词生成（Loomy 内置图像生成执行过 v3 定稿批次），提示词源仍是 `prompts/prompt_*.txt`；透明层用图像工具去背景，缩放用 `sips`。v3 定稿批次已完成：①D/E/F/G 无水印 2K 定稿（`opensay-appicon-source.png` / `opensay-mascot-v3-{desk,cheer,peek}.png`）；②家族姿态 kou-cheer 接替为「举笔宣言」、kou-listen 更新（`public/mascots/`）；③图标管线已重跑（§7.4）。

### 7.4 应用图标管线

> **v3 状态（2026-12-24）：已重跑。** 应用图标源图已换为「满幅奶油米 + 伏案半身」定稿（旧蓝盘口径备份在 `prompt_D_appsource-v2-blue-disc.txt.bak`）；分层图标的透明人物层同步重抠（`opensay-mascot-transparent.png`），底板色改奶油米 `#F3EDE1`（暗模式暖深可可，与 UI 暗主题同族）；`node scripts/render-brand.mjs && node scripts/build-appicon.mjs` 已重出全套。≤32px 简化版规范见 §7.1。

**现行是白色外椭圆 + 浅蓝内圆盘 + 完整头发出框**，一条命令重生成全套（含 Windows `.ico` 与 iOS 图标）：

```bash
python3 scripts/render-brand-circle.py     # 需要 Pillow
```

设计口径（对着 Loomy / 豆包那类图标收的）：

| 元素 | 取值 | 为什么 |
|---|---|---|
| 白色外底 | 1024 坐标系中横半径 492、纵半径 490 的纯白椭圆 | 蓝圆外有明确白底，不再透明或满幅浅蓝 |
| 浅蓝圆盘 | 半径 385，竖向渐变 `#EBF5FF → #B0D2FF` | 白底内收蓝圆；头发从上沿探出，下半身收在圆内 |
| 角色出框 | 上半部保留透明源图完整轮廓；下半部按圆盘半径 `R` 裁剪 | 丸子头完整探出圆边，衣服和手臂不从圆盘底部溢出 |
| 圆盘体积 | 左上柔光 + 底部偏深蓝 + 内圈 165α 玻璃亮边 | 避免「纯色圆片」的廉价感 |
| 角色投影 | 22α 墨蓝、下移 10px、高斯 9 | 让角色浮在盘面上，而不是贴上去 |
| iOS | 同一构图，纯白不透明方图承托白色外椭圆与浅蓝内圆 | App Store 拒收带 alpha 的图，圆角交给系统 |

主图 `brand/opensay-appicon-circle.png`（2048，圆外透明）→ `brand/opensay-logo.png`（512，README/网页）→ `src-tauri/icons/**`（含 `.ico`、Android mipmap、iOS、`AppIcon.icns`、Icon Composer 图层）。

历史管线仍保留，但只作为参考：

| 脚本 | 职责 |
|---|---|
| `scripts/render-brand.mjs` | 满幅源图 → Windows Store / Linux / Android / `.ico` / iOS 全套 PNG |
| `scripts/build-appicon.mjs` | 透明底角色 → Icon Composer `.icon` → `Assets.car` + `AppIcon.icns`（macOS 分层图标） |

两条铁律：

1. **v3 的源图是透明底吉祥物**（`opensay-mascot-transparent.png`），圆盘由脚本画；旧的满幅奶油底源图（`opensay-appicon-source.png`）只服务 v2 管线。
2. **iOS 必须无 alpha**。脚本用不透明版本导出 iOS 全套，App Store 会拒收带 alpha 的图。

macOS 深色模式由 Icon Composer 的 `fill-specializations.dark` 处理：底板变墨蓝、角色保持高亮，角色本身不变暗。

### 7.5 标识分层：平台定稿 vs 应用内家族

| 载体 | 用什么 | 原因 |
|---|---|---|
| 应用图标（Dock / 桌面 / 商店 / 官网） | 3D 黏土吉祥物定稿 | 需要温度感和亲和力，豆包那一挂的质感 |
| 应用内大插画（≥64px：欢迎页、空状态、得分反馈） | 家族插画（透明底、压低饱和、无高光无投影） | 要融进暗色暖纸感界面，不能自带底板和高光 |
| 应用内小头像（32–34px：侧边栏品牌位、消息头像） | 家族简化头像 | 小尺寸永远用简化头像，把插画缩下去只会糊成一团 |

**矢量标识已全部退役。** 旧的橙色嘴形（`frontend/src/brand.ts`）、v1 气泡声波与 v2 扁平矢量试验品（`opensay-icon-v2.svg`）都与现行 3D 定稿不一致，已从代码与仓库中移除。README / 网页统一用与应用图标同源的 [`opensay-logo.png`](opensay-logo.png)，品牌板用 [`opensay-brand-board-3d.png`](opensay-brand-board-3d.png)。

应用内插画的接入层是 `frontend/src/mascots.ts`，家族设计规范见 [`FAMILY.md`](FAMILY.md)。

### 7.6 字标（v3 新增）

- **组合**：批改痕 mark + "SentenceCraft" + 「磨句」，横版 lockup；**v4 定稿**：[`sentencraft-lockup.svg`](sentencraft-lockup.svg)，深色模式用 [`sentencraft-lockup-dark.svg`](sentencraft-lockup-dark.svg)；Inter SemiBold + 思源黑体 Medium 全轮廓转曲（墨蓝字 + 批改橙/鲜红 mark），由 `scripts/render-lockup.py` 一次生成两版，改字体或文案后重跑即可。v3 的 `v3-concepts/opensay-lockup.svg` 仅作历史留档。
- **字体决策**：拉丁字 Inter（2026-12-24 拍板，备选 Manrope/Nunito 弃用）；中文用思源黑体（Noto Sans SC，OFL 可商用）。
- **应用位**：README 头部（已换 SVG 定稿）、App Store 截图模板、官网、启动页；单 mark 用于 favicon（已换，≤32px 只用橙箭头）、水印、加载动画（描边动画 = 批改笔写字，与产品动作同构）。

## 8. 产品文案

**App Store**
- 名称：SentenceCraft 磨句 — 英文表达练习
- 副标题：写一句，改一句，说出来
- 首句：每天 15 分钟，把想说的话写成英文。它会指出最值得改的一句，陪你改到能说出口。

**一句话介绍**
> SentenceCraft 磨句 是一个先把话写对、再陪你把它说出来的桌面练习台。

**空状态文案**
- 还没有练习记录 →「今天还没写。写一句，就算开始。」
- 打分低于阈值 →「意思到了，差一点地道。这句可以这样说。」
- 达标 →「这句可以了。读一遍，再写下一句？」

## 9. 命名检查清单（待办）

- [x] `opensay.app` 可用性（v3 记录）
- [x] `sentencraft.com` / `.app` 初查无解析（DNS/HTTP），GitHub/npm/PyPI 未占用
- [ ] 在注册商确认 `sentencraft.com` / `.app` 可注册并完成注册
- [ ] 中国商标网 第 9 类 / 第 41 类检索
- [ ] UKIPO 第 41 类检索（英国已有一家教师备课平台使用 SentenceCraft）
- [ ] USPTO 第 9 类 / 第 41 类检索
- [ ] App Store / Google Play 搜 "SentenceCraft" 确认无同名教育应用
- [ ] 口播测试：让 3 位非英语专业朋友听写 "SentenceCraft"
