/**
 * Escrows of every supported version must keep opening: a supported version's verifier keys may never change after
 * escrows were deployed with it (see scripts/lock-verifier-keys.mjs). A change to the contract is a NEW version.
 */
import { describe, expect, it } from 'vitest';
import { drift, readLock, supportedVersions } from '../scripts/lock-verifier-keys.mjs';

describe('verifier-key lock', () => {
  it('every supported version is locked', () => {
    const lock = readLock();
    for (const { id } of supportedVersions() as { id: string }[]) expect(Object.keys(lock), `run npm run keys:lock`).toContain(id);
  });

  it("no supported version's verifier keys changed", () => {
    expect(drift()).toEqual([]);
  });
});
