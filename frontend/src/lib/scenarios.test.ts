import { describe, expect, it } from 'vitest';
import { SCENARIOS, scenariosUpTo, suggestedOpenness } from './scenarios';

describe('情境短任务', () => {
  it('覆盖求职/旅行/会议/日常寒暄四类场景', () => {
    const ids = SCENARIOS.map((s) => s.id);
    expect(ids).toContain('interview');
    expect(ids).toContain('travel');
    expect(ids).toContain('meeting');
    expect(ids).toContain('smalltalk');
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
});
