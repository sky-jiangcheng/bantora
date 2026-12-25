import { describe, expect, it } from 'vitest';

import { de } from './de';
import { en } from './en';
import { es } from './es';
import { familyDe, familyEn, familyEs, familyJa, familyZh } from './family';
import { ja } from './ja';
import { zh } from './zh';

/** 源码原文：用来核对「代码里写的键」和「字典里有的键」是否对得上。 */
const sources = import.meta.glob(['../ui/*.ts', '../lib/*.ts', '../asr/*.ts', '../*.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

/** 取出文案里的 `{name}` 占位符，排序后拼成字符串，便于逐条比对。 */
const vars = (text: string): string =>
  [...text.matchAll(/\{(\w+)\}/g)]
    .map((m) => m[1])
    .sort()
    .join(',');

describe('i18n 字典', () => {
  it('五种语言的占位符与中文一致', () => {
    const dicts: Array<[string, Record<keyof typeof zh, string>]> = [
      ['en', en],
      ['ja', ja],
      ['de', de],
      ['es', es],
    ];
    for (const key of Object.keys(zh) as Array<keyof typeof zh>) {
      for (const [lang, dict] of dicts) {
        // 占位符写错一个，界面上就会露出 {msg} 这样的原文。
        expect(vars(dict[key]), `${lang}:${key}`).toBe(vars(zh[key]));
      }
    }
  });

  it('家族文案的占位符也逐条对齐', () => {
    const dicts = [familyEn, familyJa, familyDe, familyEs];
    for (const key of Object.keys(familyZh)) {
      for (const dict of dicts) {
        expect(dict[key], `缺少 ${key}`).toBeTruthy();
        expect(vars(dict[key]), key).toBe(vars(familyZh[key]));
      }
    }
  });

  /**
   * `t()` 的键是普通字符串，改名或拼错 tsc 拦不住，界面只会静默显示键名。
   * 这里把源码里所有字面量键抠出来，逐条查到中文（或家族表）里确有译文。
   */
  it('源码里用到的字面量键都能查到译文', () => {
    const used = new Map<string, string>();
    for (const [file, src] of Object.entries(sources)) {
      for (const m of src.matchAll(/\bt\(\s*'([\w.]+)'/g)) {
        if (!used.has(m[1])) used.set(m[1], file);
      }
    }
    // 键是动态拼出来的（如 `language.${code}`）不进这条检查，字面量应有一定量级。
    expect(used.size).toBeGreaterThan(300);
    for (const [key, file] of used) {
      const known = key in zh || key in familyZh;
      expect(known, `${file} 用了不存在的键 ${key}`).toBe(true);
    }
  });

  /** 学习工作台与学习证据摘要：键齐全，且四种外语都有真译文（不是英文占位）。 */
  it('学习相关文案五种语言齐全', () => {
    const dicts: Array<[string, Record<keyof typeof zh, string>]> = [
      ['zh', zh],
      ['en', en],
      ['ja', ja],
      ['de', de],
      ['es', es],
    ];
    const keys = (Object.keys(zh) as Array<keyof typeof zh>).filter(
      (k) => k.startsWith('learning.') || k.startsWith('insights.learningEvidence.'),
    );
    expect(keys.length).toBeGreaterThan(60);
    for (const key of keys) {
      for (const [lang, dict] of dicts) {
        expect(dict[key], `${lang} 缺 ${key}`).toBeTruthy();
      }
    }
    // 曾经这几组文案在 de/es/ja 里是英文占位，界面切到德语还是英文。
    // Transfer / Original 这类同形词允许一致，其余成片相同就说明又拿英文顶了。
    for (const [lang, dict] of dicts.slice(2)) {
      const sameAsEn = keys.filter((key) => dict[key] === en[key]);
      expect(sameAsEn.length, `${lang} 仍是英文：${sameAsEn.join(', ')}`).toBeLessThan(5);
    }
  });
});
