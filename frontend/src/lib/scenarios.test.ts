import { describe, expect, it } from 'vitest';
import { SCENARIOS, scenarioPrompt, scenariosUpTo, suggestedOpenness } from './scenarios';

describe('情境短任务', () => {
  it('覆盖求职/旅行/会议/日常寒暄四类场景，且职场任务在前', () => {
    const ids = SCENARIOS.map((s) => s.id);
    expect(ids).toContain('interview');
    expect(ids).toContain('travel');
    expect(ids).toContain('meeting');
    expect(ids).toContain('smalltalk');
    // 职场碎片化：站会/客户跟进/延误致歉/周报必须存在，且排在生活场景前面。
    expect(ids).toContain('standup');
    expect(ids).toContain('email-followup');
    expect(ids).toContain('client-apology');
    expect(ids).toContain('weekly-report');
    expect(ids.indexOf('standup')).toBeLessThan(ids.indexOf('smalltalk'));
  });

  it('按开放度上限筛选', () => {
    const beginner = scenariosUpTo(1);
    expect(beginner.length).toBeGreaterThan(0);
    expect(beginner.every((s) => s.openness === 1)).toBeTruthy();
    expect(scenariosUpTo(3).length).toBe(SCENARIOS.length);
  });

  it('通关越多建议开放度越高', () => {
    expect(suggestedOpenness(0)).toBe(1);
    expect(suggestedOpenness(3)).toBe(2);
    expect(suggestedOpenness(10)).toBe(3);
  });

  it('每个场景都带语境种子', () => {
    expect(SCENARIOS.every((s) => s.sceneSeed.trim().length > 0)).toBeTruthy();
  });

  it('开场话把场景语境放在任务前，教练才知道是什么场景', () => {
    const interview = SCENARIOS.find((s) => s.id === 'interview')!;
    const prompt = scenarioPrompt(interview, 'Introduce yourself.');
    expect(prompt).toContain('Job interview');
    expect(prompt.indexOf('Job interview')).toBeLessThan(prompt.indexOf('Introduce'));
  });

  it('任务为空时只留场景语境', () => {
    const travel = SCENARIOS.find((s) => s.id === 'travel')!;
    expect(scenarioPrompt(travel, '')).toBe('Travel planning');
  });
});
