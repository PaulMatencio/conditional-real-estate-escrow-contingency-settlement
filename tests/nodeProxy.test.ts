/** The /api/node proxy forwards midnight_contractState for one address and refuses everything else. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/node/route';
import { networkConfig } from '@/infrastructure/config/network';

const ADDR = 'ab'.repeat(32);
const req = (body: unknown, type = 'application/json') =>
  new NextRequest('http://localhost/api/node', { method: 'POST', headers: { 'content-type': type }, body: typeof body === 'string' ? body : JSON.stringify(body) });

afterEach(() => vi.unstubAllGlobals());

describe('/api/node proxy', () => {
  it('forwards midnight_contractState with the address to the configured node only', async () => {
    const seen: { url: string; body: unknown }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      seen.push({ url, body: JSON.parse(String(init.body)) });
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: '' }), { status: 200, headers: { 'content-type': 'application/json' } });
    });
    const res = await POST(req({ jsonrpc: '2.0', id: 7, method: 'midnight_contractState', params: [ADDR] }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ jsonrpc: '2.0', id: 1, result: '' });
    expect(seen).toEqual([{ url: networkConfig.nodeRpc, body: { jsonrpc: '2.0', id: 1, method: 'midnight_contractState', params: [ADDR] } }]);
  });

  it('refuses other methods, other params and non-JSON without calling the node', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    expect((await POST(req({ jsonrpc: '2.0', id: 1, method: 'author_submitExtrinsic', params: ['00'] }))).status).toBe(400);
    expect((await POST(req({ jsonrpc: '2.0', id: 1, method: 'midnight_contractState', params: [ADDR, 'blockhash'] }))).status).toBe(400);
    expect((await POST(req({ jsonrpc: '2.0', id: 1, method: 'midnight_contractState', params: ['not-an-address'] }))).status).toBe(400);
    expect((await POST(req('{nope'))).status).toBe(400);
    expect((await POST(req('x', 'text/plain'))).status).toBe(415);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('reports an unreachable node as 502', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new Error('connect ECONNREFUSED');
    });
    const res = await POST(req({ jsonrpc: '2.0', id: 3, method: 'midnight_contractState', params: [ADDR] }));
    expect(res.status).toBe(502);
    expect((await res.json()).error.message).toMatch(/Node not reachable/);
  });
});
