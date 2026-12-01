/**
 * Ports for the Phase 2 party use-cases. Implemented by infrastructure:
 *  - EscrowPartyGateway: chain (midnight-js + wallet) and the in-browser simulator (FR-WALLET-04);
 *  - CaspGateway: the eu-counterparty-simulator CASP REST API (through the dApp's same-origin proxy);
 *  - Vault: the encrypted, client-side store of private material (FR-TERMS-04/06, NFR-06).
 */
import type { ContingencyName, EscrowView, MaintenanceStatus } from '@/domain/escrowView';
import type { PartyCircuit } from '@/domain/lifecycle';
import type { AttestationBundle, LenderPackage, RevocationBundle, TermsPackage, WireSignature } from '@/domain/terms';
import type { TxReceipt } from '@/domain/escrow';

/** Private inputs for one call. Lives only for the duration of the call. */
export interface CallMaterial {
  secretKey?: Uint8Array;
  terms?: TermsPackage['terms'];
  kyc?: AttestationBundle;
  /** Merkle index of the vault coin (FR-FUND-03). */
  vaultIndex?: bigint;
  /** v2: the lender package (lender circuits; parties refunding the lender derive it from the full terms). */
  lenderTerms?: LenderTerms;
  /** v2: the second coin the contract holds (loan or buyer top-up) and its Merkle index. */
  secondCoin?: { kind: 'loan' | 'topup'; index: bigint };
  /** Cooling-off: Merkle index of the penalty coin (the change of the withdrawal refund). */
  penaltyIndex?: bigint;
}

/** The lender-package fields the contract's `lenderTerms` witness opens. */
export type LenderTerms = Pick<LenderPackage, 'lenderShare' | 'lenderShareSalt' | 'lenderPayout' | 'lenderPayoutSalt' | 'refundOnLoss' | 'loanTermsSalt'>;

/** v2: the circuits that put a coin into the contract (their transaction locates the coin's index). */
export type DepositCircuit = 'depositToEscrow' | 'depositLoan' | 'depositTopUp' | 'refundWithdrawal';

export interface CircuitArgs {
  acceptConfiguration: [expectedVersion: bigint];
  cancelBeforeFunding: [];
  depositToEscrow: [];
  submitSellerKyc: [];
  openContingencyReview: [];
  submitInspection: [passed: boolean, reportHash: string];
  submitTitle: [cleared: boolean, reportHash: string];
  /** Contract v2 only (cash deal): the lender attests financing. */
  submitFinancing: [approved: boolean, reportHash: string];
  waiveContingency: [which: ContingencyName];
  cancelAndRefund: [];
  sellerWithdraw: [];
  expireEscrow: [];
  openDispute: [];
  resolveDisputeRefund: [];
  resolveDisputeSettlement: [];
  voidContingencyResult: [which: ContingencyName];
  dismissDispute: [];
  releaseToSeller: [];
  refundBuyer: [];
  refundTopUp: [];
  /** v2: the lender's commitment-letter hash (64 hex). */
  depositLoan: [letterHash: string];
  /** v2: the refusal letter hash. The current time is added by the gateway. */
  declineLoan: [letterHash: string];
  withdrawLoan: [];
  depositTopUp: [];
  endTopUpWindow: [];
  refundLender: [];
  claimForfeit: [];
  /** Cooling-off: the buyer walks away (Withdrawn inside the period, Forfeited after). */
  buyerWithdraw: [];
  refundWithdrawal: [];
  claimPenalty: [];
  revokeKycAttestation: [issuerId: string, ref: string, sig: WireSignature];
  revokeKycIssuer: [issuerId: string, sig: WireSignature];
}

/** Shielded effects of a call (the simulator reports them; on chain they are hidden). */
export interface ShieldedEffects {
  inputs: { nonce: string; color: string; value: string }[];
  outputs: { nonce: string; color: string; value: string; recipient: string; recipientIsContract: boolean }[];
}

export interface CallReceipt extends TxReceipt {
  blockHash?: string;
  shielded?: ShieldedEffects;
  /** Set by a deposit when the vault index could be derived (FR-FUND-03). */
  vaultIndex?: bigint;
}

export interface EscrowPartyGateway {
  readonly mode: 'wallet' | 'simulator';
  readonly contractAddress: string;
  readView(): Promise<EscrowView>;
  /** Best estimate of the chain's block time, in unix seconds. */
  now(): Promise<bigint>;
  call<C extends PartyCircuit>(circuit: C, args: CircuitArgs[C], material: CallMaterial): Promise<CallReceipt>;
  /**
   * FR-FUND-03: Merkle index of the vault coin, derived from the deposit transaction. Any party holding the terms can
   * call it (NFR-08); without the deposit hash the gateway may still find it (the simulator always can).
   */
  locateVaultIndex(depositTxHash: string | null, terms: TermsPackage['terms']): Promise<bigint | null>;
  /**
   * v2: Merkle index of the coin a deposit circuit put into the contract (the vault coin, the loan coin or the buyer's
   * top-up coin), from that transaction; without its hash the gateway looks it up in the chain history.
   */
  locateCoinIndex(circuit: DepositCircuit, txHash: string | null): Promise<bigint | null>;
  /** FR-WALLET-05: the connected wallet's shielded coin public key (64 hex), if any. */
  coinPublicKey(): Promise<string | null>;
  /** FR-WALLET-06: shielded balance of a token type, if the wallet reports it. */
  shieldedBalance(color: string): Promise<bigint | null>;
  /** Wallet Mode: encryption keys of payees other than the connected wallet (coin public key → encryption public key, hex). */
  setPayeeEncryptionKeys?(keys: Record<string, string>): void;
  /** Wallet Mode: the connected wallet's shielded encryption public key (hex), to hand to whoever pays it. */
  walletEncryptionKey?(): Promise<string | null>;
  /**
   * Wallet Mode: the maintenance authority as the node reports it, a second source next to the indexer's `readView()`.
   * The pre-flight compares both before a party accepts the terms or puts funds in. Never throws.
   */
  nodeAuthority?(): Promise<NodeAuthorityRead>;
}

/**
 * The maintenance authority read from the node (midnight_contractState):
 *  - read: the node's answer (`maintenance` null when the node does not know the contract);
 *  - unavailable: the node could not be reached or its answer not decoded; `required` says whether that blocks;
 *  - disabled: the cross-check is turned off (midnight.config.json `authorityCrossCheck: "off"`).
 */
export type NodeAuthorityRead =
  | { kind: 'read'; maintenance: MaintenanceStatus | null }
  | { kind: 'unavailable'; reason: string; required: boolean }
  | { kind: 'disabled' };

// ------------------------------------------------------------------ CASP

export interface CaspIssuerKey {
  issuerId: string;
  publicKey: { x: string; y: string };
  status: string;
  createdAt?: number;
}

export interface CaspAssessment {
  decision: 'approve' | 'refer' | 'reject';
  kycLevel: number;
  amlRiskScore: number;
  eddRequired: boolean;
  sanctionsHit: boolean;
  reasons: string[];
}

export interface CaspGateway {
  health(): Promise<{ ok: boolean; casp: string; testOnly?: boolean }>;
  issuerKeys(): Promise<{ casp: string; keys: CaspIssuerKey[] }>;
  /** TEST ONLY: one-shot onboarding of a fixture persona, returning a signed bundle when approved. */
  personaAttestation(persona: string, req: { subject: string; walletKey: string; role: 'originator' | 'beneficiary'; validityDays?: number }): Promise<{ customerId: string; assessment: CaspAssessment; bundle: AttestationBundle | null }>;
  /** Officer: signed revocation of one attestation (by its on-chain reference). */
  revokeAttestation(reference: string, reason: string): Promise<RevocationBundle>;
  /** Officer: signed self-revocation of an issuer key. */
  revokeIssuer(issuerId: string, reason: string): Promise<RevocationBundle>;
  /** Officer / notary: status of an attestation (source of funds statement, revocation). */
  attestationStatus(reference: string): Promise<Record<string, unknown>>;
  /** Officer / notary: Travel Rule record + salt for a reference. */
  travelRule(reference: string): Promise<Record<string, unknown>>;
}

// ------------------------------------------------------------------ Vault

export interface VaultRecord {
  /** Directory metadata: name, test case, description (local and encrypted; see domain/escrowMeta). */
  meta?: import('@/domain/escrowMeta').EscrowMeta;
  terms?: TermsPackage;
  /** Attestation bundles keyed by role (buyer, seller). */
  kyc?: Partial<Record<'buyer' | 'seller', AttestationBundle>>;
  /** Role secret keys held for this contract, hex (FR-WALLET-02). */
  roleKeys?: Record<string, string>;
  /** Role keys removed or replaced in this vault, kept so a mistaken removal can be undone. */
  roleKeyHistory?: { role: string; key: string; removedAt: number }[];
  /** FR-TERMS-04: at least one confirmed backup before finalize. */
  backups?: { at: number; kind: 'file' | 'custodian'; note?: string }[];
  /** v2, lender only: the lender package (its part of the terms), checked against the ledger on import. */
  lenderTerms?: LenderPackage;
  /** v2: where the second coin (loan or buyer top-up) sits, once deposited: needed by refunds, withdrawals and the release. */
  secondCoin?: { kind: 'loan' | 'topup'; index?: string; txHash?: string };
  /** Shielded encryption public keys (64 hex) of payees, by their committed coin public key: a payout to a wallet other than the connected one is encrypted to it. Public material, not secret. */
  payeeEncryptionKeys?: Record<string, string>;
  /** Cooling-off: the penalty coin the withdrawal refund left in the contract (read from that transaction). */
  penaltyCoin?: { index?: string; txHash?: string };
  /** Attestors: the admin's assignment notice for this escrow (role, role id, deadlines, name). */
  assignment?: import('@/domain/assignment').AssignmentNotice;
  /** Attestors: who report bundles go to (envelope keys are public) and what was exported to whom. */
  bundleRecipients?: import('@/domain/report').BundleRecipient[];
  bundleExports?: import('@/domain/report').BundleExport[];
  /** Salt + metadata of documents this party committed (FR-ATTEST-02). */
  documents?: { contingency: ContingencyName; reportHash: string; salt: string; fileName: string; at: number }[];
  /** Contract maintenance-authority (signing) key, admin only; removed once the authority is renounced. */
  authorityKey?: string;
  authorityKeyHistory?: { key: string; replacedAt: number }[];
  /** When this browser renounced the maintenance authority (contract immutable). */
  authorityRenouncedAt?: number;
  /** X25519 key pair for receiving encrypted terms packages (stored under the IDENTITY_RECORD id). */
  identity?: { publicKey: string; privateKeyJwk: JsonWebKey };
  /** ADMIN_RECORD only: the admin secret key (64 hex) and the keys it replaced. */
  adminKey?: string;
  adminKeyHistory?: { key: string; replacedAt: number }[];
  /** Earlier envelope key pairs (e.g. restored from a backup); still tried when opening envelopes. */
  identityHistory?: { publicKey: string; privateKeyJwk: JsonWebKey }[];
  /**
   * Custodian copy (e.g. the notary's escrowed backup) of this escrow's private terms package, kept apart from the
   * fields a party uses, plus what the custodian handed out from it.
   */
  custody?: { terms: TermsPackage; receivedAt: number; fileName?: string; handedOut?: { at: number; to: string; kind: 'envelope' | 'passphrase' }[] };
  /** TXLOG_RECORD only: every transaction this browser built (see application/txLog.ts). */
  txLog?: import('./txLog').TxLogEntry[];
  /** FR-AUDIT-03: local transaction history. */
  history?: { at: number; circuit: string; txHash: string; blockHeight?: number; status: string; role?: string }[];
}

/** Vault record id that holds this browser's envelope identity rather than a contract. */
export const IDENTITY_RECORD = '_identity';
/** Vault record id that holds the admin console's secret key (one per browser, not per contract). */
export const ADMIN_RECORD = '_admin';
/** Vault record id that holds the persistent transaction log (all escrows, all roles). */
export const TXLOG_RECORD = '_txlog';

export interface Vault {
  readonly unlocked: boolean;
  unlock(passphrase: string): Promise<void>;
  lock(): void;
  load(contractAddress: string): Promise<VaultRecord>;
  save(contractAddress: string, record: VaultRecord): Promise<void>;
  /** NFR-06 "erase locally": deletes salts and openings for this contract. */
  erase(contractAddress: string): Promise<void>;
  contracts(): Promise<string[]>;
}
