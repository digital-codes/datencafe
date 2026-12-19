// TestFetch byte contract (loader UTF-8 normalization change): the text-ish
// fetch types csv/json/text return RAW BYTES so the loaders can decode with
// the umlaut-safe fallback; no field forces r.text()/r.json() UTF-8 anymore.
// The real TestFetch runs against a stubbed global fetch (no network).

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

setActivePinia(createPinia()); // TestFetch -> UserStore at module scope

const BODY = 'Städte,Größe\nKöln,12';

beforeEach(() => {
  vi.restoreAllMocks();
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true,
    status: 200,
    headers: { get: () => 'text/csv' },
    arrayBuffer: async () => new TextEncoder().encode(BODY).buffer,
    text: async () => { throw new Error('r.text() must not be called'); },
    json: async () => { throw new Error('r.json() must not be called'); },
  })));
});

describe('TestFetch byte contract (csv/json/text)', () => {
  it.each(['csv', 'json', 'text'] as const)('type %s returns raw bytes, never a decoded string', async (type) => {
    const testFetch = (await import('@/services/TestFetch')).default;
    const r = await testFetch('https://example.com/data', type);
    expect(r.success).toBe(true);
    expect(Object.prototype.toString.call(r.data)).toBe('[object ArrayBuffer]');
    const text = new TextDecoder('utf-8').decode(new Uint8Array(r.data));
    expect(text).toBe(BODY);
  });
});
