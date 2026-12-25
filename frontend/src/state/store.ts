/**
 * 共享可变状态容器。
 *
 * 各视图模块从这里读写状态；不再散落成 module-level let，也不再各自复制一份。
 */
import type { BrowserAsr } from '../asr/browser';
import type { Recorder } from '../asr/recorder';
import type { InputLang, MicState, Mode, Theme, View } from '../lib/types';
import type { Config } from '../types/config';
import type {
  ChatMessage,
  LanStatus,
  MachineSnapshot,
  ProgressOverview,
  Session,
  SessionFilter,
  SessionSort,
} from '../types/desktop';

/**
 * 校验后端返回的状态机快照。
 *
 * IPC 偶尔会带回 null 或结构不对的值（后端版本不一致、命令 panic 后返回空）。
 * 这种值一旦被当成快照用，下一行读 `last_report` 就会抛未捕获异常，
 * 整个回合静默卡死。校验后按失败处理，用户至少还能点「重试」。
 */
export function isSnapshot(value: unknown): value is MachineSnapshot {
  return (
    !!value &&
    typeof value === 'object' &&
    'state' in (value as Record<string, unknown>) &&
    Array.isArray((value as { history?: unknown }).history)
  );
}

export interface StoreState {
  /** 后端共享配置。 */
  config: Config | null;
  /** 会话列表（后端已按置顶 + 排序返回）。 */
  sessions: Session[];
  /** 当前会话。 */
  session: Session | null;
  /** 当前练习状态机快照。 */
  snapshot: MachineSnapshot | null;
  /** 是否有请求在处理中；为 true 时禁用发送。 */
  busy: boolean;
  /** 正在流式输出的气泡。 */
  streamTarget: HTMLElement | null;
  /** 输入区模式：对话或写作。 */
  mode: Mode;
  /** 对话模式里这一句用目标语言还是母语输入（决定走陪练还是翻译链路）。 */
  inputLang: InputLang;
  /** 当前一级视图：练习 / 复盘 / 成长 / 设置。 */
  view: View;
  /** 是否自动朗读老师反馈。 */
  autoSpeak: boolean;
  /** 侧栏是否收起。 */
  collapsed: boolean;
  /** 会话搜索防抖句柄。 */
  searchTimer: number | undefined;
  /** 会话排序方式。 */
  sortMode: SessionSort;
  /** 会话筛选条件。 */
  sessionFilter: SessionFilter;
  /** 会话列表加载上限。 */
  sessionLimit: number;
  /** 主题选择。 */
  theme: Theme;
  /** 最近一次提交的回答行：评分失败重试时复用它，避免重复气泡。 */
  lastAnswerRow: HTMLElement | null;
  /** 对话上下文：陪练与自由模式共用，保证多轮连贯。 */
  chatHistory: ChatMessage[];
  /** Accepted English paragraphs of the current article, used as writing context. */
  articleParagraphs: string[];
  /** 语音输入状态。 */
  micState: MicState;
  /** 浏览器语音识别实例。 */
  browserAsr: BrowserAsr | null;
  /** 录音实例（http / custom 引擎）。 */
  recorder: Recorder | null;
  /** 局域网只读服务状态。 */
  lanStatus: LanStatus | null;
  /** 长期进步汇总：等级、奖牌、最高分的来源。 */
  progress: ProgressOverview | null;
  /**
   * 当前会话对应的情境 id（`lib/scenarios.ts` 的 Scenario.id）。
   *
   * 情境决定「这一轮练什么」，比会话标题更能说明白在练哪件事：
   * 情境条据此显示场景名，而不是一长串任务正文。
   * 不是从情境开的会话（用户自己写的话题）为 null。
   */
  activeScenario: string | null;
}

export const store: StoreState = {
  config: null,
  sessions: [],
  session: null,
  snapshot: null,
  busy: false,
  streamTarget: null,
  mode: 'coach',
  inputLang: 'target',
  view: 'practice',
  autoSpeak: false,
  collapsed: false,
  searchTimer: undefined,
  sortMode: 'recent',
  sessionFilter: 'all',
  sessionLimit: 50,
  theme: 'system',
  lastAnswerRow: null,
  chatHistory: [],
  articleParagraphs: [],
  micState: 'idle',
  browserAsr: null,
  recorder: null,
  lanStatus: null,
  progress: null,
  activeScenario: null,
};

export interface Thresholds {
  confirm: number;
  auto: number;
  max: number;
}

/**
 * 读取判定阈值。
 *
 * 兜底值与 Rust `core/src/config.rs` 的 `Thresholds::default()` 对齐（85 / 90 / 3），
 * 改动需同步。判定本身仍由后端给出，这里只用于展示。
 */
export function thresholds(config: Config | null): Thresholds {
  const t = config?.correction?.thresholds;
  return {
    confirm: t?.confirm_score ?? 85,
    auto: t?.auto_pass_score ?? 90,
    max: t?.max_attempts ?? 1,
  };
}
