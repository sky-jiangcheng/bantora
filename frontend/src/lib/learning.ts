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
export const LEARNING_KEY = 'opensay.learning.v1';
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
      && Array.isArray(u.reviews) && u.reviews.every((r: { at: number; independent: boolean; transfer: boolean }) => r && Number.isFinite(r.at) && typeof r.independent === 'boolean' && typeof r.transfer === 'boolean'));
  } catch { return []; }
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
export function learningBackupUnits(backup: unknown): LearningUnit[] {
  if (!backup || typeof backup !== 'object') throw new Error('Invalid backup');
  const data = backup as Record<string, unknown>;
  if (data.app === 'opensay' && data.version !== 2) throw new Error('Unsupported unified backup');
  const section = data.app === 'opensay' ? data.learning : data;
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
