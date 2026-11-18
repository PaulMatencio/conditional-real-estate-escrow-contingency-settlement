'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import clsx from 'clsx';
import { ChevronDown, PanelLeftClose, PanelLeftOpen, ShieldCheck, Users, X, type LucideIcon } from 'lucide-react';
import { useT } from '../../i18n';
import { EscrowSwitcher } from '../EscrowSwitcher';
import { SidebarFooter } from './SidebarFooter';
import { Tip } from './Tip';
import { ITEM, ITEM_OFF, ITEM_ON, NAV_AFTER_PARTIES, NAV_BEFORE_PARTIES, PARTY_ROUTES, isActive, isPartyPath, type NavLinkDef } from './navItems';

interface ItemProps {
  href: string;
  label: string;
  icon?: LucideIcon;
  collapsed: boolean;
  nested?: boolean;
  onNavigate?: () => void;
}

function NavItem({ href, label, icon: Icon, collapsed, nested, onNavigate }: ItemProps) {
  const path = usePathname() ?? '/';
  const active = isActive(path, href);
  return (
    <Tip label={label} show={collapsed}>
      <Link
        href={href}
        onClick={onNavigate}
        aria-current={active ? 'page' : undefined}
        aria-label={collapsed ? label : undefined}
        className={clsx(ITEM, active ? ITEM_ON : ITEM_OFF, collapsed && 'justify-center !px-0', nested && '!py-1.5 !pl-10')}
      >
        {Icon && <Icon size={18} aria-hidden className="shrink-0" />}
        {!collapsed && <span className="truncate">{label}</span>}
      </Link>
    </Tip>
  );
}

/** "Parties": an expandable group (auto-open on a party route); in the rail, an icon that opens a flyout list. */
function PartiesGroup({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const { t } = useT();
  const path = usePathname() ?? '/';
  const partyActive = isPartyPath(path);
  const [open, setOpen] = useState(partyActive);
  const [fly, setFly] = useState<{ top: number; left: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (partyActive) setOpen(true);
    setFly(null);
  }, [path, partyActive]);
  useEffect(() => {
    if (!fly) return;
    const onDown = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setFly(null);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setFly(null);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [fly]);
  useEffect(() => {
    if (!collapsed) setFly(null);
  }, [collapsed]);

  const label = t('nav.parties');
  if (collapsed) {
    return (
      <div ref={box}>
        <Tip label={label} show={!fly}>
          <button
            ref={btn}
            type="button"
            aria-haspopup="menu"
            aria-expanded={!!fly}
            aria-label={label}
            className={clsx(ITEM, partyActive ? ITEM_ON : ITEM_OFF, 'justify-center !px-0')}
            onClick={() => {
              const r = btn.current?.getBoundingClientRect();
              setFly(fly || !r ? null : { top: r.top, left: r.right + 8 });
            }}
          >
            <Users size={18} aria-hidden />
          </button>
        </Tip>
        {fly && (
          <div role="menu" aria-label={label} style={{ top: fly.top, left: fly.left }} className="fixed z-[60] grid min-w-44 gap-1 rounded-xl border border-midnight-700 bg-midnight-900 p-2 shadow-glow">
            {PARTY_ROUTES.map((p) => (
              <Link
                key={p.slug}
                role="menuitem"
                href={`/${p.slug}`}
                onClick={onNavigate}
                aria-current={isActive(path, `/${p.slug}`) ? 'page' : undefined}
                className={clsx('rounded-lg px-2 py-1 text-sm hover:bg-midnight-800', isActive(path, `/${p.slug}`) && 'bg-accent/10 text-white')}
              >
                {t(p.key)}
              </Link>
            ))}
          </div>
        )}
      </div>
    );
  }
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="nav-parties"
        onClick={() => setOpen(!open)}
        className={clsx(ITEM, ITEM_OFF, partyActive && '!text-white')}
      >
        <Users size={18} aria-hidden className="shrink-0" />
        <span className="flex-1 truncate text-left">{label}</span>
        <ChevronDown size={14} aria-hidden className={clsx('shrink-0 transition', open && 'rotate-180')} />
      </button>
      {open && (
        <ul id="nav-parties" className="mt-1 space-y-1">
          {PARTY_ROUTES.map((p) => (
            <li key={p.slug}>
              <NavItem href={`/${p.slug}`} label={t(p.key)} collapsed={false} nested onNavigate={onNavigate} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface SidebarProps {
  collapsed: boolean;
  /** Desktop only: shows the collapse / expand button. */
  onToggleCollapse?: () => void;
  /** Mobile drawer: called after a link is followed. */
  onNavigate?: () => void;
  /** Mobile drawer: shows a close button next to the logo. */
  onClose?: () => void;
}

/** Logo, escrow switcher, navigation and the pinned account / settings block. Used by the desktop sidebar and the drawer. */
export function Sidebar({ collapsed, onToggleCollapse, onNavigate, onClose }: SidebarProps) {
  const { t } = useT();
  const links = (defs: NavLinkDef[]) => defs.map((d) => <NavItem key={d.href} href={d.href} label={t(d.key)} icon={d.icon} collapsed={collapsed} onNavigate={onNavigate} />);
  return (
    <div className="flex h-full min-h-0 flex-col bg-midnight-950">
      <div className={clsx('flex h-14 shrink-0 items-center border-b border-midnight-700', collapsed ? 'justify-center' : 'justify-between gap-2 px-4')}>
        <Link href="/" onClick={onNavigate} aria-label={collapsed ? t('app.name') : undefined} className="flex min-w-0 items-center gap-2 font-semibold text-white">
          <ShieldCheck className="shrink-0 text-accent" aria-hidden />
          {!collapsed && <span className="truncate">{t('app.name')}</span>}
        </Link>
        {onClose && (
          <button type="button" className="btn-ghost !p-1.5" onClick={onClose} aria-label={t('nav.closeMenu')}>
            <X size={16} />
          </button>
        )}
      </div>
      <div className="shrink-0 px-3 pt-3">
        <EscrowSwitcher compact={collapsed} />
      </div>
      <nav aria-label="Primary" className="min-h-0 flex-1 space-y-1 overflow-y-auto overflow-x-hidden p-3">
        {links(NAV_BEFORE_PARTIES)}
        <PartiesGroup collapsed={collapsed} onNavigate={onNavigate} />
        {links(NAV_AFTER_PARTIES)}
      </nav>
      <SidebarFooter collapsed={collapsed} />
      {onToggleCollapse && (
        <div className="shrink-0 border-t border-midnight-700 p-3">
          <Tip label={t('nav.expand')} show={collapsed}>
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-expanded={!collapsed}
              aria-label={collapsed ? t('nav.expand') : t('nav.collapse')}
              className={clsx(ITEM, ITEM_OFF, collapsed && 'justify-center !px-0')}
            >
              {collapsed ? (
                <PanelLeftOpen size={18} aria-hidden />
              ) : (
                <>
                  <PanelLeftClose size={18} aria-hidden className="shrink-0" />
                  <span className="truncate">{t('nav.collapse')}</span>
                </>
              )}
            </button>
          </Tip>
        </div>
      )}
    </div>
  );
}
