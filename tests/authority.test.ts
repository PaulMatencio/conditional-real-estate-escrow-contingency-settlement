/** Maintenance authority: encrypted storage of the key, plaintext migration, deploy capture, the party-side checks and the node cross-check. */
import * as rt from '@midnight-ntwrk/compact-runtime';
import { describe, expect, it } from 'vitest';
import type { EscrowPartyGateway, NodeAuthorityRead } from '@/application/partyPorts';
import { AUTHORITY_GUARDED, preflight } from '@/application/partyService';
import { authorityLevel } from '@/domain/escrowView';
import { bytesToHex } from '@/domain/hex';
import { maintenanceFromNodeState, readNodeAuthority } from '@/infrastructure/node/nodeAuthority';
import { termsCrypto } from '@/infrastructure/crypto/termsCrypto';
import { EncryptedVault } from '@/infrastructure/storage/encryptedVault';
import { MemoryStore } from '@/infrastructure/storage/kv';
import { persistentPrivateStateProvider, signingKeyCapture } from '@/infrastructure/storage/privateStateProvider';
import { loadAdminKey, migratePlaintextAdminKey, migratePlaintextAuthorityKeys, saveAdminKey, vaultSigningKeys } from '@/infrastructure/storage/vaultInstance';
import { importAuthorityKey, exportAuthorityKey } from '@/infrastructure/storage/authorityKey';
import { BUYER_KEY, K, configuredEscrow, hex, rid } from './helpers/fixtures';

const ADDR = hex(0xaa);
const IMMUTABLE = { committeeSize: 0, threshold: 1, counter: '1' };
const CONTROLLED = { committeeSize: 1, threshold: 1, counter: '0' };

async function unlocked() {
  const vault = new EncryptedVault(new MemoryStore());
  await vault.unlock('passphrase-123');
  return vault;
}

describe('authorityLevel', () => {
  it('classifies the on-chain committee', () => {
    expect(authorityLevel({ committeeSize: 0, threshold: 1, counter: '1' })).toBe('immutable');
    expect(authorityLevel({ committeeSize: 1, threshold: 1, counter: '0' })).toBe('controlled');
    expect(authorityLevel({ committeeSize: 0, threshold: 0, counter: '1' })).toBe('open');
    expect(authorityLevel(null)).toBe('unknown');
  });
});

describe('authority key storage', () => {
  it('persists the key only during a deploy, encrypted in the vault', async () => {
    const vault = await unlocked();
    const backing = new MemoryStore();
    const psp = persistentPrivateStateProvider(backing, vaultSigningKeys(vault));
    // findDeployedContract invents a key when none exists: memory only, never persisted.
    // midnight-js 5 (ledger 9) hands keys over as { tag: 'schnorr', value }; midnight-js gets that shape back.
    await psp.setSigningKey(ADDR, { tag: 'schnorr', value: hex(0x22) } as never);
    expect(await vaultSigningKeys(vault).load(ADDR)).toBeNull();
    expect(await psp.getSigningKey(ADDR)).toEqual({ tag: 'schnorr', value: hex(0x22) });
    await expect(psp.setSigningKey(ADDR, 'junk' as never)).rejects.toThrow();
    // The deploy hands over the real authority key: persisted in the vault, nowhere else.
    signingKeyCapture.on = true;
    try {
      await psp.setSigningKey(ADDR, { tag: 'schnorr', value: hex(0x11) } as never);
    } finally {
      signingKeyCapture.on = false;
    }
    expect(await psp.getSigningKey(ADDR)).toEqual({ tag: 'schnorr', value: hex(0x11) });
    expect(await backing.keys('')).toEqual([]);
    expect(await exportAuthorityKey(vault, ADDR)).toBe(hex(0x11));
  });

  it('refuses to persist when the vault is locked', async () => {
    const vault = new EncryptedVault(new MemoryStore());
    await expect(vaultSigningKeys(vault).save(ADDR, hex(1))).rejects.toThrow(/Unlock the vault/);
    expect(await vaultSigningKeys(vault).load(ADDR)).toBeNull();
  });

  it('import keeps the previous key in the history', async () => {
    const vault = await unlocked();
    await importAuthorityKey(vault, ADDR, hex(1));
    await importAuthorityKey(vault, ADDR, hex(2));
    const r = await vault.load(ADDR);
    expect(r.authorityKey).toBe(hex(2));
    expect(r.authorityKeyHistory?.map((h) => h.key)).toEqual([hex(1)]);
  });

  it('migrates plaintext keys from earlier versions into the vault and deletes them', async () => {
    const vault = await unlocked();
    const plain = new MemoryStore();
    await plain.set(`sk:${ADDR}`, JSON.stringify(hex(3)));
    await plain.set(`sk:${ADDR}:replaced:1700000000000`, JSON.stringify(hex(4)));
    await plain.set('admin:contract', ADDR);
    expect(await migratePlaintextAuthorityKeys(plain, vault)).toBe(2);
    expect(await plain.keys('sk:')).toEqual([]);
    expect(await plain.get('admin:contract')).toBe(ADDR); // unrelated data untouched
    const r = await vault.load(ADDR);
    expect(r.authorityKey).toBe(hex(3));
    expect(r.authorityKeyHistory?.map((h) => h.key)).toEqual([hex(4)]);
  });

  it('does nothing while the vault is locked', async () => {
    const plain = new MemoryStore();
    await plain.set(`sk:${ADDR}`, JSON.stringify(hex(3)));
    expect(await migratePlaintextAuthorityKeys(plain, new EncryptedVault(new MemoryStore()))).toBe(0);
    expect(await plain.get(`sk:${ADDR}`)).not.toBeNull();
  });
});

describe('party checks against an active maintenance authority', () => {
  it('blocks the deposit and the acceptance until the authority is renounced', async () => {
    const { sim, pkg, casp } = await configuredEscrow();
    const ctx = { gateway: sim.gateway(), crypto: termsCrypto, record: { terms: pkg, kyc: { buyer: casp.bundle(rid(K.buyer), BUYER_KEY) } }, secretKey: K.buyer };
    const base = sim.view();
    const controlled = { ...base, maintenance: CONTROLLED };
    const dep = await preflight(ctx, { ...controlled, status: 'Created' }, 'buyer', 'depositToEscrow', [], BigInt(sim.time));
    expect(dep.problems.join(' ')).toMatch(/maintenance authority is still active/);
    const acc = await preflight(ctx, controlled, 'buyer', 'acceptConfiguration', [base.configVersion], BigInt(sim.time));
    expect(acc.ok).toBe(false);
    expect(acc.problems.join(' ')).toMatch(/maintenance authority is still active/);
    const ok = await preflight(ctx, { ...base, status: 'Created' as const, maintenance: IMMUTABLE }, 'buyer', 'depositToEscrow', [], BigInt(sim.time));
    expect(ok.problems.join(' ')).not.toMatch(/maintenance authority/);
    const okAcc = await preflight(ctx, { ...base, maintenance: IMMUTABLE }, 'buyer', 'acceptConfiguration', [base.configVersion], BigInt(sim.time));
    expect(okAcc.ok).toBe(true);
  });

  it('guards every circuit that commits to the rules or puts funds in', () => {
    expect([...AUTHORITY_GUARDED].sort()).toEqual(['acceptConfiguration', 'depositLoan', 'depositToEscrow', 'depositTopUp']);
  });
});

describe('node cross-check of the maintenance authority', () => {
  /** The simulator gateway with a node answer added (Wallet Mode has one; the simulator alone skips the check). */
  const withNode = (gateway: EscrowPartyGateway, answer: NodeAuthorityRead | (() => Promise<NodeAuthorityRead>)): EscrowPartyGateway =>
    Object.assign(Object.create(gateway) as EscrowPartyGateway, { nodeAuthority: typeof answer === 'function' ? answer : async () => answer });

  async function setup() {
    const { sim, pkg, casp } = await configuredEscrow();
    const record = { terms: pkg, kyc: { buyer: casp.bundle(rid(K.buyer), BUYER_KEY) } };
    const base = sim.view();
    const ctxWith = (answer: Parameters<typeof withNode>[1]) => ({ gateway: withNode(sim.gateway(), answer), crypto: termsCrypto, record, secretKey: K.buyer });
    const deposit = (answer: Parameters<typeof withNode>[1]) => preflight(ctxWith(answer), { ...base, status: 'Created' as const, maintenance: IMMUTABLE }, 'buyer', 'depositToEscrow', [], BigInt(sim.time));
    const accept = (answer: Parameters<typeof withNode>[1]) => preflight(ctxWith(answer), { ...base, maintenance: IMMUTABLE }, 'buyer', 'acceptConfiguration', [base.configVersion], BigInt(sim.time));
    return { deposit, accept };
  }

  it('goes ahead when the node also reports the contract immutable', async () => {
    const { deposit, accept } = await setup();
    expect((await deposit({ kind: 'read', maintenance: IMMUTABLE })).problems.join(' ')).not.toMatch(/node|maintenance authority/);
    expect((await accept({ kind: 'read', maintenance: IMMUTABLE })).ok).toBe(true);
  });

  it('blocks when the node reports an active authority while the indexer says immutable', async () => {
    const { deposit, accept } = await setup();
    expect((await deposit({ kind: 'read', maintenance: CONTROLLED })).problems.join(' ')).toMatch(/node reports its maintenance authority as controlled/);
    expect((await accept({ kind: 'read', maintenance: { committeeSize: 0, threshold: 0, counter: '1' } })).problems.join(' ')).toMatch(/as open/);
  });

  it('blocks when the node does not know the contract', async () => {
    const { deposit } = await setup();
    expect((await deposit({ kind: 'read', maintenance: null })).problems.join(' ')).toMatch(/node does not know this contract/);
  });

  it('blocks when the node cannot be read (required), warns only in "warn" mode, skips when disabled', async () => {
    const { deposit, accept } = await setup();
    const required = await deposit({ kind: 'unavailable', reason: 'node HTTP 502', required: true });
    expect(required.problems.join(' ')).toMatch(/Could not confirm with the node.*node HTTP 502/);
    const warn = await accept({ kind: 'unavailable', reason: 'node HTTP 502', required: false });
    expect(warn.ok).toBe(true);
    expect(warn.warnings.join(' ')).toMatch(/Could not confirm with the node/);
    expect((await accept({ kind: 'disabled' })).ok).toBe(true);
    const thrown = await deposit(async () => {
      throw new Error('boom');
    });
    expect(thrown.problems.join(' ')).toMatch(/Could not confirm with the node.*\(boom\)/);
  });

  it('does not ask the node for other circuits', async () => {
    const { sim, pkg } = await configuredEscrow();
    let asked = 0;
    const gateway = withNode(sim.gateway(), async () => {
      asked++;
      return { kind: 'read', maintenance: CONTROLLED };
    });
    await preflight({ gateway, crypto: termsCrypto, record: { terms: pkg }, secretKey: K.buyer }, { ...sim.view(), maintenance: IMMUTABLE }, 'buyer', 'openDispute', [], BigInt(sim.time));
    expect(asked).toBe(0);
  });
});

describe('reading the maintenance authority from the node', () => {
  const stateHex = (authority: rt.ContractMaintenanceAuthority) => {
    const s = new rt.ContractState();
    s.maintenanceAuthority = authority;
    return bytesToHex(s.serialize());
  };
  const okResponse = (result: unknown) => async () => new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result }), { status: 200, headers: { 'content-type': 'application/json' } });

  it('decodes a renounced (immutable) and an active authority from the serialized state', () => {
    expect(maintenanceFromNodeState(stateHex(new rt.ContractMaintenanceAuthority([], 1, 2n)))).toEqual({ committeeSize: 0, threshold: 1, counter: '2' });
    const vk = rt.signatureVerifyingKey(rt.sampleSigningKey());
    const m = maintenanceFromNodeState(`0x${stateHex(new rt.ContractMaintenanceAuthority([vk], 1, 0n))}`);
    expect(authorityLevel(m)).toBe('controlled');
  });

  it('reports an unknown contract as null and junk as an error', () => {
    expect(maintenanceFromNodeState('')).toBeNull();
    expect(maintenanceFromNodeState(null)).toBeNull();
    expect(() => maintenanceFromNodeState('zz')).toThrow(/not hex/);
    expect(() => maintenanceFromNodeState('00ff')).toThrow();
  });

  it('calls only midnight_contractState with the address and maps failures to "unavailable"', async () => {
    const calls: { url: string; body: unknown }[] = [];
    const ok = await readNodeAuthority(ADDR, {
      url: 'http://node.test',
      mode: 'required',
      fetch: (async (url: string, init: RequestInit) => {
        calls.push({ url, body: JSON.parse(String(init.body)) });
        return okResponse(stateHex(new rt.ContractMaintenanceAuthority([], 1, 1n)))();
      }) as unknown as typeof fetch
    });
    expect(ok).toEqual({ kind: 'read', maintenance: { committeeSize: 0, threshold: 1, counter: '1' } });
    expect(calls).toEqual([{ url: 'http://node.test', body: { jsonrpc: '2.0', id: 1, method: 'midnight_contractState', params: [ADDR] } }]);

    const http = await readNodeAuthority(ADDR, { url: 'http://node.test', mode: 'warn', fetch: (async () => new Response('bad gateway', { status: 502 })) as unknown as typeof fetch });
    expect(http).toEqual({ kind: 'unavailable', reason: 'node HTTP 502', required: false });
    const rpcErr = await readNodeAuthority(ADDR, {
      url: 'http://node.test',
      mode: 'required',
      fetch: (async () => new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, error: { code: -32000, message: 'no such contract' } }), { status: 200 })) as unknown as typeof fetch
    });
    expect(rpcErr).toEqual({ kind: 'unavailable', reason: 'node error: no such contract', required: true });
    const down = await readNodeAuthority(ADDR, { url: 'http://node.test', mode: 'required', fetch: (async () => { throw new Error('fetch failed'); }) as unknown as typeof fetch });
    expect(down).toEqual({ kind: 'unavailable', reason: 'fetch failed', required: true });
    expect(await readNodeAuthority(ADDR, { mode: 'off' })).toEqual({ kind: 'disabled' });
  });
});

describe('admin secret key in the vault', () => {
  it('moves the plaintext admin key into the vault and deletes it', async () => {
    const vault = await unlocked();
    const plain = new MemoryStore();
    await plain.set('admin:sk', JSON.stringify(hex(0x21)));
    expect(await migratePlaintextAdminKey(plain, vault)).toBe(true);
    expect(await plain.get('admin:sk')).toBeNull();
    expect(await loadAdminKey(vault)).toBe(hex(0x21));
  });

  it('keeps the vault key when the plaintext one differs (old one goes to history)', async () => {
    const vault = await unlocked();
    await saveAdminKey(vault, hex(0x22));
    const plain = new MemoryStore();
    await plain.set('admin:sk', JSON.stringify(hex(0x23)));
    await migratePlaintextAdminKey(plain, vault);
    expect(await loadAdminKey(vault)).toBe(hex(0x22));
    expect((await vault.load('_admin')).adminKeyHistory?.map((h) => h.key)).toEqual([hex(0x23)]);
    expect(await plain.get('admin:sk')).toBeNull();
  });

  it('refuses to save while locked and returns null when locked', async () => {
    const vault = new EncryptedVault(new MemoryStore());
    await expect(saveAdminKey(vault, hex(1))).rejects.toThrow(/Unlock the vault/);
    expect(await loadAdminKey(vault)).toBeNull();
  });
});
