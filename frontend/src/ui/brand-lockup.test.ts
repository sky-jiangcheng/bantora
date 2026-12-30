import { describe, expect, it } from 'vitest';
import { brandLockup, LOCKUP_GAP_RATIO, LOCKUP_MARK_PX, lockupGeometry } from './brand-lockup';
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
  it('完整版的气泡本体不小于 48px（BRAND.md §7.1 的分档下限）', () => {
    expect(LOCKUP_MARK_PX).toBeGreaterThanOrEqual(48);
    expect(lockupGeometry('full').bodyHeight).toBe(LOCKUP_MARK_PX);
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
    const geometry = lockupGeometry('full');
    const mark = parseTransform(geometry.markTransform);
    const word = parseTransform(geometry.wordTransform);
    const bodyBottom = mark.ty + 92 * mark.scale;
    const gap = bodyBottom - word.ty;
    expect(gap).toBeCloseTo((ASSET_BASELINE_GAP / ASSET_MARK_SCALE) * mark.scale, 4);
  });

  it('两档共用同一个视框，换档时符号不会缩一圈', () => {
    expect(lockupGeometry('compact').viewBox).toBe(lockupGeometry('full').viewBox);
  });

  it('紧凑版的间距比完整版宽（首条杠更粗，间距跟着变）', () => {
    expect(lockupGeometry('compact').gap).toBeGreaterThan(lockupGeometry('full').gap);
  });

  it('锁标对读屏报出产品名', () => {
    const svg = brandLockup('full');
    expect(svg).toContain('role="img"');
    expect(svg).toContain('aria-label="SoloLexis"');
  });

  it('锁标不描边、不投影、标识内无渐变（BRAND.md §7.2 红线）', () => {
    const svg = brandLockup('full');
    expect(svg).not.toContain('stroke=');
    expect(svg).not.toContain('filter=');
    expect(svg).not.toMatch(/Gradient|gradient/);
  });
});
