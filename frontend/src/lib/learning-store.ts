/**
 * 学习单元的读写门面：桌面端落 SQLite（带版本号），浏览器预览退回 localStorage。
 *
 * 为什么不直接写在界面里：
 * - 单元状态机是纯函数（见 `lib/learning.ts`），数据落哪不该影响它；
 * - 落库是异步、可能冲突的（另一个视图先改过），把「读缓存 / 写 / 迁移」集中在一处，
 *   界面只 await，不用各自实现一套「先读再写再比对」。
 *
 * 版本号替代了原先比较 `updated` 毫秒的做法：同一毫秒内两次写入也能分出先后，
 * 冲突会以 `conflict` 错误码回来，界面提示用户重新读取，而不是静默覆盖。
 */
import { ApiError, api, desktopReady } from '../bridge';
import {
  LEARNING_KEY,
  parseUnits,
  readLearningUnits,
  type LearningUnit,
} from './learning';

/** 一次性迁移标记：localStorage 存量只导入一次，之后不再复活已删除的单元。 */
export const LEARNING_MIGRATED_KEY = 'sololexis.learning.migrated';

let cache: LearningUnit[] | null = null;
/** 最近一次读到的原始 payload：记录损坏时导出的是原文，不是被过滤后的残片。 */
let rawPayloads: string[] = [];

/** 外部删库/导入后让下次读取回源。 */
export function invalidateLearningCache(): void {
  cache = null;
}

/** 单元是否来自「另一个视图已改过」的冲突。 */
export function isLearningConflict(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'conflict';
}

/** 记录 → 单元。解析不出来就抛错，不能当成「没有这条记录」静默丢掉。 */
function unitFromPayload(payload: string, version: number): LearningUnit {
  const [unit] = parseUnits(`[${payload}]`);
  if (!unit) throw new Error('Invalid learning record');
  return { ...unit, version };
}

/** 落库前去掉本地版本号：版本由仓储维护，payload 里带着会让「新建」看起来像「更新」。 */
function payloadOf(unit: LearningUnit): string {
  const { version: _version, ...rest } = unit;
  return JSON.stringify(rest);
}

function mergeIntoCache(unit: LearningUnit): LearningUnit {
  if (!cache) return unit;
  const index = cache.findIndex((item) => item.id === unit.id);
  if (index < 0) cache = [unit, ...cache];
  else cache = cache.map((item) => (item.id === unit.id ? unit : item));
  return unit;
}

// ----- 浏览器预览：没有 IPC，用 localStorage 顶替，版本号在单元里自增 -----

function previewRead(): LearningUnit[] {
  return readLearningUnits(localStorage.getItem(LEARNING_KEY));
}

function previewWrite(units: LearningUnit[]): void {
  localStorage.setItem(LEARNING_KEY, JSON.stringify(units));
  cache = units;
  rawPayloads = units.map(payloadOf);
}

// ----- 迁移 -----

/**
 * 把 localStorage 存量一次性导入 SQLite。
 *
 * 只在「库里一条都没有」时导入：否则用户在新库里删过的单元会被旧数据复活。
 * localStorage 原文保留不删——迁移出错或回退旧版本时仍能人工导出。
 */
async function migrateLegacyOnce(): Promise<void> {
  if (localStorage.getItem(LEARNING_MIGRATED_KEY)) return;
  let legacy: LearningUnit[] = [];
  try {
    legacy = readLearningUnits(localStorage.getItem(LEARNING_KEY));
  } catch {
    // 旧记录本身就坏了：不导入，留给界面的「导出原始数据」出口。
    legacy = [];
  }
  if (legacy.length > 0) {
    const existing = await api.listLearningUnits();
    if (existing.length === 0) await api.replaceLearningUnits(legacy.map(payloadOf));
  }
  localStorage.setItem(LEARNING_MIGRATED_KEY, '1');
}

// ----- 对外接口 -----

/** 读取全部语言的学习单元（按更新时间倒序）。`fresh` 跳过缓存回源。 */
export async function loadLearningUnits(options: { fresh?: boolean } = {}): Promise<LearningUnit[]> {
  if (!desktopReady) {
    if (cache && !options.fresh) return cache;
    cache = previewRead();
    rawPayloads = cache.map(payloadOf);
    return cache;
  }
  if (cache && !options.fresh) return cache;
  await migrateLegacyOnce();
  const records = await api.listLearningUnits();
  rawPayloads = records.map((record) => record.payload);
  cache = records.map((record) => unitFromPayload(record.payload, record.version));
  return cache;
}

/**
 * 写入一个单元。
 *
 * `expected` 是要被替换的那一版：新建时不传。版本对不上时抛 `conflict`，
 * 调用方应保留用户草稿并提示「已在其他视图修改」。
 */
export async function saveLearningUnit(
  unit: LearningUnit,
  expected?: LearningUnit,
): Promise<LearningUnit> {
  if (!desktopReady) {
    const units = previewRead();
    const index = units.findIndex((item) => item.id === unit.id);
    if (expected) {
      const current = index < 0 ? null : units[index];
      if (!current || (current.version ?? 0) !== (expected.version ?? 0)) {
        throw new ApiError('Learning unit changed in another view', 'conflict');
      }
    } else if (index >= 0) {
      throw new ApiError('Learning unit already exists', 'conflict');
    }
    const saved: LearningUnit = {
      ...unit,
      version: (index < 0 ? 0 : units[index].version ?? 0) + 1,
    };
    if (index < 0) units.push(saved);
    else units[index] = saved;
    previewWrite(units);
    return saved;
  }
  const record = await api.upsertLearningUnit(payloadOf(unit), expected?.version);
  return mergeIntoCache(unitFromPayload(record.payload, record.version));
}

/** 整包替换（导入备份）：单事务，失败时原有记录不变。 */
export async function replaceLearningUnits(units: LearningUnit[]): Promise<number> {
  if (!desktopReady) {
    previewWrite(units.map((unit) => ({ ...unit, version: 1 })));
    return units.length;
  }
  const written = await api.replaceLearningUnits(units.map(payloadOf));
  invalidateLearningCache();
  return written;
}

/** 删除一个单元。仓储只提供整包替换，本机数据量下这也是一次单事务写入。 */
export async function deleteLearningUnit(id: string): Promise<void> {
  const all = await loadLearningUnits({ fresh: true });
  await replaceLearningUnits(all.filter((unit) => unit.id !== id));
}

/** 清空全部语言的学习单元，返回删除条数。 */
export async function clearLearningUnits(): Promise<number> {
  if (!desktopReady) {
    const removed = previewRead().length;
    localStorage.removeItem(LEARNING_KEY);
    cache = [];
    rawPayloads = [];
    return removed;
  }
  const removed = await api.clearLearningUnits();
  invalidateLearningCache();
  return removed;
}

/** 最近一次读取到的原始 payload，供「记录损坏 → 导出原始数据」使用。 */
export function rawLearningPayloads(): string[] {
  return rawPayloads;
}
