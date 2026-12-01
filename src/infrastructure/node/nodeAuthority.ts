/**
 * Second source for the maintenance authority: the node's own `midnight_contractState` (JSON-RPC), next to the indexer.
 *
 * Why: whether a contract is immutable decides whether a party may accept its terms or put funds in. Read from the
 * indexer alone, a faulty or compromised indexer (or the proxy in front of it) could report "immutable" for a contract
 * whose admin can still replace its circuits. The node is a separate piece of infrastructure, so the pre-flight only
 * goes ahead when both agree (src/application/partyService.ts, `AUTHORITY_GUARDED`).
 *
 * The node answers with the ledger's serialized contract state (hex, era tag in front, the same bytes the indexer
 * serves); it is decoded with the build's own runtime (`decodeContractState`), so a state from another ledger era is
 * reported, not misread.
 */
import { SerializedContractState } from '@midnight-ntwrk/midnight-js-types';
import { ledgerVersionOfContractState } from '@midnight-ntwrk/midnight-js-utils';
import type { NodeAuthorityRead } from '@/application/partyPorts';
import type { MaintenanceStatus } from '@/domain/escrowView';
import { hexToBytes } from '@/domain/hex';
import { NODE_STATE_METHOD, networkConfig, nodeRpcHttpUrl } from '../config/network';
import { decodeContractState } from '../contract/chainState';
import { maintenanceOf } from '../contract/view';

const TIMEOUT_MS = 20_000;

export interface NodeAuthorityOptions {
  /** JSON-RPC endpoint (default: the same-origin `/api/node` proxy in the browser, the node itself elsewhere). */
  url?: string;
  fetch?: typeof fetch;
  /** Default: midnight.config.json `authorityCrossCheck`, else "required". */
  mode?: 'required' | 'warn' | 'off';
}

/** Decodes the node's hex answer into the maintenance status; null when the node does not know the contract. */
export function maintenanceFromNodeState(result: unknown): MaintenanceStatus | null {
  if (result === null || result === undefined || result === '' || result === '0x') return null;
  if (typeof result !== 'string') throw new Error('unexpected answer from the node');
  let raw: Uint8Array;
  try {
    raw = hexToBytes(result);
  } catch {
    throw new Error('the node answered with a state that is not hex');
  }
  const state = decodeContractState(SerializedContractState.fromBytes(ledgerVersionOfContractState(raw), raw));
  const m = maintenanceOf(state);
  if (!m) throw new Error('the node state carries no maintenance authority');
  return m;
}

/** Reads the contract's maintenance authority from the node. Never throws: failures come back as `unavailable`. */
export async function readNodeAuthority(contractAddress: string, opts: NodeAuthorityOptions = {}): Promise<NodeAuthorityRead> {
  const mode = opts.mode ?? networkConfig.authorityCrossCheck ?? 'required';
  if (mode === 'off') return { kind: 'disabled' };
  const unavailable = (reason: string): NodeAuthorityRead => ({ kind: 'unavailable', reason, required: mode === 'required' });
  const doFetch = opts.fetch ?? fetch;
  try {
    const res = await doFetch(opts.url ?? nodeRpcHttpUrl(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: NODE_STATE_METHOD, params: [contractAddress] }),
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    if (!res.ok) return unavailable(`node HTTP ${res.status}`);
    const body = (await res.json()) as { result?: unknown; error?: { message?: string } };
    if (body.error) return unavailable(`node error: ${String(body.error.message ?? 'unknown').slice(0, 200)}`);
    return { kind: 'read', maintenance: maintenanceFromNodeState(body.result) };
  } catch (e) {
    const err = e as Error;
    return unavailable(err.name === 'TimeoutError' ? `no answer from the node within ${TIMEOUT_MS / 1000} s` : err.message.slice(0, 200));
  }
}
