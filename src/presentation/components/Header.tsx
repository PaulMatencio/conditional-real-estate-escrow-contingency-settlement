'use client';
import Link from 'next/link';
import type { Ref } from 'react';
import { Menu, ShieldCheck } from 'lucide-react';
import { useT } from '../i18n';

/**
 * Mobile top header (< md): hamburger that opens the navigation drawer, and the logo. On md and up the navigation is the
 * persistent left sidebar (layout/Sidebar.tsx) and this bar is hidden.
 */
export function Header({ onOpenMenu, menuRef, menuOpen }: { onOpenMenu: () => void; menuRef?: Ref<HTMLButtonElement>; menuOpen: boolean }) {
  const { t } = useT();
  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b border-midnight-700 bg-midnight-950 px-3 md:hidden">
      <button ref={menuRef} type="button" className="btn-ghost !p-2" onClick={onOpenMenu} aria-label={t('nav.openMenu')} aria-haspopup="dialog" aria-expanded={menuOpen}>
        <Menu size={18} aria-hidden />
      </button>
      <Link href="/" className="flex min-w-0 items-center gap-2 font-semibold text-white">
        <ShieldCheck className="shrink-0 text-accent" aria-hidden />
        <span className="truncate">{t('app.name')}</span>
      </Link>
    </header>
  );
}
