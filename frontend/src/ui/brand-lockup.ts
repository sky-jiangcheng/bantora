/**
 * SoloLexis 横排锁标（符号 + 字标）的界面内联版本。
 *
 * 组合规则见 brand/BRAND.md §6 / §7.3：
 * - 符号在左、字样在右（横排），字样基线与气泡本体底沿对齐；
 * - 符号本体右缘到字样左缘的间距 = 2.6 × 首条线宽；
 * - 符号用完整版（三条杠）时，气泡本体不小于 48px（§7.1 的分档下限）。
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
  type Tier,
} from './brand-mark';
import { WORDMARK_BOX, wordmarkPath } from './brand-wordmark';

/** 侧栏品牌位里气泡本体的目标高度（用户单位 = 屏幕像素）。 */
export const LOCKUP_MARK_PX = 48;

/** 字样墨迹的目标高度（用户单位）。 */
export const LOCKUP_WORD_PX = 24;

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
  /** 画布宽（用户单位）。两档共用同一个视框，切换时符号尺寸才不会跳。 */
  width: number;
  /** 画布高（用户单位）。 */
  height: number;
}

/**
 * 算出横排锁标的全部几何。
 *
 * 视框宽度取「紧凑版」那一档（间距更大 → 更宽）并让两档共用：
 * 侧栏窄到放不下 48px 的完整版时要换成紧凑版，如果视框跟着变，
 * 符号会在换档的瞬间缩一圈——那一下跳动比它本身更扎眼。
 */
export function lockupGeometry(tier: Tier = 'full'): LockupGeometry {
  const markScale = LOCKUP_MARK_PX / (MARK_BODY_BOTTOM - MARK_BODY_TOP);
  const wordScale = LOCKUP_WORD_PX / WORDMARK_BOX.height;

  const tx = PAD - MARK_INK_LEFT * markScale;
  const ty = PAD - MARK_BODY_TOP * markScale;

  const markRight = tx + MARK_INK_RIGHT * markScale;
  const bodyBottom = ty + MARK_BODY_BOTTOM * markScale;
  const baseline = bodyBottom - BASELINE_GAP * markScale;

  const gap = LOCKUP_GAP_RATIO * MARK_FIRST_BAR_WIDTH[tier] * markScale;
  const wordLeft = markRight + gap;
  const wx = wordLeft - WORDMARK_BOX.x * wordScale;

  const widest =
    markRight +
    LOCKUP_GAP_RATIO * MARK_FIRST_BAR_WIDTH.compact * markScale +
    WORDMARK_BOX.width * wordScale;
  const width = Math.ceil(widest + PAD);
  const height = Math.ceil(ty + MARK_INK_BOTTOM * markScale + PAD);

  return {
    viewBox: `0 0 ${width} ${height}`,
    markTransform: `translate(${round(tx, 4)} ${round(ty, 4)}) scale(${round(markScale, 6)})`,
    wordTransform: `translate(${round(wx, 4)} ${round(baseline, 4)}) scale(${round(wordScale, 6)})`,
    markScale,
    wordScale,
    gap,
    bodyHeight: LOCKUP_MARK_PX,
    width,
    height,
  };
}

function round(value: number, digits = 3): number {
  return Number(value.toFixed(digits));
}

/** 锁标在侧栏里用到的两档符号（超小版不参与横排组合）。 */
export type LockupTier = 'full' | 'compact';

/**
 * 锁标的固有宽度（用户单位 = 屏幕像素）。
 *
 * 两档共用同一个视框，所以这个数不随档位变：侧栏窄到放不下 48px 的完整版时，
 * 换紧凑版（两条杠）而不是把三条杠硬缩到 48px 以下（BRAND.md §7.1 的分档）。
 */
export const LOCKUP_WIDTH = lockupGeometry('compact').width;

/**
 * 横排锁标：茶话泡 + SoloLexis 字样。
 *
 * 这是文字标识，对读屏要报出名字，所以 role="img" + aria-label。
 *
 * svg 上带 width/height：锁标有自己的固有尺寸，侧栏宽就按固有尺寸摆（不放大），
 * 窄了才由 CSS 的 max-width 缩下去（缩到 48px 以下时档位由界面换成紧凑版）。
 */
export function brandLockup(tier: Tier = 'full'): string {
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
