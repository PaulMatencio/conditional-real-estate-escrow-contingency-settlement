import { Building, Fingerprint, Gavel, Home, Landmark, LayoutDashboard, Search, Stamp, UserCog, UserPlus, UserRound, Wallet, type LucideIcon } from 'lucide-react';
import type { PartyRole } from '@/domain/roles';
import type { MessageKey } from '../../i18n';

export interface NavLinkDef {
  href: string;
  key: MessageKey;
  icon: LucideIcon;
  /** On-chain role this page is for (the sidebar groups pages by the roles the vault holds a key for). */
  role?: PartyRole;
}

/** Always visible: Home and the onboarding wizard. */
export const NAV_TOP: NavLinkDef[] = [
  { href: '/', key: 'nav.home', icon: LayoutDashboard },
  { href: '/join', key: 'nav.join', icon: UserPlus }
];
export const ADMIN_LINK: NavLinkDef = { href: '/admin', key: 'nav.admin', icon: UserCog, role: 'admin' };
/** Always visible: not tied to a role key (CASP-token console, public notary portal, role id tool). */
export const NAV_AFTER_PARTIES: NavLinkDef[] = [
  { href: '/compliance', key: 'nav.compliance', icon: Building },
  { href: '/verify', key: 'nav.notary', icon: Stamp },
  { href: '/role-id', key: 'nav.roleId', icon: Fingerprint }
];
export const PARTY_LINKS: NavLinkDef[] = [
  { href: '/buyer', key: 'nav.buyer', icon: Wallet, role: 'buyer' },
  { href: '/seller', key: 'nav.seller', icon: Home, role: 'seller' },
  { href: '/inspector', key: 'nav.inspector', icon: Search, role: 'inspector' },
  { href: '/lender', key: 'nav.lender', icon: Landmark, role: 'lender' },
  { href: '/title-agent', key: 'nav.title-agent', icon: UserRound, role: 'titleAgent' },
  { href: '/resolver', key: 'nav.resolver', icon: Gavel, role: 'resolver' }
];

export const isActive = (path: string, href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`));

/** Shared item styles (sidebar links, group button, footer buttons). */
export const ITEM = 'flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-accent';
export const ITEM_ON = 'border-accent/50 bg-accent/10 text-white';
export const ITEM_OFF = 'border-transparent text-slate-300 hover:bg-midnight-800 hover:text-white';
