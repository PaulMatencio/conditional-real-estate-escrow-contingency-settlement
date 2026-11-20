'use client';
import { useMemo } from 'react';
import { isArchivedEscrow } from '@/application/escrowDirectory';
import { PARTY_ROLES, type PartyRole } from '@/domain/roles';
import { useEscrow } from '../../providers/EscrowProvider';

/**
 * The roles this vault holds a key for in the escrow that is open (the escrow directory records them, and refreshes on
 * every vault write). `known` is false when that can't be told or says nothing yet (vault locked, no escrow open, no
 * key held): the sidebar then lists every page, so a new party can still reach the one that onboards them.
 *
 * This only decides what to *show*. It is not access control: the contract checks role keys, and the private terms are
 * sealed to each party.
 */
export function useHeldRoles(): { known: boolean; held: ReadonlySet<PartyRole> } {
  const { directory, contractAddress, vaultUnlocked } = useEscrow();
  return useMemo(() => {
    const entry = vaultUnlocked && contractAddress ? directory.find((e) => e.address === contractAddress) : undefined;
    const held = new Set<PartyRole>((entry?.roles ?? []).filter((r): r is PartyRole => (PARTY_ROLES as readonly string[]).includes(r)));
    // An archived escrow no longer decides which pages are shown: every role page stays reachable to join the next one.
    return { known: held.size > 0 && !isArchivedEscrow(directory, contractAddress), held };
  }, [directory, contractAddress, vaultUnlocked]);
}
