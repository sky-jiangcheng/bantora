/**
 * 首练三级入口的起步话题（降低开口门槛）。
 *
 * 路线图 P0-1：新用户不必先理解话题 / 模式 / 角色 / 达标线，
 * 首页只给一个主行动，外加「跟读一句 → 回答一问 → 自由对话」三级入口。
 * 每一级都自带一句可直接发送的话，点一下就填进输入框，先说起来再说。
 *
 * 这里只存文案生成逻辑（纯函数，可测）；真正的 DOM 在 messages.ts 里。
 */

export type StarterLevel = 'shadow' | 'answer' | 'free';

export const STARTER_LEVELS: StarterLevel[] = ['shadow', 'answer', 'free'];

/** 三级入口各自的文案键。 */
export const STARTER_LABEL_KEY: Record<StarterLevel, string> = {
  shadow: 'start.shadow',
  answer: 'start.answer',
  free: 'start.free',
};

/** 三级入口的说明键：一句话告诉新手每一级是什么、适合谁。 */
export const STARTER_HINT_KEY: Record<StarterLevel, string> = {
  shadow: 'start.shadowHint',
  answer: 'start.answerHint',
  free: 'start.freeHint',
};

/**
 * 生成每一级的起步文本。
 *
 * - 跟读一句：一句简单的自我介绍开头，用户照着补完/读出即可；
 * - 回答一问：一个具体问题，直接当作话题发过去，对方会用它开场；
 * - 自由对话：返回空串，输入框留空，用户自己写想聊的。
 *
 * `t` 由调用方注入，避免本模块依赖 i18n 的全局状态，便于单元测试。
 */
export function starterText(level: StarterLevel, t: (key: string) => string): string {
  switch (level) {
    case 'shadow':
      return t('start.shadowSeed');
    case 'answer':
      return t('start.answerSeed');
    case 'free':
      return '';
  }
}
