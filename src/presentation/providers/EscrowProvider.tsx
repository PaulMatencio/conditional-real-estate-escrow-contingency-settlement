'use client';
/**
 * Party session (Phase 2): which escrow, which mode (Wallet / Simulator, FR-WALLET-04), the unlocked encrypted vault
 * holding role keys, terms and attestations, the live public view, and one `run` entry point for every circuit.
 * Private material is read from the vault per call and never leaves this provider except to the gateway.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { IDENTITY_RECORD, type CallReceipt, type CircuitArgs, type EscrowPartyGateway, type VaultRecord } from '@/application/partyPorts';
import { runPartyAction, finalizeBlockers, trackVault, trackSecondCoin } from '@/application/partyService';
import { createTermsPackage, lenderPackageOf } from '@/application/termsService';
import { deployedMeta, findRoleKey, listDirectory, withPackageMeta, type RoleKeyMatch } from '@/application/escrowDirectory';
import type { DirectoryEntry, EscrowMeta } from '@/domain/escrowMeta';
import { DEFAULT_DECIMALS, toBase } from '@/domain/amount';
import { deployTracker } from '@/application/deployProgress';
import { friendlyMessage } from '@/domain/errors';
import { DEFAULT_TOP_UP_DAYS } from '@/domain/escrow';
import type { EscrowView } from '@/domain/escrowView';
import { bytesToHex } from '@/domain/hex';
import type { PartyCircuit } from '@/domain/lifecycle';
import { PARTY_ROLES, type Caller, type PartyRole } from '@/domain/roles';
import { HttpCaspGateway } from '@/infrastructure/casp/httpCaspGateway';
import { generateRecipientKeyPair } from '@/infrastructure/crypto/aead';
import { generateSecretKey, roleIdHex, secretKeyFromHex } from '@/infrastructure/crypto/identity';
import { termsCrypto } from '@/infrastructure/crypto/termsCrypto';
import { PartyGateway } from '@/infrastructure/gateway/partyGateway';
import { isContractVersionError } from '@/infrastructure/contract/compat';
import { readPublicView } from '@/infrastructure/gateway/publicReader';
import { EscrowSimulator } from '@/infrastructure/simulator/escrowSimulator';
import { migratePlaintextAdminKey, migratePlaintextAuthorityKeys, sharedVault, vaultSignal } from '@/infrastructure/storage/vaultInstance';
import { LocalStorageStore } from '@/infrastructure/storage/kv';
import { sharedTxLog } from '@/infrastructure/storage/txLogStore';
import { networkConfig } from '@/infrastructure/config/network';
import { createWalletProviders, shieldedKeyToHex, type AppProviders } from '@/infrastructure/wallet/providers';
import { activeSink } from '@/application/deployProgress';
import { useApp } from './AppProvider';

export type Mode = 'wallet' | 'simulator';
const CONTRACT_SLOT = 'party:contract';
const MODE_SLOT = 'party:mode';

export interface TimelineEvent {
  at: number;
  round: string;
  status: string;
  circuit?: string;
  txHash?: string;
  role?: string;
}

interface EscrowCtx {
  mode: Mode;
  setMode: (m: Mode) => void;
  contractAddress: string | null;
  setContractAddress: (a: string | null) => Promise<void>;
  // vault
  vaultExists: boolean | null;
  vaultUnlocked: boolean;
  /** Resolves to null on success, or the reason it failed (shown next to the passphrase field). */
  unlockVault: (passphrase: string) => Promise<string | null>;
  lockVault: () => void;
  record: VaultRecord;
  updateRecord: (fn: (r: VaultRecord) => VaultRecord) => Promise<void>;
  /** Same as `updateRecord`, for any escrow of this vault (e.g. importing a package that belongs to another escrow). */
  updateRecordAt: (address: string, fn: (r: VaultRecord) => VaultRecord) => Promise<void>;
  identity: VaultRecord['identity'] | null;
  /** Current envelope key first, then earlier ones (restored from a backup); all are tried when opening envelopes. */
  identities: NonNullable<VaultRecord['identity']>[];
  /** Re-reads the vault (after a restore): envelope identities and the active escrow's record. */
  reloadVault: () => Promise<void>;
  eraseLocal: () => Promise<void>;
  // chain / simulator
  view: EscrowView | null;
  /**
   * Wallet Mode with an escrow loaded but no wallet connected: `view` comes straight from the indexer (read-only, like
   * the Notary portal). Every check works; acting needs a wallet (a transaction pays a fee).
   */
  readOnly: boolean;
  /** Read-only reads: the indexer has not answered for 15 s (midnight-js keeps retrying), or the last read failed. */
  publicRead: { slow: boolean; error: string | null };
  /**
   * The current escrow was deployed with another build of the contract (CLAUDE.md "Contract updates must not break
   * the dApp"): the reason, shown as a banner with Archive. Null when the escrow is readable by this build.
   */
  incompatible: string | null;
  now: bigint;
  refresh: () => Promise<void>;
  gateway: () => Promise<EscrowPartyGateway>;
  run: <C extends PartyCircuit>(caller: Caller, circuit: C, args: CircuitArgs[C], role?: PartyRole) => Promise<CallReceipt | undefined>;
  busy: boolean;
  error: string | null;
  setError: (e: string | null) => void;
  notice: string | null;
  setNotice: (n: string | null) => void;
  // keys
  roleKey: (role: PartyRole) => string | null;
  setRoleKey: (role: PartyRole, hex: string | null) => Promise<void>;
  /** A key held in this vault for another escrow whose role id is the one this escrow expects for `role`. */
  findRoleKeyElsewhere: (role: PartyRole) => Promise<RoleKeyMatch | null>;
  // simulator
  sim: EscrowSimulator | null;
  /** `loan`: a loan-financed escrow (contract v2: buyer deposit 40 %, loan 60 %), lender terms stored in the vault too. */
  createSimulation: (opts?: { amount?: string; useCasp?: boolean; loan?: boolean; refundOnLoss?: boolean; coolingOff?: boolean }) => Promise<void>;
  simFinalize: () => Promise<void>;
  setSimTime: (sec: number) => void;
  timeline: TimelineEvent[];
  casp: HttpCaspGateway;
  /** Resolves to the vault coin index found, or throws why it could not be found. */
  trackVaultIndex: (depositTxHash?: string) => Promise<string>;
  /** Locate the loan (or top-up) coin's index, from its deposit transaction (found on-chain when no hash is given). */
  trackSecondIndex: (depositTxHash?: string) => Promise<string>;
  /** Save a payee's shielded encryption public key (hex or mn_shield-epk_…) under its committed coin key. */
  setPayeeEncryptionKey: (coinKey: string, encryptionKey: string) => Promise<void>;
  /** The connected wallet's own shielded encryption public key (hex), to give to whoever pays it. */
  myEncryptionKey: () => Promise<string | null>;
  // escrow directory (the vault is the registry)
  /** Every escrow this vault holds a record for, with its name and the roles held here. Empty while locked. */
  directory: DirectoryEntry[];
  refreshDirectory: () => Promise<void>;
  /** Opens an escrow on every page (party pages and the admin console). */
  switchEscrow: (address: string) => Promise<void>;
  /** Changes one escrow's directory metadata (rename, archive, cached status). */
  saveMeta: (address: string, fn: (m: EscrowMeta | undefined) => EscrowMeta | undefined) => Promise<void>;
}

const Ctx = createContext<EscrowCtx | null>(null);
export const useEscrow = (): EscrowCtx => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useEscrow must be used inside <EscrowProvider>');
  return c;
};

export function EscrowProvider({ children }: { children: ReactNode }) {
  const { connector, loadContract: adminLoadContract, contractAddress: adminAddress } = useApp();
  const session = connector.status === 'connected' ? connector.session : null;
  const prefs = useMemo(() => new LocalStorageStore('escrow'), []);
  const vault = useMemo(() => sharedVault(), []);
  const casp = useMemo(() => new HttpCaspGateway(), []);

  const [mode, setModeState] = useState<Mode>('wallet');
  const [contractAddress, setAddr] = useState<string | null>(null);
  const [vaultExists, setVaultExists] = useState<boolean | null>(null);
  const [vaultUnlocked, setUnlocked] = useState(false);
  const [record, setRecord] = useState<VaultRecord>({});
  /** Latest record for callbacks that must not re-run when it changes (e.g. the recorded contract version). */
  const recordRef = useRef<VaultRecord>(record);
  recordRef.current = record;
  const [identity, setIdentity] = useState<VaultRecord['identity'] | null>(null);
  const [identityHistory, setIdentityHistory] = useState<NonNullable<VaultRecord['identity']>[]>([]);
  const [view, setView] = useState<EscrowView | null>(null);
  const [now, setNow] = useState<bigint>(BigInt(Math.floor(Date.now() / 1000)));
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sim, setSim] = useState<EscrowSimulator | null>(null);
  const [timeline, setTimeline] = useState<TimelineEvent[]>([]);
  const providersRef = useRef<AppProviders | null>(null);
  const gwRef = useRef<PartyGateway | null>(null);
  const lastRound = useRef<string | null>(null);
  const simVersion = useSyncExternalStore(
    useCallback((fn: () => void) => (sim ? sim.subscribe(fn) : () => {}), [sim]),
    () => (sim ? `${sim.log.length}:${sim.time}` : ''),
    () => ''
  );

  useEffect(() => {
    void (async () => {
      const m = (await prefs.get(MODE_SLOT)) as Mode | null;
      if (m === 'wallet' || m === 'simulator') setModeState(m);
      setAddr(await prefs.get(CONTRACT_SLOT));
      setVaultExists(await vault.exists());
    })();
  }, [prefs, vault]);

  useEffect(() => {
    providersRef.current = null;
    gwRef.current = null;
  }, [session, contractAddress]);

  const setMode = useCallback(
    (m: Mode) => {
      setModeState(m);
      setView(null);
      void prefs.set(MODE_SLOT, m);
    },
    [prefs]
  );

  const activeAddress = mode === 'simulator' ? (sim?.contractAddress ?? null) : contractAddress;

  const setContractAddress = useCallback(
    async (a: string | null) => {
      const addr = a ? a.trim().toLowerCase().replace(/^0x/, '') : null;
      if (addr && !/^[0-9a-f]{64}$/.test(addr)) throw new Error('Contract address must be 64 hex characters.');
      gwRef.current = null;
      setView(null);
      setTimeline([]);
      lastRound.current = null;
      if (addr) await prefs.set(CONTRACT_SLOT, addr);
      else await prefs.remove(CONTRACT_SLOT);
      setAddr(addr);
    },
    [prefs]
  );

  // Vault record for the active escrow. Every write bumps `recordSeq`, so a load that started before a write (e.g. the
  // escrow just deployed, opened while its name is being saved) can never overwrite the newer record.
  const activeRef = useRef<string | null>(null);
  activeRef.current = activeAddress;
  const recordSeq = useRef(0);
  useEffect(() => {
    const seq = ++recordSeq.current;
    if (!vaultUnlocked || !activeAddress) return setRecord({});
    void vault.load(activeAddress).then(
      (r) => seq === recordSeq.current && setRecord(r),
      (e) => setError(String(e.message))
    );
  }, [vault, vaultUnlocked, activeAddress]);

  const updateRecordAt = useCallback(
    async (address: string, fn: (r: VaultRecord) => VaultRecord) => {
      if (!vault.unlocked) throw new Error('Unlock the vault first.');
      // A package that carries a name (label, test case) names the escrow in this vault too, unless renamed here.
      const next = withPackageMeta(fn(await vault.load(address)), Date.now());
      await vault.save(address, next);
      // Compared with the escrow active NOW (a ref): the caller may switch to `address` right after.
      if (address === activeRef.current) {
        recordSeq.current++;
        setRecord(next);
      }
      setDirTick((n) => n + 1);
    },
    [vault]
  );

  const updateRecord = useCallback(
    async (fn: (r: VaultRecord) => VaultRecord) => {
      if (!activeAddress) throw new Error('Load an escrow first.');
      await updateRecordAt(activeAddress, fn);
    },
    [activeAddress, updateRecordAt]
  );

  // ------------------------------------------------------------------ escrow directory
  const [directory, setDirectory] = useState<DirectoryEntry[]>([]);
  const [dirTick, setDirTick] = useState(0);
  const refreshDirectory = useCallback(async () => {
    setDirectory(vault.unlocked ? await listDirectory(vault).catch(() => []) : []);
  }, [vault]);
  useEffect(() => {
    void refreshDirectory();
  }, [refreshDirectory, vaultUnlocked, activeAddress, dirTick]);
  useEffect(() => vaultSignal.subscribe(() => setDirTick((n) => n + 1)), []);

  const saveMeta = useCallback(
    async (address: string, fn: (m: EscrowMeta | undefined) => EscrowMeta | undefined) => {
      if (!vault.unlocked) throw new Error('Unlock the vault first.');
      const r = await vault.load(address);
      const meta = fn(r.meta);
      if (meta === r.meta) return;
      const next = { ...r, meta };
      await vault.save(address, next);
      // Compared with the escrow active NOW (a ref), not when this callback was created: right after a deploy the
      // address changes between the two.
      if (address === activeRef.current) {
        recordSeq.current++;
        setRecord(next);
      }
      setDirTick((n) => n + 1);
    },
    [vault]
  );

  const unlockVault = useCallback(
    async (passphrase: string) => {
      try {
        await vault.unlock(passphrase);
        setVaultExists(true);
        let id = (await vault.load(IDENTITY_RECORD)).identity;
        if (!id) {
          try {
            id = await generateRecipientKeyPair();
            await vault.save(IDENTITY_RECORD, { identity: id });
          } catch {
            id = undefined; // X25519 unavailable in this browser: envelopes disabled, passphrase backups still work
          }
        }
        setIdentity(id ?? null);
        setIdentityHistory((await vault.load(IDENTITY_RECORD)).identityHistory ?? []);
        // Earlier versions kept the contract authority key in plain localStorage: move it into the vault, then delete it.
        const moved = await migratePlaintextAuthorityKeys(prefs, vault).catch(() => 0);
        const adminMoved = await migratePlaintextAdminKey(prefs, vault).catch(() => false);
        const notes = [
          moved ? `${moved} contract authority key(s)` : null,
          adminMoved ? 'the admin secret key' : null
        ].filter(Boolean);
        if (notes.length) setNotice(`Moved ${notes.join(' and ')} from plain browser storage into the encrypted vault.`);
        setUnlocked(true);
        vaultSignal.emit();
        return null;
      } catch (e) {
        vault.lock();
        return (e as Error).message || String(e);
      }
    },
    [vault, prefs]
  );

  const lockVault = useCallback(() => {
    vault.lock();
    setUnlocked(false);
    vaultSignal.emit();
    setRecord({});
    setIdentity(null);
    setIdentityHistory([]);
  }, [vault]);

  const gateway = useCallback(async (): Promise<EscrowPartyGateway> => {
    if (mode === 'simulator') {
      if (!sim) throw new Error('Create a simulated escrow first.');
      return sim.gateway(record.terms?.terms.buyerPayout ?? null);
    }
    if (!contractAddress) throw new Error('Load an escrow address first.');
    if (!session) throw new Error('Connect a wallet (Lace or 1AM) for Wallet Mode, or switch to Simulator Mode.');
    providersRef.current ??= await createWalletProviders(session, prefs, activeSink);
    gwRef.current ??= new PartyGateway(contractAddress, providersRef.current, session, record.meta?.contractVersion ?? null);
    gwRef.current.setPayeeEncryptionKeys(record.payeeEncryptionKeys ?? {});
    return gwRef.current;
  }, [mode, sim, contractAddress, session, prefs, record.terms, record.meta?.contractVersion, record.payeeEncryptionKeys]);

  const readOnly = mode === 'wallet' && !!contractAddress && !session;
  const [publicRead, setPublicRead] = useState<{ slow: boolean; error: string | null }>({ slow: false, error: null });
  const publicInFlight = useRef(false);
  useEffect(() => setPublicRead({ slow: false, error: null }), [readOnly, contractAddress]);
  const [incompatible, setIncompatible] = useState<string | null>(null);
  useEffect(() => setIncompatible(null), [contractAddress, mode]);

  /** No wallet: the public ledger from the indexer. One read at a time (a dead indexer is retried for a long time). */
  const readPublic = useCallback(async (address: string): Promise<EscrowView | null> => {
    if (publicInFlight.current) return null;
    publicInFlight.current = true;
    const timer = setTimeout(() => setPublicRead((p) => ({ ...p, slow: true })), 15_000);
    try {
      const v = await readPublicView(address, recordRef.current?.meta?.contractVersion);
      setPublicRead({ slow: false, error: null });
      setIncompatible(null);
      return v;
    } catch (e) {
      setPublicRead({ slow: false, error: friendlyMessage(e) });
      if (isContractVersionError(e)) setIncompatible(friendlyMessage(e));
      return null;
    } finally {
      clearTimeout(timer);
      publicInFlight.current = false;
    }
  }, []);

  const refresh = useCallback(async (opts?: { quiet?: boolean }) => {
    try {
      if (mode === 'simulator' && !sim) return;
      if (mode === 'wallet' && !contractAddress) return;
      let v: EscrowView;
      if (mode === 'wallet' && !session) {
        const pv = await readPublic(contractAddress!);
        if (!pv || activeRef.current !== pv.contractAddress) return;
        v = pv;
        setView(v);
        setNow(BigInt(Math.floor(Date.now() / 1000)));
      } else {
        const gw = await gateway();
        v = await gw.readView();
        setView(v);
        setIncompatible(null);
        setNow(await gw.now());
      }
      const round = v.lifecycleRound.toString();
      if (lastRound.current !== round) {
        // FR-AUDIT-01: one entry per lifecycleRound change seen by this browser.
        const last = sim?.log.at(-1);
        setTimeline((t) => [...t, { at: Date.now(), round, status: v.status, circuit: mode === 'simulator' ? last?.circuit : undefined, txHash: mode === 'simulator' ? last?.txHash : undefined }]);
        lastRound.current = round;
      }
    } catch (e) {
      // Another build's escrow: one clear banner (with Archive), whatever triggered the read, and no stale view.
      if (isContractVersionError(e)) {
        setIncompatible(friendlyMessage(e));
        setView(null);
        return;
      }
      // The 15 s background poll stays quiet on a failed read (indexer hiccup, rate limit): the next poll retries and
      // the last good view stays on screen. Reads the user asked for still report the error.
      if (opts?.quiet) console.warn('[escrow] background refresh failed; retrying on the next poll', e);
      else setError(friendlyMessage(e));
    }
  }, [mode, sim, contractAddress, session, gateway, readPublic]);

  useEffect(() => {
    void refresh();
    if (mode !== 'wallet') return;
    const id = setInterval(() => void refresh({ quiet: true }), 15_000);
    return () => clearInterval(id);
  }, [refresh, mode, simVersion]);

  const roleKey = useCallback((role: PartyRole) => record.roleKeys?.[role] ?? null, [record.roleKeys]);

  const findRoleKeyElsewhere = useCallback(
    async (role: PartyRole) => {
      const expected = view?.roles[role];
      if (!expected || !vault.unlocked) return null;
      return findRoleKey(vault, expected, (k) => roleIdHex(secretKeyFromHex(k)), activeRef.current ?? undefined);
    },
    [view, vault]
  );

  const setRoleKey = useCallback(
    async (role: PartyRole, hex: string | null) => {
      if (hex !== null) secretKeyFromHex(hex);
      await updateRecord((r) => {
        const keys = { ...(r.roleKeys ?? {}) };
        const previous = keys[role];
        const next = hex === null ? undefined : hex.trim().toLowerCase().replace(/^0x/, '');
        if (next === undefined) delete keys[role];
        else keys[role] = next;
        // A removed or replaced key is kept in the record's history so it can be put back (Restore removed key).
        const history =
          previous && previous !== next && !(r.roleKeyHistory ?? []).some((h) => h.role === role && h.key === previous)
            ? [...(r.roleKeyHistory ?? []), { role, key: previous, removedAt: Date.now() }]
            : r.roleKeyHistory;
        return { ...r, roleKeys: keys, roleKeyHistory: history };
      });
    },
    [updateRecord]
  );

  const run = useCallback(
    async <C extends PartyCircuit>(caller: Caller, circuit: C, args: CircuitArgs[C], role?: PartyRole): Promise<CallReceipt | undefined> => {
      setError(null);
      // Read-only (no wallet): say so before starting anything, rather than failing half-way in the progress panel.
      if (mode === 'wallet' && !session) {
        setError('Connect a wallet (Lace or 1AM) to do this: every action is a transaction that pays a small DUST fee. Reading the escrow needs no wallet.');
        return undefined;
      }
      setBusy(true);
      deployTracker.start(mode === 'wallet' ? 'wallet' : 'test', undefined, circuit);
      deployTracker.begin('validate');
      try {
        const gw = await gateway();
        const keyRole = role ?? (caller === 'anyone' ? null : caller);
        const hex = keyRole ? (record.roleKeys?.[keyRole] ?? null) : null;
        const out = await runPartyAction(
          { gateway: gw, crypto: termsCrypto, record, secretKey: hex ? secretKeyFromHex(hex) : undefined, txLog: sharedTxLog(), network: gw.mode === 'wallet' ? networkConfig.networkId : 'simulator' },
          caller,
          circuit,
          args
        );
        deployTracker.done('validate');
        if (vault.unlocked && activeAddress) {
          await vault.save(activeAddress, out.record);
          setRecord(out.record);
        }
        deployTracker.succeed({ txHash: out.receipt.txHash });
        await refresh();
        return out.receipt;
      } catch (e) {
        const msg = friendlyMessage(e);
        deployTracker.fail(msg);
        setError(msg);
        if (isContractVersionError(e)) setIncompatible(msg);
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [gateway, record, vault, activeAddress, refresh, mode, session]
  );

  /** Locate button: resolves to the index found, or throws the reason (shown in the Vault tracking card itself). */
  const trackVaultIndex = useCallback(
    async (depositTxHash?: string): Promise<string> => {
      if (mode === 'wallet' && !session) throw new Error('Connect a wallet to locate the vault coin (it reads the coin tree through your wallet\'s providers).');
      const gw = await gateway();
      const hash = depositTxHash?.trim().toLowerCase().replace(/^0x/, '') || undefined;
      const base = hash && record.terms ? { ...record, terms: { ...record.terms, depositTxHash: hash } } : record;
      const next = await trackVault({ gateway: gw, crypto: termsCrypto, record: base }, { strict: true });
      const index = next.terms?.vaultIndex;
      if (index === undefined) throw new Error('Vault index not found. Check the deposit transaction hash, or enter the index the depositor sees.');
      await updateRecord(() => next);
      return index;
    },
    [gateway, record, updateRecord, mode, session]
  );

  const trackSecondIndex = useCallback(
    async (depositTxHash?: string): Promise<string> => {
      if (mode === 'wallet' && !session) throw new Error('Connect a wallet to locate the coin (it reads the coin tree through your wallet\'s providers).');
      if (!view) throw new Error('The escrow is not loaded yet.');
      const kind = view.financing.loanHeld ? 'loan' : view.financing.topUpHeld ? 'topup' : null;
      if (!kind) throw new Error('This escrow holds no loan or top-up coin.');
      const gw = await gateway();
      const hash = depositTxHash?.trim().toLowerCase().replace(/^0x/, '') || undefined;
      const base = hash ? { ...record, secondCoin: { kind, txHash: hash } as NonNullable<typeof record.secondCoin> } : record;
      const next = await trackSecondCoin({ gateway: gw, crypto: termsCrypto, record: base }, view, { strict: true });
      const index = next.secondCoin?.kind === kind ? next.secondCoin.index : undefined;
      if (index === undefined) throw new Error('Coin index not found. Check the deposit transaction hash, or enter the index the depositor sees.');
      await updateRecord(() => next);
      return index;
    },
    [gateway, record, view, updateRecord, mode, session]
  );

  const setPayeeEncryptionKey = useCallback(
    async (coinKey: string, encryptionKey: string): Promise<void> => {
      const hex = shieldedKeyToHex(encryptionKey.trim(), 'encryption', networkConfig.networkId);
      await updateRecord((r) => ({ ...r, payeeEncryptionKeys: { ...r.payeeEncryptionKeys, [coinKey.toLowerCase()]: hex } }));
    },
    [updateRecord]
  );

  const myEncryptionKey = useCallback(async (): Promise<string | null> => {
    if (mode !== 'wallet' || !session) return null;
    const gw = await gateway();
    return gw.walletEncryptionKey ? gw.walletEncryptionKey() : null;
  }, [gateway, mode, session]);

  /** Simulator Mode: a ready-to-use escrow with every role key in the vault and the live CASP simulator whitelisted. */
  const createSimulation = useCallback(
    async (opts: { amount?: string; useCasp?: boolean; loan?: boolean; refundOnLoss?: boolean; coolingOff?: boolean } = {}) => {
      setError(null);
      try {
        if (!vault.unlocked) throw new Error('Unlock the vault first: role keys and terms are kept encrypted.');
        const keys = Object.fromEntries(PARTY_ROLES.map((r) => [r, bytesToHex(generateSecretKey())])) as Record<PartyRole, string>;
        const id = (r: PartyRole) => roleIdHex(secretKeyFromHex(keys[r]));
        const t0 = Math.floor(Date.now() / 1000);
        const color = bytesToHex(generateSecretKey());
        const s = await EscrowSimulator.create({ adminRoleId: id('admin'), buyerRoleId: id('buyer'), sellerRoleId: id('seller'), tokenColor: color, ticker: 'EURe' }, { time: t0 });
        s.logger = sharedTxLog();
        const wallet = session ? await createWalletProviders(session, prefs).then((p) => p.walletProvider.getCoinPublicKey() as unknown as string).catch(() => null) : null;
        // Simulator token: 6 decimals like sEUR / EURe; `amount` is in whole tokens.
        const price = toBase(opts.amount ?? '250000', DEFAULT_DECIMALS).toString();
        const pkg = {
          ...createTermsPackage(termsCrypto, {
            price,
            buyerDeposit: opts.loan ? ((BigInt(price) * 40n) / 100n).toString() : price,
            buyerPayout: wallet ?? bytesToHex(generateSecretKey()),
            sellerPayout: bytesToHex(generateSecretKey()),
            lenderPayout: opts.loan ? bytesToHex(generateSecretKey()) : undefined,
            refundOnLoss: opts.refundOnLoss ?? true,
            // Simulator option: a 10-day cooling-off period with a 1.5 % penalty (off by default, like a real escrow).
            penaltyRate: opts.coolingOff ? '150' : '0',
            coolingOff: !!opts.coolingOff,
            mode: opts.loan ? 'deposited' : 'attested'
          }),
          contractAddress: s.contractAddress,
          escrowColor: color,
          escrowTicker: 'EURe',
          escrowDecimals: DEFAULT_DECIMALS
        };
        const admin = secretKeyFromHex(keys.admin);
        await s.configure(admin, {
          inspector: id('inspector'),
          lender: id('lender'),
          titleAgent: id('titleAgent'),
          resolver: id('resolver'),
          buyerPayoutCommitment: pkg.commitments.buyerPayout,
          sellerPayoutCommitment: pkg.commitments.sellerPayout,
          amountCommitment: pkg.commitments.amount,
          closingDeadline: BigInt(t0 + 30 * 86400),
          disputeDeadline: BigInt(t0 + 45 * 86400),
          kycPolicy: { minKycLevel: 2, maxAmlRiskScore: 30 }
        });
        // v2: a cash deal or a loan deal; the financing commitments are required either way.
        await s.configureFinancing(admin, {
          mode: opts.loan ? 'deposited' : 'attested',
          priceCommitment: pkg.commitments.price,
          lenderShareCommitment: pkg.commitments.lenderShare,
          lenderPayoutCommitment: pkg.commitments.lenderPayout,
          loanTermsCommitment: pkg.commitments.loanTerms,
          loanOfferExpiry: BigInt(t0 + 20 * 86400),
          topUpWindow: BigInt(DEFAULT_TOP_UP_DAYS * 86400),
          coolingOff: BigInt(opts.coolingOff ? 10 * 86400 : 0),
          coolingOffCommitment: pkg.commitments.coolingOff
        });
        if (opts.useCasp !== false) {
          const { keys: issuers } = await casp.issuerKeys();
          for (const k of issuers.filter((i) => i.status === 'active')) await s.addKycIssuer(admin, k.issuerId, k.publicKey);
        }
        // One browser plays every role in Simulator Mode: the lender's package sits in the same vault record.
        const label = `Simulation ${new Date(t0 * 1000).toLocaleString()}: ${opts.loan ? 'loan' : 'cash'}${opts.coolingOff ? ', cooling-off' : ''}`;
        await vault.save(s.contractAddress, {
          terms: pkg,
          roleKeys: keys,
          lenderTerms: opts.loan ? lenderPackageOf(pkg) : undefined,
          meta: deployedMeta({ label, tags: ['simulator', opts.loan ? 'loan' : 'cash', ...(opts.coolingOff ? ['cooling-off'] : [])] }, 'simulator', Date.now(), DEFAULT_DECIMALS)
        });
        setDirTick((n) => n + 1);
        lastRound.current = null;
        setTimeline([]);
        setSim(s);
        setModeState('simulator');
        void prefs.set(MODE_SLOT, 'simulator');
      } catch (e) {
        setError(friendlyMessage(e));
      }
    },
    [vault, session, prefs, casp]
  );

  const simFinalize = useCallback(async () => {
    setError(null);
    try {
      if (!sim) throw new Error('No simulated escrow.');
      const r = await vault.load(sim.contractAddress);
      const blockers = finalizeBlockers(sim.view(), r, termsCrypto, BigInt(sim.time));
      if (blockers.length) throw new Error(blockers.join(' · '));
      await sim.finalize(secretKeyFromHex(r.roleKeys!.admin));
      await refresh();
    } catch (e) {
      setError(friendlyMessage(e));
    }
  }, [sim, vault, refresh]);

  const reloadVault = useCallback(async () => {
    if (!vault.unlocked) return;
    const idRec = await vault.load(IDENTITY_RECORD);
    setIdentity(idRec.identity ?? null);
    setIdentityHistory(idRec.identityHistory ?? []);
    if (activeAddress) setRecord(await vault.load(activeAddress));
    vaultSignal.emit();
  }, [vault, activeAddress]);

  const switchEscrow = useCallback(
    async (address: string) => {
      setError(null);
      const r = vault.unlocked ? await vault.load(address) : {};
      if (r.meta?.network === 'simulator') {
        // A simulation lives in this tab's memory only: it can be reopened only while it still runs.
        if (sim?.contractAddress !== address) throw new Error('This simulation has ended (simulations are not kept across reloads). Archive it, or create a new one.');
        setMode('simulator');
      } else {
        if (mode === 'simulator') setMode('wallet');
        await setContractAddress(address);
        // The admin console follows, so admin and party pages always show the same escrow.
        if (adminAddress !== address) await adminLoadContract(address);
      }
      if (vault.unlocked && r.meta) await saveMeta(address, (m) => (m ? { ...m, lastOpenedAt: Date.now() } : m));
    },
    [vault, sim, mode, setMode, setContractAddress, adminAddress, adminLoadContract, saveMeta]
  );

  const eraseLocal = useCallback(async () => {
    if (!activeAddress) return;
    await vault.erase(activeAddress);
    setRecord({});
  }, [vault, activeAddress]);

  const value: EscrowCtx = {
    mode,
    setMode,
    contractAddress: activeAddress,
    setContractAddress,
    vaultExists,
    vaultUnlocked,
    unlockVault,
    lockVault,
    record,
    updateRecord,
    updateRecordAt,
    identity,
    identities: [...(identity ? [identity] : []), ...identityHistory],
    reloadVault,
    eraseLocal,
    view,
    readOnly,
    publicRead,
    incompatible,
    now,
    refresh,
    gateway,
    run,
    busy,
    error,
    setError,
    notice,
    setNotice,
    roleKey,
    findRoleKeyElsewhere,
    setRoleKey,
    sim,
    createSimulation,
    simFinalize,
    setSimTime: (sec) => sim?.setTime(sec),
    timeline,
    casp,
    trackVaultIndex,
    trackSecondIndex,
    setPayeeEncryptionKey,
    myEncryptionKey,
    directory,
    refreshDirectory,
    switchEscrow,
    saveMeta
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
