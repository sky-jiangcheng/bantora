/**
 * 智能评估的本地缓存：什么时候可以拿旧结果，什么时候必须重算。
 *
 * 这张卡体验最差的两个瞬间都出在缓存上：
 * 1. 每次进洞察都真打一次模型（等两秒、看「更新中」叠在旧卡上）；
 * 2. 缓存永不过期，写完三篇回来还是老等级，用户只会认为它不准。
 *
 * 所以这里不按时间节流，而按**素材指纹**：最近一条练习时间 + 条数都没变，
 * 说明模型上次读到的就是同一批东西，再算一遍只是浪费额度；变了才重算。
 * 另外留一条 7 天的上限——练得少了，等级也该偶尔被重新看一眼。
 */
import type { LevelAssessment, ProgressOverview } from '../types/desktop';

/** 缓存版本：结构一变就加一，旧缓存直接作废（宁可重算一次，也不读残缺的卡）。 */
export const CACHE_VERSION = 2;

const CACHE_KEY = 'sololexis.assessmentCache';

/** 素材没变时，多久之后仍然重算一次。 */
export const TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface AssessmentCache {
  /** 结构版本，与 [`CACHE_VERSION`] 不等就丢弃。 */
  v: number;
  /** 评估时间戳（ms）：卡片上的「3 小时前」用它算。 */
  at: number;
  /** 当时读到的素材指纹，见 [`fingerprintOf`]。 */
  fingerprint: string;
  assessment: LevelAssessment;
}

/** 素材指纹：练习记录的时间与条数。同一批素材算出来的值必须一致。 */
export function fingerprintOf(overview: ProgressOverview | null): string {
  if (!overview) return 'empty';
  const latestScore = Math.max(0, ...overview.scores.map((score) => score.at));
  const latestArticle = Math.max(0, ...overview.articles.map((article) => article.at));
  return [
    overview.scores.length,
    latestScore,
    overview.articles.length,
    latestArticle,
  ].join(':');
}

/**
 * 缓存是否需要用模型重算。
 *
 * 素材变了要重算；素材没变但放太久（超过 [`TTL_MS`]）也要重算。
 */
export function isStale(
  cache: AssessmentCache,
  fingerprint: string,
  now: number = Date.now(),
): boolean {
  if (cache.fingerprint !== fingerprint) return true;
  return now - cache.at > TTL_MS;
}

/** 读缓存：版本不符、字段缺失（老版本没有采样数）一律当没有。 */
export function readAssessmentCache(): AssessmentCache | null {
  if (typeof localStorage === 'undefined') return null;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(CACHE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<AssessmentCache>;
    const assessment = value.assessment as LevelAssessment | undefined;
    if (value.v !== CACHE_VERSION) return null;
    if (typeof value.at !== 'number' || typeof value.fingerprint !== 'string') return null;
    if (!assessment || typeof assessment.level !== 'string') return null;
    // 采样数是上一版加的字段：缺了说明这张卡是旧结构拼出来的，别拿来显示。
    if (
      typeof assessment.sampled_sentences !== 'number' ||
      typeof assessment.sampled_articles !== 'number'
    ) {
      return null;
    }
    return {
      v: CACHE_VERSION,
      at: value.at,
      fingerprint: value.fingerprint,
      assessment,
    };
  } catch {
    return null;
  }
}

/** 写缓存：存不下（隐私模式、配额满）不影响这次展示。 */
export function writeAssessmentCache(
  assessment: LevelAssessment,
  fingerprint: string,
  now: number = Date.now(),
): AssessmentCache {
  const cache: AssessmentCache = {
    v: CACHE_VERSION,
    at: now,
    fingerprint,
    assessment,
  };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
    }
  } catch {
    // 存不下就算了，下次进来重算一次。
  }
  return cache;
}
