'use client';
import { useState } from 'react';
import Link from 'next/link';
import { ROLE_SLUG, type PartyRole } from '@/domain/roles';
import { isAttestorRole } from '@/domain/assignment';
import { useEscrow } from '../../providers/EscrowProvider';
import { useT, type MessageKey } from '../../i18n';
import { Alert } from '../ui';
import { ProgressPanel } from '../ProgressPanel';
import { useApp } from '../../providers/AppProvider';
import { ActionsPanel } from './ActionsPanel';
import { AssignmentPanel } from './AssignmentPanel';
import { AttestorPanel } from './AttestorPanel';
import { ForfeitCard, FundingPanel, SettlementPanel, VaultTrackingCard } from './CustodyPanel';
import { KycPanel } from './KycPanel';
import { ModeBar, PayoutKeyCard, RoleKeyCard, VaultGate } from './PartySetup';
import { ReadOnlyNotice } from './ReadOnlyNotice';
import { StatusOverview } from './StatusOverview';
import { TermsPanel } from './TermsPanel';
import { TimelinePanel } from './TimelinePanel';
import { TxLogPanel } from '../TxLogPanel';
import { ReportBundleCard } from '../notary/ReportBundleCard';
import { LenderTermsCard, LoanCard } from './LenderPanel';
import { TopUpCard } from './TopUpCard';
import { CashFinancingCard } from './CashFinancingCard';
import { rulesOf } from '@/domain/escrowView';
import { isArchivedEscrow } from '@/application/escrowDirectory';
import { OpenEscrowCard } from './OpenEscrowCard';
import { PenaltyCard, WithdrawCard } from './CoolingOffCard';
import { VaultBackupSection, backupEscrows } from '../vault/VaultBackup';

/**
 * One page per role (plan.md, primary goal 2). Same shell everywhere — mode, vault, role key, status, actions,
 * timeline — plus the panels that role needs. Roles that share a key can switch without leaving the page.
 */
export function PartyWorkspace({ role: initial }: { role: Exclude<PartyRole, 'admin'> }) {
  const { t } = useT();
  const { view, now, error, setError, vaultUnlocked, contractAddress, setContractAddress, mode, roleKey, directory } = useEscrow();
  const { progress } = useApp();
  const [role, setRole] = useState<PartyRole>(initial);
  // Contract v2: in a loan-financed escrow the lender deposits the loan instead of attesting.
  const loanMode = view?.financing.mode === 'Deposited';

  // An archived escrow is over for this page: only the role, the address of the next escrow to load, and the archive.
  if (vaultUnlocked && isArchivedEscrow(directory, contractAddress)) {
    return (
      <main id="main" className="mx-auto max-w-3xl space-y-4 px-4 py-6">
        <div>
          <h1 className="text-2xl font-semibold text-white">{t(`page.${initial}.title` as MessageKey)}</h1>
          <p className="text-sm text-slate-400">{t('archived.hint')}</p>
        </div>
        <VaultGate />
        <ModeBar walletNote={t('readOnly.note')} blank />
        {error && (
          <Alert tone="bad" onClose={() => setError(null)}>
            {error}
          </Alert>
        )}
        {/* Attestors receive the next escrow as a sealed assignment notice: the import stays available here. */}
        {isAttestorRole(initial) && <AssignmentPanel role={initial} />}
        {/* Buyer, seller, lender: the next escrow arrives as a terms package: import it (it opens that escrow). */}
        {(initial === 'buyer' || initial === 'seller' || initial === 'resolver') && <TermsPanel importOnly canBackup={false} />}
        {initial === 'lender' && <LenderTermsCard importOnly />}
        <OpenEscrowCard role={initial} />
      </main>
    );
  }

  return (
    <main id="main" className="mx-auto max-w-6xl space-y-4 px-4 py-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold text-white">{t(`page.${initial}.title` as MessageKey)}</h1>
          <p className="text-sm text-slate-400">{t(`page.${initial}.subtitle` as MessageKey)}</p>
        </div>
      </div>
      <VaultGate whenMissing={<Alert tone="warn">{t('vaultBackup.orRestore')}</Alert>} />
      <VaultBackupSection
        contractAddress={contractAddress}
        onRestored={async (b) => {
          // A backup of a single escrow on a page with none loaded: open it.
          const ids = backupEscrows(b);
          if (!contractAddress && ids.length === 1) await setContractAddress(ids[0]);
        }}
      />
      <ModeBar walletNote={t('readOnly.note')} />
      <ReadOnlyNotice />
      {vaultUnlocked && contractAddress && mode === 'wallet' && !roleKey(initial) && (
        <Alert tone="warn">
          {t('join.noKey').replace('{role}', t(`nav.${ROLE_SLUG[initial]}` as MessageKey).toLocaleLowerCase())}{' '}
          <Link href="/join" className="underline">
            {t('join.goJoin')}
          </Link>
        </Alert>
      )}
      {error && (
        <Alert tone="bad" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}
      {progress && <ProgressPanel progress={progress} />}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          {isAttestorRole(initial) && <AssignmentPanel role={initial} />}
          <RoleKeyCard role={role} onRoleChange={setRole} />
          {(role === 'buyer' || role === 'seller' || (role === 'lender' && loanMode)) && <PayoutKeyCard party={role} />}
          {view && <ActionsPanel role={role} onlyEnabled={role === 'resolver'} />}
          {view && role === 'inspector' && <AttestorPanel contingency="Inspection" />}
          {view && role === 'lender' && !loanMode && !rulesOf(view).cashFinancingAttested && <Alert tone="ok">{t('lender.cashDeal')}</Alert>}
          {/* Contract v2 cash deal: the lender attests financing (the buyer may waive it instead). */}
          {view && role === 'lender' && !loanMode && rulesOf(view).cashFinancingAttested && <AttestorPanel contingency="Financing" />}
          {role === 'lender' && loanMode && vaultUnlocked && <LenderTermsCard />}
          {role === 'lender' && loanMode && <LoanCard />}
          {view && role === 'titleAgent' && <AttestorPanel contingency="Title" />}
          {vaultUnlocked && (role === 'buyer' || role === 'seller' || role === 'resolver') && <TermsPanel />}
          {view && vaultUnlocked && (role === 'buyer' || role === 'seller') && <KycPanel party={role} />}
          {view && vaultUnlocked && role === 'buyer' && view.status !== 'Initializing' && <FundingPanel />}
          {view && vaultUnlocked && role === 'buyer' && loanMode && ['ContingenciesPending', 'ReadyToClose', 'Refunded', 'Expired', 'Forfeited'].includes(view.status) && <TopUpCard />}
          {view && vaultUnlocked && (role === 'seller' || role === 'resolver') && <VaultTrackingCard />}
          {view && vaultUnlocked && role === 'buyer' && <WithdrawCard />}
          {/* Contract v2 cash deal only (hidden otherwise): the buyer may waive the redundant financing contingency. */}
          {view && vaultUnlocked && role === 'buyer' && <CashFinancingCard />}
          {view && vaultUnlocked && role === 'seller' && <PenaltyCard />}
          {view && role === 'seller' && view.status === 'Forfeited' && <ForfeitCard />}
          {view && (role === 'buyer' || role === 'seller' || role === 'resolver') && <SettlementPanel party={role} />}
          {view && (role === 'buyer' || role === 'seller' || role === 'resolver') && <ReportBundleCard view={view} />}
        </div>
        <div className="space-y-4">
          {view ? <StatusOverview view={view} now={now} /> : <Alert tone="warn">{t('party.noEscrow')}</Alert>}
          <TimelinePanel />
        </div>
      </div>
      {vaultUnlocked && <TxLogPanel contractAddress={contractAddress} importAddress={mode === 'wallet' ? contractAddress : null} />}
    </main>
  );
}
