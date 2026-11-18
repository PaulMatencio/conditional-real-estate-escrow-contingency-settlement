'use client';
import { useCallback, useState } from 'react';
import clsx from 'clsx';
import { Activity, LogOut, Moon, Sun, Wallet } from 'lucide-react';
import { shortHex } from '@/domain/hex';
import { useApp } from '../../providers/AppProvider';
import { LOCALES, useT, type Locale } from '../../i18n';
import { Badge } from '../ui';
import { DustBadge } from '../DustCard';
import { HealthModal } from '../HealthModal';
import { WalletModal } from './WalletModal';
import { Tip } from './Tip';
import { useTheme } from './useTheme';
import { ITEM, ITEM_OFF } from './navItems';

/**
 * Pinned to the bottom of the sidebar: wallet (connect / session / disconnect), infrastructure health, language and theme.
 * Expanded: full controls. Rail: icon buttons with tooltips (the language select becomes a code button that cycles).
 */
export function SidebarFooter({ collapsed }: { collapsed: boolean }) {
  const { t, locale, setLocale } = useT();
  const { connector, disconnectWallet } = useApp();
  const [picker, setPicker] = useState(false);
  const [healthOpen, setHealthOpen] = useState(false);
  const closeHealth = useCallback(() => setHealthOpen(false), []);
  const { light, toggle } = useTheme();
  const session = connector.status === 'connected' ? connector.session : null;
  const address = session ? shortHex(session.unshieldedAddress ?? session.networkId, 10, 6) : '';
  const localeIdx = LOCALES.findIndex((l) => l.id === locale);
  const nextLocale = LOCALES[(localeIdx + 1) % LOCALES.length];
  const currentLabel = LOCALES[localeIdx]?.label ?? locale;
  const rail = clsx(ITEM, ITEM_OFF, 'justify-center !px-0');

  return (
    <div className="shrink-0 border-t border-midnight-700 p-3">
      {collapsed ? (
        <div className="flex flex-col gap-1">
          {session ? (
            <>
              <Tip label={`${session.wallet.name} · ${address}`} show>
                <div tabIndex={0} role="img" aria-label={`${session.wallet.name} · ${address}`} className={clsx(rail, 'relative')}>
                  <Wallet size={18} aria-hidden />
                  <span className="absolute right-2 top-1.5 h-2 w-2 rounded-full bg-ok" aria-hidden />
                </div>
              </Tip>
              <Tip label={t('wallet.disconnect')} show>
                <button type="button" className={rail} onClick={disconnectWallet} aria-label={t('wallet.disconnect')}>
                  <LogOut size={18} aria-hidden />
                </button>
              </Tip>
            </>
          ) : (
            <Tip label={t('wallet.connect')} show>
              <button type="button" className={clsx(ITEM, 'justify-center border-transparent bg-accent-strong !px-0 text-white hover:bg-accent')} onClick={() => setPicker(true)} aria-label={t('wallet.connect')}>
                <Wallet size={18} aria-hidden />
              </button>
            </Tip>
          )}
          <Tip label={t('health.title')} show>
            <button type="button" className={rail} onClick={() => setHealthOpen(true)} aria-label={t('health.title')} aria-haspopup="dialog">
              <Activity size={18} aria-hidden />
            </button>
          </Tip>
          <Tip label={`${t('common.language')}: ${currentLabel}`} show>
            <button type="button" className={clsx(rail, 'mono !break-normal uppercase')} onClick={() => setLocale(nextLocale.id as Locale)} aria-label={`${t('common.language')}: ${currentLabel}`}>
              {locale}
            </button>
          </Tip>
          <Tip label={t('common.theme')} show>
            <button type="button" className={rail} onClick={toggle} aria-label={t('common.theme')}>
              {light ? <Moon size={18} aria-hidden /> : <Sun size={18} aria-hidden />}
            </button>
          </Tip>
        </div>
      ) : (
        <div className="space-y-3">
          {session ? (
            <div className="space-y-2 rounded-xl border border-midnight-700 bg-midnight-900/60 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge tone="ok">{session.wallet.name}</Badge>
                <DustBadge />
              </div>
              <div className="mono truncate" title={session.networkId}>
                {address}
              </div>
              <button type="button" className="btn-ghost w-full !py-1.5" onClick={disconnectWallet}>
                <LogOut size={14} aria-hidden /> {t('wallet.disconnect')}
              </button>
            </div>
          ) : (
            <button type="button" className="btn-primary w-full" onClick={() => setPicker(true)}>
              <Wallet size={16} aria-hidden /> {t('wallet.connect')}
            </button>
          )}
          <button type="button" className="btn-ghost w-full !px-2.5 !py-1.5" onClick={() => setHealthOpen(true)} title={t('health.title')} aria-haspopup="dialog">
            <Activity size={14} aria-hidden />
            <span>{t('health.button')}</span>
          </button>
          <div className="flex items-center gap-2">
            <select aria-label={t('common.language')} className="input !py-1.5" value={locale} onChange={(e) => setLocale(e.target.value as Locale)}>
              {LOCALES.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
            <button type="button" className="btn-ghost shrink-0 !p-2" onClick={toggle} aria-label={t('common.theme')}>
              {light ? <Moon size={16} /> : <Sun size={16} />}
            </button>
          </div>
        </div>
      )}
      {picker && <WalletModal onClose={() => setPicker(false)} />}
      {healthOpen && <HealthModal onClose={closeHealth} />}
    </div>
  );
}
