/**
 * CLAUDE.md "Backward compatibility after a contract upgrade": escrows deployed with an earlier supported contract
 * version keep working with this dApp, with that version's rules, keys and circuits.
 */
import { describe, expect, it } from 'vitest';
import type { VaultRecord } from '@/application/partyPorts';
import { buildCertificate } from '@/application/notaryService';
import { finalizeBlockers, runPartyAction, type PartyContext } from '@/application/partyService';
import { ACTIONS, cashFinancingWaiver } from '@/domain/lifecycle';
import type { Caller } from '@/domain/roles';
import { contractConfig } from '@/infrastructure/config/network';
import { allCircuitIds } from '@/infrastructure/contract/compiled';
import { decodeCompatible, resolveVersion } from '@/infrastructure/contract/compat';
import { decodesWith, ledgerCellCount, toEscrowView, type LedgerInput } from '@/infrastructure/contract/view';
import { VERSION_RULES } from '@/domain/escrowView';
import { CURRENT_VERSION, SUPPORTED_VERSIONS, circuitsOf, detectVersion, versionById, zkPathOf } from '@/infrastructure/contract/versions';
import { termsCrypto } from '@/infrastructure/crypto/termsCrypto';
import { BUYER_KEY, K, SELLER_KEY, configuredEscrow, configuredLoanEscrow, hex, rid } from './helpers/fixtures';

const V2 = versionById('v2')!;
const V3 = versionById('v3')!;
type Sim = Awaited<ReturnType<typeof configuredEscrow>>['sim'];
const party = (sim: Sim, sk: Uint8Array, record: VaultRecord): PartyContext => ({ gateway: sim.gateway(), crypto: termsCrypto, record, secretKey: sk });
async function act(ctx: PartyContext, caller: Caller, circuit: Parameters<typeof runPartyAction>[2], args: unknown[] = []) {
  const out = await runPartyAction(ctx, caller, circuit as never, args as never);
  ctx.record = out.record;
  return out.receipt;
}

/** Accepts, finalizes, deposits and opens the review of a configured cash escrow. */
async function toReview(sim: Sim, pkg: Awaited<ReturnType<typeof configuredEscrow>>['pkg'], casp: Awaited<ReturnType<typeof configuredEscrow>>['casp']) {
  const buyer = party(sim, K.buyer, { terms: pkg, kyc: { buyer: casp.bundle(rid(K.buyer), BUYER_KEY) }, backups: [{ at: 1, kind: 'file' }] });
  const seller = party(sim, K.seller, { terms: pkg, kyc: { seller: casp.bundle(rid(K.seller), SELLER_KEY, { travelRuleRef: hex(5) }) } });
  const v0 = sim.view();
  await act(buyer, 'buyer', 'acceptConfiguration', [v0.configVersion]);
  await act(seller, 'seller', 'acceptConfiguration', [v0.configVersion]);
  await sim.finalize(K.admin);
  await act(buyer, 'buyer', 'depositToEscrow');
  await act(seller, 'seller', 'openContingencyReview');
  return { buyer, seller };
}

describe('supported versions', () => {
  it('match midnight.config.json and each has its own key path', () => {
    expect(CURRENT_VERSION.id).toBe(contractConfig.version);
    expect(SUPPORTED_VERSIONS.filter((v) => !v.current).map((v) => v.name)).toEqual((contractConfig.previousVersions ?? []).map((p) => p.name));
    expect(zkPathOf(CURRENT_VERSION)).toBe(`/zk/${contractConfig.name}`);
    expect(zkPathOf(V3)).toBe('/zk/escrow-v3');
    expect(zkPathOf(V2)).toBe('/zk/escrow-v2');
  });

  it('share the witnesses; v4 adds one ledger field (its layout is NOT v3’s plus one: the compiler moves fields)', () => {
    const names = (v: typeof V2) => ((v.info as { ledger: { name?: string }[] }).ledger ?? []).map((f) => f.name).filter((n) => n !== 'sellerDefaulted');
    const witnesses = (v: typeof V2) => JSON.stringify((v.info as { witnesses: unknown }).witnesses);
    for (const v of SUPPORTED_VERSIONS) {
      expect(names(v)).toEqual(names(CURRENT_VERSION));
      expect(witnesses(v)).toBe(witnesses(CURRENT_VERSION));
    }
    const has = (v: typeof V2) => JSON.stringify((v.info as { ledger: unknown }).ledger).includes('"sellerDefaulted"');
    expect(has(CURRENT_VERSION)).toBe(true);
    expect(has(V3) || has(V2)).toBe(false);
  });

  it('every version decodes its own ledger with its own module, and VERSION_RULES.ledgerCells matches the compiled state', async () => {
    for (const version of SUPPORTED_VERSIONS) {
      const { sim } = await configuredEscrow(version.current ? undefined : { version });
      const state = (sim as unknown as { state: LedgerInput }).state;
      expect(ledgerCellCount(state)).toBe(VERSION_RULES[version.id].ledgerCells);
      expect(decodesWith(state, version.id)).toBe(true);
      expect(sim.view().contractVersion).toBe(version.id);
      expect(sim.view().status).toBe('Initializing'); // configured, not finalized
      expect(sim.view().configured.length).toBeGreaterThan(0); // fields read through the right module, not garbage
    }
  });

  it('a v3 ledger is never read as v4 (nor the reverse), whatever the hint', async () => {
    const old = (await configuredEscrow({ version: V3 })).sim as unknown as { state: LedgerInput };
    const cur = (await configuredEscrow()).sim as unknown as { state: LedgerInput };
    expect(decodesWith(old.state, 'v4')).toBe(false);
    expect(decodesWith(cur.state, 'v3')).toBe(false);
    expect(decodesWith(old.state, 'v3')).toBe(true);
    expect(decodesWith(cur.state, 'v4')).toBe(true);
  });

  it('v2 still has the financing attestation; the current version does not', () => {
    expect(circuitsOf(V2)).toContain('submitFinancing');
    expect(allCircuitIds()).not.toContain('submitFinancing');
    expect(allCircuitIds(V2)).toEqual(circuitsOf(V2));
  });
});

describe('detecting an escrow’s version from its on-chain circuits', () => {
  it('a fully registered escrow is unambiguous', () => {
    expect(detectVersion(circuitsOf(V2))?.id).toBe('v2');
    expect(detectVersion(circuitsOf(CURRENT_VERSION))?.id).toBe(CURRENT_VERSION.id);
  });

  it('a staged deploy (deploy circuits only) is the current version unless the vault recorded another', () => {
    expect(detectVersion(contractConfig.deployCircuits)?.id).toBe(CURRENT_VERSION.id);
    expect(detectVersion(contractConfig.deployCircuits, 'v2')?.id).toBe('v2');
    expect(detectVersion(contractConfig.deployCircuits, 'v9')?.id).toBe(CURRENT_VERSION.id);
  });

  it('v3 and v4 register the same circuits: the ledger tells them apart when there is no vault hint', async () => {
    expect(circuitsOf(V3)).toEqual(circuitsOf(CURRENT_VERSION));
    const decoder = (sim: object) => (v: (typeof SUPPORTED_VERSIONS)[number]) => toEscrowView('ab'.repeat(32), (sim as unknown as { state: LedgerInput }).state, null, v.id);
    const old = await configuredEscrow({ version: V3 });
    const cur = await configuredEscrow();
    const addr = 'ab'.repeat(32);
    expect(decodeCompatible(addr, circuitsOf(V3), decoder(old.sim)).contractVersion).toBe('v3');
    expect(decodeCompatible(addr, circuitsOf(CURRENT_VERSION), decoder(cur.sim)).contractVersion).toBe(CURRENT_VERSION.id);
    // The vault hint wins when there is one.
    expect(resolveVersion(addr, circuitsOf(V3), 'v3').id).toBe('v3');
  });

  it('circuits no supported version has: clear CONTRACT_VERSION error', () => {
    expect(detectVersion([...circuitsOf(CURRENT_VERSION), 'someFutureCircuit'])).toBeNull();
    expect(() => resolveVersion('ab'.repeat(32), [...circuitsOf(V2), 'someFutureCircuit'])).toThrowError(/no longer supports.*someFutureCircuit/);
    expect(resolveVersion('ab'.repeat(32), circuitsOf(V2)).id).toBe('v2');
  });
});

describe('a contract v2 escrow keeps its v2 rules', () => {
  it('cash deal: the lender attests financing, then inspection and title close the review', async () => {
    const { sim, pkg, casp } = await configuredEscrow({ version: V2 });
    expect(sim.view().contractVersion).toBe('v2');
    await toReview(sim, pkg, casp);
    // v2: the deposit does NOT clear financing.
    expect(sim.view().contingencies.Financing).toMatchObject({ submitted: false, passed: false });
    expect(ACTIONS.submitFinancing.check(sim.view(), 'lender', BigInt(sim.time))).toBeNull();
    await act(party(sim, K.lender, {}), 'lender', 'submitFinancing', [true, hex(0x52)]);
    expect(sim.view().contingencies.Financing).toMatchObject({ submitted: true, passed: true });
    await act(party(sim, K.inspector, {}), 'inspector', 'submitInspection', [true, hex(0x51)]);
    await act(party(sim, K.title, {}), 'titleAgent', 'submitTitle', [true, hex(0x54)]);
    expect(sim.view().status).toBe('ReadyToClose');
  });

  it('cash deal: the buyer may waive financing instead, and the dispute resolver may void the lender’s result', async () => {
    const { sim, pkg, casp } = await configuredEscrow({ version: V2 });
    const { buyer } = await toReview(sim, pkg, casp);
    expect(cashFinancingWaiver(sim.view())).toBe('now');
    expect(ACTIONS.waiveContingency.check(sim.view(), 'buyer', BigInt(sim.time), 'Financing')).toBeNull();
    await act(buyer, 'buyer', 'waiveContingency', ['Financing']);
    expect(sim.view().contingencies.Financing).toMatchObject({ waived: true });
    expect(cashFinancingWaiver(sim.view())).toBe('hidden');

    const other = await configuredEscrow({ version: V2 });
    const r = await toReview(other.sim, other.pkg, other.casp);
    await act(party(other.sim, K.lender, {}), 'lender', 'submitFinancing', [false, hex(0x52)]);
    await act(r.buyer, 'buyer', 'openDispute');
    expect(ACTIONS.voidContingencyResult.check(other.sim.view(), 'resolver', BigInt(other.sim.time), 'Financing')).toBeNull();
  });

  it('v2 finalize still checks the cash-deal lender against the resolver and the seller', async () => {
    const { sim } = await configuredEscrow({ version: V2 });
    const v = { ...sim.view(), roles: { ...sim.view().roles, lender: sim.view().roles.seller } };
    expect(finalizeBlockers(v, {}, termsCrypto, 0n)).toContain('Attestors must be independent from the seller');
  });

  it('loan deals behave the same in both versions', async () => {
    for (const version of SUPPORTED_VERSIONS) {
      const { sim } = await configuredLoanEscrow(true, { version });
      expect(sim.view().contractVersion).toBe(version.id);
      expect(sim.view().financing.mode).toBe('Deposited');
      expect(ACTIONS.submitFinancing.check(sim.view(), 'lender', 0n)).not.toBeNull();
    }
  });
});

describe('the current version keeps its own rules', () => {
  it('cash deal: no financing attestation, nothing for the buyer to waive', async () => {
    const { sim, pkg, casp } = await configuredEscrow();
    await toReview(sim, pkg, casp);
    expect(sim.view().contingencies.Financing).toMatchObject({ submitted: true, passed: true });
    expect(ACTIONS.submitFinancing.check(sim.view(), 'lender', BigInt(sim.time))).toMatch(/no financing attestation/);
    expect(cashFinancingWaiver(sim.view())).toBe('hidden');
  });
});

describe('seller default (v4)', () => {
  it('sellerWithdraw records the default; the status and the notary certificate state it', async () => {
    const { sim, pkg, casp } = await configuredEscrow();
    expect(sim.view().sellerDefaulted).toBe(false);
    const { seller } = await toReview(sim, pkg, casp);
    expect(sim.view().sellerDefaulted).toBe(false);
    await act(seller, 'seller', 'sellerWithdraw');
    const v = sim.view();
    expect(v.status).toBe('Refunded');
    expect(v.sellerDefaulted).toBe(true);
    const cert = buildCertificate(termsCrypto, v, { network: 'preview', openings: [] });
    expect(cert.sellerDefault).toEqual({ recorded: true, defaulted: true });
    expect(cert.lockedFunds.statement).toMatch(/recorded on-chain as defaulting/);
  });

  it('a refund the seller is not at fault for is not a default', async () => {
    const { sim, pkg, casp } = await configuredEscrow();
    const { buyer } = await toReview(sim, pkg, casp);
    await act(party(sim, K.inspector, {}), 'inspector', 'submitInspection', [false, hex(0x51)]);
    await act(buyer, 'buyer', 'cancelAndRefund');
    expect(sim.view().status).toBe('Refunded');
    expect(sim.view().sellerDefaulted).toBe(false);
    const cert = buildCertificate(termsCrypto, sim.view(), { network: 'preview', openings: [] });
    expect(cert.sellerDefault).toEqual({ recorded: true, defaulted: false });
    expect(cert.lockedFunds.statement).not.toMatch(/defaulting/);
  });

  it('v3 and v2 escrows refund the buyer the same but record nothing (unknown, not “no”)', async () => {
    for (const version of [V3, V2]) {
      const { sim, pkg, casp } = await configuredEscrow({ version });
      expect(sim.view().sellerDefaulted).toBeNull();
      const { seller } = await toReview(sim, pkg, casp);
      await act(seller, 'seller', 'sellerWithdraw');
      expect(sim.view().status).toBe('Refunded');
      expect(sim.view().sellerDefaulted).toBeNull();
      const cert = buildCertificate(termsCrypto, sim.view(), { network: 'preview', openings: [] });
      expect(cert.sellerDefault).toEqual({ recorded: false, defaulted: null });
    }
  });
});
