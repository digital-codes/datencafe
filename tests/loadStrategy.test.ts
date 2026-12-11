// unit tests for the 3-step dataset load strategy (phase 05): direct →
// proxy (token present) → manual download/upload bridge (always reachable);

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import eventBus from '@/services/eventBus';

// DcNode (via TestFetch) instantiates stores at module scope - set up Pinia
// before the import.
setActivePinia(createPinia());

vi.mock('@/services/TestFetch', () => {
  const responses: any[] = [];
  const calls: any[] = [];
  const mockTestFetch = async (url: string, type = 'csv', proxy = false) => {
    calls.push({ url, type, proxy });
    return responses.shift() ?? { success: true, status: type, data: 'x' };
  };
  (mockTestFetch as any).__responses = responses;
  (mockTestFetch as any).__calls = calls;
  return {
    default: mockTestFetch,
    __mockState: { responses, calls },
  };
});

const { DcNode } = await import('@/classes/DcNode');
const mock = (await import('@/services/TestFetch')).default as any;
const UserStoreMod = await import('@/services/UserStore');
// DcNode captured its store on the pinia active at import time — this is
// the instance its exists() check consults
const userStore = UserStoreMod.UserStore();

describe('3-step load strategy', () => {
  beforeEach(() => {
    mock.__responses.length = 0;
    mock.__calls.length = 0;
    vi.restoreAllMocks();
  });

  it('direct success never touches the proxy or the bridge', async () => {
    mock.__responses.push({ success: true, data: 'x' });
    const r = await DcNode.fetchFile('https://ex.org/a.csv', 'csv', 'N1');
    expect(r.success).toBe(true);
    expect(mock.__calls.length).toBe(1);
    expect(mock.__calls[0].proxy).toBe(false);
    expect(eventBus.all.get('IFRAME')).toBeUndefined();
  });

  it('no token: direct fail goes straight to the manual bridge', async () => {
    const spy = vi.spyOn(eventBus, 'emit');
    mock.__responses.push({ success: false, status: 'CORS' });
    const r = await DcNode.fetchFile('https://cors.example.org/b.json', 'json', 'N2');
    expect(r.success).toBe(false);
    expect(mock.__calls.length).toBe(1); // direct only — no proxy attempt
    expect(spy).toHaveBeenCalledWith('IFRAME', { id: 'N2', url: 'https://cors.example.org/b.json' });
    spy.mockRestore();
  });

  it('token present: proxy tried before the bridge; bridge offered when it fails', async () => {
    userStore.$patch({ token: 'tok' });
    mock.__responses.push({ success: false, status: 'CORS' }, { success: true, data: 'via-proxy' });
    const r = await DcNode.fetchFile('https://cors.example.org/c.csv', 'csv', 'N3');
    expect(r.success).toBe(true);
    expect(mock.__calls.map((c: any) => c.proxy)).toEqual([false, true]);

    mock.__responses.length = 0;
    mock.__responses.push({ success: false, status: 'CORS' }, { success: false, status: '401' });
    const spy = vi.spyOn(eventBus, 'emit');
    const r2 = await DcNode.fetchFile('https://cors.example.org/d.csv', 'csv', 'N3');
    expect(r2.success).toBe(false);
    expect(mock.__calls.map((c: any) => c.proxy)).toEqual([false, true, false, true]);
    // manual bridge offered in the logged-in case too (both cases per spec)
    expect(spy).toHaveBeenCalledWith('IFRAME', { id: 'N3', url: 'https://cors.example.org/d.csv' });
    spy.mockRestore();
  });
});
