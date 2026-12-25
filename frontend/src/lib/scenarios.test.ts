import { describe, expect, it } from 'vitest';
import {
  baseLang,
  criteriaFor,
  goalFor,
  groupByOpenness,
  SCENARIOS,
  scenarioPrompt,
  scenariosUpTo,
  scenarioByTopic,
  seedFor,
  suggestedOpenness,
  taskFor,
} from './scenarios';

describe('情境短任务', () => {
  it('茶水间五景排在最前，工位任务与生活场景在后', () => {
    const ids = SCENARIOS.map((s) => s.id);
    expect(ids.slice(0, 5)).toEqual([
      'pantry-chat',
      'elevator-30s',
      'icebreaker',
      'friday-plan',
      'pantry-hot',
    ]);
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
    expect(ids.indexOf('pantry-hot')).toBeLessThan(ids.indexOf('standup'));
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

  it('每个场景在每种目标语言下都有语境种子与任务', () => {
    for (const language of ['en', 'de', 'es', 'ja']) {
      expect(
        SCENARIOS.every(
          (s) => seedFor(s, language).trim().length > 0 && taskFor(s, language).trim().length > 0,
        ),
      ).toBeTruthy();
    }
  });

  it('开场话把场景语境放在任务前，教练才知道是什么场景', () => {
    const interview = SCENARIOS.find((s) => s.id === 'interview')!;
    const prompt = scenarioPrompt(interview, 'Introduce yourself.', 'en');
    expect(prompt).toContain('Job interview');
    expect(prompt.indexOf('Job interview')).toBeLessThan(prompt.indexOf('Introduce'));
  });

  it('任务为空时只留场景语境', () => {
    const travel = SCENARIOS.find((s) => s.id === 'travel')!;
    expect(scenarioPrompt(travel, '', 'en')).toBe('Travel planning');
  });

  it('任务与条件跟目标语言走，不跟界面语言走', () => {
    const standup = SCENARIOS.find((s) => s.id === 'standup')!;
    expect(taskFor(standup, 'de')).toContain('30 Sekunden');
    expect(seedFor(standup, 'ja')).toBe('毎日の朝会');
    expect(criteriaFor('standup', 'de')?.recipient).toBe('Teamkolleg:innen');
    // 口音变体与未知语言都要能落到一套确定的文案上。
    expect(baseLang('en-GB')).toBe('en');
    expect(baseLang('fr')).toBe('en');
    expect(taskFor(standup, 'en-GB')).toBe(taskFor(standup, 'en'));
  });

  it('每个有条件表的场景，各语言的条件条数一致', () => {
    const withCriteria = [
      'pantry-chat',
      'elevator-30s',
      'icebreaker',
      'friday-plan',
      'pantry-hot',
      'standup',
      'email-followup',
      'client-apology',
      'interview',
      'meeting',
      'weekly-report',
    ];
    for (const id of withCriteria) {
      const en = criteriaFor(id, 'en');
      expect(en?.checks.length).toBe(3);
      for (const language of ['de', 'es', 'ja']) {
        expect(criteriaFor(id, language)?.checks.length).toBe(en?.checks.length);
      }
    }
    // 没有条件表的场景不能凭空造一组通用要求。
    expect(criteriaFor('smalltalk', 'en')).toBeUndefined();
    expect(criteriaFor('travel', 'de')).toBeUndefined();
  });

  it('学习目标文本的目标语言与任务一致，不混入界面语言', () => {
    const standup = SCENARIOS.find((s) => s.id === 'standup')!;
    const de = goalFor(standup, 'de', criteriaFor('standup', 'de')!);
    expect(de.split('\n')).toHaveLength(3);
    expect(de).toContain('Gesprächspartner');
    expect(de).toContain('Erfüllungskriterien');
    expect(de).not.toContain('完成条件');
    const ja = goalFor(standup, 'ja-JP', criteriaFor('standup', 'ja')!);
    expect(ja).toContain('達成条件');
    expect(ja.startsWith(taskFor(standup, 'ja'))).toBe(true);
  });

  it('开放度分组按档位从低到高，且不裁掉任何场景', () => {
    const groups = groupByOpenness();
    expect(groups.map((g) => g.openness)).toEqual([1, 2, 3]);
    // 分组只做展示：所有场景都必须还在，一个都不能少。
    expect(groups.flatMap((g) => g.items).map((s) => s.id).sort()).toEqual(
      SCENARIOS.map((s) => s.id).sort(),
    );
    for (const group of groups) {
      expect(group.items.every((s) => s.openness === group.openness)).toBeTruthy();
    }
  });

  it('分组是建议不是门槛：低开放度档也仍然能选到全部场景', () => {
    // 用户始终可以手动挑更自由的任务——选择器因此不按进度禁用任何场景。
    expect(scenariosUpTo(1).length).toBeLessThan(SCENARIOS.length);
    expect(groupByOpenness().length).toBe(3);
  });

  it('从会话话题能认回它是哪个情境开的', () => {
    const interview = SCENARIOS.find((s) => s.id === 'interview')!;
    const topic = scenarioPrompt(interview, taskFor(interview, 'de'), 'de');
    expect(scenarioByTopic(topic)?.id).toBe('interview');
    // 目标语言换过也要认得出来：种子在各语言里都不一样，但都能对上号。
    expect(scenarioByTopic(scenarioPrompt(interview, 'x', 'ja'))?.id).toBe('interview');
    // 用户自己写的话题不是情境，不硬套。
    expect(scenarioByTopic('Hey, how was your weekend?')).toBeUndefined();
    expect(scenarioByTopic('')).toBeUndefined();
  });
});
