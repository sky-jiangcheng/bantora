/**
 * 「界面语言到底影响什么」的示例内容。
 *
 * 设置里那排语言按钮只写着「界面语言」，用户切之前并不知道会变什么：
 * 是对话的语言？还是提示与点评的语言？这里给三行真实例句，切一下就能看到。
 *
 * 规则只有一条，必须和后端一致：**界面语言决定小译与点评用什么语言说话，
 * 目标语言决定对方用什么语言回话**——两者互不干扰。
 */
import type { Language } from '../types/config';

/** 对方（陪练）的示例台词：按目标语言给，绝不随界面语言翻译。 */
const PARTNER_SAMPLE: Record<string, string> = {
  en: '"Nice — now say it once more, a little slower."',
  'en-US': '"Nice — now say it once more, a little slower."',
  'en-GB': '"Nice — now say it once more, a little slower."',
  ja: '「いい感じ。もう一度、少しゆっくり言ってみよう。」',
  de: '«Gut — sag es noch einmal, etwas langsamer.»',
  es: '«Muy bien — dilo otra vez, un poco más despacio.»',
};

/** 取对方的示例台词；未知语言退回英语（与后端的默认目标语言一致）。 */
export function partnerSample(lang: Language | string | null | undefined): string {
  return PARTNER_SAMPLE[lang ?? 'en'] ?? PARTNER_SAMPLE.en;
}
