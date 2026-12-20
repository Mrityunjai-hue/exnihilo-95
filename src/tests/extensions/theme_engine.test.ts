import { describe, expect, it } from 'vitest';
import {
  computeContrastRatio,
  isSafeColorValue,
  themeTokensToStyle,
  validateCustomThemeJson,
} from '../../extensions/themeEngine';
import { ALL_BUILT_IN_THEMES, CORE_THEMES } from '../../extensions/themeCatalog';

describe('themeEngine & catalog safety', () => {
  it('accepts safe hex and rgb/rgba values and rejects CSS injection', () => {
    expect(isSafeColorValue('#0e0f11')).toBe(true);
    expect(isSafeColorValue('rgba(56, 189, 248, 0.12)')).toBe(true);
    expect(isSafeColorValue('url(https://evil.test/x)')).toBe(false);
    expect(isSafeColorValue('#fff; color: red')).toBe(false);
    expect(isSafeColorValue('expression(alert(1))')).toBe(false);
  });

  it('ensures every built-in theme passes >= 4.5:1 primary text contrast', () => {
    for (const theme of ALL_BUILT_IN_THEMES) {
      const ratio = computeContrastRatio(theme.tokens.textPrimary, theme.tokens.bgCanvas);
      expect(ratio, `${theme.label} contrast ${ratio}`).toBeGreaterThanOrEqual(4.5);
      const style = themeTokensToStyle(theme.tokens);
      expect(style['--ex-bg-canvas']).toBe(theme.tokens.bgCanvas);
    }
  });

  it('validates custom JSON themes and rejects forbidden prototype keys', () => {
    const valid = JSON.stringify({
      label: 'Test Night',
      scheme: 'dark',
      tokens: CORE_THEMES[0].tokens,
    });
    const res = validateCustomThemeJson(valid);
    expect(res.ok).toBe(true);
    expect(res.theme?.id).toMatch(/^custom\./);

    const malicious = '{"label":"Bad","scheme":"dark","__proto__":{"polluted":true},"tokens":{}}';
    const badRes = validateCustomThemeJson(malicious);
    expect(badRes.ok).toBe(false);
  });
});
