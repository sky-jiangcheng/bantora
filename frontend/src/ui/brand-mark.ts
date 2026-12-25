/**
 * 轻条纹标识（Ease Bars）的界面内联版本。
 *
 * 与 brand/ 下的 SVG 资产同一套模数：完整版 3 条（条宽 18/15/12、条长 76/56/38）、
 * 紧凑版 2 条（22/18）、超小版 2 条加粗（24/20）。颜色走 CSS 变量
 * （--brand-talk / --brand-learn / --brand-grow），因此深浅主题自动跟随，
 * 不需要为暗色再准备一份反色版——反色只用于蓝底图标，不用于界面内符号。
 *
 * 约束（brand/BRAND.md「八条红线」）：恒水平、左对齐、纯色、由粗到细、不加描边/投影/渐变。
 */
type Tier = 'full' | 'compact' | 'mini';

interface Bar {
  y: number;
  x2: number;
  width: number;
  color: string;
}

const TIERS: Record<Tier, Bar[]> = {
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
