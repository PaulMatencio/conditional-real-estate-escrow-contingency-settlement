'use client';
import type { ReactNode } from 'react';
import { AppShell } from '../components/layout/AppShell';
import { I18nProvider } from '../i18n';
import { AppProvider } from './AppProvider';
import { EscrowProvider } from './EscrowProvider';

export function Providers({ children }: { children: ReactNode }) {
  return (
    <I18nProvider>
      <AppProvider>
        <EscrowProvider>
          <AppShell>{children}</AppShell>
        </EscrowProvider>
      </AppProvider>
    </I18nProvider>
  );
}
