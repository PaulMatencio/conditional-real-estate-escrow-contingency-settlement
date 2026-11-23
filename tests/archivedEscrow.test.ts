import { describe, expect, it } from 'vitest';
import { isArchivedEscrow } from '@/application/escrowDirectory';
import type { DirectoryEntry } from '@/domain/escrowMeta';

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);
const entry = (address: string, archived?: boolean): DirectoryEntry => ({
  address,
  roles: ['buyer'],
  hasTerms: true,
  meta: { label: 'x', createdAt: 1, source: 'manual', archived }
});

describe('archived escrow detection', () => {
  it('is true only for a listed, archived escrow', () => {
    expect(isArchivedEscrow([entry(A, true), entry(B)], A)).toBe(true);
    expect(isArchivedEscrow([entry(A, true), entry(B)], B)).toBe(false);
  });
  it('is false with no escrow, an unlisted one, or an empty directory (locked vault)', () => {
    expect(isArchivedEscrow([entry(A, true)], null)).toBe(false);
    expect(isArchivedEscrow([entry(A, true)], B)).toBe(false);
    expect(isArchivedEscrow([], A)).toBe(false);
  });
});
