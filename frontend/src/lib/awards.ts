/**
 * 奖牌与等级：把练习成绩变成看得见的成长。
 *
 * 规则只有三条，但必须写死在这里，前后端与界面共用同一份口径：
 * - **奖牌**看单次得分：达到放行线给皇冠，之后按分数档给金 / 银 / 铜；
 * - **等级**看累计总分：每 100 分升一级；
 * - **通关**指这一轮被放行（自动放行或达标），拿到的是皇冠。
 *
 * 累计展示只留通关数：金 / 银 / 铜是没过关时的安慰分，攒着没有用途，
 * 摆四枚徽章只会让人分不清哪枚有用。通关数拿来解锁陪练角色。
 */
import type { ProgressScore, Verdict } from '../types/desktop';
import type { RoleId } from '../types/config';

/** 奖牌档位。皇冠最高，其次金、银、铜。 */
export type MedalTier = 'crown' | 'gold' | 'silver' | 'bronze' | 'none';

export interface Medal {
  tier: MedalTier;
  score: number;
}

/** 每一级需要的累计总分。 */
export const LEVEL_STEP = 100;

/** 各奖牌档位的分数下界（皇冠下界由达标线决定，动态）。 */
export const MEDAL_MIN = {
  gold: 80,
  silver: 70,
  bronze: 60,
} as const;

/**
 * 单次得分对应的奖牌。
 *
 * `passLine` 是本轮的达标线：够线即通关，给皇冠；
 * 没够线但分数不低，也给一枚按分数算的奖牌——练了就有反馈。
 */
export function medalFor(score: number, passLine = 85): MedalTier {
  if (score >= passLine) return 'crown';
  return medalBelowPass(score);
}

/** 不看达标线、只按分数档给奖牌（不含皇冠）。 */
export function medalBelowPass(score: number): Exclude<MedalTier, 'crown' | 'none'> | 'none' {
  if (score >= MEDAL_MIN.gold) return 'gold';
  if (score >= MEDAL_MIN.silver) return 'silver';
  if (score >= MEDAL_MIN.bronze) return 'bronze';
  return 'none';
}

/**
 * 这一轮算不算通关（拿皇冠）。
 *
 * 以后端给出的判定为准：自动放行与确认达标都算通关，
 * 判定缺失时才退回「分数够达标线」。
 */
export function isCleared(
  verdict: Verdict | null | undefined,
  score: number,
  passLine = 85,
): boolean {
  if (verdict === 'auto_passed' || verdict === 'confirmed') return true;
  if (verdict === 'needs_correction') return false;
  return score >= passLine;
}

/** 累计总分换算成等级：从 1 级起，每 {@link LEVEL_STEP} 分升一级。 */
export function levelFor(totalScore: number): number {
  if (!Number.isFinite(totalScore) || totalScore <= 0) return 1;
  return Math.floor(totalScore / LEVEL_STEP) + 1;
}

/** 等级进度：当前等级内已得多少分、距下一级还差多少分（给进度条用）。 */
export interface LevelProgress {
  level: number;
  /** 本级内已攒的分数（0 .. LEVEL_STEP）。 */
  into: number;
  /** 距下一级还差的分数。 */
  need: number;
  /** 本级进度百分比（0–100）。 */
  pct: number;
}

export function levelProgress(totalScore: number): LevelProgress {
  const level = levelFor(totalScore);
  const safe = Number.isFinite(totalScore) && totalScore > 0 ? totalScore : 0;
  const into = safe % LEVEL_STEP;
  return {
    level,
    into,
    need: LEVEL_STEP - into,
    pct: Math.round((into / LEVEL_STEP) * 100),
  };
}

/** 距离下一级还差多少分；已经是当前最高级时返回 0。 */
export function toNextLevel(totalScore: number): number {
  const inLevel = totalScore % LEVEL_STEP;
  return inLevel === 0 ? LEVEL_STEP : LEVEL_STEP - inLevel;
}

/** 一次练习的战绩：等级、通关数、最好成绩。 */
export interface Awards {
  level: number;
  /** 历史最高分。 */
  best: number;
  /** 拿到过皇冠的次数，也就是通关次数。 */
  crowns: number;
  total: number;
}

/** 陪练角色解锁所需的通关次数。老师一直可用，其余按难度递增。 */
export const ROLE_UNLOCK_AT: Record<RoleId, number> = {
  teacher: 0,
  // 职场三角色：艾玛一开始就能用（职场人群打开就能跟同事练），
  // 文森/丹尼尔低门槛进阶，保留一点成长感。
  colleague: 0,
  boss: 2,
  client: 4,
  classmate: 1,
  mum: 3,
  dad: 6,
  friend: 10,
};

/** 角色是否解锁：当前在用的一直算解锁，避免配置里选着却被锁住的矛盾。 */
export function isRoleUnlocked(role: RoleId, crowns: number, current: RoleId): boolean {
  return role === current || crowns >= ROLE_UNLOCK_AT[role];
}

/** 下一个待解锁角色；全解锁返回 null。顺序即界面上的角色顺序。 */
export function nextUnlock(
  crowns: number,
  current: RoleId,
  roles: readonly RoleId[],
): { role: RoleId; need: number } | null {
  for (const role of roles) {
    if (isRoleUnlocked(role, crowns, current)) continue;
    return { role, need: ROLE_UNLOCK_AT[role] - crowns };
  }
  return null;
}

/** 解锁路线的每一步：这个角色要多少通关、是否已解锁、还差几次。 */
export interface UnlockStep {
  role: RoleId;
  /** 解锁所需通关次数（门槛）。 */
  at: number;
  unlocked: boolean;
  /** 还差几次通关；已解锁为 0。 */
  remain: number;
}

/**
 * 把角色解锁门槛画成一条路线（供「我的成长」的解锁进度展示）。
 * 门槛与是否解锁各只有一个口径（ROLE_UNLOCK_AT / isRoleUnlocked）。
 */
export function unlockRoad(
  crowns: number,
  current: RoleId,
  roles: readonly RoleId[],
): UnlockStep[] {
  return roles.map((role) => {
    const unlocked = isRoleUnlocked(role, crowns, current);
    return {
      role,
      at: ROLE_UNLOCK_AT[role],
      unlocked,
      remain: unlocked ? 0 : Math.max(0, ROLE_UNLOCK_AT[role] - crowns),
    };
  });
}

/**
 * 从历史打分汇总奖牌与等级。
 *
 * 通关数用落库的判定（`verdict`）来数，不用分数反推：
 * 达标线会随配置变动，早期的分数拿现在的线去比会算错。
 */
export function awardsFrom(
  scores: ProgressScore[],
  passLine = 85,
): Awards {
  let total = 0;
  let best = 0;
  let crowns = 0;
  for (const s of scores) {
    total += s.total;
    if (s.total > best) best = s.total;
    if (isCleared(s.verdict, s.total, passLine)) crowns += 1;
  }
  return { level: levelFor(total), best, crowns, total };
}
