<p align="right"><a href="README.zh-CN.md">简体中文</a> · <b>English</b></p>

<p align="center">
  <a href="https://github.com/sky-jiangcheng/sololexis"><picture><source media="(prefers-color-scheme: dark)" srcset="brand/sololexis-lockup-dark.svg"><img src="brand/sololexis-lockup.svg" width="420" alt="SoloLexis" /></picture></a>
</p>

<h1 align="center">SoloLexis</h1>

<p align="center">
  <b>Practice quietly, say it steadily.</b><br/>
  A local-first language-expression app for English, Japanese, German and Spanish — fit it into the spare minutes between things, in a quiet corner.
  Pick a scenario → type what you would say → get a four-dimension rubric score plus one upgrade expression → rewrite it, compare the two, then read it out loud.<br/>
  One config file and one SQLite session store, all on your machine; run models on Ollama or any OpenAI-compatible endpoint.<br/>
  English is the measured baseline; Japanese, German and Spanish run end to end but are still 🧪 unmeasured.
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
  <a href="#quick-start">Quick Start</a> ·
  <a href="#core-capabilities">Capabilities</a> ·
  <a href="#architecture-at-a-glance">Architecture</a> ·
  <a href="#documentation">Docs</a> ·
  <a href="#roadmap">Roadmap</a> ·
  <a href="#license">License</a>
</p>

---

## Why SoloLexis?

**SoloLexis** joins *solo* — on your own, at your own pace — and *lexis*: the words and expressions you actually use. It names a quiet corner for spare-moment practice.

Most apps push long voice drills. SoloLexis separates "working out what to say" from pronouncing it: text can be scored line by line, compared, and rolled back; speaking comes last, not first.

| The problem today | What SoloLexis does |
| :--- | :--- |
| ☕ **Few minutes to find a topic**: no subject at hand, and the exchange dies after two lines. | **Five everyday micro-scenes**: pantry chat, 30-second elevator hello, meeting icebreaker, Friday wrap-up, pantry hot topic — each with one deliverable opener, openness 1 → 3. |
| 🎙️ **Voice tools only train pronunciation**: sounding unnatural is usually not an accent problem but a "you never worked out what to say" problem. | **Write first, say it after**: text can be scored line by line, compared, and rolled back. Read it out loud afterwards; pronunciation is the last step, not the first. |
| 🗣️ **Input without output**: vocabulary and sample answers do not make you speak. | **A forced output loop**: every turn requires a line; you submit once and get a rubric score with an upgrade expression and commentary. |
| 🎯 **Black-box scoring**: one total score tells you nothing about what to fix. | **Explainable scoring**: four dimensions of your target language (English: grammar / idiomatic wording / sentence variety / coherence), with weights, comments, and concrete suggestions. |
| 🔒 **Cloud by default**: practice history, voice, and API keys go to a third party. | **Local-first**: Ollama + SQLite by default; API keys encrypted at rest; LAN sync returns a read-only snapshot with secrets stripped. |
| 🧩 **Rules drift across entry points**: config, sessions, and verdicts diverge. | **One core**: business rules live only in `core/`; the desktop app and eval CLI share the same implementation and config. |

> Brand spec: [`brand/BRAND.md`](brand/BRAND.md) (v7, *Bubble Bars* — a speech bubble carrying three rounded typing bars). Trademark clearance (USPTO / CNIPA) is still untested, so ship with both names in parallel.

---

## Two entry points, one core

| Entry point | Best for | What you get |
| :--- | :--- | :--- |
| **Desktop app** | Daily practice | Conversation / trail / insights views, per-language rubric scorecard, session list with scores, search and pinning, mistakes / progress / assessment, boost mode, translate mode, TTS, voice input, read-only LAN sync. |
| **Eval CLI** | Model selection and regression | Gold-set replay, mean / variance reports, expected-verdict checks, and CI exit codes. |

---


## Quick Start

### Option A: download a desktop build (recommended)

Get the installer for your platform from [GitHub Releases](https://github.com/sky-jiangcheng/sololexis/releases):

| Platform | Package |
| :--- | :--- |
| macOS (Apple Silicon / Intel) | `*.dmg` (universal) |
| Windows | `*.msi` or `*-setup.exe` |
| Linux | `*.AppImage` or `*.deb` |

Builds are unsigned by default: on macOS, right-click → Open or run `xattr -cr /Applications/SoloLexis.app`; on Windows, choose "More info → Run anyway" in SmartScreen; on Linux, `chmod +x` the AppImage first.

### Option B: build from source

Requires Rust stable and Node.js 20+; macOS needs Xcode Command Line Tools, Linux needs webkit2gtk and related system libraries.

```bash
./scripts/build-desktop.sh --check    # check dependencies
./scripts/build-desktop.sh            # build + bundle into src-tauri/target/release/bundle/
./scripts/build-desktop.sh --no-bundle # compile only
```

Settings live in `~/.config/sololexis/config.json` and take effect on next launch. The bundle id is `app.sololexis.desktop`; if you installed a build from before this rename, swap the app once and delete the old copy from `/Applications` — config, master key, session database and browser preferences are adopted automatically on first launch, reading the previous directories (`~/.config/zantela`, then `~/.config/opensay`, oldest last). See [DEVELOPMENT.md](docs/DEVELOPMENT.md) for the full development and test workflow.

---

## The practice loop

```mermaid
flowchart LR
    T["Pick a scenario"] --> A["Type your answer"]
    A --> S["Rubric scoring + upgrade expression"]
    S --> N["Rewrite · compare before and after"]
    N --> R["Read it out loud"]
    R --> A
```

The state machine has four states: `idle → awaiting_score → needs_correction / turn_complete`. By default a turn is **single-attempt**: you write a line, get a rubric score plus a more natural "upgrade expression" and commentary, then the conversation continues directly — you are never asked to resubmit. The `max_attempts` setting still exists for those who want the old revise-until-pass loop; hitting the limit "best-effort releases" the turn so you are never stuck. Full rules: [FEATURES.md](docs/FEATURES.md#1-practice-loop).

---

## Languages and status

| Target language | Rubric basis | Status |
| :--- | :--- | :--- |
| **English** (`en` / `en-US` / `en-GB`) | Grammar · Idiomatic wording · Sentence variety · Coherence | ✅ Measured baseline (Phase 0 runs + gold set) |
| **Japanese** (`ja`) | Particles & grammar · Honorifics & register · Collocation · Natural flow | 🧪 End to end, no gold-set run yet |
| **German** (`de`) | Case & gender · Word order · Register · Coherence | 🧪 Same as above |
| **Spanish** (`es`) | Conjugation & mood · ser/estar · Register · Coherence | 🧪 Same as above |

Two rules keep the languages from bleeding into each other:

- **Characters speak the target language.** Personas, openings and topics are written per language, and the chat prompt forbids switching language mid-conversation.
- **Yi (the hint companion) and every coach note speak the UI language.** Interface text follows 中文 / English / 日本語 / Deutsch / Español, independent of what you are practising.

Switching the target language moves the preset rubric (dimensions you edited by hand are left alone), the voice locale (TTS and recognition) and the role topics. Sessions keep the language they started in; restoring one under a different setting shows a one-click "switch to that language" notice.

Preset dimensions and weights: [RUBRIC-PRESETS.zh-CN.md](RUBRIC-PRESETS.zh-CN.md) · migration plan and risks: [I18N.zh-CN.md](I18N.zh-CN.md).

---

## Core capabilities

| Capability | What it does | Status |
| :--- | :--- | :--- |
| **Target language** | `en` / `ja` / `de` / `es`; switching moves the rubric, role copy, voice locale and recognition together. | ✅ (`ja` / `de` / `es` 🧪) |
| **Practice loop** | Topic → answer → score → revise / next turn; recoverable and replayable state machine. | ✅ |
| **Explainable scoring** | Four dimensions **per target language** (particles and honorifics for Japanese, case and register for German, mood and ser/estar for Spanish), weights, per-dimension comments, pass threshold; verdicts: auto-pass / pass confirmation / needs revision. | ✅ |
| **Session management** | Search, filter, sort, pin, rename, delete, export to Markdown / JSON. | ✅ |
| **Insights** | Mistakes (turns that had a low attempt, jump back into the original session), long-term progress (14-day trend and dimension averages), level assessment (recommended partner and topics apply in one click). | ✅ |
| **Boost** | Chat with a polished expression under each line; no scoring, no state transitions. Good for warm-ups. | ✅ |
| **Translate mode** | Write in your native language (the UI language); the target-language version appears under your bubble and the other side replies in the target language. No scoring, and no need to write the target language first. | ✅ |
| **Text-to-speech** | `browser` works with zero setup; `openai` / `azure` use `/audio/speech` and pick a per-language voice from `tts.voices`. | ✅ (`edge` pending) |
| **Speech-to-text** | `browser` recognizes inside the WebView using the target locale (`ja-JP`, `de-DE`…); `http` records audio and calls `/audio/transcriptions`, then fills the input box. | ✅ |
| **LAN sync** | Manual read-only server with a 6-digit pairing code, private addresses only, secrets stripped. | ✅ |
| **Model evaluation** | Gold-set regression, variance and pass-rate reports, stub / replay / live models. | ✅ |

Models can be local or hosted: scoring and chat are configured separately, e.g. "DeepSeek for scoring, local Ollama for chat". See [CONFIGURATION.md](docs/CONFIGURATION.md).

---

## Architecture at a glance

```mermaid
flowchart TB
    UI["Desktop app<br/>Tauri v2 + TypeScript"] --> CMD["Tauri commands<br/>thin forwarding layer"]
    CMD --> SVC
    SVC --> ACT["CoachActor<br/>mpsc serial · sole state owner"]
    ACT --> CORE["sololexis-core<br/>state machine / scoring / config contract"]
    SVC --> MODEL["sololexis-model<br/>OpenAI-compatible + SSE + retry"]
    SVC --> STORE["sololexis-store<br/>SQLite persistence"]
```

**One implementation of the rules.** Rust core is the only implementation; Tauri only forwards, and the frontend mirror exists only for types and timing. Any rule change must land in `core/`.

```text
sololexis/
├── core/        # pure Rust: config / scoring / state machine / ASR·TTS ports
├── model/       # OpenAI-compatible client: blocking, streaming, TTS / ASR, retry
├── store/       # SQLite: sessions / turns / messages / scores
├── app/         # CoachActor + CoachService: serial state and persistence orchestration
├── eval/        # gold-set regression CLI
├── src-tauri/   # Tauri v2 layer + read-only LAN server
├── frontend/    # desktop UI: TS type mirror, scorecard, voice
├── examples/    # config / gold set / multi-model examples
├── docs/        # architecture, config, features, development (zh + en)
└── scripts/     # build, parity check, Phase 0 measurement
```

For the full layering, ADRs, data model, and concurrency design, see [ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## Documentation

| Document | Contents |
| :--- | :--- |
| [QUICKSTART.md](docs/QUICKSTART.md) | Install, first config, desktop usage, FAQ |
| [CONFIGURATION.md](docs/CONFIGURATION.md) | Config contract, provider presets, dual models, secrets, TTS / ASR |
| [FEATURES.md](docs/FEATURES.md) | Practice loop, state machine, sessions / insights, voice, LAN, commands |
| [DEVELOPMENT.md](docs/DEVELOPMENT.md) | Project layout, test matrix, gold-set regression, release |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Layering, ADRs, data model, Actor concurrency, migration |
| [PHASE0-MEASUREMENT.md](docs/PHASE0-MEASUREMENT.md) | Multi-model scoring stability method and decision criteria |
| [I18N.zh-CN.md](I18N.zh-CN.md) | Multi-language plan: target / UI / voice split, staged migration, risks (Chinese) |
| [RUBRIC-PRESETS.zh-CN.md](RUBRIC-PRESETS.zh-CN.md) | Scoring dimensions and weights for the four target languages (Chinese) |

---

## Development and verification

```bash
cd core && cargo test --offline        # 160: config / state machine / scoring / prompts / roles
cd model && cargo test --offline       #  53: retry / streaming / TTS / ASR / live HTTP
cd store && cargo test --offline       #  26: persistence / restore / search / mistakes
cd app && cargo test --offline         #  25: Actor serialization / rollback
cd eval && cargo test --offline        #   9: statistics / variance / verdicts
cd src-tauri && cargo test             #  15: LAN unit + end-to-end
node scripts/check-parity.mjs          # desktop parity (20 capabilities, 17 struct + 9 enum mirrors)
```

Frontend type-check and build:

```bash
npm --prefix frontend run check
npm --prefix frontend run build
```

To release, bump the version in `src-tauri/tauri.conf.json` and push a `v*` tag; [release.yml](.github/workflows/release.yml) builds on all three platforms and creates the GitHub Release. Full details: [DEVELOPMENT.md](docs/DEVELOPMENT.md#6-release).

---

## Roadmap

| Phase | Scope | Status |
| :--- | :--- | :--- |
| Phase 0 | Multi-model scoring measurement and decision criteria | ✅ |
| Phase 1 | Config contract, scoring parser, practice state machine | ✅ |
| Phase 2 | TTS (browser / openai / azure) | ✅ |
| Phase 2.5 | Voice input (browser / http ASR) | ✅ |
| Phase 3 | Read-only LAN config sync + pairing code | ✅ |
| Phase 4 | System keychain for master key | ✅ |
| Phase 5 | Deeper practice: upgraded expressions, conversation review, level assessment, two modes, English counterpart + Chinese hint | ✅ |
| Phase 6 | Frontend test runner (vitest) and a two-surface capability parity gate | ✅ |
| Phase 7 | Insights view (mistakes / progress / assessment in one place), session list with scores, full-UI audit with 18 interaction fixes | ✅ |
| Phase 8 | Multi-language: target / UI / voice split, per-language rubrics and role copy, five UI dictionaries | ✅ code · 🧪 `ja` / `de` / `es` unmeasured |
| Next | Edge TTS, iOS client, gold-set runs for `ja` / `de` / `es`, human review of role copy | ⏳ |

---

## Known limits

- Installers are unsigned; configure macOS signing / notarization and Windows code signing before broad distribution.
- Secrets are stream-obfuscated with a master key (no integrity protection). The master key now lives in the OS keychain by default, falling back to a `0600` file when unavailable; set `SOLOLEXIS_NO_KEYCHAIN=1` to force file-only mode. On macOS/Windows the key is briefly visible in the process list during writes — use a locked screen in shared environments.
- Browser speech recognition depends on the WebView's SpeechRecognition support; use `http` ASR when unavailable.
- Model calls need a working OpenAI-compatible endpoint; integration tests use local fake servers and do not require internet access.
- Japanese, German and Spanish have **no gold-set measurement yet**: their scores are indicative, and the role personas / coach copy are model-drafted and still need human review (tone, honorifics, register).
- Wrong-language detection only recognizes Chinese today. Correct Japanese would be misread as Chinese, so the retry guard is disabled for `ja` until a script-aware check lands; German and Spanish still use the Chinese check.

---

## Contributing

- If SoloLexis helps you, a **Star** or a share with someone practicing speaking is appreciated.
- Open an issue for bugs; before a PR, run `cargo test` and `node scripts/check-parity.mjs`.
- By contributing, you agree that your contribution is released under the MIT License.

---

## License

SoloLexis is released under the [MIT License](LICENSE). In plain English:

| You can | You must | You don't have to |
| :--- | :--- | :--- |
| Use commercially, modify, distribute, self-host, sublicense | Keep the copyright notice and MIT license text | Publish your modified source |
| Use it personally or inside a team | Include the license in distributed copies | Provide a warranty or support |

- **Internal training and commercial integration** are free.
- **Forks can stay closed-source**, as long as the original copyright and license notice are kept.
- Third-party dependencies keep their own licenses; the full terms are in [LICENSE](LICENSE).

Copyright © 2026 SoloLexis contributors.

---

<p align="center">
  Brand guidelines: <a href="brand/BRAND.md">brand/BRAND.md</a> · Architecture: <a href="docs/ARCHITECTURE.md">docs/ARCHITECTURE.md</a> · License: <a href="LICENSE">MIT</a>
</p>
