# Task: Refactor Escrow Contract Funding Structure & Withdrawal Restrictions

## 1. Revert the Last update about the  seller withdrawal  ( flagged in the notary report)
- First, inspect recent git history or recent file changes and **revert/back out the last update regarding seller withdrawal**.

## 2. Overview of Required Refactor
Update the escrow contract to support multi-stage buyer deposits across both **Loan** and **Cash** payment modes, introduce a post-initial-deposit **Cool-Off Period**, and enforce strict **Locked** state withdrawal restrictions.

## 3. Type of Funding 
total funding == total price -> escrow fully funded

### 3.1  with cash 

- buyer deposit 1 == total price -> escrow fully funded
(note: in this the actual case, buyer  does not need to deposit the buyer deposit 2, as  total is already met.)    

- buyer deposit 1 + buyer deposit 2 == total price  -> escrow fully funded

### 3.2 with lender 

- buyer deposit 1 + ( lender deposit or buyer top off ) == total price  -> escrow fully funded
( note: in this actual case, buyer  can top off the difference , if the lender cannot or refuse to deposit the rest of the amount (e.g. undercollateralized loan or lender goes bankrupt ), otherwise in normal case )

- buyer deposit 1 + buyer deposit 2 + (lender deposit or buyer top off) == total price  -> escrow fully funded

## 3. State Lifecycle & Funding Logic

### Cancel before funding is allowed - Initial State (Unchanged)
- Before `buyerDeposit1` is made, both Buyer and Seller can withdraw/cancel without penalty.

### Step 1: Buyer Initial Deposit (Earnest Money)

- **Requirement:** `buyerDeposit1` must equal a fixed percentage of `totalPrice` (as configured in the contract).
- **State Transition:** 
  - Upon payment of `buyerDeposit1`, if a cool-off period duration > 0 is configured, transition the contract to a `CoolOff` state. (If cool-off duration is 0, transition directly to `Locked`).

- **Cool-Off Rules:**
  - During the `CoolOff` state, both Buyer and Seller can still withdraw/cancel without penalty.
  - If either party withdraws during `CoolOff`, `buyerDeposit1` is automatically refunded to the Buyer.
  - Once the cool-off period expires, the contract transitions to the `Locked` state (ensure state checks or explicit transition triggers handle expiration cleanly).
  - If buyer withdraws during cool-off state, contract state will back to initial state (cancel state) instead of locked state. (but keep record the buyerDeposit1 amount for future evaluation)
- **Locked state rules:**
 - During `locked`  state,
  if the buyer withdraw, deposit1 goes to seller, deposit2 goes back to buyer if any
  if the seller withdraw, deposit1 refund to buyer, deposit2 refund to buyer if any but record the seller violation
 - **funded state rules:**
- During funded period, if the buyer withdraw, deposit1 goes to seller, deposit2 goes to buyer if any

### Step 2: Buyer Secondary Deposit (Down Payment / Remaining Balance)

- **Precondition:** Can **only** be made after the contract is in the `Locked` state (i.e., after `CoolOff` has ended).

- **Cash Mode 
  - `buyerDeposit2` must equal the exact remaining balance: `totalPrice - buyerDeposit1`.
  - Once `buyerDeposit2` is paid in Cash mode, total deposited funds equal `totalPrice` and the escrow transitions to ** Fully Funded**.

### Step 3: Lender Final Deposit (Loan Mode Only)
- **Precondition:** Contract is `Locked` and in Loan mode.
- **Requirement:** The Lender deposits the exact remaining balance: `totalPrice - (buyerDeposit1 + buyerDeposit2)`.
- **State Transition:** Once `buyerDeposit1 + buyerDeposit2 + lenderDeposit == totalPrice`, the escrow transitions to **Fully Funded**.

---

## 4. Withdrawal Restrictions & Contingencies

### Strict Lock-In (Buyer & Seller)
- Once the contract enters the `Locked` state (post-cool-off), **both Seller and Buyer are strictly prohibited from unilaterally withdrawing, canceling, or backing out**.
- Audit all cancellation, withdrawal, and refund functions to ensure they revert/fail when in `Locked` (or subsequent active states), **except** when triggered by valid contingency failure resolutions.

### Contingency pending state 
1. If buyer  failed  contingency, then buyer deposit 1  goes to seller, buyer deposit 2 refund to buyer, lender deposit (If any) refund to lender.
2. If seller  failed contingency, then buyer deposit 1  refund to buyer, buyer deposit 2 refund to buyer, lender deposit (If any) refund to lender.

3. Do not alter any existing contingency clauses, deadlines, or resolution conditions. They must continue to function identically to the current implementation.

---

## 5. Execution Checklist
1. Revert the previous seller-withdrawal commit/edit.
2. Update contract state variables, structs/circuits, and state machine transitions (`Initial` -> `CoolOff` -> `Locked` -> `Funded`).
3. Update deposit validation logic for both Cash and Loan modes.
4. Enforce `Locked` state guards on all withdrawal/cancellation paths.
5. Update existing unit/integration tests and add new test cases covering:
   - Cool-off withdrawal and automatic refund for Buyer.
   - Reverts on `buyerDeposit2` during `CoolOff`.
   - Reverts on Buyer/Seller withdrawal once `Locked`.
   - Cash mode 2-part exact funding.
   - Loan mode 3-part flexible `buyerDeposit2` + exact `lenderDeposit` funding.
   - Existing contingency resolution paths still working after `Locked`.
