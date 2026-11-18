import { Building, Fingerprint, Gavel, Home, Landmark, LayoutDashboard, Search, Stamp, UserCog, UserRound, Wallet, type LucideIcon } from 'lucide-react';
import type { MessageKey } from '../../i18n';

export interface NavLinkDef {
  href: string;
  key: MessageKey;
  icon: LucideIcon;
}

/** Same routes and order as the former top bar: Home, Admin, Parties (group), Compliance, Notary, Role id. */
export const NAV_BEFORE_PARTIES: NavLinkDef[] = [
  { href: '/', key: 'nav.home', icon: LayoutDashboard },
  { href: '/admin', key: 'nav.admin', icon: UserCog }
];
export const NAV_AFTER_PARTIES: NavLinkDef[] = [
  { href: '/compliance', key: 'nav.compliance', icon: Building },
  { href: '/verify', key: 'nav.notary', icon: Stamp },
  { href: '/role-id', key: 'nav.roleId', icon: Fingerprint }
];
export const PARTY_ROUTES: { slug: string; key: MessageKey; icon: LucideIcon }[] = [
  { slug: 'buyer', key: 'nav.buyer', icon: Wallet },
  { slug: 'seller', key: 'nav.seller', icon: Home },
  { slug: 'inspector', key: 'nav.inspector', icon: Search },
  { slug: 'lender', key: 'nav.lender', icon: Landmark },
  { slug: 'title-agent', key: 'nav.title-agent', icon: UserRound },
  { slug: 'resolver', key: 'nav.resolver', icon: Gavel }
];

export const isActive = (path: string, href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`));
export const isPartyPath = (path: string) => PARTY_ROUTES.some((p) => isActive(path, `/${p.slug}`));

/** Shared item styles (sidebar links, group button, footer buttons). */
export const ITEM = 'flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-accent';
export const ITEM_ON = 'border-accent/50 bg-accent/10 text-white';
export const ITEM_OFF = 'border-transparent text-slate-300 hover:bg-midnight-800 hover:text-white';
