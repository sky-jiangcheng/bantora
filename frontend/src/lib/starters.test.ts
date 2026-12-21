import { describe, expect, it } from 'vitest';
import { STARTER_LEVELS, starterText } from './starters';

const zh = (key: string): string =>
  ({
    'start.shadowSeed': 'Nice to meet you. My name is',
    'start.answerSeed': 'What do you usually do on weekends?',
  })[key] ?? key;

describe('首练三级入口', () => {
  it('三级顺序是跟读 → 回答 → 自由', () => {
    expect(STARTER_LEVELS).toEqual(['shadow', 'answer', 'free']);
  });

  it('跟读一句有可照说的开头', () => {
    expect(starterText('shadow', zh)).toContain('My name is');
  });

  it('回答一问是一个具体问题', () => {
    expect(starterText('answer', zh)).toContain('?');
  });

  it('自由对话留空，不预填话题', () => {
    expect(starterText('free', zh)).toBe('');
  });
});
