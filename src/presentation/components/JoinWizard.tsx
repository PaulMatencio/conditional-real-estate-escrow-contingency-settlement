'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Circle, RefreshCw } from 'lucide-react';
import { manualMeta, renameMeta, type RoleKeyMatch } from '@/application/escrowDirectory';
import { checkTermsAgainstLedger } from '@/application/termsService';
import { LABEL_MAX, displayLabel } from '@/domain/escrowMeta';
import { shortHex } from '@/domain/hex';
import { PARTY_ROLES, ROLE_SLUG, type PartyRole } from '@/domain/roles';
import { networkConfig } from '@/infrastructure/config/network';
import { roleIdHex, secretKeyFromHex } from '@/infrastructure/crypto/identity';
import { termsCrypto } from '@/infrastructure/crypto/termsCrypto';
import { useEscrow } from '../providers/EscrowProvider';
import { useT, type MessageKey } from '../i18n';
import { Alert, Badge, Card, Field } from './ui';
import { RoleKeyCard, VaultGate } from './party/PartySetup';
import { TermsPanel } from './party/TermsPanel';
import { LenderTermsCard } from './party/LenderPanel';
import { CustodianCard } from './notary/CustodianCard';

type JoinRole = Exclude<PartyRole, 'admin'>;
/** The notary and the compliance officer hold no on-chain role key: they read the escrow publicly. */
type Observer = 'notary' | 'compliance';
type Target = JoinRole | Observer;
const JOIN_ROLES = PARTY_ROLES.filter((r): r is JoinRole => r !== 'admin');
const OBSERVERS: Observer[] = ['notary', 'compliance'];
const isObserver = (x: Target): x is Observer => x === 'notary' || x === 'compliance';

const Mark = ({ ok }: { ok: boolean }) => (ok ? <CheckCircle2 size={16} className="text-ok" aria-hidden /> : <Circle size={16} className="text-slate-500" aria-hidden />);

/**
 * One place to set this browser up for a role: unlock the vault, open the escrow (and name it locally), then what the
 * role needs: a role key and private package for the parties; the optional custodian copy for the notary; the CASP
 * connection for the compliance officer. It composes the cards the role pages already use, so keys and packages are
 * handled exactly as there.
 */
export function JoinWizard() {
  const { t } = useT();
  const { vaultUnlocked, mode, setMode, contractAddress, setContractAddress, view, record, roleKey, setRoleKey, findRoleKeyElsewhere, directory, saveMeta, casp } = useEscrow();
  const [addr, setAddr] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [target, setTarget] = useState<Target>('buyer');
  const [found, setFound] = useState<Partial<Record<JoinRole, RoleKeyMatch>>>({});
  const [name, setName] = useState('');
  const [caspState, setCaspState] = useState<{ ok: boolean; text: string } | null>(null);
  const targetName = (x: Target) => t(isObserver(x) ? (`nav.${x}` as MessageKey) : (`nav.${ROLE_SLUG[x]}` as MessageKey));
  const observer = isObserver(target);
  const role: JoinRole | null = isObserver(target) ? null : target;
  const entry = directory.find((e) => e.address === contractAddress);

  useEffect(() => {
    if (mode === 'wallet' && contractAddress) setAddr(contractAddress);
  }, [mode, contractAddress]);
  useEffect(() => setName(entry?.meta?.label ?? ''), [entry?.meta?.label, contractAddress]);

  // Roles this escrow expects whose key this vault holds for another escrow (same role id): offered in one click.
  const expectedSig = view ? JOIN_ROLES.map((r) => view.roles[r] ?? '').join(',') : '';
  useEffect(() => {
    let live = true;
    setFound({});
    if (!vaultUnlocked || !expectedSig) return;
    for (const r of JOIN_ROLES) {
      if (roleKey(r) || !view?.roles[r]) continue;
      void findRoleKeyElsewhere(r).then(
        (m) => live && m && setFound((f) => ({ ...f, [r]: m })),
        () => undefined
      );
    }
    return () => {
      live = false;
    };
    // `view` itself is a new object on every refresh; its role ids (expectedSig) are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vaultUnlocked, expectedSig, roleKey, findRoleKeyElsewhere]);

  const checkCasp = useCallback(async () => {
    try {
      const h = await casp.health();
      setCaspState({ ok: true, text: `${h.casp}${h.testOnly ? ' (TEST)' : ''}` });
    } catch (e) {
      setCaspState({ ok: false, text: (e as Error).message });
    }
  }, [casp]);
  useEffect(() => {
    if (target === 'compliance') void checkCasp();
  }, [target, checkCasp]);

  const attach = async () => {
    const a = addr.trim().toLowerCase().replace(/^0x/, '');
    if (!/^[0-9a-f]{64}$/.test(a)) return setErr(t('dir.badAddress'));
    try {
      await setContractAddress(a);
      // A vault record, so the escrow is listed in the switcher and can be named (names are local, never on chain).
      if (vaultUnlocked) await saveMeta(a, (m) => m ?? manualMeta(networkConfig.networkId, Date.now()));
      setErr(null);
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const saveName = () => {
    if (!contractAddress) return;
    void saveMeta(contractAddress, (m) => renameMeta(m ?? manualMeta(networkConfig.networkId, Date.now()), { label: name }, Date.now())).then(
      () => setErr(null),
      (e) => setErr((e as Error).message)
    );
  };

  const escrowOpen = !!contractAddress && !!view;
  const keyHex = role ? roleKey(role) : null;
  const keyId = keyHex ? roleIdHex(secretKeyFromHex(keyHex)) : null;
  const keyOk = !!role && !!keyId && keyId === (view?.roles[role] ?? null);
  const needsTerms = role === 'buyer' || role === 'seller' || role === 'resolver';
  const loanLender = role === 'lender' && view?.financing.mode === 'Deposited';
  const packageOk = needsTerms ? !!(record.terms && view && checkTermsAgainstLedger(termsCrypto, record.terms, view).ok) : loanLender ? !!record.lenderTerms : true;
  const hasCustody = !!entry?.roles.includes('custodian');
  // Parties need key + package; the notary and compliance officer only need the escrow open (the rest is optional).
  const ready = observer ? escrowOpen : vaultUnlocked && escrowOpen && keyOk && packageOk;
  const showFlow = vaultUnlocked || observer;

  const steps: [MessageKey, boolean][] = observer
    ? [
        ['join.step.vault', vaultUnlocked],
        ['join.step.escrow', escrowOpen],
        [target === 'notary' ? 'join.step.custody' : 'join.step.casp', target === 'notary' ? hasCustody : !!caspState?.ok],
        ['join.step.done', ready]
      ]
    : [
        ['join.step.vault', vaultUnlocked],
        ['join.step.escrow', escrowOpen],
        ['join.step.role', keyOk],
        ['join.step.package', escrowOpen && keyOk && packageOk],
        ['join.step.done', ready]
      ];

  return (
    <main id="main" className="mx-auto max-w-3xl space-y-4 px-4 py-6">
      <div>
        <h1 className="text-2xl font-semibold text-white">{t('join.title')}</h1>
        <p className="text-sm text-slate-400">{t('join.subtitle')}</p>
      </div>
      <Card>
        <Field label={t('join.pickRole')} htmlFor="join-role">
          <select id="join-role" className="input" value={target} onChange={(e) => setTarget(e.target.value as Target)}>
            {[...JOIN_ROLES, ...OBSERVERS].map((x) => (
              <option key={x} value={x}>
                {targetName(x)}
              </option>
            ))}
          </select>
        </Field>
      </Card>
      <ol className="flex flex-wrap gap-2" aria-label={t('join.title')}>
        {steps.map(([k, ok], i) => (
          <li key={k}>
            <Badge tone={ok ? 'ok' : 'muted'}>
              {i + 1}. {t(k)}
            </Badge>
          </li>
        ))}
      </ol>

      <VaultGate />
      {observer && !vaultUnlocked && <p className="text-sm text-slate-400">{t('join.vaultOptional')}</p>}

      {showFlow && (
        <>
          <Card title={t('join.step.escrow')} icon={<Mark ok={escrowOpen} />}>
            {mode === 'simulator' ? (
              <Alert tone="warn">
                {t('join.needWallet')}{' '}
                <button type="button" className="btn-ghost ml-2 !px-2 !py-1 text-xs" onClick={() => setMode('wallet')}>
                  {t('party.mode.wallet')}
                </button>
              </Alert>
            ) : (
              <Field label={t('contract.address')} htmlFor="join-addr">
                <div className="flex gap-2">
                  <input id="join-addr" className="input mono" value={addr} onChange={(e) => setAddr(e.target.value)} spellCheck={false} />
                  <button type="button" className="btn-primary" onClick={() => void attach()}>
                    {t('contract.attachBtn')}
                  </button>
                </div>
              </Field>
            )}
            {escrowOpen && vaultUnlocked && (
              <div className="mt-3">
                <Field label={t('join.escrowName')} hint={t('join.escrowNameHint')} htmlFor="join-name">
                  <div className="flex gap-2">
                    <input id="join-name" className="input" maxLength={LABEL_MAX} value={name} placeholder={displayLabel(contractAddress!, entry?.meta)} onChange={(e) => setName(e.target.value)} />
                    <button type="button" className="btn-ghost" disabled={!name.trim() || name.trim() === (entry?.meta?.label ?? '')} onClick={saveName}>
                      {t('dir.save')}
                    </button>
                  </div>
                </Field>
              </div>
            )}
            {err && (
              <div className="mt-2">
                <Alert tone="bad" onClose={() => setErr(null)}>
                  {err}
                </Alert>
              </div>
            )}
          </Card>

          {target === 'notary' && (
            <Card title={t('join.step.custody')} icon={<Mark ok={hasCustody} />}>
              <p className="mb-3 text-sm text-slate-400">{t('join.notaryHint')}</p>
              {escrowOpen ? <CustodianCard view={view!} /> : <p className="text-sm text-slate-400">{t('party.noEscrow')}</p>}
            </Card>
          )}

          {target === 'compliance' && (
            <Card
              title={t('join.step.casp')}
              icon={<Mark ok={!!caspState?.ok} />}
              actions={
                <button type="button" className="btn-ghost !p-1.5" onClick={() => void checkCasp()} aria-label={t('common.refresh')}>
                  <RefreshCw size={14} />
                </button>
              }
            >
              <p className="mb-3 text-sm text-slate-400">{t('join.caspHint')}</p>
              {caspState && <Alert tone={caspState.ok ? 'ok' : 'warn'}>{caspState.ok ? `${t('casp.connected')}: ${caspState.text}` : caspState.text || t('casp.offline')}</Alert>}
            </Card>
          )}

          {role && vaultUnlocked && (
            <Card title={t('join.step.role')} icon={<Mark ok={keyOk} />}>
              {JOIN_ROLES.map((r) => {
                const m = found[r];
                if (!m || roleKey(r)) return null;
                return (
                  <div key={r} className="mb-3 rounded-xl border border-ok/40 bg-ok/10 px-4 py-3 text-sm text-ok" role="status">
                    <p>
                      {t('roleKey.foundElsewhere')
                        .replace('{role}', targetName(r).toLocaleLowerCase())
                        .replace('{escrow}', `${displayLabel(m.address, m.meta)} (${shortHex(m.address, 6, 4)})`)}
                    </p>
                    <button type="button" className="btn-primary mt-2" onClick={() => void setRoleKey(r, m.key).catch((e) => setErr((e as Error).message))}>
                      {t('roleKey.useFound')} — {targetName(r)}
                    </button>
                  </div>
                );
              })}
              {escrowOpen ? <RoleKeyCard role={role} /> : <p className="text-sm text-slate-400">{t('party.noEscrow')}</p>}
              <p className="mt-3 text-sm text-slate-400">
                {t('join.noKeyYet')}{' '}
                <Link href="/role-id" className="text-accent underline">
                  {t('join.makeKey')}
                </Link>
              </p>
            </Card>
          )}

          {role && vaultUnlocked && escrowOpen && keyOk && (
            <Card title={t('join.step.package')} icon={<Mark ok={packageOk} />}>
              <p className="mb-3 text-sm text-slate-400">{t('join.packageHint')}</p>
              {needsTerms ? <TermsPanel canBackup={false} /> : loanLender ? <LenderTermsCard /> : <Alert tone="ok">{t('join.noPackage')}</Alert>}
            </Card>
          )}

          <Card title={t('join.step.done')} icon={<Mark ok={ready} />}>
            <div className="space-y-2">
              {observer ? (
                <Alert tone="ok">{t('join.keyObserver')}</Alert>
              ) : (
                <>
                  <Alert tone={keyOk ? 'ok' : 'warn'}>{t(keyOk ? 'join.keyOk' : 'join.keyBad')}</Alert>
                  {keyOk && <Alert tone={packageOk ? 'ok' : 'warn'}>{t(packageOk ? 'join.pkgOk' : 'join.pkgPending')}</Alert>}
                </>
              )}
              <Link
                href={target === 'notary' ? (contractAddress ? `/verify/${contractAddress}` : '/verify') : target === 'compliance' ? '/compliance' : `/${ROLE_SLUG[target]}`}
                className={ready ? 'btn-primary' : 'btn-ghost'}
              >
                {t(target === 'notary' ? 'join.openNotary' : target === 'compliance' ? 'join.openCompliance' : 'join.open')}
              </Link>
              {!ready && <p className="text-xs text-slate-500">{t('join.notYet')}</p>}
            </div>
          </Card>
        </>
      )}
    </main>
  );
}
