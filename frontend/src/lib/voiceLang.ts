/**
 * 语音识别语种：识别语种优先，其次 app.voice_locale，最后按目标语言推导 BCP-47。
 *
 * 从 `ui/voice.ts` 挪出来：学习工作台的语音作答也要用同一口径，
 * 但那条界面链路依赖 messages/shell，直接引用会把学习面板拖进循环依赖。
 */
import { localeOf } from './locale';
import { store } from '../state/store';

export function asrLanguage(): string {
  const explicit = store.config?.asr?.language;
  if (explicit) return explicit;
  const locale = store.config?.app?.voice_locale;
  if (locale) return locale;
  const target = store.config?.app?.language ?? 'en';
  return localeOf(target) ?? target;
}
