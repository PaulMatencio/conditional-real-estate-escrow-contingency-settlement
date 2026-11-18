'use client';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Wallet, X } from 'lucide-react';
import { KNOWN_WALLETS } from '@/infrastructure/wallet/connector';
import { useApp } from '../../providers/AppProvider';
import { useT } from '../../i18n';
import { Spinner } from '../ui';

export function WalletModal({ onClose }: { onClose: () => void }) {
  const { t } = useT();
  const { wallets, connectWallet, connector, rescanWallets } = useApp();
  const connecting = connector.status === 'connecting';
  useEffect(() => {
    void rescanWallets(); // extensions can inject late
  }, [rescanWallets]);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center" role="dialog" aria-modal="true" aria-label={t('wallet.choose')}>
      <div className="card w-full max-w-md">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">{t('wallet.choose')}</h2>
          <button type="button" onClick={onClose} aria-label={t('common.close')} className="btn-ghost !p-1.5">
            <X size={16} />
          </button>
        </div>
        <ul className="space-y-2">
          {KNOWN_WALLETS.map((k) => {
            const found = wallets.find((w) => w.known === k.id);
            return (
              <li key={k.id} className="flex items-center gap-3 rounded-xl border border-midnight-700 bg-midnight-900/60 p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {found?.icon ? <img src={found.icon} alt="" className="h-8 w-8 rounded" /> : <Wallet className="text-slate-500" />}
                <div className="flex-1">
                  <div className="font-medium text-white">{k.label}</div>
                  <div className="text-xs text-slate-400">{found ? t('wallet.detected') : t('wallet.notInstalled')}</div>
                </div>
                {found ? (
                  <button type="button" className="btn-primary" disabled={connecting} onClick={async () => (await connectWallet(found.key), onClose())}>
                    {connecting ? <Spinner /> : t('wallet.connect')}
                  </button>
                ) : (
                  <a className="btn-ghost" href={k.installUrl} target="_blank" rel="noopener noreferrer">
                    {t('wallet.install')}
                  </a>
                )}
              </li>
            );
          })}
        </ul>
        {wallets.length === 0 && <p className="mt-3 text-sm text-slate-400">{t('wallet.notFound')}</p>}
      </div>
    </div>,
    document.body
  );
}
