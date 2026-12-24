/**
 * 首练闭环埋点（本地优先）。
 *
 * 路线图的北极星是一条可测闭环：说出第一句 → 得到反馈 → 点一次重说 → 知道下次练哪句。
 * 这里只负责记录原始事件，数据**只写本地 localStorage，不上报、不联网**——
 * 符合「本地优先」的隐私边界，也给四个建议指标提供真实基线：
 *
 * - 首句完成：从启动到说出第一句是否发生、耗时多少；
 * - 反馈后重说率：重说点击 / 反馈展示；
 * - 次日回练率：练习日期里是否存在相邻两天；
 * - 建议「具体且有用」占比：用户点「有用」/ 被询问次数。
 *
 * 这些是**建议验收指标**，不是 SentenceCraft 的实测结果；埋点是为了让它们第一次可被观测。
 * 计数失败一律静默，绝不影响练习本身。
 */

export interface FirstSentenceEvent {
  /** 时间戳（ms）。 */
  at: number;
  /** 从本次启动到说出第一句的耗时（ms）。 */
  elapsedMs: number;
}

export interface TelemetryState {
  /** 应用启动次数。 */
  appOpens: number;
  /** 每次启动的第一句记录（正常只有启动后的第一条计入）。 */
  firstSentences: FirstSentenceEvent[];
  /** 反馈展示次数（重说率的分母）。 */
  feedbackShown: number;
  /** 反馈后「立即重说」点击次数（重说率的分子）。 */
  resayClicked: number;
  /** 被询问「这条建议有用吗」的次数。 */
  usefulPrompted: number;
  /** 用户回答「有用」的次数。 */
  usefulYes: number;
  /** 有练习行为的日期（YYYY-MM-DD），用于次日回练。 */
  practiceDays: string[];
  /** 用户最近一次说过的原句，供「上次那句今天再说一次」回访。 */
  lastLine?: string;
  /** lastLine 的时间戳。 */
  lastLineAt?: number;
}

export interface TelemetryMetrics {
  firstSentence: { completed: boolean; count: number; elapsedMs: number | null };
  resayRate: number;
  usefulRate: number;
  nextDay: { days: number; returnedNextDay: boolean };
}

const KEY = 'opensay.telemetry';

function empty(): TelemetryState {
  return {
    appOpens: 0,
    firstSentences: [],
    feedbackShown: 0,
    resayClicked: 0,
    usefulPrompted: 0,
    usefulYes: 0,
    practiceDays: [],
  };
}

/** 无 localStorage 的环境（单元测试 / 隐私模式）用内存兜底，行为一致。 */
const memory = new Map<string, string>();

interface KV {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function backend(): KV {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    /* 访问 localStorage 抛错（隐私模式）时落到内存 */
  }
  return {
    getItem: (k) => memory.get(k) ?? null,
    setItem: (k, v) => void memory.set(k, v),
  };
}

function read(): TelemetryState {
  try {
    const raw = backend().getItem(KEY);
    if (!raw) return empty();
    const parsed = JSON.parse(raw) as Partial<TelemetryState>;
    const base = empty();
    return {
      appOpens: numberOr(parsed.appOpens, base.appOpens),
      firstSentences: Array.isArray(parsed.firstSentences) ? parsed.firstSentences : [],
      feedbackShown: numberOr(parsed.feedbackShown, base.feedbackShown),
      resayClicked: numberOr(parsed.resayClicked, base.resayClicked),
      usefulPrompted: numberOr(parsed.usefulPrompted, base.usefulPrompted),
      usefulYes: numberOr(parsed.usefulYes, base.usefulYes),
      practiceDays: Array.isArray(parsed.practiceDays) ? parsed.practiceDays : [],
      lastLine: typeof parsed.lastLine === 'string' ? parsed.lastLine : undefined,
      lastLineAt: typeof parsed.lastLineAt === 'number' ? parsed.lastLineAt : undefined,
    };
  } catch {
    return empty();
  }
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;
}

function write(state: TelemetryState): void {
  try {
    backend().setItem(KEY, JSON.stringify(state));
  } catch {
    /* 写不进去就算了，埋点不能影响练习 */
  }
}

function dayKey(ts: number): string {
  const d = new Date(ts);
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

/** 本次启动的时刻；只在 markAppOpen 时刷新，用于计算首句耗时。 */
let launchedAt: number | null = null;
/** 本次启动是否已经记过首句：一次启动只记一条，避免每说一句都累加。 */
let firstSentenceRecorded = false;

export function markAppOpen(now = Date.now()): void {
  launchedAt = now;
  firstSentenceRecorded = false;
  const state = read();
  state.appOpens += 1;
  write(state);
}

/** 用户说出（提交）本次启动的第一句。重复调用只记一次。 */
export function markFirstSentence(now = Date.now()): void {
  if (firstSentenceRecorded) return;
  firstSentenceRecorded = true;
  const state = read();
  state.firstSentences.push({
    at: now,
    elapsedMs: launchedAt === null ? 0 : Math.max(0, now - launchedAt),
  });
  const today = dayKey(now);
  if (!state.practiceDays.includes(today)) state.practiceDays.push(today);
  write(state);
}

/**
 * 记下用户最近说的一句原话，供跨天回访「上次那句今天再说一次」。
 * 只留最后一句，不累积——回访要的是可复述的那一句，不是历史流水。
 */
export function markLine(text: string, now = Date.now()): void {
  const line = text.trim();
  if (!line) return;
  const state = read();
  state.lastLine = line.slice(0, 300);
  state.lastLineAt = now;
  write(state);
}

/** 回访数据：最近一句原话 + 是否跨天（今天之前说的）。 */
export interface RevisitLine {
  text: string;
  daysAgo: number;
}

export function revisitLine(now = Date.now()): RevisitLine | null {
  const state = read();
  if (!state.lastLine) return null;
  const prev = state.lastLineAt ?? now;
  const DAY = 24 * 60 * 60 * 1000;
  const daysAgo = Math.max(0, Math.floor((now - prev) / DAY));
  return { text: state.lastLine, daysAgo };
}

/** 一条可重说的反馈展示给用户（重说率的分母）。 */
export function markFeedbackShown(): void {
  const state = read();
  state.feedbackShown += 1;
  write(state);
}

/** 用户在反馈后点了「立即重说」（重说率的分子）。 */
export function markResay(): void {
  const state = read();
  state.resayClicked += 1;
  write(state);
}

/** 用户被询问「这条建议有用吗」，yes 表示回答了「有用」。 */
export function markUseful(yes: boolean): void {
  const state = read();
  state.usefulPrompted += 1;
  if (yes) state.usefulYes += 1;
  write(state);
}

/**
 * 最近 7 个自然日里实际练过的天数（含今天）。
 *
 * 回访横幅的「本周已练 N 次」用它，而不是累计天数——累计天数跨月会
 * 把上个月也算进「本周」，口径失真。practiceDays 存的是本地日期字符串，
 * 这里按 YYYY-MM-DD 比较，纯本地计算、不联网。
 */
export function practicesInLast7Days(now = Date.now()): number {
  const dates = read().practiceDays;
  const today = new Date(now);
  const keys = new Set<string>();
  for (let i = 0; i < 7; i += 1) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    keys.add(`${d.getFullYear()}-${month}-${day}`);
  }
  return dates.filter((d) => keys.has(d)).length;
}

/** 读取建议指标快照：只做本地计算，不含任何网络行为。 */
export function snapshot(): TelemetryMetrics {
  const state = read();
  const first = state.firstSentences[0] ?? null;
  const dates = [...state.practiceDays].sort();
  let returnedNextDay = false;
  const DAY = 24 * 60 * 60 * 1000;
  for (let i = 1; i < dates.length; i += 1) {
    const prev = new Date(`${dates[i - 1]}T00:00:00`).getTime();
    const curr = new Date(`${dates[i]}T00:00:00`).getTime();
    if (Number.isFinite(prev) && Number.isFinite(curr) && curr - prev <= DAY * 1.5) {
      returnedNextDay = true;
      break;
    }
  }
  return {
    firstSentence: {
      completed: state.firstSentences.length > 0,
      count: state.firstSentences.length,
      elapsedMs: first ? first.elapsedMs : null,
    },
    resayRate: state.feedbackShown > 0 ? state.resayClicked / state.feedbackShown : 0,
    usefulRate: state.usefulPrompted > 0 ? state.usefulYes / state.usefulPrompted : 0,
    nextDay: { days: dates.length, returnedNextDay },
  };
}

/** 仅用于测试：清空 localStorage 中的埋点数据与内存标志。 */
export function resetForTest(): void {
  try {
    backend().setItem(KEY, JSON.stringify(empty()));
  } catch {
    /* 忽略 */
  }
  launchedAt = null;
  firstSentenceRecorded = false;
}
