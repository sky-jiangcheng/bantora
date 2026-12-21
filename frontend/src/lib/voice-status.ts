/**
 * 语音链路就绪状态（路线图 P1-2：让「开口」路径的状态可见、可理解）。
 *
 * 纯函数——只吃布尔开关，不碰 DOM / store，便于单测。
 * UI 层从 config 与 createBrowserAsr().supported() 取值后传进来。
 *
 * 状态用于欢迎页的语音卡：用户一眼看到「能不能说、说不了怎么办」，
 * 不必等到点了麦克风才发现环境不支持。
 */
export type VoiceReady = 'ready' | 'disabled' | 'unsupported' | 'no-tts';

export interface VoiceInputs {
  asrEnabled: boolean;
  asrEngine: string;
  browserSupported: boolean;
  ttsEnabled: boolean;
}

export function voiceReadiness(input: VoiceInputs): VoiceReady {
  if (!input.asrEnabled) return 'disabled';
  if (input.asrEngine === 'browser' && !input.browserSupported) return 'unsupported';
  // 识别可用但朗读关掉：能说，只是没有自动朗读反馈——单列一档，别误报成不可用。
  if (!input.ttsEnabled) return 'no-tts';
  return 'ready';
}
