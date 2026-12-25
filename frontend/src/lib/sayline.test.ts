import { describe, expect, it } from 'vitest';
import { extractSayLine } from './sayline';

describe('小译示范句解析', () => {
  it('取最后一个全角冒号后的内容', () => {
    const hint =
      '你想说的是上周末和朋友去了公园。问题在动词形式：go 的过去式是 went，另外 with friend 要加冠词说 with a friend。可以照着说：Last weekend I went to the park with a friend.';
    expect(extractSayLine(hint)).toBe('Last weekend I went to the park with a friend.');
  });

  it('半角冒号同样生效', () => {
    expect(extractSayLine('The tense is off. Try saying: Yesterday I finished the deck.')).toBe(
      'Yesterday I finished the deck.',
    );
  });

  it('冒号后含换行与空格也能取到', () => {
    expect(extractSayLine('理由は時制です。こう言えます：\n  「昨日、報告書を提出しました」')).toBe(
      '「昨日、報告書を提出しました」',
    );
  });

  it('示范句里再含冒号也不截断（取到最后一个冒号）', () => {
    expect(extractSayLine('Sehr gut. So kannst du es sagen: Could you confirm the ETA: Friday?')).toBe(
      'Could you confirm the ETA: Friday?',
    );
  });

  it('无冒号返回 null（回落整段）', () => {
    expect(extractSayLine('这句已经可以了。')).toBeNull();
  });

  it('冒号后残句过短返回 null', () => {
    expect(extractSayLine('问题在时态：好。')).toBeNull();
  });

  it('空文本返回 null', () => {
    expect(extractSayLine('')).toBeNull();
    expect(extractSayLine('   ')).toBeNull();
  });
});
