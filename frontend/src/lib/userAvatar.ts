/**
 * 用户化身（阿叩）的形象风格系统（品牌重构：形象可自选）。
 *
 * 「阿叩」是用户本人在产品里的化身，不是陪练 AI——风格可选，
 * 默认不再是小女孩，而是职场青年，贴合职场碎片化定位。
 * 状态插画（达标庆祝 kou-cheer、伏案主视觉 kou-desk）是品牌资产，
 * 不随风格切换；本系统只管「用户头像出现的地方」。
 */
import type { Config } from '../types/config';
import type { MascotName } from '../mascots';

export type UserAvatarStyle = 'office' | 'executive' | 'cat' | 'classic';

export interface UserAvatarOption {
  id: UserAvatarStyle;
  /** 风格名 i18n 键。 */
  nameKey: string;
  /** 头像插画。 */
  mascot: MascotName;
}

/** 全部可选风格；顺序即设置页展示顺序。 */
export const USER_AVATARS: UserAvatarOption[] = [
  { id: 'office', nameKey: 'settings.avatar.office', mascot: 'office-avatar' },
  { id: 'executive', nameKey: 'settings.avatar.executive', mascot: 'executive-avatar' },
  { id: 'cat', nameKey: 'settings.avatar.cat', mascot: 'cat-avatar' },
  { id: 'classic', nameKey: 'settings.avatar.classic', mascot: 'kou-avatar' },
];

const DEFAULT_STYLE: UserAvatarStyle = 'office';

/** 从配置解析当前风格；未知值/缺省回落职场青年。 */
export function userAvatarStyle(config?: Config | null): UserAvatarStyle {
  const raw = config?.app?.user_profile?.avatar;
  return USER_AVATARS.some((a) => a.id === raw) ? (raw as UserAvatarStyle) : DEFAULT_STYLE;
}

/** 当前化身对应的头像插画名。 */
export function userAvatarMascot(config?: Config | null): MascotName {
  const style = userAvatarStyle(config);
  return USER_AVATARS.find((a) => a.id === style)?.mascot ?? 'office-avatar';
}
