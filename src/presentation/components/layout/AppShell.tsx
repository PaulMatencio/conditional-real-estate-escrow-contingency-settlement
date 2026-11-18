'use client';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import clsx from 'clsx';
import { useT } from '../../i18n';
import { CompatBanner } from '../CompatBanner';
import { Header } from '../Header';
import { IndexerBanner } from '../IndexerBanner';
import { Sidebar } from './Sidebar';

const COLLAPSED_KEY = 'sidebar-collapsed'; // UI preference only, no secrets (like `theme` and `locale`)
const DRAWER_MS = 200;
const FOCUSABLE = 'a[href],button:not([disabled]),select,input,textarea,[tabindex]:not([tabindex="-1"])';

/**
 * App frame. md and up: fixed left sidebar (240px, or a 64px icon rail) beside a flex-1 content column that scrolls on
 * its own. Below md: a top header with a hamburger that opens the same sidebar as a slide-over drawer.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { t } = useT();
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false); // mounted
  const [drawerIn, setDrawerIn] = useState(false); // slid in
  const scroller = useRef<HTMLDivElement>(null);
  const menuBtn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(COLLAPSED_KEY) === '1');
    } catch {
      /* storage blocked */
    }
  }, []);
  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(COLLAPSED_KEY, next ? '1' : '0');
    } catch {
      /* storage blocked */
    }
  };

  const openDrawer = () => {
    window.clearTimeout(timer.current);
    setDrawer(true);
  };
  const closeDrawer = useCallback(() => {
    setDrawerIn(false);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setDrawer(false);
      menuBtn.current?.focus();
    }, DRAWER_MS);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // Slide in after mount, and move focus into the drawer.
  useEffect(() => {
    if (!drawer) return;
    const raf = requestAnimationFrame(() => {
      setDrawerIn(true);
      panel.current?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [drawer]);

  // Resizing to md and up: the persistent sidebar takes over.
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = () => {
      if (mq.matches) {
        window.clearTimeout(timer.current);
        setDrawerIn(false);
        setDrawer(false);
      }
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // A route change starts a new page at the top of the content column (Next restores the window's scroll, not this one's).
  useEffect(() => {
    scroller.current?.scrollTo(0, 0);
    if (drawer) closeDrawer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // Escape closes the drawer; Tab stays inside it. Events from the wallet / health modals (portals) are ignored.
  const onDrawerKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const p = panel.current;
    if (!p || !p.contains(e.target as Node)) return;
    if (e.key === 'Escape') {
      closeDrawer();
    } else if (e.key === 'Tab') {
      const items = Array.from(p.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === p)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  return (
    <div className="flex h-dvh overflow-hidden">
      <aside className={clsx('relative z-30 hidden shrink-0 border-r border-midnight-700 transition-[width] duration-200 md:block', collapsed ? 'w-16' : 'w-60')}>
        <Sidebar collapsed={collapsed} onToggleCollapse={toggleCollapsed} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <Header onOpenMenu={openDrawer} menuRef={menuBtn} menuOpen={drawer} />
        <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
          <CompatBanner />
          <IndexerBanner />
          {children}
        </div>
      </div>

      {drawer && (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label={t('nav.mainMenu')} onKeyDown={onDrawerKey}>
          <div className={clsx('absolute inset-0 bg-black/60 transition-opacity', drawerIn ? 'opacity-100' : 'opacity-0')} style={{ transitionDuration: `${DRAWER_MS}ms` }} onClick={closeDrawer} aria-hidden="true" />
          <div
            ref={panel}
            tabIndex={-1}
            className={clsx('absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r border-midnight-700 shadow-glow outline-none transition-transform', drawerIn ? 'translate-x-0' : '-translate-x-full')}
            style={{ transitionDuration: `${DRAWER_MS}ms` }}
          >
            <Sidebar collapsed={false} onNavigate={closeDrawer} onClose={closeDrawer} />
          </div>
        </div>
      )}
    </div>
  );
}
