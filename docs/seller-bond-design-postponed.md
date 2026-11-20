# Seller withdrawal compensation (seller bond) — postponed; lighter alternative implemented

Status: the **seller bond** (contract-enforced compensation) stays **postponed** (Nov 17, 2026). The **lighter alternative** below is **implemented** (Nov 19, 2026) as **contract v4**: `sellerWithdraw` still sets *Refunded* and the buyer still gets the full deposit back, and it now also records the seller's default on-chain, which the status card and the notary certificate state. There is still no compensation paid by the contract.

## Why a bond is needed
The contract can only pay from coins it holds, and it holds none of the seller's. Contract-enforced compensation therefore needs the seller to lock a security deposit (bond) in the escrow.

## Proposed design (would be contract v5, after the v4 seller-default record)
1. **Private term**: the bond (fixed amount or % of the price), as a 9th salted commitment.
2. **`depositSellerBond`**: sent by the seller while *Created*, before the buyer's deposit. The buyer's deposit waits for it. One shielded coin of exactly the committed amount.
3. **Seller withdraws**: `sellerWithdraw` → *Refunded* and records a seller default. Buyer: **Refund buyer**, then **Claim seller bond**, paid to the buyer's payout key.
4. **Bond back to the seller** with **Refund seller bond** when the seller is not at fault: after *Closed*, after a buyer withdrawal, after a failed contingency or resolver refund, or after a cancellation before funding.
5. **Optional**: the resolver awards the bond in a dispute.

## Constraints
- One payout per circuit: `claimSellerBond` and `refundSellerBond` are separate circuits, k ≤ 16. `releaseToSeller` stays untouched at k = 17.
- New ledger layout → contract v5. Freeze the v4 source in `contract/versions/v4/` first, and compile it to `contract/managed/escrow-v4`. v4, v3 and v2 escrows keep working without a bond.
- Also needed: lifecycle mirrors, call args and witnesses, simulator, actions, en/fr/es texts, tests, terms package V3 (9 commitments), certificate section, guide and slides.

## Lighter alternative — implemented (contract v4)
`sellerWithdraw` records "seller defaulted" on-chain and the notary certificate states it. Compensation is then claimed under the sale agreement, not enforced by the contract.

What was built:
- **Contract v4**: one new ledger flag `sellerDefaulted: Boolean`, added to the ledger (the compiler moves other fields, so v4's layout is not v3's plus one), initialised to false by the constructor and set to true, permanently, by `sellerWithdraw`. No other circuit touches it: a refund after a failed contingency, a dispute or an expiry is not a default. No new circuit; `sellerWithdraw` only gains one ledger write, so its k does not change materially (report it after the full compile).
- **Versions**: v3 source frozen in `contract/versions/v3/` (compiled to `contract/managed/escrow-v3`); v4 is current. v3 and v2 escrows keep working and show the default as *not recorded* (unknown, never "no").
- **Detection**: v3 and v4 register the same circuits, so the dApp tells them apart by the vault's version hint, then by the ledger state's cell count (69 for v4, 68 for v3 and v2). Every version is decoded with its own compiled module.
- **dApp**: `EscrowView.sellerDefaulted` (`boolean | null`), a red banner on the status card, a `sellerDefault` section in the notary certificate (`recorded`, `defaulted`) and a sentence in the locked-funds statement, texts in en/fr/es, tests in `tests/contractVersions.test.ts` and the contract simulator suite.
- **Docs**: user guide (versions, seller, buyer, notary, FAQ, glossary), slides, `CLAUDE.md`.

Limits: the flag is evidence, not money. The contract holds none of the seller's coins, so the buyer's compensation depends on the sale agreement. Expiry caused by missing or expired seller KYC is not a default (open decision 4 below only matters for the bond).

## Open decisions (for the seller bond only)
1. Fixed amount or % of the price?
2. Should the buyer's deposit wait for the seller's bond?
3. Can the resolver award the bond in a dispute?
4. Does an expiry caused by missing or expired seller KYC forfeit the bond?
