import { describe, expect, it } from 'vitest';
import { adoptLegacyPrefs } from './legacy-prefs';

/** 测试环境是 node，没有 localStorage；这里按 Storage 接口造一个最小实现。 */
function fakeStorage(entries: Record<string, string>): Storage {
  const map = new Map(Object.entries(entries));
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k: string) => (map.has(k) ? (map.get(k) as string) : null),
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    removeItem: (k: string) => void map.delete(k),
    setItem: (k: string, v: string) => void map.set(k, v),
  };
}

describe('adoptLegacyPrefs', () => {
  it('copies legacy keys under the new prefix', () => {
    const storage = fakeStorage({
      'zantela.theme': 'dark',
      'zantela.wordbook': '[{"w":"pantry"}]',
      'other.theme': 'light',
    });
    expect(adoptLegacyPrefs(storage)).toBe(2);
    expect(storage.getItem('sololexis.theme')).toBe('dark');
    expect(storage.getItem('sololexis.wordbook')).toBe('[{"w":"pantry"}]');
    // 别的应用的键不碰
    expect(storage.getItem('other.theme')).toBe('light');
  });

  it('keeps the new value when both prefixes exist', () => {
    const storage = fakeStorage({ 'zantela.theme': 'dark', 'sololexis.theme': 'light' });
    expect(adoptLegacyPrefs(storage)).toBe(0);
    expect(storage.getItem('sololexis.theme')).toBe('light');
  });

  it('does not delete legacy keys and is idempotent', () => {
    const storage = fakeStorage({ 'zantela.autoSpeak': '0' });
    adoptLegacyPrefs(storage);
    adoptLegacyPrefs(storage);
    expect(storage.getItem('zantela.autoSpeak')).toBe('0');
    expect(storage.getItem('sololexis.autoSpeak')).toBe('0');
  });
});
