'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import clsx from 'clsx';
import { ChevronDown, PanelLeftClose, PanelLeftOpen, ShieldCheck, Users, X } from 'lucide-react';
import { useT } from '../../i18n';
import { EscrowSwitcher } from '../EscrowSwitcher';
import { SidebarFooter } from './SidebarFooter';
import { Tip } from './Tip';
import { useHeldRoles } from './useHeldRoles';
import { ADMIN_LINK, ITEM, ITEM_OFF, ITEM_ON, NAV_AFTER_PARTIES, NAV_TOP, PARTY_LINKS, isActive, type NavLinkDef } from './navItems';

interface ItemProps {
  def: NavLinkDef;
  collapsed: boolean;
  nested?: boolean;
  onNavigate?: () => void;
}

function NavItem({ def, collapsed, nested, onNavigate }: ItemProps) {
  const { t } = useT();
  const path = usePathname() ?? '/';
  const active = isActive(path, def.href);
  const label = t(def.key);
  const Icon = def.icon;
  return (
    <Tip label={label} show={collapsed}>
      <Link
        href={def.href}
        onClick={onNavigate}
        aria-current={active ? 'page' : undefined}
        aria-label={collapsed ? label : undefined}
        className={clsx(ITEM, active ? ITEM_ON : ITEM_OFF, collapsed && 'justify-center !px-0', nested && '!py-1.5 !pl-10')}
      >
        {!nested && <Icon size={18} aria-hidden className="shrink-0" />}
        {!collapsed && <span className="truncate">{label}</span>}
      </Link>
    </Tip>
  );
}

interface GroupProps {
  id: string;
  label: string;
  items: NavLinkDef[];
  collapsed: boolean;
  onNavigate?: () => void;
}

/** A group of pages: expandable (auto-open on one of its routes); in the rail, an icon that opens a flyout list. */
function RoleGroup({ id, label, items, collapsed, onNavigate }: GroupProps) {
  const { t } = useT();
  const path = usePathname() ?? '/';
  const groupActive = items.some((d) => isActive(path, d.href));
  const [open, setOpen] = useState(groupActive);
  const [fly, setFly] = useState<{ top: number; left: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (groupActive) setOpen(true);
    setFly(null);
  }, [path, groupActive]);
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
            className={clsx(ITEM, groupActive ? ITEM_ON : ITEM_OFF, 'justify-center !px-0')}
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
            {items.map((d) => (
              <Link
                key={d.href}
                role="menuitem"
                href={d.href}
                onClick={onNavigate}
                aria-current={isActive(path, d.href) ? 'page' : undefined}
                className={clsx('rounded-lg px-2 py-1 text-sm hover:bg-midnight-800', isActive(path, d.href) && 'bg-accent/10 text-white')}
              >
                {t(d.key)}
              </Link>
            ))}
          </div>
        )}
      </div>
    );
  }
  return (
    <div>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className={clsx(ITEM, ITEM_OFF, groupActive && '!text-white')}>
        <Users size={18} aria-hidden className="shrink-0" />
        <span className="flex-1 truncate text-left">{label}</span>
        <ChevronDown size={14} aria-hidden className={clsx('shrink-0 transition', open && 'rotate-180')} />
      </button>
      {open && (
        <ul id={id} className="mt-1 space-y-1">
          {items.map((d) => (
            <li key={d.href}>
              <NavItem def={d} collapsed={false} nested onNavigate={onNavigate} />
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
  const { known, held } = useHeldRoles();
  const links = (defs: NavLinkDef[]) => defs.map((d) => <NavItem key={d.href} def={d} collapsed={collapsed} onNavigate={onNavigate} />);
  // The vault holds keys for the open escrow: its roles first, the rest under "Other roles" (still reachable: a role
  // you have no key for yet is onboarded from its page or from /join).
  const rolePages = [ADMIN_LINK, ...PARTY_LINKS];
  const mine = known ? rolePages.filter((d) => d.role && held.has(d.role)) : [];
  const others = known ? rolePages.filter((d) => !(d.role && held.has(d.role))) : [];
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
        {links(NAV_TOP)}
        {known ? (
          <>
            {collapsed ? <hr className="my-1 border-midnight-700" /> : <p className="px-3 pt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">{t('nav.myRoles')}</p>}
            {links(mine)}
            {others.length > 0 && <RoleGroup id="nav-other-roles" label={t('nav.otherRoles')} items={others} collapsed={collapsed} onNavigate={onNavigate} />}
          </>
        ) : (
          <>
            {links([ADMIN_LINK])}
            <RoleGroup id="nav-parties" label={t('nav.parties')} items={PARTY_LINKS} collapsed={collapsed} onNavigate={onNavigate} />
          </>
        )}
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
