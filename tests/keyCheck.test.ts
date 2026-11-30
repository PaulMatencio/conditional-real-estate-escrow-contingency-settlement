/**
 * CLAUDE.md "Detect the version from the chain": an escrow whose circuit NAMES fit a supported version but whose
 * verifier keys come from another build (e.g. a v1-dApp escrow, a subset of v2's circuits) gets the clean
 * CONTRACT_VERSION error before midnight-js, never "Deployed verifier key differs from the local one".
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { isContractVersionError } from '@/infrastructure/contract/compat';
import { clearKeyCheckCache, keysMatch, verifyVersionKeys, type KeyedState } from '@/infrastructure/contract/keyCheck';
import { circuitsOf, detectVersion, versionById, type ContractVersion } from '@/infrastructure/contract/versions';

const ADDR = 'e6'.repeat(32);
const v2 = versionById('v2')!;
const v4 = versionById('v4') ?? versionById('v3')!;

/** A deterministic "local key" per version and circuit. */
const localKey = (v: ContractVersion, c: string) => new TextEncoder().encode(`${v.id}:${c}`);
const load = async (v: ContractVersion, c: string) => localKey(v, c);

const stateWith = (keys: Record<string, Uint8Array | undefined>): KeyedState => ({
  operation: (name) => (name in keys ? { verifierKey: keys[name] } : undefined)
});

// The v1 shape: v2's circuits without the financing ones (submitFinancing included, so only v2 fits by name).
const v1Circuits = circuitsOf(v2).filter((c) => !/Loan|TopUp|configureFinancing|claim|buyerWithdraw|refundWithdrawal/.test(c));

describe('version confirmed by verifier key', () => {
  beforeEach(() => clearKeyCheckCache());

  it('names alone pick v2 for a v1-shaped circuit set', () => {
    expect(v1Circuits).toContain('submitFinancing');
    expect(detectVersion(v1Circuits)?.id).toBe('v2');
  });

  it('refuses keys from another build with the clean CONTRACT_VERSION error', async () => {
    const foreign = Object.fromEntries(v1Circuits.map((c) => [c, new TextEncoder().encode(`v1:${c}`)]));
    const err = await verifyVersionKeys(ADDR, stateWith(foreign), v1Circuits, v2, load).catch((e) => e);
    expect(isContractVersionError(err)).toBe(true);
    expect(String(err.message)).toMatch(/no longer supports/);
  });

  it('accepts the version whose keys match, and ignores keyless slots of a staged deploy', async () => {
    const own = Object.fromEntries(v1Circuits.map((c, i) => [c, i === 0 ? undefined : localKey(v2, c)]));
    await expect(verifyVersionKeys(ADDR, stateWith(own), v1Circuits, v2, load)).resolves.toBe(v2);
  });

  it('falls back to another fitting version when the preferred one does not match', async () => {
    const shared = circuitsOf(v4).filter((c) => circuitsOf(v2).includes(c)).slice(0, 5);
    const keys = Object.fromEntries(shared.map((c) => [c, localKey(v2, c)]));
    await expect(verifyVersionKeys(ADDR, stateWith(keys), shared, v4, load)).resolves.toBe(v2);
  });

  it('a version lacking an on-chain circuit never matches', async () => {
    await expect(keysMatch(stateWith({ retired: new Uint8Array([1]) }), ['retired'], v2, load)).resolves.toBe(false);
  });
});
