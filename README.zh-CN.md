<p align="right"><b>简体中文</b> · <a href="README.md">English</a></p>

<p align="center">
  <a href="https://github.com/sky-jiangcheng/sololexis"><picture><source media="(prefers-color-scheme: dark)" srcset="brand/sololexis-lockup-dark.svg"><img src="brand/sololexis-lockup.svg" width="420" alt="SoloLexis" /></picture></a>
</p>

<h1 align="center">SoloLexis</h1>

<p align="center">
  <b>碎片时间，安静练表达。</b><br/>
  本地优先的外语表达练习：利用碎片时间、在安静的小角落里，选一个日常情境 → 用目标语言写下你要说的话 → 按 rubric 拿到四维分数和一句升级表达 → 改完前后对比，再朗读出来。<br/>
  英语 / 日语 / 德语 / 西班牙语；本地配置与 SQLite 会话库都放在自己机器上；模型可以跑在 Ollama，也可以接任意 OpenAI 兼容服务。<br/>
  英语是实测基线；日语 / 德语 / 西班牙语已全链路可用，但仍是 🧪 未实测状态。
</p>

<p align="center">
  <a href="https://github.com/sky-jiangcheng/sololexis/releases"><img src="https://img.shields.io/github/v/release/sky-jiangcheng/sololexis?color=6366f1" alt="Release" /></a>
  <img src="https://img.shields.io/badge/Platforms-macOS%20%7C%20Windows%20%7C%20Linux-111827" alt="macOS | Windows | Linux" />
  <img src="https://img.shields.io/badge/Storage-Local%20SQLite%20%2B%20Ollama-003B57" alt="Local SQLite + Ollama" />
  <img src="https://img.shields.io/badge/Stack-Rust%20%2B%20Tauri%20v2-DEA584" alt="Rust + Tauri v2" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-22c55e" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/PRs-welcome-brightgreen" alt="PRs welcome" />
</p>

<p align="center">
  <a href="#快速开始">快速开始</a> ·
  <a href="#核心能力">核心能力</a> ·
  <a href="#架构一眼">架构</a> ·
  <a href="#文档">文档</a> ·
  <a href="#路线图">路线图</a> ·
  <a href="#许可证">许可证</a>
</p>

---

## 为什么叫 SoloLexis？

**SoloLexis** 由 *solo*（独自、按自己的节奏）和 *lexis*（词汇与表达）组成：碎片时间里的安静角落，先把想说的话写下来，改顺，再朗读出来。

多数工具推着你做长段语音练习；SoloLexis 先解决“该怎么说”，再练发音：文字可以逐句打分、对比、回滚，朗读放在最后一步。

| 今天的问题 | SoloLexis 的做法 |
| :--- | :--- |
| ☕ **临场想不起话题**：手头没有题目，寒暄两句就断。 | **日常情境五幕**：茶水间闲聊、电梯寒暄 30 秒、会议破冰、周五下班前、茶水间热榜；每个场景一句可交付的开场，按开放度 1→3 递进。 |
| 🎙️ **语音工具只练发音**：说不地道，多半不是因为音不准，而是因为没想好怎么说。 | **先写再说**：文字能逐句打分、逐句对比、逐句回滚；改完再朗读出来，发音交给最后一步。 |
| 🗣️ **只输入不输出**：背单词、看范文，临场还是说不出。 | **强制输出闭环**：每轮必须提交一句，提交一次就给出打分、升级表达与点评，然后接着下一轮。 |
| 🎯 **评分是黑盒**：只给一个总分，不知道错在哪、怎么改。 | **可解释打分**：目标语言的四维 rubric（英语为语法 / 用词地道性 / 句式多样性 / 连贯性），带权重、评语与改进建议。 |
| 🔒 **数据默认上云**：练习记录、口音、API Key 都交给第三方。 | **本地优先**：默认 Ollama + SQLite；API Key 加密落盘；局域网同步只返回剥离密钥的只读快照。 |
| 🧩 **多个入口各一套**：配置、会话、判定规则到处漂移。 | **一套内核**：业务规则只在 `core/`，桌面 App 与评测 CLI 共用同一份实现与配置。 |

> 品牌规范见 [`brand/BRAND.md`](brand/BRAND.md)（v7 · 茶话泡 Bubble Bars——一个正在说话的对话气泡 + 里面三条正在打字的圆头杠）；命名查重（USPTO / CNIPA）尚未实测，发布期双名并行。

---

## 两个入口，一套内核

| 入口 | 适合 | 能做什么 |
| :--- | :--- | :--- |
| **桌面 App** | 日常练习 | 对话 / 轨迹 / 洞察三视图、按语言的评分卡、带分数的会话列表、搜索与置顶、错题 / 进步 / 评估、助力、翻译模式、TTS 朗读、语音输入、局域网只读同步。 |
| **评测 CLI** | 模型选型 / 回归 | 金标集回放、均分与方差报告、期望判定、CI 退出码。 |

---


## 快速开始

### 方式 A：下载桌面安装包（推荐）

前往 [GitHub Releases](https://github.com/sky-jiangcheng/sololexis/releases) 下载对应平台安装包：

| 平台 | 安装包 |
| :--- | :--- |
| macOS（Apple Silicon / Intel） | `*.dmg`（universal） |
| Windows | `*.msi` 或 `*-setup.exe` |
| Linux | `*.AppImage` 或 `*.deb` |

安装包默认未签名：macOS 首次打开需右键「打开」或执行 `xattr -cr /Applications/SoloLexis.app`；Windows SmartScreen 选择「更多信息 → 仍要运行」；Linux AppImage 先 `chmod +x`。

### 方式 B：从源码构建

需要 Rust stable、Node.js 20+；macOS 需 Xcode 命令行工具，Linux 需 webkit2gtk 等系统库。

```bash
./scripts/build-desktop.sh --check    # 检查依赖
./scripts/build-desktop.sh            # 构建 + 打包，产物在 src-tauri/target/release/bundle/
./scripts/build-desktop.sh --no-bundle # 只编译不打包
```

配置写在 `~/.config/sololexis/config.json`，下次启动生效。bundle id 为 `app.sololexis.desktop`；装过改名之前的版本的，换装一次并删掉 `/Applications` 里的旧包即可——配置、主密钥、会话库与浏览器偏好会在首启时从旧目录自动接管（先找 `~/.config/zantela`，再找 `~/.config/opensay`）。开发与测试命令见 [DEVELOPMENT.md](docs/DEVELOPMENT.zh-CN.md)。

---

## 一次练习的闭环

```mermaid
flowchart LR
    T["设定情境"] --> A["写下你的回答"]
    A --> S["四维打分 + 升级表达"]
    S --> N["改一遍 · 前后对比"]
    N --> R["朗读出来"]
    R --> A
```

状态机只有四个状态：`idle → awaiting_score → needs_correction / turn_complete`。默认**单次提交**：你写一句，立刻给出打分、更地道的升级表达与点评，然后直接把对话接下去，不需要改到达标为止。`max_attempts` 设置仍保留，想用回「改到过为止」的旧逻辑可以调大；达到上限仍未达标会「按最佳努力放行」，避免卡死。完整规则见 [FEATURES.md](docs/FEATURES.zh-CN.md#状态机)。

---

## 语言与状态

| 目标语言 | 评分依据 | 状态 |
| :--- | :--- | :--- |
| **英语**（`en` / `en-US` / `en-GB`） | 语法 · 用词地道性 · 句式多样性 · 连贯性 | ✅ 实测基线（Phase 0 + 金标集） |
| **日语**（`ja`） | 语法与助词 · 敬语与文体 · 用词与搭配 · 连贯与自然度 | 🧪 全链路可用，未跑金标集 |
| **德语**（`de`） | 格与性 · 语序与从句 · 用词与语域 · 连贯性 | 🧪 同上 |
| **西班牙语**（`es`） | 动词变位与式 · ser/estar 与介词 · 用词与语域 · 连贯性 | 🧪 同上 |

两条约定，防止几种语言互相串味：

- **角色说目标语言。** 人设、开场白、话题按语言各写一份，对话提示词明确禁止中途换语言。
- **小译与所有讲评说界面语言。** 中文 / English / 日本語 / Deutsch / Español 与「在练什么」相互独立——可以练日语、用中文看提示。

切换目标语言会同时换掉预设评分维度（手改过的维度不动）、音色 locale（朗读与识别）和角色话题。会话保留自己开始时的语言；恢复一段语言不同的会话时，界面会给出「改用该语言」的一键提示。

四套维度与权重见 [RUBRIC-PRESETS.zh-CN.md](RUBRIC-PRESETS.zh-CN.md)，迁移分步与风险见 [I18N.zh-CN.md](I18N.zh-CN.md)。

---

## 核心能力

| 能力 | 说明 | 状态 |
| :--- | :--- | :--- |
| **目标语言** | `en` / `ja` / `de` / `es`；切换时评分口径、角色文案、音色与识别语种一起换。 | ✅（`ja` / `de` / `es` 🧪） |
| **练习闭环** | 话题 → 回答 → 打分 → 纠错 / 下一轮，状态机可恢复、可回放。 | ✅ |
| **可解释评分** | **按目标语言**的四个维度（日语看助词与敬语，德语看格与语域，西语看变位与 ser/estar）、权重、逐项评语、达标线；判定分为自动放行 / 达标确认 / 需要修改。 | ✅ |
| **会话管理** | 搜索、筛选、排序、置顶、重命名、删除、Markdown / JSON 导出。 | ✅ |
| **洞察** | 错题（有过低分的轮次，一键回到原会话）、长期进步（14 天趋势与维度均分）、水平评估（推荐角色与话题一键应用）。 | ✅ |
| **助力** | 只聊天、不打分、不推进状态机；每句给出更优表达，适合热身或即兴表达。 | ✅ |
| **翻译模式** | 你写母语（界面语言），系统在气泡下给出目标语言译文，对方直接用目标语言接着聊；不打分，也不用先会写目标语言。 | ✅ |
| **语音朗读（TTS）** | `browser` 零配置；`openai` / `azure` 走 `/audio/speech`，并按 `tts.voices` 选目标语言的音色。 | ✅（`edge` 待实现） |
| **语音输入（ASR）** | `browser` 在 WebView 内按目标 locale 识别（`ja-JP` / `de-DE` …）；`http` 录音后调 `/audio/transcriptions`，文本回填输入框。 | ✅ |
| **局域网同步** | 手动开启只读服务，6 位配对码 + 仅私有地址，返回剥离密钥的配置快照。 | ✅ |
| **模型评测** | 金标集回归、方差与通过率报告，支持桩 / 回放 / 真实模型。 | ✅ |

模型可本地可三方：打分与对话可以分开配置，例如「打分用 DeepSeek，对话用本地 Ollama」。详见 [CONFIGURATION.md](docs/CONFIGURATION.zh-CN.md)。

---

## 架构一眼

```mermaid
flowchart TB
    UI["桌面 App<br/>Tauri v2 + TypeScript"] --> CMD["Tauri commands<br/>薄壳转发"]
    CMD --> SVC
    SVC --> ACT["CoachActor<br/>mpsc 串行 · 状态唯一所有者"]
    ACT --> CORE["sololexis-core<br/>状态机 / 打分 / 配置契约"]
    SVC --> MODEL["sololexis-model<br/>OpenAI 兼容 + SSE + 重试"]
    SVC --> STORE["sololexis-store<br/>SQLite 持久化"]
```

**设计原则：业务规则只有一份。** Rust core 是唯一实现，Tauri 只做转发，前端镜像只保证类型与时序一致；任何规则改动都必须落在 `core/`。

```text
sololexis/
├── core/        # 纯 Rust：配置 / 打分 / 状态机 / ASR·TTS 端口
├── model/       # OpenAI 兼容客户端：非流式、流式、TTS / ASR、重试
├── store/       # SQLite：sessions / turns / messages / scores
├── app/         # CoachActor + CoachService：串行状态与落库编排
├── eval/        # 金标集回归 CLI
├── src-tauri/   # Tauri v2 接入层 + 局域网只读服务
├── frontend/    # 桌面 UI：TS 类型镜像、评分卡、语音
├── examples/    # 配置 / 金标集 / 多模型清单示例
├── docs/        # 架构、配置、功能、开发文档
└── scripts/     # 构建、对齐检查、Phase 0 实测
```

更完整的分层、ADR、数据模型与并发设计见 [ARCHITECTURE.md](docs/ARCHITECTURE.zh-CN.md)。

---

## 文档

| 文档 | 内容 |
| :--- | :--- |
| [QUICKSTART.zh-CN.md](docs/QUICKSTART.zh-CN.md) | 安装、首次配置、桌面用法、常见问题 |
| [CONFIGURATION.zh-CN.md](docs/CONFIGURATION.zh-CN.md) | 配置契约、供应商预设、双模型、密钥、TTS / ASR |
| [FEATURES.zh-CN.md](docs/FEATURES.zh-CN.md) | 练习闭环、状态机、会话 / 洞察、语音、局域网、命令表 |
| [DEVELOPMENT.zh-CN.md](docs/DEVELOPMENT.zh-CN.md) | 目录结构、测试矩阵、金标回归、发版流程 |
| [ARCHITECTURE.zh-CN.md](docs/ARCHITECTURE.zh-CN.md) | 分层、ADR、数据模型、Actor 并发、迁移记录 |
| [PHASE0-MEASUREMENT.zh-CN.md](docs/PHASE0-MEASUREMENT.zh-CN.md) | 多模型打分稳定性实测方法与决策标准 |
| [I18N.zh-CN.md](I18N.zh-CN.md) | 多语种改造方案：三个语言概念拆分、分步迁移、风险 |
| [RUBRIC-PRESETS.zh-CN.md](RUBRIC-PRESETS.zh-CN.md) | 四语言评分维度与权重 |

---

## 开发与验证

```bash
cd core && cargo test --offline        # 160：配置 / 状态机 / 打分 / 提示词 / 角色
cd model && cargo test --offline       #  53：重试 / 流式 / TTS / ASR / 真实 HTTP
cd store && cargo test --offline       #  26：落库 / 恢复 / 搜索 / 错题本
cd app && cargo test --offline         #  25：Actor 串行 / 回滚
cd eval && cargo test --offline        #   9：统计量 / 方差 / 判定
cd src-tauri && cargo test             #  15：局域网单元 + 端到端
node scripts/check-parity.mjs          # 桌面端功能对齐（20 项能力 / 17 struct + 9 enum 镜像）
```

前端类型检查与构建：

```bash
npm --prefix frontend run check
npm --prefix frontend run build
```

发版只需更新 `src-tauri/tauri.conf.json` 的版本并推送 `v*` tag，[release.yml](.github/workflows/release.yml) 会在三个平台并行构建并创建 GitHub Release。完整说明见 [DEVELOPMENT.md](docs/DEVELOPMENT.zh-CN.md#6-发版)。

---

## 路线图

| 阶段 | 内容 | 状态 |
| :--- | :--- | :--- |
| Phase 0 | 多模型打分实测与决策标准 | ✅ |
| Phase 1 | 配置契约、打分解析、练习状态机 | ✅ |
| Phase 2 | TTS 朗读（browser / openai / azure） | ✅ |
| Phase 2.5 | 语音输入（browser / http ASR） | ✅ |
| Phase 3 | 局域网只读配置同步 + 配对码 | ✅ |
| Phase 4 | 主密钥入系统钥匙串 | ✅ |
| Phase 5 | 陪练深化：升级表达、对话复盘、水平评估、两种模式、对方讲英语 + 小译讲中文 | ✅ |
| Phase 6 | 前端测试运行器（vitest）与两端能力对齐门禁 | ✅ |
| Phase 7 | 洞察视图（错题 / 进步 / 评估合一）、会话列表带分数、全界面巡检与 18 处交互修复 | ✅ |
| Phase 8 | 多语种：目标语言 / 界面语言 / 音色 locale 拆分、按语言的 rubric 与角色文案、五语界面字典 | ✅ 代码完成 · 🧪 `ja` / `de` / `es` 未实测 |
| 后续 | Edge TTS、iOS 客户端、`ja` / `de` / `es` 金标实测、角色文案人工审校 | ⏳ |

---

## 已知边界

- 安装包默认未签名；正式分发前需配置 macOS 签名 / 公证与 Windows 代码签名。
- 密钥是带主密钥的流混淆，防明文泄露但不提供完整性保护；主密钥默认存系统钥匙串，不可用时回退 0600 的 `master.key`。`SOLOLEXIS_NO_KEYCHAIN=1` 可强制只用文件。macOS/Windows 写入时密钥会短暂出现在进程列表。
- 浏览器语音识别取决于 WebView 是否实现 SpeechRecognition；不支持时改用 `http` ASR。
- 模型调用需要可用的 OpenAI 兼容端点；集成测试使用本地假服务，不依赖外网。
- 日语 / 德语 / 西班牙语**尚未跑金标集**：分数只作参考；角色人设与讲评文案由模型起草，仍需人工审校（语气、敬语、正式度）。
- 现在只有「说成中文」这一种偏离检测。正确日语本身就含中日韩字符，会被误判成中文，所以 `ja` 暂停了该重试；德语 / 西班牙语仍可用中文检测兜底。

---

## 参与贡献

- 如果 SoloLexis 对你有帮助，欢迎点一个 **Star**，或分享给正在练口语的朋友。
- 遇到问题请开 Issue；提交 PR 前建议跑一遍 `cargo test` 与 `node scripts/check-parity.mjs`。
- 贡献代码即表示同意以 MIT 许可发布。

---

## 许可证

SoloLexis 以 [MIT License](LICENSE) 发布。简单说：

| 你可以 | 你需要 | 你不必 |
| :--- | :--- | :--- |
| 商用、修改、分发、私有部署、再授权 | 保留版权声明与 MIT 许可文本 | 公开修改后的源码 |
| 个人或团队内部使用 | 在分发副本中附上许可证 | 提供担保或技术支持 |

- **公司内部培训、商业产品集成**都可以免费使用。
- **二次开发可以闭源**，只要保留原始版权与许可声明。
- 第三方依赖分别遵循各自许可证；完整条款以 [LICENSE](LICENSE) 为准。

Copyright © 2026 SoloLexis contributors.

---

<p align="center">
  品牌规范见 <a href="brand/BRAND.md">brand/BRAND.md</a> · 架构决策见 <a href="docs/ARCHITECTURE.zh-CN.md">docs/ARCHITECTURE.zh-CN.md</a> · 许可证 <a href="LICENSE">MIT</a>
</p>
