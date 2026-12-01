/**
 * Same-origin proxy for ONE node JSON-RPC method: `midnight_contractState` with a single contract address.
 *
 * Why: the pre-flight cross-checks the indexer's "contract immutable" against the node before a party accepts the
 * terms or deposits (src/infrastructure/node/nodeAuthority.ts). The browser cannot read the node's answers
 * cross-origin, so it goes through this route. Public data only: nothing but the method and the address is forwarded,
 * no credentials are added, and the route only ever talks to the node configured in midnight.config.json. Every other
 * method (including `author_submitExtrinsic`) is refused.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { NODE_STATE_METHOD, networkConfig } from '@/infrastructure/config/network';

export const dynamic = 'force-dynamic';

const TIMEOUT_MS = 15_000;
const MAX_BODY = 1024;
/** A contract address as hex (an optional 0x and an optional network prefix are tolerated). */
const ADDRESS = /^(0x)?[0-9a-fA-F]{64,80}$/;

const rpcError = (id: unknown, message: string, status: number) => NextResponse.json({ jsonrpc: '2.0', id: id ?? null, error: { code: -32600, message } }, { status });

export async function POST(req: NextRequest): Promise<NextResponse> {
  if (!(req.headers.get('content-type') ?? '').includes('application/json')) return rpcError(null, 'JSON only', 415);
  const body = await req.text();
  if (body.length > MAX_BODY) return rpcError(null, 'Request too large', 413);
  let parsed: { id?: unknown; method?: unknown; params?: unknown };
  try {
    parsed = JSON.parse(body);
  } catch {
    return rpcError(null, 'Invalid JSON', 400);
  }
  const params = parsed.params;
  if (parsed.method !== NODE_STATE_METHOD) return rpcError(parsed.id, `Only ${NODE_STATE_METHOD} is forwarded`, 400);
  if (!Array.isArray(params) || params.length !== 1 || typeof params[0] !== 'string' || !ADDRESS.test(params[0])) return rpcError(parsed.id, 'Expected one contract address (hex)', 400);
  try {
    const res = await fetch(networkConfig.nodeRpc, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: NODE_STATE_METHOD, params: [params[0]] }),
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    const text = await res.text();
    return new NextResponse(text, { status: res.status, headers: { 'content-type': res.headers.get('content-type') ?? 'application/json', 'cache-control': 'no-store' } });
  } catch (e) {
    const timedOut = (e as Error).name === 'TimeoutError';
    return rpcError(parsed.id, timedOut ? `Node too slow: no answer within ${TIMEOUT_MS / 1000} s` : `Node not reachable (${(e as Error).message})`, timedOut ? 504 : 502);
  }
}
