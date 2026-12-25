import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createUnit, LEARNING_KEY } from './learning';
import {
  deleteLearningUnit,
  invalidateLearningCache,
  isLearningConflict,
  loadLearningUnits,
  replaceLearningUnits,
  saveLearningUnit,
} from './learning-store';

/** 浏览器预览路径：没有 IPC 时学习单元落在 localStorage，版本号自增。 */
function stubStorage() {
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
    clear: () => data.clear(),
    key: (index: number) => Array.from(data.keys())[index] ?? null,
    get length() {
      return data.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
  return storage;
}

describe('learning store (preview path)', () => {
  beforeEach(() => {
    stubStorage();
    invalidateLearningCache();
  });
  afterEach(() => invalidateLearningCache());

  it('writes a new unit with version 1 and rejects a duplicate insert', async () => {
    const unit = createUnit('en', 'standup', 'goal', 100);
    const saved = await saveLearningUnit(unit);
    expect(saved.version).toBe(1);
    await expect(saveLearningUnit(unit)).rejects.toSatisfy(isLearningConflict);
  });

  it('rejects a write built on a stale version instead of overwriting it', async () => {
    const unit = createUnit('en', 'standup', 'goal', 100);
    const first = await saveLearningUnit(unit);
    const second = await saveLearningUnit({ ...first, stage: 'feedback' }, first);
    expect(second.version).toBe(2);
    // 另一个视图仍拿着 version=1：必须冲突，且库里保留较新的 feedback。
    const stale = { ...first, stage: 'attempt' as const };
    await expect(saveLearningUnit(stale, first)).rejects.toSatisfy(isLearningConflict);
    const units = await loadLearningUnits({ fresh: true });
    expect(units[0].stage).toBe('feedback');
    expect(units[0].version).toBe(2);
  });

  it('deletes one unit without touching the others', async () => {
    const a = await saveLearningUnit(createUnit('en', 'standup', 'a', 100));
    await saveLearningUnit(createUnit('ja', 'meeting', 'b', 101));
    await deleteLearningUnit(a.id);
    const units = await loadLearningUnits({ fresh: true });
    expect(units).toHaveLength(1);
    expect(units[0].language).toBe('ja');
  });

  it('replaces everything at once and keeps the payload schema', async () => {
    await saveLearningUnit(createUnit('en', 'standup', 'old', 100));
    const written = await replaceLearningUnits([createUnit('en', 'meeting', 'new', 200)]);
    expect(written).toBe(1);
    const units = await loadLearningUnits({ fresh: true });
    expect(units.map((u) => u.goal)).toEqual(['new']);
    expect(JSON.parse(localStorage.getItem(LEARNING_KEY) ?? '[]')).toHaveLength(1);
  });
});
