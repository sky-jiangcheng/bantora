import { describe, expect, it } from 'vitest';
import { partnerSample } from './langPreview';

describe('partnerSample', () => {
  it('keeps the partner in the target language', () => {
    expect(partnerSample('ja')).toContain('もう一度');
    expect(partnerSample('de')).toContain('noch einmal');
    expect(partnerSample('es')).toContain('otra vez');
    expect(partnerSample('en-GB')).toContain('Nice');
  });

  it('falls back to English for missing or unknown target languages', () => {
    expect(partnerSample(null)).toBe(partnerSample('en'));
    expect(partnerSample('unknown')).toBe(partnerSample('en'));
  });
});
