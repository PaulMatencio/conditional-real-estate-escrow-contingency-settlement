'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Archive, UserPlus } from 'lucide-react';
import { isArchivedEscrow } from '@/application/escrowDirectory';
import { displayLabel } from '@/domain/escrowMeta';
import { shortHex } from '@/domain/hex';
import { isAttestorRole } from '@/domain/assignment';
import { PARTY_ROLES, ROLE_SLUG, type PartyRole } from '@/domain/roles';
import { useEscrow } from '../../providers/EscrowProvider';
import { useT, type MessageKey } from '../../i18n';
import { Alert, Badge, Card, Field, Mono } from '../ui';

type PageRole = Exclude<PartyRole, 'admin'>;
const PAGE_ROLES = PARTY_ROLES.filter((r): r is PageRole => r !== 'admin');

/**
 * What a role page shows once its escrow is archived: the role (changeable, so a former buyer can join the next escrow
 * as the seller and the reverse), the escrow archive to open one from, and the way to join a new escrow. The address
 * field to load one is the page's ModeBar.
 */
export function OpenEscrowCard({ role }: { role: PageRole }) {
  const { t } = useT();
  const router = useRouter();
  const { directory, contractAddress, setContractAddress, saveMeta, mode, identity } = useEscrow();
  const [err, setErr] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const roleName = (r: PageRole) => t(`nav.${ROLE_SLUG[r]}` as MessageKey);
  const archive = directory.filter((e) => e.meta?.archived).sort((a, b) => (b.meta?.lastOpenedAt ?? 0) - (a.meta?.lastOpenedAt ?? 0));

  // Opening an archived escrow takes it out of the archive: its page is then the full page again.
  const open = async (address: string) => {
    setOpening(address);
    setErr(null);
    try {
      await saveMeta(address, (m) => (m ? { ...m, archived: false, lastOpenedAt: Date.now() } : m));
      await setContractAddress(address);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setOpening(null);
    }
  };

  return (
    <>
      <Card title={t('archived.roleTitle')}>
        <Field label={t('archived.roleLabel')} htmlFor="archived-role" hint={t('archived.roleHint')}>
          <select id="archived-role" className="input !w-auto" value={role} onChange={(e) => router.push(`/${ROLE_SLUG[e.target.value as PageRole]}`)}>
            {PAGE_ROLES.map((r) => (
              <option key={r} value={r}>
                {roleName(r)}
              </option>
            ))}
          </select>
        </Field>
        {/* The envelope key must stay reachable here: the admin needs it to seal the next escrow's terms for this browser. */}
        {isAttestorRole(role) ? null : identity ? (
          <Field label={t('terms.myEnvelopeKey')} hint={t('terms.myEnvelopeKeyHint')}>
            <Mono value={identity.publicKey} />
          </Field>
        ) : (
          <Alert tone="warn">{t('terms.noIdentity')}</Alert>
        )}
        <Link href="/join" className="btn-ghost inline-flex items-center gap-2">
          <UserPlus size={16} aria-hidden /> {t('archived.join')}
        </Link>
      </Card>
      {mode === 'wallet' && (
        <Card title={t('archived.archive')} icon={<Archive size={16} aria-hidden />}>
          <p className="mb-2 text-xs text-slate-500">{t('archived.archiveHint')}</p>
          {err && (
            <div className="mb-2">
              <Alert tone="bad" onClose={() => setErr(null)}>
                {err}
              </Alert>
            </div>
          )}
          {archive.length === 0 ? (
            <p className="text-sm text-slate-500">{t('archived.none')}</p>
          ) : (
            <ul className="divide-y divide-midnight-700">
              {archive.map((e) => (
                <li key={e.address} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                  <span className="font-medium text-white">{displayLabel(e.address, e.meta)}</span>
                  <span className="mono text-xs text-slate-500">{shortHex(e.address, 6, 4)}</span>
                  {isArchivedEscrow([e], contractAddress) && <Badge tone="muted">{t('archived.current')}</Badge>}
                  {e.meta?.lastStatus && <Badge tone="muted">{e.meta.lastStatus}</Badge>}
                  {e.roles.length > 0 && <span className="text-xs text-slate-500">{e.roles.join(', ')}</span>}
                  <span className="flex-1" />
                  <button type="button" className="btn-ghost" disabled={opening !== null} onClick={() => void open(e.address)}>
                    {t('archived.open')}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </>
  );
}
