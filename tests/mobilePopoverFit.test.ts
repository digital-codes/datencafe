// Regression pin (source-level): each canvas popover SFC must ship the
// viewport-fit media block and scrollable (non-clipping) content so large
// many-options panels stay usable on narrow portrait screens. Delete this pin
// together with the idiom if a real layout test harness replaces it; behavior
// tests for many-option panels live in tests/mixedPopover.test.ts.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = join(__dirname, '..', 'src', 'components', 'popovers');

const WIDTH_IDIOM = [
  'CfgMixedPopover.vue',
  'CfgValuePopover.vue',
  'CfgSelectPopover.vue',
  'CfgPopover.vue',
  'CtxPopover.vue',
  'InputselPopover.vue',
  'ImportPopover.vue',
  'AccountPopover.vue',
];

const SCROLLABLE: Record<string, string> = {
  'CfgMixedPopover.vue': 'overflow-y: auto',
  'CfgValuePopover.vue': 'overflow-y: auto',
  'CfgSelectPopover.vue': 'overflow-y: auto',
  'CfgPopover.vue': 'overflow-y: auto',
  'CtxPopover.vue': 'overflow-y: auto',
  'InputselPopover.vue': 'overflow-y: auto',
  'AccountPopover.vue': 'overflow-y: auto',
  'ImportPopover.vue': 'overflow: auto',
};

const styleOf = (name: string): string => {
  const sfc = readFileSync(join(dir, name), 'utf8');
  const idx = sfc.indexOf('<style');
  expect(idx, `${name} must carry a scoped style block`).toBeGreaterThan(-1);
  return sfc.slice(idx);
};

describe('mobile popover fit CSS pin', () => {
  it.each(WIDTH_IDIOM)('%s ships the <=768px viewport-fit width idiom', (name) => {
    const style = styleOf(name);
    expect(style).toContain('@media only screen and (max-width: 768px)');
    expect(style).toContain('max-width: calc(100vw - 1rem)!important');
  });

  it.each(Object.keys(SCROLLABLE))('%s scrolls its panel instead of cl clipping', (name) => {
    const style = styleOf(name);
    expect(style).toContain(SCROLLABLE[name]);
    expect(style).not.toContain('overflow: clip');
  });
});
