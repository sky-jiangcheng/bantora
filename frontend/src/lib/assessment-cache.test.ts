import { describe, expect, it } from 'vitest';
import { fingerprintOf, isStale, TTL_MS } from './assessment-cache';
import type { AssessmentCache } from './assessment-cache';
import type { LevelAssessment, ProgressOverview } from '../types/desktop';

const assessment: LevelAssessment = {
  level: '大学四级 CET-4',
  score_range: '65-75 分',
  evidence: '能写整段',
  strengths: [],
  weaknesses: [],
  recommended_topics: [],
  sampled_sentences: 9,
  sampled_articles: 2,
};

const cache = (fingerprint: string, at: number): AssessmentCache => ({
  v: 2,
  at,
  fingerprint,
  assessment,
});

const overview = (
  scores: Array<{ at: number }> = [],
  articles: Array<{ at: number }> = [],
): ProgressOverview =>
  ({
    sessions: 0,
    turns: 0,
    scores: scores.map((s) => ({ ...s })) as ProgressOverview['scores'],
    articles: articles.map((a) => ({ ...a })) as ProgressOverview['articles'],
  }) as ProgressOverview;

describe('评估缓存', () => {
  it('没有练习记录时给出固定的空指纹', () => {
    expect(fingerprintOf(null)).toBe('empty');
    expect(fingerprintOf(overview())).toBe('0:0:0:0');
  });

  it('同一批素材的指纹不变，多一条就变', () => {
    const before = fingerprintOf(overview([{ at: 100 }], [{ at: 200 }]));
    const same = fingerprintOf(overview([{ at: 100 }], [{ at: 200 }]));
    const moreScores = fingerprintOf(overview([{ at: 100 }, { at: 300 }], [{ at: 200 }]));
    const moreArticles = fingerprintOf(overview([{ at: 100 }], [{ at: 200 }, { at: 400 }]));
    expect(same).toBe(before);
    expect(moreScores).not.toBe(before);
    expect(moreArticles).not.toBe(before);
  });

  it('指纹没变且没过期时才复用缓存', () => {
    const now = 1_000_000;
    expect(isStale(cache('1:100:0:0', now - 60_000), '1:100:0:0', now)).toBe(false);
    expect(isStale(cache('1:100:0:0', now - 60_000), '2:300:0:0', now)).toBe(true);
    expect(isStale(cache('1:100:0:0', now - TTL_MS - 1), '1:100:0:0', now)).toBe(true);
  });
});
