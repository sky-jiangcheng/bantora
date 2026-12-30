/** 桌面端命令返回类型。字段与 core/src 的 Rust 结构一一对应（snake_case）。 */
import type { Language, RoleId, UiLanguage } from './config';

export type PracticeState = 'idle' | 'awaiting_score' | 'needs_correction' | 'turn_complete';

/** 练习状态机的动作，镜像 core/src/state.rs 的 `PracticeAction`。 */
export type PracticeAction = 'submit_answer' | 'apply_score' | 'release' | 'next_turn' | 'reset';

/** 打分判定，镜像 core/src/scoring.rs 的 `Verdict`。判定由后端给出，前端不重算。 */
export type Verdict = 'needs_correction' | 'confirmed' | 'auto_passed';

export interface DimensionScore {
  name: string;
  score: number;
  weight: number;
  comment?: string | null;
}

export interface ScoreReport {
  dimensions: DimensionScore[];
  total: number;
  comments: string[];
  /** 更地道的升级表达：用户写不出更好的句子时，照抄这句就能拿高分。 */
  upgrade?: string | null;
  /** 不同风格的备选说法（更口语 / 更正式 / 更高级）。 */
  alternatives?: string[];
}

/**
 * 一次整篇批改的落库记录。
 *
 * 与 {@link ScoreReport} 分开：那是一句话的当场结果，这是一篇的存档，
 * 多带「第几次批改」与当时的段数 / 字数，重启后靠它把批改栏摆回来。
 */
export interface ArticleScoreRecord {
  id: string;
  session_id: string;
  /** 这篇的第几次批改，从 1 开始，由库里已有条数决定。 */
  attempt: number;
  total: number;
  dimensions: DimensionScore[];
  /** 逐段点评与「最值得改的一点」，原文照存。 */
  comments: string[];
  paragraphs: number;
  chars: number;
  model_id: string;
  created_at: number;
}

/** 陪练模式一次交互的返回：打分 + 对方角色接话。 */
export interface CoachTurn {
  report: ScoreReport;
  reply: string;
}

/** 一次状态转移的记录，镜像 core/src/state.rs 的 `Transition`。 */
export interface Transition {
  seq: number;
  from: PracticeState;
  action: PracticeAction;
  to: PracticeState;
  attempts: number;
  total?: number | null;
  verdict?: Verdict | null;
  note: string;
}

/** 批量补评分的结果：本轮补了几条、失败几条、还剩几条。 */
export interface BackfillReport {
  scored: number;
  failed: number;
  remaining: number;
}

/** 一条用户档案记忆：「关于你」的可复用事实（AI 提取 + 用户手写）。 */
export interface MemoryRecord {
  id: string;
  /** 一句话事实：学习目标、常犯错误、兴趣话题、称呼偏好…… */
  content: string;
  /** 记忆分类：goal / habit / interest / preference / weakness / fact。 */
  kind: string;
  /** 记忆来源：ai（从对话提炼）或 manual（用户自己填写）；缺省按 ai。 */
  source?: string;
  /** 最后一次修改时间（ms）。 */
  updated_at: number;
}

/** 批量提取记忆的结果。 */
export interface BackfillMemoriesReport {
  updated: number;
  failed: number;
  remaining: number;
}

/** 记忆压缩（整理档案）的结果：镜像 core/src/session.rs 的 `MemoryCompactionReport`。 */
export interface MemoryCompactionReport {
  /** 压缩前的 AI 记忆条数。 */
  before: number;
  /** 压缩后的 AI 记忆条数。 */
  after: number;
  /** 被删掉的条数（重复条目 + 被合并掉的旧条目）。 */
  removed: number;
  /** 合并后新写入的条数。 */
  added: number;
  /** 是否真的做了压缩：没超限、也没重复时为假。 */
  compacted: boolean;
  /** 本次生效的 AI 记忆条数上限。 */
  limit: number;
}

export interface MachineSnapshot {
  state: PracticeState;
  round: number;
  /** 当前轮要回答的问题；首轮为话题，后续为老师追问。 */
  prompt: string;
  attempts: number;
  max_attempts: number;
  attempts_remaining: number;
  last_report: ScoreReport | null;
  history: Transition[];
}

/**
 * 会话模式：陪练（有打分、单次提交即反馈）、助力（只聊天，气泡下给更优表达）
 * 与翻译（用户说母语，系统在气泡下给出目标语言译文，对方用目标语言接话）。
 */
export type SessionMode = 'coach' | 'boost' | 'translate' | 'writing';

export interface Session {
  id: string;
  topic: string;
  config_version: string;
  started_at: number;
  pinned: boolean;
  /** 这段对话的对象（妈妈 / 爸爸 / 老师 / 同学 / 鹦鹉）。 */
  role?: RoleId | null;
  /**
   * 会话类型。新会话一律为 coach：陪练与翻译是同一段对话里的两种输入语言，
   * 不再各建一段。boost / translate 仅用于识别历史会话，写作是独立会话。
   */
  mode: SessionMode;
  /** 目标语言与提示语言在创建时固定，恢复会话不会改写。 */
  target_language: Language;
  ui_language: UiLanguage;
  /** 这段练习最后一次拿到的总分；没有打分时为 null。 */
  last_score?: number | null;
}

/** 会话列表排序方式；置顶会话始终优先。 */
export type SessionSort = 'recent' | 'oldest' | 'topic';

/**
 * 会话列表筛选条件，可与关键词搜索组合。
 *
 * `coach` / `boost` / `translate` 是历史会话的**类型**筛选（boost / translate
 * 用于找出老会话）；新会话统一为 coach，写作是独立会话类型。
 */
export type SessionFilter =
  | 'all'
  | 'pinned'
  | 'low_score'
  | 'recent'
  | 'coach'
  | 'boost'
  | 'translate'
  | 'writing';

export interface TurnRecord {
  id: string;
  session_id: string;
  ordinal: number;
  prompt: string;
  state: PracticeState;
  attempts: number;
  created_at: number;
}

export interface MessageRecord {
  id: string;
  turn_id: string;
  /**
   * `hint` 是陪练里那个说中文的提示助手；`translation` 是翻译模式下
   * 贴在用户气泡下的译文，`upgrade` 是助力模式下贴在用户气泡下的更优表达。
   * 三者都不进对话上下文。`polished` is the adopted English paragraph in writing mode.
   */
  role: 'user' | 'assistant' | 'hint' | 'translation' | 'upgrade' | 'polished';
  content: string;
  created_at: number;
}

/** 助力模式一次调用的返回：气泡下的更优表达 + 角色续聊的回复。 */
export interface BoostReply {
  upgrade: string;
  reply: string;
}

/** 翻译模式一次调用的返回：气泡下的译文 + 角色续聊的回复。 */
export interface TranslateReply {
  translation: string;
  reply: string;
}

export interface ScoreRecord {
  id: string;
  turn_id: string;
  attempt: number;
  total: number;
  /** 后端落库的权威判定。 */
  verdict: Verdict;
  dimensions: DimensionScore[];
  model_id: string;
  created_at: number;
  /** 当时给出的升级表达：回头看旧记录也能照抄。 */
  upgrade?: string | null;
  /** 当时给出的备选说法。 */
  alternatives?: string[];
}

/** 错题本条目：低分轮次、最近一次打分与所属话题。 */
export interface MistakeItem {
  turn: TurnRecord;
  score: ScoreRecord | null;
  topic: string;
}

/** 长期进步视图里的单次打分。 */
export interface ProgressScore {
  at: number;
  total: number;
  dimensions: DimensionScore[];
  /** 后端落库的权威判定：决定这一轮算不算通关。 */
  verdict: Verdict;
  /** 这段练习的话题。 */
  topic: string;
  /** 用户当时的原话。 */
  answer: string;
  /** 当时的升级表达。 */
  upgrade?: string | null;
  /** 当时的备选说法。 */
  alternatives: string[];
}

/**
 * 进步视图里的一次整篇批改。
 *
 * 与 {@link ProgressScore} 并列而不是混进同一个数组：两套 rubric 混在一起，
 * 平均分既不是口语水平也不是写作水平。
 */
export interface ArticleProgress {
  /** 批改时间（Unix 毫秒）。 */
  at: number;
  topic: string;
  session_id: string;
  attempt: number;
  total: number;
  dimensions: DimensionScore[];
  /** 那次批改时的段数与字数。 */
  paragraphs: number;
  chars: number;
}

/** 跨会话的长期进步数据；scores 与 articles 都按时间升序。 */
export interface ProgressOverview {
  sessions: number;
  turns: number;
  scores: ProgressScore[];
  articles: ArticleProgress[];
}

export interface SessionHistory {
  turns: TurnRecord[];
  messages: MessageRecord[];
  scores: ScoreRecord[];
}

/** 导出结果：推荐文件名 + 内容（Markdown 或 JSON 文本）。 */
export interface SessionExport {
  filename: string;
  content: string;
}

export interface ErrorPayload {
  code: string;
  message: string;
  retryable: boolean;
}

/** 一次语音识别结果。 */
export interface AsrResult {
  text: string;
  confidence?: number | null;
  engine: string;
}

/** 词典条目，镜像 core/src/dictionary.rs 的 `WordEntry`。 */
export interface WordEntry {
  word: string;
  phonetic: string;
  part_of_speech: string;
  meaning: string;
  example: string;
  example_zh: string;
  note: string;
}

/** 局域网只读服务状态。 */
export interface LanStatus {
  running: boolean;
  url: string | null;
  code: string | null;
}

/** 复盘里的一条问题。 */
export interface ReviewIssue {
  /** 用户的原句片段。 */
  quote: string;
  /** 问题所在（中文）。 */
  problem: string;
  /** 更好的说法（英文，能直接照用）。 */
  better: string;
}

/** 一段对话的复盘。 */
export interface SessionReview {
  summary: string;
  highlights: string[];
  issues: ReviewIssue[];
  next_steps: string[];
  recommended_topics: string[];
}

/** 水平评估结果。 */
export interface LevelAssessment {
  /** 等级名，如「大学四级 CET-4」。 */
  level: string;
  /** 分数区间，如「65-75 分」。 */
  score_range: string;
  /** 判断依据。 */
  evidence: string;
  strengths: string[];
  weaknesses: string[];
  /** 推荐的对话角色；后端只给产品里真实存在的角色。 */
  recommended_role?: RoleId | null;
  recommended_topics: string[];
  /** 这次评估实际读到的单句条数（后端统计，不是模型报的）。 */
  sampled_sentences?: number;
  /** 这次评估实际读到的整篇作文篇数（同上）。 */
  sampled_articles?: number;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}
