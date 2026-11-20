/**
 * Notary & Land Registry Verification (FR-NOTARY-01..03): read-only, no wallet. Builds the EU notarial escrow
 * certificate as a JSON proof bundle (the printable page is rendered by the presentation layer). Openings are
 * verified locally and only their verdicts — never the salts — go into the bundle.
 */
import { decimalsOf, formatAmount } from '@/domain/amount';
import { CONTINGENCIES, authorityLevel, fundsLocked, type EscrowView } from '@/domain/escrowView';
import type { Opening } from '@/domain/terms';
import { verifyOpening, type TermsCrypto } from './termsService';

export interface NotaryCertificate {
  format: 'EuNotarialEscrowCertificateV2';
  generatedAt: string;
  network: string;
  contractAddress: string;
  observed: { blockHeight?: number; blockHash?: string; stateRoot?: string; lifecycleRound: string };
  status: string;
  disbursed: boolean;
  /** Whether the contract's rules can still be changed (maintenance authority). */
  maintenanceAuthority: { level: string; committeeSize?: number; threshold?: number; counter?: string };
  lockedFunds: { locked: boolean; statement: string };
  token: { color: string; ticker: string };
  commitments: EscrowView['commitments'];
  /** v2: how the price is funded and where the second coin (loan or buyer top-up) stands. Amounts only via openings. */
  financing: {
    mode: string | null;
    loanHeld: boolean;
    topUpHeld: boolean;
    loanLost: boolean;
    loanWithdrawn: boolean;
    /** Public only once the loan was lost; otherwise "undisclosed" unless a loanTerms opening was verified. */
    refundTerm: 'on' | 'off' | 'undisclosed';
    loanOfferExpiry: string;
    topUpWindowEnd: string | null;
    buyerCoinPaid: boolean;
    secondCoinPaid: boolean;
  };
  /** Cooling-off period: public length and end; the penalty itself only via a coolingOff opening. */
  coolingOff: {
    /** Days; 0 = no cooling-off period. */
    days: number;
    /** Unix seconds, null when off or before the deposit. */
    end: string | null;
    buyerWithdrew: boolean;
    /** Verified from a coolingOff opening ("none" = rate 0), else "undisclosed". */
    penalty: string;
    penaltyDue: boolean;
    penaltyPaid: boolean;
  };
  /**
   * v4: the seller withdrew from the sale (`sellerWithdraw`). `recorded` false = this escrow's contract version (v3, v2)
   * does not record it, so `defaulted` is null (unknown). Compensation is claimed under the sale agreement, not by the
   * contract, which holds none of the seller's funds.
   */
  sellerDefault: { recorded: boolean; defaulted: boolean | null };
  verifiedOpenings: { kind: Opening['kind']; ok: boolean; detail: string }[];
  kyc: {
    buyer: { verified: boolean; issuerId: string; ref: string; travelRuleRef: string };
    seller: { verified: boolean; issuerId: string; ref: string; travelRuleRef: string; validUntil: string };
    trustedIssuers: string[];
    revokedRefs: string[];
  };
  contingencies: { name: string; submitted: boolean; passed: boolean; waived: boolean; reportHash: string }[];
  voidedReportHistory: { index: string; reportHash: string }[];
  transactions: { circuit?: string; txHash: string; blockHeight?: number }[];
  disclaimer: string;
}

/** Language-neutral pieces of the locked-funds statement: the portal translates each one, the JSON certificate keeps English. */
export type LockedFundsCode =
  | 'lockedLoan'
  | 'lockedCash'
  | 'loanHeld'
  | 'topUpHeld'
  | 'loanMissing'
  | 'heldBack'
  | 'forfeitedWithdrew'
  | 'forfeitedLoan'
  | 'withdrawn'
  | 'withdrawnPenaltyHeld'
  | 'withdrawnRefunded'
  | 'secondBack'
  | 'sellerDefaulted'
  | 'closed'
  | 'none';
export interface LockedFundsPart {
  code: LockedFundsCode;
  /** Ledger status, for the codes whose sentence names it. */
  status?: string;
}

export function lockedFundsParts(v: EscrowView): { locked: boolean; parts: LockedFundsPart[] } {
  const r = lockedFundsBase(v);
  // The recorded seller default is stated whatever else holds (Refunded, or Closed once the buyer was refunded).
  return v.sellerDefaulted === true ? { locked: r.locked, parts: [...r.parts, { code: 'sellerDefaulted' }] } : r;
}

function lockedFundsBase(v: EscrowView): { locked: boolean; parts: LockedFundsPart[] } {
  const f = v.financing;
  const loan = f.mode === 'Deposited';
  const second: LockedFundsPart[] = f.loanHeld && !f.secondCoinPaid ? [{ code: 'loanHeld' }] : f.topUpHeld && !f.secondCoinPaid ? [{ code: 'topUpHeld' }] : [];
  const back: LockedFundsPart[] = second.length ? [{ code: 'secondBack' }] : [];
  if (fundsLocked(v)) {
    const missing: LockedFundsPart[] = loan && !f.loanHeld && !f.topUpHeld ? [{ code: 'loanMissing' }] : [];
    return { locked: true, parts: [{ code: loan ? 'lockedLoan' : 'lockedCash', status: v.status }, ...second, ...missing] };
  }
  if (v.status === 'Refunded' || v.status === 'Expired') return { locked: true, parts: [{ code: 'heldBack', status: v.status }, ...second] };
  if (v.status === 'Forfeited') {
    return { locked: true, parts: v.coolingOff.buyerWithdrew ? [{ code: 'forfeitedWithdrew' }, ...back] : [{ code: 'forfeitedLoan' }] };
  }
  if (v.status === 'Withdrawn') {
    const refund: LockedFundsPart[] = v.financing.buyerCoinPaid ? [{ code: v.coolingOff.penaltyDue && !v.coolingOff.penaltyPaid ? 'withdrawnPenaltyHeld' : 'withdrawnRefunded' }] : [];
    return { locked: true, parts: [{ code: 'withdrawn' }, ...refund, ...back] };
  }
  if (v.status === 'Closed') return { locked: false, parts: [{ code: 'closed' }] };
  return { locked: false, parts: [{ code: 'none', status: v.status }] };
}

const STATEMENT_EN: Record<LockedFundsCode, (status: string) => string> = {
  lockedLoan: (s) =>
    `The contract only accepts deposit coins equal to their committed amounts (ERROR_DEPOSIT_COIN_MISMATCH / ERROR_LOAN_COIN_MISMATCH / ERROR_TOPUP_COIN_MISMATCH otherwise). Status ${s} with nothing paid out proves the committed buyer deposit is locked in the contract.`,
  lockedCash: (s) =>
    `The contract only accepts deposit coins equal to their committed amounts (ERROR_DEPOSIT_COIN_MISMATCH / ERROR_LOAN_COIN_MISMATCH / ERROR_TOPUP_COIN_MISMATCH otherwise). Status ${s} with nothing paid out proves the committed amount (the whole price in a cash deal) is locked in the contract.`,
  loanHeld: () => "The lender's loan coin (exactly the committed loan amount) is held too.",
  topUpHeld: () => "The buyer's top-up coin (exactly the committed loan amount) is held too.",
  loanMissing: () => 'The loan amount is not deposited yet: the seller cannot be paid until it is (by the lender, or by the buyer as a top-up).',
  heldBack: (s) => `Funds are still held but are only payable back to whoever deposited them (status ${s}).`,
  forfeitedWithdrew: () => 'The buyer withdrew after the cooling-off period (or with none): the buyer deposit is payable only to the seller.',
  forfeitedLoan: () => 'The loan was lost, the loan refusal refund term is off and the buyer did not replace the loan before the closing deadline: the buyer deposit is payable only to the seller.',
  withdrawn: () => 'The buyer withdrew inside the cooling-off period: the buyer deposit minus the committed penalty is payable only to the buyer, and the penalty only to the seller.',
  withdrawnPenaltyHeld: () => 'The buyer was refunded; the penalty is still held for the seller.',
  withdrawnRefunded: () => 'The buyer was refunded.',
  secondBack: () => 'Any loan or top-up coin goes back to whoever deposited it.',
  sellerDefaulted: () => 'The seller withdrew from the sale and is recorded on-chain as defaulting. The buyer is refunded; any compensation is claimed under the sale agreement, not paid by the contract.',
  closed: () => 'Funds were disbursed; the escrow is closed.',
  none: (s) => `No funds are locked (status ${s}).`
};

/** English statement (the JSON certificate). The notary portal renders `lockedFundsParts` through the i18n dictionaries instead. */
export function lockedFundsStatement(v: EscrowView): { locked: boolean; statement: string } {
  const { locked, parts } = lockedFundsParts(v);
  return { locked, statement: parts.map((p) => STATEMENT_EN[p.code](p.status ?? '')).join(' ') };
}

/** The refund term: from the ledger once the loan was lost, else from a verified loanTerms opening. */
function refundTermOf(crypto: TermsCrypto, view: EscrowView, openings: Opening[]): 'on' | 'off' | 'undisclosed' {
  if (view.financing.loanLost) return view.financing.loanLostRefund ? 'on' : 'off';
  const o = openings.find((x) => x.kind === 'loanTerms');
  if (o && o.kind === 'loanTerms' && verifyOpening(crypto, o, view).ok) return o.refundOnLoss ? 'on' : 'off';
  return 'undisclosed';
}

/** The cooling-off penalty, from a verified coolingOff opening. */
function penaltyOf(crypto: TermsCrypto, view: EscrowView, openings: Opening[]): string {
  if (view.coolingOff.period === 0n) return 'none';
  const o = openings.find((x) => x.kind === 'coolingOff');
  if (!o || o.kind !== 'coolingOff' || !verifyOpening(crypto, o, view).ok) return 'undisclosed';
  return BigInt(o.penaltyRate) === 0n ? 'none' : `${(Number(o.penaltyRate) / 100).toString()} % = ${formatAmount(o.penalty, decimalsOf(o.decimals), view.escrowTicker)}`;
}

export function buildCertificate(
  crypto: TermsCrypto,
  view: EscrowView,
  input: { network: string; openings: Opening[]; transactions?: NotaryCertificate['transactions']; blockHeight?: number; blockHash?: string; stateRoot?: string; now?: Date }
): NotaryCertificate {
  return {
    format: 'EuNotarialEscrowCertificateV2',
    generatedAt: (input.now ?? new Date()).toISOString(),
    network: input.network,
    contractAddress: view.contractAddress,
    observed: { blockHeight: input.blockHeight, blockHash: input.blockHash, stateRoot: input.stateRoot, lifecycleRound: view.lifecycleRound.toString() },
    status: view.status,
    disbursed: view.disbursed,
    maintenanceAuthority: { level: authorityLevel(view.maintenance), ...(view.maintenance ?? {}) },
    lockedFunds: lockedFundsStatement(view),
    token: { color: view.escrowColor, ticker: view.escrowTicker },
    commitments: view.commitments,
    financing: {
      mode: view.financing.mode,
      loanHeld: view.financing.loanHeld,
      topUpHeld: view.financing.topUpHeld,
      loanLost: view.financing.loanLost,
      loanWithdrawn: view.financing.loanWithdrawn,
      refundTerm: refundTermOf(crypto, view, input.openings),
      loanOfferExpiry: view.financing.loanOfferExpiry.toString(),
      topUpWindowEnd: view.financing.loanLost && view.financing.loanLostRefund ? view.financing.topUpWindowEnd.toString() : null,
      buyerCoinPaid: view.financing.buyerCoinPaid,
      secondCoinPaid: view.financing.secondCoinPaid
    },
    coolingOff: {
      days: Number(view.coolingOff.period / 86_400n),
      end: view.coolingOff.end > 0n ? view.coolingOff.end.toString() : null,
      buyerWithdrew: view.coolingOff.buyerWithdrew,
      penalty: penaltyOf(crypto, view, input.openings),
      penaltyDue: view.coolingOff.penaltyDue,
      penaltyPaid: view.coolingOff.penaltyPaid
    },
    sellerDefault: { recorded: view.sellerDefaulted !== null, defaulted: view.sellerDefaulted },
    verifiedOpenings: input.openings.map((o) => ({ kind: o.kind, ...verifyOpening(crypto, o, view) })),
    kyc: {
      buyer: view.buyerKyc,
      seller: { ...view.sellerKyc, validUntil: view.sellerKyc.validUntil.toString() },
      trustedIssuers: view.kycIssuers.map((i) => i.issuerId),
      revokedRefs: view.revokedKycRefs
    },
    contingencies: CONTINGENCIES.map((c) => ({ name: c, ...view.contingencies[c] })),
    voidedReportHistory: view.voidedReportHistory.map((h) => ({ index: h.index.toString(), reportHash: h.reportHash })),
    transactions: input.transactions ?? [],
    disclaimer:
      'Generated locally from public Midnight ledger state. Openings were verified in the browser and are not included. Apply a qualified electronic seal or signature (eIDAS) to make this certificate legally effective.'
  };
}
