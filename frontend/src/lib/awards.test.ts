/**
 * 奖牌与等级的单元测试。
 *
 * 这套规则会直接显示在用户面前（等级、奖牌、通关皇冠），
 * 口径必须稳定：改了规则就要同步改这里。
 */
import { describe, expect, it } from 'vitest';
import {
  LEVEL_STEP,
  awardsFrom,
  isCleared,
  isRoleUnlocked,
  levelFor,
  levelProgress,
  medalBelowPass,
  medalFor,
  nextUnlock,
  toNextLevel,
  unlockRoad,
} from './awards';
import type { ProgressScore, Verdict } from '../types/desktop';
import type { RoleId } from '../types/config';

function score(total: number, verdict: Verdict = 'confirmed'): ProgressScore {
  return { at: 0, total, dimensions: [], verdict, topic: '', answer: '', alternatives: [] };
}

describe('medalFor', () => {
  it('达到达标线就是皇冠', () => {
    expect(medalFor(85, 85)).toBe('crown');
    expect(medalFor(97, 85)).toBe('crown');
  });

  it('够线以下按分数档给奖牌', () => {
    expect(medalFor(84, 85)).toBe('gold');
    expect(medalFor(79, 85)).toBe('silver');
    expect(medalFor(75, 85)).toBe('silver');
    expect(medalFor(62, 85)).toBe('bronze');
  });

  it('分数太低没有奖牌', () => {
    expect(medalFor(59, 85)).toBe('none');
  });

  it('达标线按配置走', () => {
    expect(medalFor(80, 80)).toBe('crown');
    expect(medalFor(80, 85)).toBe('gold');
  });
});

describe('medalBelowPass', () => {
  it('只按分数档给奖牌，永远不给皇冠', () => {
    expect(medalBelowPass(99)).toBe('gold');
    expect(medalBelowPass(84)).toBe('gold');
    expect(medalBelowPass(70)).toBe('silver');
    expect(medalBelowPass(60)).toBe('bronze');
    expect(medalBelowPass(59)).toBe('none');
  });
});

describe('isCleared', () => {
  it('自动放行与确认达标都算通关', () => {
    expect(isCleared('auto_passed', 90)).toBe(true);
    expect(isCleared('confirmed', 85)).toBe(true);
  });

  it('需要修改不算通关，哪怕分数够高', () => {
    expect(isCleared('needs_correction', 92)).toBe(false);
  });

  it('判定缺失时按达标线兜底', () => {
    expect(isCleared(null, 90, 85)).toBe(true);
    expect(isCleared(undefined, 80, 85)).toBe(false);
  });
});

describe('levelFor', () => {
  it('零分也是 1 级', () => {
    expect(levelFor(0)).toBe(1);
  });

  it('每满一百分升一级', () => {
    expect(levelFor(LEVEL_STEP)).toBe(2);
    expect(levelFor(LEVEL_STEP * 3)).toBe(4);
  });

  it('非法输入回落到 1 级', () => {
    expect(levelFor(Number.NaN)).toBe(1);
    expect(levelFor(-10)).toBe(1);
  });
});

describe('toNextLevel', () => {
  it('算出还差多少分升级', () => {
    expect(toNextLevel(0)).toBe(LEVEL_STEP);
    expect(toNextLevel(40)).toBe(60);
    expect(toNextLevel(100)).toBe(LEVEL_STEP);
  });
});

describe('awardsFrom', () => {
  it('汇总等级、通关数与最好成绩', () => {
    // 判定按后端口径给：达标的才是 confirmed / auto_passed。
    const awards = awardsFrom(
      [
        score(90, 'auto_passed'),
        score(75, 'needs_correction'),
        score(62, 'needs_correction'),
        score(40, 'needs_correction'),
      ],
      85,
    );
    expect(awards.best).toBe(90);
    expect(awards.total).toBe(267);
    expect(awards.level).toBe(levelFor(267));
    expect(awards.crowns).toBe(1);
  });

  it('通关数按判定算，不按分数反推', () => {
    // 分数够线但判定是「需要修改」——不算通关。
    expect(awardsFrom([score(90, 'needs_correction')], 85).crowns).toBe(0);
  });

  it('没有记录时是一级零通关', () => {
    const awards = awardsFrom([], 85);
    expect(awards.level).toBe(1);
    expect(awards.best).toBe(0);
    expect(awards.crowns).toBe(0);
  });
});

describe('职场对象不受积分门控', () => {
  it('新用户可以直接选择同事、上司和客户', () => {
    for (const role of ['colleague', 'boss', 'client'] as const) {
      expect(isRoleUnlocked(role, 0, 'teacher')).toBe(true);
    }
  });
});

describe('角色解锁', () => {
  const roles: RoleId[] = ['teacher', 'classmate', 'mum', 'dad', 'friend'];

  it('老师一直可用，其余按通关数解锁', () => {
    expect(isRoleUnlocked('teacher', 0, 'teacher')).toBe(true);
    expect(isRoleUnlocked('classmate', 0, 'teacher')).toBe(false);
    expect(isRoleUnlocked('classmate', 1, 'teacher')).toBe(true);
    expect(isRoleUnlocked('friend', 9, 'teacher')).toBe(false);
    expect(isRoleUnlocked('friend', 10, 'teacher')).toBe(true);
  });

  it('当前在用的一直算解锁，不会被锁住', () => {
    expect(isRoleUnlocked('friend', 0, 'friend')).toBe(true);
    // 当前角色豁免，但其余仍按门槛走：下一个是老师之外门槛最低的小卡。
    expect(nextUnlock(0, 'friend', roles)).toEqual({ role: 'classmate', need: 1 });
  });

  it('找出下一个待解锁角色与还差几次', () => {
    expect(nextUnlock(2, 'teacher', roles)).toEqual({ role: 'mum', need: 1 });
    expect(nextUnlock(10, 'teacher', roles)).toBeNull();
  });
});

describe('levelProgress', () => {
  it('未满一级时从 0 开始、差满 100 分', () => {
    expect(levelProgress(0)).toEqual({ level: 1, into: 0, need: LEVEL_STEP, pct: 0 });
    expect(levelProgress(40)).toEqual({ level: 1, into: 40, need: 60, pct: 40 });
  });

  it('刚好到级界时归到下一级的起点', () => {
    expect(levelProgress(LEVEL_STEP)).toEqual({
      level: 2,
      into: 0,
      need: LEVEL_STEP,
      pct: 0,
    });
    expect(levelProgress(267).level).toBe(levelFor(267));
    expect(levelProgress(267).need).toBe(LEVEL_STEP - 67);
  });

  it('非法输入不抛错', () => {
    expect(levelProgress(Number.NaN)).toEqual({ level: 1, into: 0, need: LEVEL_STEP, pct: 0 });
    expect(levelProgress(-5).pct).toBe(0);
  });
});

describe('unlockRoad', () => {
  const roles: RoleId[] = ['teacher', 'classmate', 'mum', 'dad', 'friend'];

  it('每个角色带上门槛、是否解锁与还差次数', () => {
    expect(unlockRoad(0, 'teacher', roles)).toEqual([
      { role: 'teacher', at: 0, unlocked: true, remain: 0 },
      { role: 'classmate', at: 1, unlocked: false, remain: 1 },
      { role: 'mum', at: 3, unlocked: false, remain: 3 },
      { role: 'dad', at: 6, unlocked: false, remain: 6 },
      { role: 'friend', at: 10, unlocked: false, remain: 10 },
    ]);
  });

  it('跨过门槛后 remain 归零', () => {
    const road = unlockRoad(3, 'teacher', roles);
    expect(road.find((s) => s.role === 'mum')?.unlocked).toBe(true);
    expect(road.find((s) => s.role === 'dad')).toEqual({
      role: 'dad',
      at: 6,
      unlocked: false,
      remain: 3,
    });
  });

  it('当前角色豁免，即使通关数不够也算解锁', () => {
    const road = unlockRoad(0, 'friend', roles);
    expect(road.find((s) => s.role === 'friend')).toEqual({
      role: 'friend',
      at: 10,
      unlocked: true,
      remain: 0,
    });
  });
});
