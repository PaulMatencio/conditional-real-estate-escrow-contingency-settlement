/**
 * Version detection by verifier key (CLAUDE.md "Detect the version from the chain").
 *
 * Circuit names alone are not enough: an escrow deployed by an earlier build (for example the v1 dApp, whose circuits
 * are a subset of v2's) "fits" a supported version by name, and midnight-js then fails inside `findDeployedContract`
 * with a raw "Deployed verifier key differs from the local one". Here every registered circuit's on-chain verifier key
 * is compared with the candidate version's own key BEFORE midnight-js is called: the first fitting version whose keys
 * all match is used; when none matches, the escrow gets the clean `CONTRACT_VERSION` error (older contract version).
 *
 * Only circuits of the candidate version are fetched (its own /zk/<name> route), never a key the build does not have.
 */
import { bytesToHex } from '@/domain/hex';
import { olderContractError } from './compat';
import { circuitsOf, fittingVersions, type ContractVersion } from './versions';

/** What this module reads from a decoded ContractState. */
export interface KeyedState {
  operation(name: string): { verifierKey?: Uint8Array } | undefined;
}

/** Loads a version's own verifier key for a circuit (the version's GuardedZkConfigProvider in the dApp). */
export type VerifierKeyLoader = (version: ContractVersion, circuit: string) => Promise<Uint8Array>;

const sameKey = (a: Uint8Array, b: Uint8Array) => a.length === b.length && bytesToHex(a) === bytesToHex(b);

/**
 * True when every registered circuit that carries a key has the same key in `version`'s build. Keyless slots (a staged
 * deploy mid-registration) are not counted against it; circuits the version lacks make it a non-match.
 */
export async function keysMatch(state: KeyedState, onChain: readonly string[], version: ContractVersion, load: VerifierKeyLoader): Promise<boolean> {
  const own = circuitsOf(version);
  for (const c of onChain) {
    if (!own.includes(c)) return false;
    const deployed = state.operation(c)?.verifierKey;
    if (!deployed) continue;
    let local: Uint8Array;
    try {
      local = await load(version, c);
    } catch {
      return false;
    }
    if (!sameKey(local, deployed)) return false;
  }
  return true;
}

/** Results per address and version (keys never change for a deployed circuit; a re-registration changes the set). */
const cache = new Map<string, boolean>();

/**
 * The supported version whose verifier keys match the escrow's, trying `preferred` (the name/hint/ledger detection)
 * first, then the other versions whose circuits fit. Throws the clean `CONTRACT_VERSION` error when none matches.
 */
export async function verifyVersionKeys(
  address: string,
  state: KeyedState,
  onChain: Iterable<string>,
  preferred: ContractVersion,
  load: VerifierKeyLoader
): Promise<ContractVersion> {
  const ops = [...onChain].sort();
  const candidates = [preferred, ...fittingVersions(ops).filter((v) => v.id !== preferred.id)];
  for (const v of candidates) {
    const key = `${address}|${v.id}|${ops.join(',')}`;
    let ok = cache.get(key);
    if (ok === undefined) {
      ok = await keysMatch(state, ops, v, load);
      cache.set(key, ok);
    }
    if (ok) return v;
  }
  throw olderContractError(
    address,
    [],
    'its circuits were compiled by an earlier build of the contract (the on-chain verifier keys match no supported version, e.g. an escrow deployed by the v1 dApp)'
  );
}

/** Test hook. */
export const clearKeyCheckCache = () => cache.clear();
