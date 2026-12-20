import { describe, expect, it } from 'vitest';
import { clock, clockOf, dayKey, isSameDay, monthDayLabel, monthDayShort, shortTopic } from './format';

/** 本地时间的 2024-03-05 09:05，避免用例受运行环境的时区影响。 */
const sample = new Date(2024, 2, 5, 9, 5);

describe('clock', () => {
  it('补零输出 HH:MM', () => {
    expect(clock(new Date(2024, 2, 5, 9, 5))).toBe('09:05');
    expect(clock(new Date(2024, 2, 5, 14, 30))).toBe('14:30');
    expect(clock(new Date(2024, 2, 5, 0, 0))).toBe('00:00');
  });

  it('默认取当前时刻', () => {
    expect(clock()).toMatch(/^\d{2}:\d{2}$/);
  });
});

describe('clockOf', () => {
  it('按时间戳输出 HH:MM', () => {
    expect(clockOf(sample.getTime())).toBe('09:05');
  });

  it('非法时间戳返回空串', () => {
    expect(clockOf(Number.NaN)).toBe('');
    expect(clockOf(Number.POSITIVE_INFINITY)).toBe('');
  });
});

describe('monthDayLabel', () => {
  it('中文用「M月D日」', () => {
    expect(monthDayLabel(sample, 'zh')).toBe('3月5日');
  });

  it('英文用「MMM D」', () => {
    expect(monthDayLabel(sample, 'en')).toBe('Mar 5');
  });
});

describe('monthDayShort', () => {
  it('中文用 M/D', () => {
    expect(monthDayShort(sample, 'zh')).toBe('3/5');
  });

  it('英文也用更短的 M/D，而不是与 monthDayLabel 重复', () => {
    expect(monthDayShort(sample, 'en')).toBe('3/5');
    expect(monthDayShort(sample, 'en')).not.toBe(monthDayLabel(sample, 'en'));
  });
});

describe('dayKey / isSameDay', () => {
  it('同一天给出同一个分组键', () => {
    expect(dayKey(new Date(2024, 2, 5, 0, 1))).toBe(dayKey(new Date(2024, 2, 5, 23, 59)));
    expect(dayKey(new Date(2024, 2, 5))).toBe('2024-3-5');
  });

  it('跨天给出不同的分组键', () => {
    expect(isSameDay(new Date(2024, 2, 5), new Date(2024, 2, 6))).toBe(false);
    expect(isSameDay(new Date(2024, 2, 5, 1), new Date(2024, 2, 5, 23))).toBe(true);
  });
});

describe('shortTopic', () => {
  it('长 topic 截断并加省略号，不换行', () => {
    const long = 'I have been working as a java software engineer for more than 10 years, and I have...';
    const out = shortTopic(long, 20);
    expect(out.length).toBe(21);
    expect(out.endsWith('…')).toBe(true);
    expect(out).not.toContain('\n');
  });

  it('短 topic 原样返回，空白折叠成单空格', () => {
    expect(shortTopic('  hello\nworld  ')).toBe('hello world');
  });
});
