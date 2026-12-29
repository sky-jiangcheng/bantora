import { describe, expect, it } from 'vitest';
import {
  advanceUnit,
  answerForStage,
  beginRecall,
  captureChatUnit,
  createUnit,
  latestAssessment,
  learningBackupUnits,
  nextUnit,
  parseUnits,
  readLearningUnits,
  recordAssessment,
  scheduleUnit,
  type LearningUnit,
} from './learning';
const DAY = 86400000;
describe('continuous learning', () => {
  it('captures chat feedback once without claiming independent mastery', () => {
    const units = captureChatUnit([], 'en', 'session-1', 'Client follow-up', 'Any update?', 'Could you share an update?', 100);
    expect(units[0].stage).toBe('feedback');
    expect(units[0].reviews).toEqual([]);
    expect(captureChatUnit(units, 'en', 'session-1', 'Client follow-up', 'Any update?', 'Another reference')).toBe(units);
    expect(captureChatUnit(units, 'ja', 'session-1', 'Client follow-up', 'Any update?', 'Reference')).toHaveLength(2);
  });
  it('restores either standalone learning or unified backup without importing chat as learning', () => {
    const units = [createUnit('en', 'meeting', 'goal', 100)];
    expect(learningBackupUnits({ version: 1, units })).toEqual(units);
    expect(learningBackupUnits({ app: 'sololexis', version: 2, sessions: [], learning: { version: 1, units } })).toEqual(units);
    expect(() => learningBackupUnits({ app: 'sololexis', sessions: [] })).toThrow();
    expect(() => learningBackupUnits({ version: 2, units })).toThrow();
  });
  it('fails closed for corrupt or duplicate records instead of dropping them from backups', () => {
    const unit = createUnit('en', 'meeting', 'goal', 100);
    expect(() => readLearningUnits(JSON.stringify([unit, unit]))).toThrow();
    expect(() => readLearningUnits(JSON.stringify([unit, { bad: true }]))).toThrow();
    expect(readLearningUnits(null)).toEqual([]);
  });
  it('completes the whole persisted attempt → retry → delayed recall → transfer cycle', () => {
    let unit = createUnit('en', 'standup', 'Explain progress and next steps', 100);
    unit = advanceUnit(unit, 'answer', 'I finished the API.', 200);
    expect(unit.stage).toBe('feedback');
    expect(() => advanceUnit(unit, 'begin-retry')).toThrow();
    unit = advanceUnit(unit, 'reference', 'The API is ready; testing is next.', 300);
    unit = advanceUnit(unit, 'begin-retry', '', 400);
    unit = advanceUnit(unit, 'answer', 'The API is done. Next I will test it.', 500);
    unit = scheduleUnit(unit, true, 600);
    expect(() => beginRecall(unit, 601)).toThrow();
    unit = parseUnits(JSON.stringify([unit]))[0];
    unit = beginRecall(unit, unit.due);
    expect(unit.draft).toBe('');
    unit = advanceUnit(unit, 'answer', 'The API is ready, and testing is next.', unit.updated + 1);
    expect(unit.stage).toBe('transfer');
    unit = advanceUnit(unit, 'answer', 'The client report is ready; approval is next.', unit.updated + 1);
    unit = scheduleUnit(unit, true, unit.updated + 1);
    expect(unit.interval).toBe(3);
    expect(unit.reviews.map((r) => r.transfer)).toEqual([false, true]);
  });
  it('rejects empty answers and out-of-order actions without mutating the original', () => {
    const unit = createUnit('en', 'standup', 'goal', 100);
    expect(() => advanceUnit(unit, 'answer', '   ')).toThrow();
    expect(() => advanceUnit(unit, 'reference', 'answer')).toThrow();
    expect(() => advanceUnit(unit, 'answer', 'a'.repeat(6001))).toThrow();
    expect(unit.stage).toBe('attempt');
  });
  it('creates an independent unit without claiming mastery', () => {
    const unit = createUnit('en', 'standup', 'Report progress', 100);
    expect(unit.stage).toBe('attempt');
    expect(unit.reviews).toEqual([]);
    expect(unit.reference).toBe('');
  });
  it('round trips paused drafts and separates languages', () => {
    const unit = { ...createUnit('en', 'meeting', 'Disagree politely', 100), draft: 'I suggest…' };
    const units = parseUnits(JSON.stringify([unit]));
    expect(nextUnit(units, 'en', 200)?.draft).toBe('I suggest…');
    expect(nextUnit(units, 'ja', 200)).toBeUndefined();
  });
  it('does not schedule before feedback and retry comparison', () => {
    expect(() => scheduleUnit(createUnit('en', 'meeting', 'goal'), true)).toThrow();
  });
  it('first self-assessment schedules tomorrow, not mastery or transfer', () => {
    const unit = scheduleUnit({ ...createUnit('en', 'meeting', 'goal', 100), stage: 'compare' }, true, 200);
    expect(unit.due).toBe(200 + DAY);
    expect(unit.reviews[0].transfer).toBe(false);
    expect(nextUnit([unit], 'en', 201)).toBeUndefined();
    expect(nextUnit([unit], 'en', unit.due)?.id).toBe(unit.id);
  });
  it('delayed independent transfer expands the interval, help resets it', () => {
    const unit = { ...createUnit('en', 'meeting', 'goal', 100), stage: 'review' as const, transfer: 'Different recipient', interval: 3 };
    const pass = scheduleUnit(unit, true, 500);
    expect(pass.interval).toBe(6);
    expect(pass.reviews[0]).toEqual({ at: 500, independent: true, transfer: true });
    expect(scheduleUnit(unit, false, 500).interval).toBe(1);
  });
  it('prioritizes unfinished work over due reviews and oldest due first', () => {
    const due = { ...createUnit('en', 'meeting', 'goal', 100), stage: 'scheduled' as const, due: 200 };
    const unfinished = createUnit('en', 'standup', 'goal', 101);
    expect(nextUnit([due, unfinished], 'en', 300)?.id).toBe(unfinished.id);
    expect(nextUnit([{ ...due, id: 'later', due: 250 }, due], 'en', 300)?.id).toBe(due.id);
  });
  it('rejects malformed storage, invalid phases, and untrusted review shapes', () => {
    expect(parseUnits('{broken')).toEqual([]);
    expect(parseUnits('{}')).toEqual([]);
    const unit = createUnit('en', 'meeting', 'goal', 100);
    expect(parseUnits(JSON.stringify([{ ...unit, stage: 'mastered' }]))).toEqual([]);
    expect(parseUnits(JSON.stringify([{ ...unit, reviews: [null] }]))).toEqual([]);
    expect(parseUnits(JSON.stringify([{ ...unit, due: -1 }]))).toEqual([]);
  });

  it('keeps the criteria snapshot and model verdicts as a separate column from self-assessment', () => {
    let unit: LearningUnit = {
      ...createUnit('en', 'standup', 'Standup update', 100),
      criteria: ['Completed work', 'Next step', 'Blocker'],
      recipient: 'Team colleagues',
    };
    unit = advanceUnit(unit, 'answer', 'I finished the API.', 200);
    expect(answerForStage(unit, 'feedback')).toBe('I finished the API.');
    unit = recordAssessment(
      unit,
      'feedback',
      [
        { met: true, evidence: 'finished the API' },
        { met: false, evidence: '未见下一步' },
        { met: false, evidence: '未见阻碍' },
      ],
      '补一句下周计划',
      300,
    );
    const stored = parseUnits(JSON.stringify([unit]))[0];
    expect(stored.criteria).toEqual(['Completed work', 'Next step', 'Blocker']);
    expect(stored.recipient).toBe('Team colleagues');
    expect(latestAssessment(stored, 'feedback')?.verdicts[1].met).toBe(false);
    // 模型核对不写 reviews：自评仍是空的，两者不互相顶替。
    expect(stored.reviews).toEqual([]);
    // 别的步骤不能被这一次核对冒充。
    expect(latestAssessment(stored, 'compare')).toBeUndefined();
  });

  it('refuses verdicts that do not line up with the criteria', () => {
    const unit: LearningUnit = { ...createUnit('en', 'standup', 'goal', 100), criteria: ['A', 'B'] };
    expect(() => recordAssessment(unit, 'feedback', [{ met: true, evidence: 'x' }], '', 200)).toThrow();
    expect(() => recordAssessment(createUnit('en', 'standup', 'goal', 100), 'feedback', [], '', 200)).toThrow();
    // 错位的判定不能写进库：条数不符的记录按损坏处理，不猜它对应哪一条。
    const misaligned = { ...unit, assessments: [{ at: 1, stage: 'feedback', verdicts: [{ met: true, evidence: 'x' }], note: '' }] };
    expect(parseUnits(JSON.stringify([misaligned]))).toEqual([]);
  });

  it('caps assessment history instead of growing the payload forever', () => {
    let unit: LearningUnit = { ...createUnit('en', 'standup', 'goal', 100), criteria: ['A'] };
    for (let i = 0; i < 15; i++) {
      unit = recordAssessment(unit, 'feedback', [{ met: i % 2 === 0, evidence: `e${i}` }], '', 200 + i);
    }
    expect(unit.assessments).toHaveLength(12);
    expect(latestAssessment(unit, 'feedback')?.verdicts[0].evidence).toBe('e14');
  });
});
