import { beforeEach, describe, expect, it } from 'vitest';
import {
  markAppOpen,
  markFeedbackShown,
  markFirstSentence,
  practicesInLast7Days,
  markResay,
  markUseful,
  resetForTest,
  snapshot,
} from './telemetry';

describe('首练闭环埋点', () => {
  beforeEach(() => resetForTest());

  it('启动后第一次说话记一条首句，重复调用只记一次', () => {
    markAppOpen(1000);
    markFirstSentence(2500);
    markFirstSentence(3000); // 同一启动内重复，忽略
    const m = snapshot();
    expect(m.firstSentence.completed).toBeTruthy();
    expect(m.firstSentence.count).toBe(1);
    expect(m.firstSentence.elapsedMs).toBe(1500);
  });

  it('重说率 = 重说点击 / 反馈展示', () => {
    markFeedbackShown();
    markFeedbackShown();
    markResay();
    expect(snapshot().resayRate).toBe(0.5);
  });

  it('没有反馈时不除零，重说率为 0', () => {
    expect(snapshot().resayRate).toBe(0);
  });

  it('建议有用占比只统计被询问过的情况', () => {
    expect(snapshot().usefulRate).toBe(0);
    markUseful(true);
    markUseful(false);
    expect(snapshot().usefulRate).toBe(0.5);
  });

  it('首句记录会落下练习日期', () => {
    markAppOpen(new Date('2026-12-21T10:00:00').getTime());
    markFirstSentence(new Date('2026-12-21T10:01:00').getTime());
    expect(snapshot().nextDay.days).toBe(1);
  });

  it('近 7 天口径只数最近 7 个自然日，不含更早的记录', () => {
    const now = new Date('2026-12-21T18:00:00').getTime();
    // 每次启动只记一条首句，故模拟三个不同启动日
    markAppOpen(new Date('2026-12-21T09:00:00').getTime());
    markFirstSentence(new Date('2026-12-21T10:00:00').getTime());
    markAppOpen(new Date('2026-12-18T09:00:00').getTime());
    markFirstSentence(new Date('2026-12-18T10:00:00').getTime());
    markAppOpen(new Date('2026-12-13T09:00:00').getTime());
    markFirstSentence(new Date('2026-12-13T10:00:00').getTime());
    // 今天 + 3 天前算进去，8 天前不算
    expect(practicesInLast7Days(now)).toBe(2);
    // 累计天数是 3——正好说明旧口径会虚高
    expect(snapshot().nextDay.days).toBe(3);
  });

  it('相邻两天有练习时标记次日回练', () => {
    markAppOpen(1000);
    markFirstSentence(new Date('2026-12-20T10:00:00').getTime());
    // 模拟第二天：重新打开应用并说第一句
    markAppOpen(2000);
    markFirstSentence(new Date('2026-12-21T10:00:00').getTime());
    const m = snapshot();
    expect(m.nextDay.days).toBe(2);
    expect(m.nextDay.returnedNextDay).toBeTruthy();
  });
});
