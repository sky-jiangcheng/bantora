import { describe, expect, it, vi } from 'vitest';
import { createDictation, type DictationState } from './dictation';

const blob = (size = 8) => new Blob([new Uint8Array(size)]);

function harness(overrides: Parameters<typeof createDictation>[0]['deps'] = {}) {
  const states: DictationState[] = [];
  const texts: string[] = [];
  const errors: string[] = [];
  const dictation = createDictation({
    lang: () => 'en-US',
    onState: (state) => states.push(state),
    onText: (text) => texts.push(text),
    onError: (failure) => errors.push(failure.kind),
    deps: {
      ready: true,
      engine: () => 'http',
      record: vi.fn(async () => ({ stop: async () => blob() })),
      transcribe: vi.fn(async () => ({ text: '  I finished the API.  ' })),
      ...overrides,
    },
  });
  return { dictation, states, texts, errors };
}

describe('learning dictation', () => {
  it('records, transcribes and hands back trimmed text', async () => {
    const { dictation, states, texts, errors } = harness();
    await dictation.toggle();
    expect(states).toEqual(['starting', 'listening']);
    await dictation.toggle();
    expect(texts).toEqual(['I finished the API.']);
    expect(errors).toEqual([]);
    expect(states).toEqual(['starting', 'listening', 'transcribing', 'idle']);
  });

  it('reports empty audio instead of submitting an empty answer', async () => {
    const { dictation, texts, errors } = harness({
      record: async () => ({ stop: async () => blob(0) }),
    });
    await dictation.toggle();
    await dictation.toggle();
    expect(texts).toEqual([]);
    expect(errors).toEqual(['empty']);
  });

  it('keeps a failed transcription away from the draft and says why', async () => {
    const { dictation, texts, errors, states } = harness({
      transcribe: async () => {
        throw new Error('asr offline');
      },
    });
    await dictation.toggle();
    await dictation.toggle();
    expect(texts).toEqual([]);
    expect(errors).toEqual(['transcribe']);
    // 失败也要回到 idle，否则按钮永远卡在「正在转写」。
    expect(states.at(-1)).toBe('idle');
  });

  it('refuses to record when the environment has no desktop audio path', async () => {
    const { dictation, errors } = harness({ ready: false });
    await dictation.toggle();
    expect(errors).toEqual(['unsupported']);
    expect(dictation.state()).toBe('idle');
  });

  it('uses browser recognition when configured and ignores interim results', async () => {
    const onResult: Array<(text: string, isFinal: boolean) => void> = [];
    const { dictation, texts } = harness({
      engine: () => 'browser',
      browserAsr: () => ({
        supported: () => true,
        start: ({ onResult: cb }) => onResult.push(cb),
        stop: () => undefined,
      }),
    });
    await dictation.toggle();
    onResult[0]('I fini', false);
    onResult[0]('I finished the API.', true);
    expect(texts).toEqual(['I finished the API.']);
  });

  it('says unsupported when the browser has no speech engine', async () => {
    const { dictation, errors } = harness({
      engine: () => 'browser',
      browserAsr: () => ({ supported: () => false, start: () => undefined, stop: () => undefined }),
    });
    await dictation.toggle();
    expect(errors).toEqual(['unsupported']);
  });
});
