# Features

> **English** · [简体中文](FEATURES.zh-CN.md)

A complete description of behavior, from a single practice turn to session management, voice, and LAN sync.

> Back to [README](../README.md) · For configuration see [CONFIGURATION.md](CONFIGURATION.md) · For implementation see [ARCHITECTURE.md](ARCHITECTURE.md)

---

## 1. Practice loop

1. **Set a topic**: start a new session or enter a topic;
2. **Submit an answer**: type text or convert speech to text, then send;
3. **Model scoring**: output four-dimension scores, a total score, and comments according to the rubric;
4. **Verdict**:
   - `total ≥ auto_pass_score` → auto-pass, proceed to the next turn;
   - `confirm_score ≤ total < auto_pass_score` → pass confirmation;
   - `total < confirm_score` → revision needed; you may submit again;
5. **Next turn**: reset attempts to zero, keeping the topic and context.

If the threshold is still not reached after `max_attempts`, the system "passes on a best-effort basis" to `turn_complete` to avoid trapping the user — note that this is a **pass-through**, not a pass.

Two characters take part in a turn: the **counterpart** (teacher / classmate / family / parrot) talks to you in **English**, while **Yi** gives you a hint in **Chinese** — what this round means, what to fix, and a more natural sentence you can copy. Their jobs are separate; neither replaces the other.

### State machine

```text
           SubmitAnswer                ApplyScore(pass)
  Idle ─────────────────▶ AwaitingScore ─────────────────▶ TurnComplete
   ▲                          │                                 │
   │                          │ ApplyScore(fail)                │ NextTurn
   │                          ▼                                 │
   │                    NeedsCorrection ──────SubmitAnswer──────┘
   │                          │
   └──────── Reset ───────────┘
```

Rules:

1. `Idle → SubmitAnswer → AwaitingScore`; the first submission counts as `attempts = 1`;
2. Under `NeedsCorrection`, another submission is allowed, with `attempts += 1`;
3. Every transition records a `Transition` (seq / action / target state / score / verdict / description), which can drive UI animations and debug replay;
4. Illegal transitions return an error directly and never silently change state.

Implementation: `core/src/state.rs`; the desktop app only consumes `MachineSnapshot` and never makes verdicts on its own.

---

## 2. Scorecard

Teacher messages include:

- The total score and verdict label (auto-pass / pass confirmation / needs revision);
- The gap to the pass threshold;
- Each dimension's score, weight, progress bar, and comment;
- Improvement suggestions;
- Copy, read-aloud, and time.

Dimensions and weights come from `correction.rubric`, defaulting to grammar / word choice naturalness / sentence variety / coherence. Model-returned scores are re-weighted to recompute the total score, avoiding inconsistency between the model's self-reported total and the dimensions.

The scorecard also carries an **upgraded expression**:

- `upgrade` — your sentence rewritten more naturally: same meaning, better wording and structure;
- `alternatives` — one or two alternatives in different registers (more casual / more formal / more advanced).

Both are stored with the score, so **older records can still be copied**. The "copy this sentence" button drops the upgrade straight into the input box.

---

## 3. Session management

| Capability | Description |
| :--- | :--- |
| Search | Search by topic keyword; can be combined with filters |
| Filter | All / pinned / has low scores / last 7 days |
| Sort | Newest / oldest / name; pinned sessions always come first |
| Pin | Pin / unpin |
| Rename | Change the topic name |
| Delete | Delete the session and its turns, messages, and scores |
| Export | Markdown / JSON |
| Restore | Rebuild the state machine from the database and replay the conversation, scorecard, and trail |
| Review | `analyze_session`: break a whole conversation down into highlights, problems (with better phrasings) and next steps |
| Mode badge | Every session says whether it is practice, boost, or translate; opening one switches the UI back to that mode |
| Score | Every session carries its latest score (`last_score`); the list shows "score · partner · time" on a second line |

All session operations live in the left sidebar.

---

## 4. Insights: mistakes / progress / assessment

Three sub-tabs live together in the main-area **Insights** view (switched from the top bar; they no longer each occupy a modal):

- **Mistakes**: aggregates turns that had at least one attempt below the pass threshold (default `confirm_score`); each entry shows the topic, turn, attempt count and that turn's latest score; clicking opens the original session to keep practicing. The data source is the append-only `scores` table, so later retries never overwrite history.
- **Progress**: one line on top — "current level X · score range · open assessment", the level taken from the latest assessment result, the link jumping to the Assessment tab; below it two tracks by genre — writing first (essays, grading runs, mean essay score, best, total characters, a bar per essay, the four writing dimensions), speaking below (sessions, scoring count, average, best, pass rate, a 14-day daily-average chart, the four dimensions). Supports "back up all sessions" and refresh.
- **Assessment**: the level card, expanded by default (collapsible from the card corner, the preference kept locally); the level sits next to its score range and a standing line "3 hours ago · read 12 sentences, 3 essays". The cache is reused while the practice fingerprint (latest entry time + counts) is unchanged, and is recomputed after changes or 7 days; a manual refresh always recomputes. Three actions: change the partner only / fill in the topic only / practice this topic (opens a new essay). Under the evidence a standing line "recent scores: essay 84 · sentence average 82.3" ties the card to the numbers in "Scores" and "Long-term progress".

Commands: `low_score_turns` / `progress_overview` / `assess_level`.

---

## 5. Review and level assessment

| Capability | Command | Description |
| :--- | :--- | :--- |
| Conversation review | `analyze_session` | Hands the whole conversation (every sentence plus that turn's score) to the model and returns an overall verdict, highlights, problems with better phrasings, next steps and suggested topics |
| Level assessment | `assess_level` | Uses recent real practice to judge the current level: band, score range, evidence, strengths / weaknesses, plus a recommended partner and topics |

The card is expanded by default, shows the score range beside the level and keeps a line with "how long ago · read X sentences, Y essays". Results are reused while the practice fingerprint (latest timestamp + record counts) is unchanged, recomputed when it changes or after 7 days, and always recomputed on manual refresh. Actions are split into change partner / fill topic / practice this (opens a new article on the recommended topic).

Assessment samples mix two genres: single sentences (one per line) and whole essays (one block each, with paragraph / character counts and the latest four-dimension article score), capped at 3 essays of 1,200 characters. Essay bodies prefer the learner's own draft; native-language drafts (translate mode) fall back to the polished text and are marked as not independent production. The "read X sentences, Y essays" line on the card is counted by the backend, never reported by the model.

- The review entry lives in the session row menu ("review this conversation");
- The assessment lives under "Insights → Assessment", expanded by default (collapsible, preference stored locally), refreshable by hand; it does not throttle by time but by the material fingerprint, reusing the cache silently at start-up and on tab switches;
- Both are produced by the model; the backend only assembles the material and tolerates imperfect output;
- Recommended partners are restricted to the ones that actually exist in the product (teacher / classmate / mum / dad / friend).

---

## 6. Two modes

| | Practice partner | Boost |
| :--- | :--- | :--- |
| What it does | Score → keep revising until it passes | Chat only |
| State machine | Runs the full state machine | Not advanced |
| Yi's Chinese hint | Yes | No (no score, nothing to explain) |
| Persisted | Session / turn / message / score | Session / message |

**The two modes are two separate conversations**: the mode lives on the session (`sessions.mode`), so switching modes restores that mode's most recent session and never carries the previous context over. Every row in the session list carries a mode badge.

The desktop input area switches between "Practice partner / Boost / Translate".

---

## 7. Conversation language: English for the counterpart, Chinese for Yi

The hard rule in this release: **the counterpart always replies in English.**

- Each character's speaking style (persona) and opening line are written in English in `core/src/roles.rs`;
- The chat system prompt carries an `Always reply in English` constraint;
- The context seed given to the model is English too (`Topic: …`) — no Chinese hints;
- The Chinese in the scoring side (dimension names, comments) are **scoring labels**: they are used to judge the score and never enter the chat instruction.

**Fallback**: the model still occasionally slips back into Chinese. When Chinese characters make up more than 20% of a reply (with at least two of them), the backend discards that reply, asks again explicitly, and emits `sololexis://chat-reset` so the UI drops the half-Chinese sentence. That rule lives in exactly one place, `core/src/language.rs`.

**Yi's Chinese hint** (practice mode):

- It starts as soon as the score is stored, in parallel with the English reply, so it adds no waiting;
- Its material comes from the score and upgraded expression just persisted — read by the backend from the database, never passed through the UI;
- The hint is stored under its own message role (`hint`) and is filtered out when a session is restored (`user` / `assistant` only), so **Chinese never enters the English conversation context**;
- In the UI it is a distinct bubble (cool left border, its own character, a copy button), instantly distinguishable from the teacher's English bubble.

---

## 8. Voice

### TTS read-aloud

| Engine | Behavior |
| :--- | :--- |
| `browser` | Rust emits an `sololexis://tts` event; the frontend speaks using `SpeechSynthesis` |
| `openai` / `azure` | Rust calls `/audio/speech`; audio is pushed and played via `sololexis://tts-audio` events |
| `edge` | Reserved; returns an explicit error |

"Auto read-aloud" in the settings dialog or input area controls whether teacher replies are read aloud automatically.

### ASR input

| Engine | Behavior |
| :--- | :--- |
| `browser` | WebView `SpeechRecognition`, real-time recognition; the result fills the input box |
| `http` / `custom` | Recording → base64 → `asr_transcribe` → `/audio/transcriptions` |

Recognized text is not submitted automatically; the user sends it as usual after confirming, so the state machine and scoring pipeline remain completely unchanged.

---

## 9. LAN sync

Purpose: let clients such as iOS read the desktop's read-only configuration.

```bash
curl "http://<LAN-IP>:<port>/health"
curl "http://<LAN-IP>:<port>/snapshot?code=<6-digit-code>"
```

- Manually enabled / disabled in the settings dialog; disabled by default;
- A new 6-digit pairing code is generated on every launch;
- Accepts only private addresses; public-network sources get a 403 directly;
- Returns only `Config::to_client_snapshot()`, with all `api_key`s stripped;
- `GET` only; unknown paths return 404, non-GET returns 405;
- After saving the configuration, no service restart is needed; the snapshot reads the new values automatically.

Implementation: `src-tauri/src/lan_server.rs`; end-to-end test: `src-tauri/tests/lan_sync_e2e.rs`.

---

## 10. Errors and retries

All commands return uniformly:

```json
{ "code": "network", "message": "request timed out", "retryable": true }
```

- `code`: `config` / `storage` / `state` / `scoring` / `network` / `model` / `internal`;
- `retryable` determines whether the UI shows "Retry";
- **Backoff retries**: network / timeout / 5xx / 429 / scoring format errors are retried after 150ms → 300ms → 600ms, 3 times by default;
- **Immediate failure**: 401, parameter errors, responses missing fields — retrying only wastes quota.

Timeout semantics for streaming chat: connect / idle (read) timeouts are set at the client level; non-streaming requests additionally apply `timeout_secs` for the total duration. Streaming requests are not bound by total duration; a timeout is declared only when the model produces no output for a long time (120s idle).

Logging uses `tracing`, controlled by `RUST_LOG`; the default is `sololexis=info,warn`.

---

## 11. Desktop interface

- **Left sidebar**: new conversation (⌘T), session search / sort / filter, the session list (grouped by "Today / Yesterday / date", pinned first; two lines per row — the topic, then "score · partner · time"), the profile block at the bottom (level, medals, best score) and a data-boundary notice. The sidebar width is draggable and remembered; narrow windows shrink it automatically without overwriting the preference.
- **Top bar**: current topic plus "who you are practicing with · turn number"; on the right, the "Conversation / Trail / Insights" view tabs and the settings entry.
- **Welcome page**: pick who to practice with today (five partners with a one-line relationship), then start from that partner's topics or the sample topics.
- **Conversation view**: user bubbles are right-aligned; teacher messages include the four-dimension scorecard (with the upgraded expression) and action buttons; Yi's Chinese hint is a different bubble sitting next to the English conversation; restoring a session adds a "current question" card at the end of the stream.
- **Trail view**: four stats (rounds / average / best / latest), a score line chart (pass line, dots jump to the matching detail row) and a collapsible state-machine log.
- **Insights view**: the mistakes / progress / assessment sub-tabs (see section 4).
- **Input area**: goal bar, topic templates, dictionary lookup, practice partner / boost / translate, voice input, auto read-aloud and send.
- **Settings view**: six sections in the left rail (model / practice / voice / appearance / sync / data), the selection marked by a single left bar; the content column is capped at 620px and every field is a narrow label column plus the control, with the explanation always under the control (a long sentence in the label column wraps and drags the row height and the control baseline with it). Groups are separated by a horizontal rule instead of a card box — the panel already has a border, and stacking cards on it makes the edges louder than the content. The panel takes focus for screen readers only: the default focus ring is suppressed except for keyboard navigation.

---

## 12. Tauri commands

| Command | Purpose |
| :--- | :--- |
| `get_config` / `save_config` | Read/write the in-memory configuration (validated before saving) |
| `validate_config` | Validate only |
| `save_config_file` / `load_config_file` | Persist / load from disk and reset the state machine |
| `configure_provider` | Configuration wizard: update the model and persist |
| `get_snapshot` | Current state machine snapshot |
| `submit_answer` | Submit an answer |
| `apply_score` / `apply_raw_score` | Apply structured / raw scoring |
| `score_answer` | Full pipeline: Prompt → model → parse → state machine |
| `chat_stream` | Streaming chat; emits `sololexis://token` per token, plus `sololexis://chat-reset` when a Chinese reply is discarded |
| `coach_feedback_message` | The feedback message for the teacher (carries the round's score; wording generated by core) |
| `coach_hint` | Yi's Chinese hint |
| `chat_opening` | The counterpart's opening line (English, with the topic) |
| `analyze_session` / `assess_level` | Review / level assessment |
| `define_word` | Dictionary lookup: one English–Chinese entry |
| `next_turn` / `reset_practice` | Next turn / reset |
| `start_session` / `restore_session` | New / restore session |
| `get_session` / `get_session_history` | Session / full history |
| `list_sessions` / `search_sessions` | List / search; supports sorting and filtering |
| `set_session_pinned` | Pin / unpin |
| `rename_session` / `delete_session` | Rename / delete |
| `export_session` | Export Markdown / JSON |
| `low_score_turns` | Mistakes notebook |
| `tts_speak` | Read aloud (event routing) |
| `asr_transcribe` | base64 audio → text |
| `lan_start` / `lan_stop` / `lan_status` | LAN read-only service |

`AppState` hosts `Arc<Mutex<Config>>`, `CoachService`, and the LAN service; the practice state machine and repository are owned exclusively by `CoachActor`, state commands run serially over the same mpsc channel, and model calls are made outside the actor, so they do not occupy the serial channel.
