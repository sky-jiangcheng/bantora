/**
 * 品牌标识（v7「茶话泡 Bubble Bars」）与轻条纹 Ease Bars 的界面内联版本。
 *
 * 两套东西并存，各有分工：
 * - **茶话泡（brandMark）** 是品牌的脸：一条正在说话的对话气泡，里面是三条
 *   正在打字的圆头杠。它出现在首屏、字标、应用图标——凡是「这是 SoloLexis」
 *   该被认出来的地方。
 * - **轻条纹（brandBars）** 是模块化零件系统：打字指示、进度、等级里程碑。
 *   它不再单独承担品牌识别，只做进度与节奏。
 *
 * 几何的唯一权威来源是 `scripts/render-bubble.py`；下面的路径数据与
 * `brand/sololexis-mark*.svg` 逐值一致，改动必须两边一起改
 * （`scripts/check-brand.mjs` 会校验）。
 *
 * 颜色走 CSS 变量（--brand-mark / --brand-mark-bar），深浅主题自动跟随，
 * 不需要为暗色再准备一份反色版——反色只用于蓝底图标，不用于界面内符号。
 */
export type Tier = 'full' | 'compact' | 'mini';

interface Bar {
  y: number;
  width: number;
  length: number;
}

/** 气泡身体：柔和超椭圆，左下角留小半径给尾巴。 */
const MARK_BODY =
  'M 44 16 H 88 A 28 28 0 0 1 116 44 V 64 A 28 28 0 0 1 88 92 H 22 A 6 6 0 0 1 16 86 V 44 A 28 28 0 0 1 44 16 Z';

/** 尾巴：外缘与身体左缘齐平，向左下扫出，尖端圆润。 */
const MARK_TAIL = 'M 16 68 C 16 86, 13 94, 12 108 C 28 98, 44 86, 50 80 C 52 70, 44 68, 38 68 Z';

const MARK_BARS: Record<Tier, Bar[]> = {
  full: [
    { y: 32, width: 12, length: 60 },
    { y: 55, width: 10, length: 43 },
    { y: 76, width: 8, length: 26 },
  ],
  compact: [
    { y: 33, width: 13, length: 54 },
    { y: 56, width: 11, length: 38 },
  ],
  mini: [{ y: 37, width: 14, length: 46 }],
};

const BAR_X = 34;

/* 几何常量：横排锁标要把符号和字样拼进同一个坐标系，
   所以这里把「墨迹落在哪」这些数也导出，别处不必再抄一遍。 */

/** 气泡本体的竖向跨度（128 模数，y 16→92）。 */
export const MARK_BODY_TOP = 16;
export const MARK_BODY_BOTTOM = 92;

/** 气泡墨迹的横向跨度（128 模数，x 12→116，尾巴左缘到身体右缘）。 */
export const MARK_INK_LEFT = 12;
export const MARK_INK_RIGHT = 116;

/** 尾巴下沿（128 模数，y 108）。 */
export const MARK_INK_BOTTOM = 108;

/** 首条杠的线宽：完整版 12 / 紧凑版 13 / 超小版 14。 */
export const MARK_FIRST_BAR_WIDTH: Record<Tier, number> = { full: 12, compact: 13, mini: 14 };

/**
 * 茶话泡的**内容**（不含 `<svg>` 外壳），坐标仍在 128 模数里。
 *
 * 横排锁标要把符号和字样放进同一个坐标系，符号得能被别人再套一层变换，
 * 所以这里单独拆出「只有图形」的那一层。单独显示时用 brandMark()。
 */
export function brandMarkPaths(tier: Tier = 'full'): string {
  const bars = MARK_BARS[tier]
    .map(
      (bar) =>
        `<rect x="${BAR_X}" y="${bar.y}" width="${bar.length}" height="${bar.width}" ` +
        `rx="${bar.width / 2}" fill="var(--brand-mark-bar)"/>`,
    )
    .join('');
  return (
    `<path d="${MARK_BODY}" fill="var(--brand-mark)"/>` +
    `<path d="${MARK_TAIL}" fill="var(--brand-mark)"/>` +
    bars
  );
}

/**
 * 茶话泡：品牌符号的界面内联版本。
 *
 * 气泡与条杠用 CSS 变量取色，因此深浅主题自动跟随。
 * 装饰性品牌符号不承载信息，role="presentation" 而不是 img。
 */
export function brandMark(tier: Tier = 'full'): string {
  return (
    `<svg class="brand-mark brand-mark--${tier}" viewBox="0 0 128 128" ` +
    `role="presentation" aria-hidden="true" focusable="false">` +
    brandMarkPaths(tier) +
    `</svg>`
  );
}

/**
 * 轻条纹 Ease Bars：模块化零件（打字节奏、进度、里程碑）。
 *
 * 约束（brand/BRAND.md「八条红线」）：恒水平、左对齐、纯色、由粗到细、
 * 不加描边/投影/渐变。
 */
interface EaseBar {
  y: number;
  x2: number;
  width: number;
  color: string;
}

const TIERS: Record<Tier, EaseBar[]> = {
  full: [
    { y: 44, x2: 102, width: 18, color: 'var(--brand-talk)' },
    { y: 68, x2: 82, width: 15, color: 'var(--brand-learn)' },
    { y: 92, x2: 64, width: 12, color: 'var(--brand-grow)' },
  ],
  compact: [
    { y: 52, x2: 102, width: 22, color: 'var(--brand-talk)' },
    { y: 84, x2: 76, width: 18, color: 'var(--brand-learn)' },
  ],
  mini: [
    { y: 52, x2: 102, width: 24, color: 'var(--brand-talk)' },
    { y: 84, x2: 72, width: 20, color: 'var(--brand-learn)' },
  ],
};

/**
 * 返回可直接塞进 innerHTML 的 `<svg>` 片段。三条杠是装饰性品牌符号，
 * 不承载信息，因此 role="presentation" 而不是 img。
 */
export function brandBars(tier: Tier = 'full'): string {
  const bars = TIERS[tier]
    .map(
      (bar) =>
        `<line x1="26" y1="${bar.y}" x2="${bar.x2}" y2="${bar.y}" ` +
        `stroke="${bar.color}" stroke-width="${bar.width}" stroke-linecap="round"/>`,
    )
    .join('');
  return (
    `<svg class="brand-bars brand-bars--${tier}" viewBox="0 0 128 128" ` +
    `role="presentation" aria-hidden="true" focusable="false">${bars}</svg>`
  );
}
