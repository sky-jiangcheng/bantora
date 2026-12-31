/**
 * SoloLexis 横排锁标（符号 + 字标）的界面内联版本。
 *
 * 组合规则见 brand/BRAND.md §6 / §7.3：
 * - 符号在左、字样在右（横排），字样基线与气泡本体底沿对齐；
 * - 符号本体右缘到字样左缘的间距 = 2.6 × 首条线宽；
 * - 符号用**紧凑版**（气泡 + 2 条杠，40px）：40px 落在 §7.1 的 20–48px 档。
 *   完整版（三条杠）留给 ≥48px 的场合（应用图标、印刷物料）。
 *
 * 几何不是在这儿重新设计的，是从两份权威资产推出来的：
 * - 符号：128 模数（`scripts/render-bubble.py` 是几何唯一权威，
 *   `frontend/src/ui/brand-mark.ts` 与它逐值一致）；
 * - 字样：`brand/sololexis-lockup.svg` 里那条转曲路径（Quicksand SemiBold）。
 *
 * 两者的**相对位置**照搬锁标资产：那边符号组是 `translate(10,9.5) scale(0.73)`，
 * 字样基线落在 y=75.710，比气泡本体底沿（76.66）高 0.95 锁标单位。
 * 这里换算成模数单位（0.95 / 0.73）后照搬，所以放大缩小都不会走形。
 *
 * 颜色走 CSS 变量：气泡 `--brand-mark`、条杠 `--brand-mark-bar`（负形）、
 * 字样 `currentColor`（即 `--text`：浅色 #17181C / 深色 #F0F1F4，
 * 与资产的浅/深两版字色逐字相同），深浅主题自动跟随。
 */
import {
  brandMarkPaths,
  MARK_BODY_BOTTOM,
  MARK_BODY_TOP,
  MARK_FIRST_BAR_WIDTH,
  MARK_INK_BOTTOM,
  MARK_INK_LEFT,
  MARK_INK_RIGHT,
} from './brand-mark';
import { WORDMARK_BOX, wordmarkPath } from './brand-wordmark';

/** 横排锁标用到的两档符号（超小版不参与横排组合）。 */
export type LockupTier = 'full' | 'compact';

/**
 * 每一档的规格：符号本体高度 + 字样墨迹高度（用户单位 = 屏幕像素）。
 *
 * 尺寸不是审美偏好，是 BRAND.md §7.1 的分档：
 * - 完整版（三条杠）只在 ≥48px 用；
 * - 紧凑版（两条杠）用 20–48px。
 * 侧栏品牌位取 40px 的紧凑版：48px 的完整版摆在 272px 宽的侧栏里过于抢眼，
 * 收一档既合手册，也把这一行的分量让给会话列表。
 */
const SPEC: Record<LockupTier, { mark: number; word: number }> = {
  full: { mark: 48, word: 24 },
  compact: { mark: 40, word: 20 },
};

/** 侧栏品牌位那一档的规格。 */
export const LOCKUP_MARK_PX = SPEC.compact.mark;
export const LOCKUP_WORD_PX = SPEC.compact.word;

/** 符号与字样之间的间距 = 2.6 × 首条线宽（BRAND.md §6）。 */
export const LOCKUP_GAP_RATIO = 2.6;

/** 画布四周留白（用户单位）。 */
const PAD = 1;

/**
 * 字样基线比气泡本体底沿高多少（128 模数单位）。
 *
 * 照搬 `brand/sololexis-lockup.svg`：那边基线在 y=75.710，气泡本体底沿在
 * 92 × 0.73 + 9.5 = 76.66，差 0.95 锁标单位；符号缩放 0.73，折回模数即 0.95/0.73。
 */
const BASELINE_GAP = 0.95 / 0.73;

export interface LockupGeometry {
  /** 画布视框（用户单位）。 */
  viewBox: string;
  /** 符号组的变换。 */
  markTransform: string;
  /** 字样路径的变换。 */
  wordTransform: string;
  /** 符号缩放（128 模数 → 用户单位）。 */
  markScale: number;
  /** 字样缩放（字样自身坐标 → 用户单位）。 */
  wordScale: number;
  /** 符号右缘到字样左缘的间距（用户单位）。 */
  gap: number;
  /** 气泡本体高度（用户单位）。 */
  bodyHeight: number;
  /** 画布宽（用户单位）。 */
  width: number;
  /** 画布高（用户单位）。 */
  height: number;
}

/** 算出横排锁标的全部几何。 */
export function lockupGeometry(tier: LockupTier = 'compact'): LockupGeometry {
  const spec = SPEC[tier];
  const markScale = spec.mark / (MARK_BODY_BOTTOM - MARK_BODY_TOP);
  const wordScale = spec.word / WORDMARK_BOX.height;

  const tx = PAD - MARK_INK_LEFT * markScale;
  const ty = PAD - MARK_BODY_TOP * markScale;

  const markRight = tx + MARK_INK_RIGHT * markScale;
  const bodyBottom = ty + MARK_BODY_BOTTOM * markScale;
  const baseline = bodyBottom - BASELINE_GAP * markScale;

  const gap = LOCKUP_GAP_RATIO * MARK_FIRST_BAR_WIDTH[tier] * markScale;
  const wordLeft = markRight + gap;
  const wx = wordLeft - WORDMARK_BOX.x * wordScale;

  const contentRight = wordLeft + WORDMARK_BOX.width * wordScale;
  const contentBottom = ty + MARK_INK_BOTTOM * markScale;
  const width = Math.ceil(contentRight + PAD);
  const height = Math.ceil(contentBottom + PAD);

  return {
    viewBox: `0 0 ${width} ${height}`,
    markTransform: `translate(${round(tx, 4)} ${round(ty, 4)}) scale(${round(markScale, 6)})`,
    wordTransform: `translate(${round(wx, 4)} ${round(baseline, 4)}) scale(${round(wordScale, 6)})`,
    markScale,
    wordScale,
    gap,
    bodyHeight: spec.mark,
    width,
    height,
  };
}

function round(value: number, digits = 3): number {
  return Number(value.toFixed(digits));
}

/**
 * 横排锁标：茶话泡 + SoloLexis 字样。
 *
 * 这是文字标识，对读屏要报出名字，所以 role="img" + aria-label。
 *
 * svg 上带 width/height：锁标有自己的固有尺寸，侧栏宽就按固有尺寸摆（不放大），
 * 窄了才由 CSS 的 max-width 缩下去。
 */
export function brandLockup(tier: LockupTier = 'compact'): string {
  const geometry = lockupGeometry(tier);
  return (
    `<svg class="brand-lockup brand-lockup--${tier}" viewBox="${geometry.viewBox}" ` +
    `width="${geometry.width}" height="${geometry.height}" ` +
    'role="img" aria-label="SoloLexis" focusable="false">' +
    `<g transform="${geometry.markTransform}">${brandMarkPaths(tier)}</g>` +
    `<path transform="${geometry.wordTransform}" d="${wordmarkPath}" fill="currentColor"/>` +
    '</svg>'
  );
}
