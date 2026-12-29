/** 模型逐项核对允许的阶段：初答、脱稿重试、迁移表达。 */
export type AssessedStage = 'feedback' | 'compare' | 'review';

export interface CriterionVerdict {
  met: boolean;
  evidence: string;
}

/** 一次逐项核对的结果，与单元里的 `criteria` 按位置对齐。 */
export interface LearningAssessment {
  at: number;
  stage: AssessedStage;
  verdicts: CriterionVerdict[];
  note: string;
}

export type LearningStage = 'attempt' | 'feedback' | 'retry' | 'compare' | 'scheduled' | 'recall' | 'transfer' | 'review';
export interface LearningUnit {
  id: string;
  language: string;
  scenario: string;
  goal: string;
  stage: LearningStage;
  draft: string;
  original: string;
  reference: string;
  retry: string;
  recall: string;
  transfer: string;
  due: number;
  interval: number;
  reviews: Array<{ at: number; independent: boolean; transfer: boolean }>;
  /**
   * 建任务时的完成条件快照。条件表以后改了，旧单元仍按当时那份核对，
   * 不会把历史记录悄悄换成新口径。
   */
  criteria?: string[];
  /** 建任务时的沟通对象快照（客户 / 同事…），核对条件时一起给模型，避免拿现在的场景去评旧记录。 */
  recipient?: string;
  /** 模型逐项核对的历史。与 `reviews`（用户自评）分栏，互不覆盖，也不合成掌握率。 */
  assessments?: LearningAssessment[];
  updated: number;
  /** 落库版本：每次成功写入 +1，用来发现「另一个视图先改过」。浏览器预览时可能缺省。 */
  version?: number;
}

/** SQLite 里的学习单元记录：`payload` 是单元 JSON，其余列只为筛选与并发控制。 */
export interface StoredLearningUnit {
  id: string;
  language: string;
  stage: string;
  due: number;
  updated: number;
  version: number;
  payload: string;
}
export const LEARNING_KEY = 'sololexis.learning.v1';
const DAY = 86400000;
const stages: LearningStage[] = ['attempt', 'feedback', 'retry', 'compare', 'scheduled', 'recall', 'transfer', 'review'];
export function createUnit(language: string, scenario: string, goal: string, now = Date.now()): LearningUnit {
  return { id: `${now}-${Math.random().toString(36).slice(2)}`, language, scenario, goal,
    stage: 'attempt', draft: '', original: '', reference: '', retry: '', recall: '', transfer: '',
    due: 0, interval: 0, reviews: [], updated: now };
}
export function parseUnits(raw: string | null): LearningUnit[] {
  try {
    const data: unknown = JSON.parse(raw ?? 'null');
    if (!Array.isArray(data)) return [];
    return data.filter((u): u is LearningUnit => !!u && typeof u === 'object'
      && ['id', 'language', 'scenario', 'goal', 'draft', 'original', 'reference', 'retry', 'recall', 'transfer'].every((k) => typeof u[k] === 'string')
      && stages.includes(u.stage) && ['due', 'interval', 'updated'].every((k) => Number.isFinite(u[k]) && u[k] >= 0)
      && Array.isArray(u.reviews) && u.reviews.every((r: { at: number; independent: boolean; transfer: boolean }) => r && Number.isFinite(r.at) && typeof r.independent === 'boolean' && typeof r.transfer === 'boolean')
      && checkOptionalEvidence(u));
  } catch { return []; }
}

/**
 * 条件快照与模型核对的形状校验。
 *
 * 这两个字段是可选的（旧单元没有），但一旦出现就必须自洽：判定条数要等于条件数，
 * 否则「按位置对齐」本身就是错的，宁可判这条记录损坏，也不能把判定安到别的条件上。
 */
function checkOptionalEvidence(u: Record<string, unknown>): boolean {
  if (u.criteria !== undefined) {
    const criteria = u.criteria;
    if (!Array.isArray(criteria) || criteria.length === 0 || criteria.length > MAX_CRITERIA) return false;
    if (!criteria.every((c) => typeof c === 'string' && c.trim().length > 0 && c.length <= 200)) return false;
  }
  if (u.recipient !== undefined && (typeof u.recipient !== 'string' || u.recipient.length > 200)) return false;
  if (u.assessments !== undefined) {
    const assessments = u.assessments;
    if (!Array.isArray(assessments) || assessments.length > MAX_ASSESSMENTS) return false;
    const expected = Array.isArray(u.criteria) ? u.criteria.length : 0;
    const valid = assessments.every((a: unknown) => {
      if (!a || typeof a !== 'object') return false;
      const entry = a as Record<string, unknown>;
      if (!ASSESSED_STAGES.includes(entry.stage as AssessedStage)) return false;
      if (!Number.isFinite(entry.at) || (entry.at as number) < 0) return false;
      if (typeof entry.note !== 'string') return false;
      if (!Array.isArray(entry.verdicts) || entry.verdicts.length !== expected) return false;
      return entry.verdicts.every((v: unknown) => {
        if (!v || typeof v !== 'object') return false;
        const verdict = v as Record<string, unknown>;
        return typeof verdict.met === 'boolean' && typeof verdict.evidence === 'string';
      });
    });
    if (!valid) return false;
  }
  return true;
}

/** 与 Rust 侧 `LEARNING_CRITERIA_MAX` 对齐：一屏能核对完，模型也不至于数错条数。 */
export const MAX_CRITERIA = 8;
/** 每个单元最多留这么多轮核对；再多的价值低于体积，且都能重新核。 */
export const MAX_ASSESSMENTS = 12;
export const ASSESSED_STAGES: AssessedStage[] = ['feedback', 'compare', 'review'];

/** 某一步要核对的文本：初答看原文，重试看重写，迁移看新情境的表达。 */
export function answerForStage(unit: LearningUnit, stage: AssessedStage): string {
  if (stage === 'feedback') return unit.original;
  if (stage === 'compare') return unit.retry;
  return unit.transfer;
}

/** 该步骤最近一次核对结果；没有就是没有，不拿别的步骤顶替。 */
export function latestAssessment(unit: LearningUnit, stage: AssessedStage): LearningAssessment | undefined {
  return [...(unit.assessments ?? [])].reverse().find((a) => a.stage === stage);
}

/**
 * 记一条模型核对结果。
 *
 * 先校验条数：条数不符说明结果与条件错位，宁可这次不记，也不能把判定挂错条件。
 * 核对与自评分开存（`assessments` vs `reviews`），汇总时不合成「掌握率」。
 */
export function recordAssessment(
  unit: LearningUnit,
  stage: AssessedStage,
  verdicts: CriterionVerdict[],
  note: string,
  now = Date.now(),
): LearningUnit {
  if (!ASSESSED_STAGES.includes(stage)) throw new Error('Invalid assessment stage');
  const criteria = unit.criteria ?? [];
  if (criteria.length === 0 || verdicts.length !== criteria.length) {
    throw new Error('Assessment does not match criteria');
  }
  const entry: LearningAssessment = {
    at: now,
    stage,
    verdicts: verdicts.map((v) => ({ met: !!v.met, evidence: v.evidence.trim().slice(0, 300) })),
    note: note.trim().slice(0, 300),
  };
  return {
    ...unit,
    assessments: [...(unit.assessments ?? []), entry].slice(-MAX_ASSESSMENTS),
    updated: now,
  };
}
/** 严格读取，损坏记录不能被备份流程静默过滤。 */
export function readLearningUnits(raw: string | null): LearningUnit[] {
  if (raw === null) return [];
  const data: unknown = JSON.parse(raw);
  const units = parseUnits(raw);
  if (!Array.isArray(data) || data.length !== units.length || new Set(units.map((u) => u.id)).size !== units.length) {
    throw new Error('Invalid learning records');
  }
  return units;
}
const BACKUP_APP_IDS = ['sololexis', 'opensay'];

export function learningBackupUnits(backup: unknown): LearningUnit[] {
  if (!backup || typeof backup !== 'object') throw new Error('Invalid backup');
  const data = backup as Record<string, unknown>;
  const isUnified = BACKUP_APP_IDS.includes(typeof data.app === 'string' ? data.app : '');
  if (isUnified && data.version !== 2) throw new Error('Unsupported unified backup');
  const section = isUnified ? data.learning : data;
  if (!section || typeof section !== 'object') throw new Error('No learning section');
  const learning = section as Record<string, unknown>;
  if (learning.version !== 1 || !Array.isArray(learning.units)) throw new Error('Invalid learning backup');
  return readLearningUnits(JSON.stringify(learning.units));
}
/** 聊天反馈自愿转为学习单元；不把已看过示范的表达当作独立掌握。 */
export function captureChatUnit(units: LearningUnit[], language: string, sessionId: string, goal: string, original: string, reference: string, now = Date.now()): LearningUnit[] {
  if (!original.trim() || !reference.trim() || original.length > 6000) throw new Error('Invalid chat evidence');
  const scenario = `chat:${sessionId}`;
  if (units.some((u) => u.language === language && u.scenario === scenario && u.original === original)) return units;
  const unit = { ...createUnit(language, scenario, goal, now), original, reference, stage: 'feedback' as const };
  return [...units, unit];
}
export function advanceUnit(unit: LearningUnit, action: 'answer' | 'reference' | 'begin-retry', value = '', now = Date.now()): LearningUnit {
  const text = value.trim();
  const base = { ...unit, updated: now };
  if (action === 'reference' && unit.stage === 'feedback' && text) return { ...base, reference: text };
  if (action === 'begin-retry' && unit.stage === 'feedback' && unit.reference.trim()) return { ...base, stage: 'retry', draft: '' };
  if (action !== 'answer' || !text || text.length > 6000) throw new Error('Invalid learning transition');
  if (unit.stage === 'attempt') return { ...base, original: text, draft: '', stage: 'feedback' };
  if (unit.stage === 'retry') return { ...base, retry: text, draft: '', stage: 'compare' };
  if (unit.stage === 'recall') return { ...base, recall: text, draft: '', stage: 'transfer' };
  if (unit.stage === 'transfer') return { ...base, transfer: text, draft: '', stage: 'review' };
  throw new Error('Invalid learning transition');
}
export function scheduleUnit(unit: LearningUnit, independent: boolean, now = Date.now()): LearningUnit {
  if (!['compare', 'review'].includes(unit.stage)) throw new Error('Invalid learning transition');
  const delayed = unit.stage === 'review';
  const interval = delayed && independent ? Math.min(30, Math.max(3, unit.interval * 2)) : 1;
  return { ...unit, stage: 'scheduled', draft: '', due: now + interval * DAY, interval, updated: now,
    reviews: [...unit.reviews, { at: now, independent, transfer: delayed && !!unit.transfer.trim() }] };
}
export function beginRecall(unit: LearningUnit, now = Date.now()): LearningUnit {
  if (unit.stage !== 'scheduled' || unit.due > now) throw new Error('Review is not due');
  return { ...unit, stage: 'recall', draft: '', recall: '', transfer: '', updated: now };
}
export function nextUnit(units: LearningUnit[], language: string, now = Date.now()): LearningUnit | undefined {
  const same = units.filter((u) => u.language === language);
  return same.filter((u) => u.stage !== 'scheduled').sort((a, b) => b.updated - a.updated)[0]
    ?? same.filter((u) => u.due <= now).sort((a, b) => a.due - b.due)[0];
}
