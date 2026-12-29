/**
 * 一次性接管旧品牌前缀（`zantela.`）留下的浏览器偏好。
 *
 * 桌面端的会话库走 SQLite，这里管的是主题、侧栏宽度、词本、学习缓存这类
 * localStorage 状态。品牌改名换了键前缀，不接管就等于让用户重设主题、
 * 丢掉自己攒的词本——改名不该有这种副作用。
 *
 * 规则：
 * - 新键已有值就不覆盖，以新键为准（新旧都写过时，新的那次是用户的真实意愿）；
 * - 只读旧键、不删，回退版本时旧数据仍在；
 * - 同一进程里重复调用是幂等的。
 */
const PREFIX = 'sololexis.';
const LEGACY_PREFIX = 'zantela.';

export function adoptLegacyPrefs(storage: Storage = localStorage): number {
  // 先快照键名：边遍历边写入会让 length 变化，漏掉后面的键。
  const legacyKeys: string[] = [];
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (key && key.startsWith(LEGACY_PREFIX)) legacyKeys.push(key);
  }

  let adopted = 0;
  for (const key of legacyKeys) {
    const next = PREFIX + key.slice(LEGACY_PREFIX.length);
    if (storage.getItem(next) !== null) continue;
    const value = storage.getItem(key);
    if (value === null) continue;
    storage.setItem(next, value);
    adopted += 1;
  }
  return adopted;
}
