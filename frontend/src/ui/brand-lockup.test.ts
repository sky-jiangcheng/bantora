import { describe, expect, it } from 'vitest';
import { brandLockup, LOCKUP_GAP_RATIO, LOCKUP_MARK_PX, LOCKUP_WORD_PX, lockupGeometry } from './brand-lockup';
import { MARK_FIRST_BAR_WIDTH } from './brand-mark';
import { WORDMARK_BOX } from './brand-wordmark';

/**
 * 这些数来自 `brand/sololexis-lockup.svg`（几何权威）：
 * - 符号组是 `translate(10.000,9.500) scale(0.73)`；
 * - 字样路径是 `translate(115.662,75.710)`，基线落在 y = 75.710；
 * - 气泡本体底沿在 92 × 0.73 + 9.5 = 76.66，比基线高 0.95 锁标单位。
 * 资产改了这些数，界面内联版（brand-lockup.ts 的 BASELINE_GAP）也要跟着改，
 * 那道一致性由 `node scripts/check-brand.mjs` 把关。
 */
const ASSET_MARK_SCALE = 0.73;
const ASSET_MARK_TRANSLATE_Y = 9.5;
const ASSET_WORD_BASELINE_Y = 75.71;
const ASSET_BODY_BOTTOM_Y = 92 * ASSET_MARK_SCALE + ASSET_MARK_TRANSLATE_Y;
const ASSET_BASELINE_GAP = ASSET_BODY_BOTTOM_Y - ASSET_WORD_BASELINE_Y;

function parseTransform(transform: string): { tx: number; ty: number; scale: number } {
  const match = transform.match(/translate\(([-\d.]+) ([-\d.]+)\) scale\(([-\d.]+)\)/);
  if (!match) throw new Error(`变换串解析不了：${transform}`);
  return { tx: Number(match[1]), ty: Number(match[2]), scale: Number(match[3]) };
}

describe('横排锁标几何', () => {
  it('侧栏品牌位用紧凑版：符号落在 20–48px 档（BRAND.md §7.1）', () => {
    expect(LOCKUP_MARK_PX).toBeGreaterThanOrEqual(20);
    expect(LOCKUP_MARK_PX).toBeLessThanOrEqual(48);
    expect(lockupGeometry('compact').bodyHeight).toBe(LOCKUP_MARK_PX);
  });

  it('完整版只在 ≥48px 用（BRAND.md §7.1 的分档下限）', () => {
    expect(lockupGeometry('full').bodyHeight).toBeGreaterThanOrEqual(48);
  });

  it('字样高度与符号本体成比例（横排时才压得住）', () => {
    for (const tier of ['full', 'compact'] as const) {
      const geometry = lockupGeometry(tier);
      const ratio = LOCKUP_WORD_PX / geometry.bodyHeight;
      expect(ratio).toBeGreaterThan(0.4);
      expect(ratio).toBeLessThan(0.6);
    }
  });

  it('符号右缘到字样左缘的间距 = 2.6 × 首条线宽（BRAND.md §6）', () => {
    for (const tier of ['full', 'compact'] as const) {
      const geometry = lockupGeometry(tier);
      const mark = parseTransform(geometry.markTransform);
      const word = parseTransform(geometry.wordTransform);
      const markInkRight = mark.tx + 116 * mark.scale;
      const wordInkLeft = word.tx + WORDMARK_BOX.x * word.scale;
      const gap = wordInkLeft - markInkRight;
      expect(gap).toBeCloseTo(LOCKUP_GAP_RATIO * MARK_FIRST_BAR_WIDTH[tier] * mark.scale, 4);
      expect(geometry.gap).toBeCloseTo(gap, 4);
    }
  });

  it('字样基线与气泡本体底沿的关系照搬锁标资产', () => {
    const geometry = lockupGeometry('compact');
    const mark = parseTransform(geometry.markTransform);
    const word = parseTransform(geometry.wordTransform);
    const bodyBottom = mark.ty + 92 * mark.scale;
    const gap = bodyBottom - word.ty;
    expect(gap).toBeCloseTo((ASSET_BASELINE_GAP / ASSET_MARK_SCALE) * mark.scale, 3);
  });

  it('紧凑版的符号比完整版小一档', () => {
    expect(lockupGeometry('compact').bodyHeight).toBeLessThan(lockupGeometry('full').bodyHeight);
  });

  it('锁标对读屏报出产品名', () => {
    const svg = brandLockup('compact');
    expect(svg).toContain('role="img"');
    expect(svg).toContain('aria-label="SoloLexis"');
  });

  it('锁标不描边、不投影、标识内无渐变（BRAND.md §7.2 红线）', () => {
    const svg = brandLockup('compact');
    expect(svg).not.toContain('stroke=');
    expect(svg).not.toContain('filter=');
    expect(svg).not.toMatch(/Gradient|gradient/);
  });

  it('紧凑版是两条杠（§7.1 的分档，不是硬缩的三条杠）', () => {
    const svg = brandLockup('compact');
    expect((svg.match(/<rect /g) ?? []).length).toBe(2);
    expect((brandLockup('full').match(/<rect /g) ?? []).length).toBe(3);
  });
});
