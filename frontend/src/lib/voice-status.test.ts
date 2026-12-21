import { describe, expect, it } from 'vitest';
import { voiceReadiness, type VoiceInputs } from './voice-status';

const base: VoiceInputs = {
  asrEnabled: true,
  asrEngine: 'browser',
  browserSupported: true,
  ttsEnabled: true,
};

describe('语音链路就绪状态', () => {
  it('全部就绪', () => {
    expect(voiceReadiness(base)).toBe('ready');
  });

  it('识别未启用优先报 disabled', () => {
    expect(voiceReadiness({ ...base, asrEnabled: false })).toBe('disabled');
  });

  it('浏览器引擎不支持报 unsupported', () => {
    expect(voiceReadiness({ ...base, browserSupported: false })).toBe('unsupported');
  });

  it('http 引擎不受浏览器支持度影响', () => {
    expect(voiceReadiness({ ...base, asrEngine: 'http', browserSupported: false })).toBe('ready');
  });

  it('朗读关闭报 no-tts，仍可说', () => {
    expect(voiceReadiness({ ...base, ttsEnabled: false })).toBe('no-tts');
  });
});
