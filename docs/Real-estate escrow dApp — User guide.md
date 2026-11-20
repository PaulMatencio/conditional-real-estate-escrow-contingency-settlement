# Real-estate escrow dApp — User guide

Nov 18, 2026 · @Paul Matencio

## Before you start

The dApp runs one real-estate escrow on the Midnight preview network: the buyer locks the agreed price in a shielded coin, the contingencies (inspection, financing, title) are attested, and the funds go either to the seller or back to the buyer. The price and payout keys stay private: only salted commitments are on-chain.

### Who does what

| Role | Page | Main job |
| --- | --- | --- |
| Admin | `/admin` | Deploys and initializes the escrow, prepares and distributes the private terms, whitelists the KYC provider (CASP), finalizes |
| Buyer | `/buyer` | Accepts the terms, proves KYC, deposits the price (in a v3 or v4 cash deal this also clears Financing), waives inspection or title, disputes contingencies |
| Seller | `/seller` | Accepts the terms, proves KYC, receives the payout. Can withdraw from the sale (in a v4 escrow this is recorded on-chain as a seller default) |
| Inspector | `/inspector` | Attests the inspection result |
| Lender | `/lender` | Loan deal: funds or refuses the loan. v2 cash deal: attests the financing result. v3 cash deal: no lender |
| Title agent | `/title-agent` | Attests the title result |
| Dispute resolver | `/resolver` | Settles disputes, voids wrong attestations, executes a settled payout |
| Notary (custodian) | `/verify/<contract address>` | Verifies the escrow, issues the notarial certificate, keeps the custodian copy of the terms |
| Compliance officer | `/compliance` | Checks KYC status and handles CASP revocations |

### What each person needs

- **A Chromium browser or Firefox** with the dApp open on a secure address: `http://localhost:3000` or a `*.localhost` name such as `http://buyer.localhost:3000`. A LAN address such as `http://192.168.x.x:3000` does not work: the browser disables the encryption the vault needs.
- **Their own address per person.** The vault is stored per address. In tests on one computer, give each role its own name (`admin.localhost`, `buyer.localhost`, `seller.localhost`, …) so each role has its own vault.
- **A vault passphrase** (8+ characters). The vault keeps the keys, terms and attestations encrypted in the browser.
- **A secret role key** (see *Keys, vault and backups*). Every role except the notary and the compliance officer has one.
- **A Midnight wallet** (Lace or 1AM) on the preview network, with DUST for fees, for every role that sends transactions. The buyer and seller each use their own wallet account, because the payout goes to that account's shielded key.
- **The local proof server** (`npm run proof-server:start`, image `midnightntwrk/proof-server:9.0.1`) on the computer that sends transactions. Proofs are made locally so private inputs never leave the computer.

### Wallet Mode and Simulator Mode

- **Wallet Mode** = the real escrow on the preview network: real transactions, fees in DUST, proofs from the local proof server.
  - **No wallet connected (read-only):** you can still **Load** an escrow on any role page or the compliance console. It is read from the Midnight indexer, so you see its status, deadlines, contingencies and whether your role key matches (**This key holds: …**). Action buttons stay disabled until you connect a wallet: every action is a transaction that pays a small DUST fee, and any wallet can pay it. Your role is proven by your role key, not by the wallet.
- **Simulator Mode** = the compiled contract running inside the browser, with no wallet, no fees and a movable clock. Use it to rehearse a whole escrow in minutes: **Create simulated escrow** on any party page sets up every role in one vault.

Every action button checks its preconditions first. A disabled button shows why underneath it (wrong phase, deadline passed, missing key or terms).

## Navigating the app and joining an escrow

The app has a left sidebar instead of a top bar, and a **Join an escrow** wizard (`/join`) that takes any role, the notary and compliance officer included, from an address to its page.

### The sidebar

- **Layout:** logo and escrow switcher at the top, page links in the middle, wallet, health, language and theme at the bottom. The page content scrolls on its own.
- **Collapse:** the arrow at the bottom shrinks the sidebar to a 64 px icon rail; hover an icon for its name. The choice is remembered in your browser.
- **Small screens (under 768 px):** a top bar with a menu button opens the sidebar as a drawer. Escape or a tap outside closes it.

### My roles and Other roles

Once your vault holds a key for the current escrow, the sidebar lists **My roles** first and puts the other pages under **Other roles**. With an empty or locked vault, or an escrow you hold nothing for, every page is listed as before. Hiding pages is a convenience, not security: any page still opens by its address, and the contract checks your role key on every action.

### Join an escrow

Open **Join** in the sidebar and follow the steps: unlock or create the vault, paste the **contract address** and attach it (give it a name if you like), pick your role, then import what that role needs. Each step shows a check when done, and the last one links to your page.

| Role | What the wizard asks | Ends on |
| --- | --- | --- |
| Buyer, seller, resolver | Your **role key** and your `terms-for-<role>.json` package. The key must match the role id on-chain and the package must match the commitments | Your role page |
| Lender | Role key, plus the lender package when there is a loan | Lender page |
| Inspector, title agent | Role key only | Role page |
| Notary | No key. Optionally the custodian copy `terms-for-custodian.json`. The vault is optional | `/verify/<address>` |
| Compliance officer | No key. The wizard checks the CASP connection (token in `.env.local`). The vault is optional | `/compliance` |

If your vault holds a key made for another escrow, the wizard offers to reuse it in one click.

### Missing role key banner

On a party page in Wallet Mode, with the vault unlocked and an escrow open but no key for that role, a warning banner links straight to **Join**.

### Escrow names stay on your device

Loading an address (on Join, on a party page, or by opening `/verify/<address>`) adds the escrow to your vault, so it appears in the switcher, and opening `/verify/<address>` makes it the current escrow on every page. A manually added escrow has no name until you type one on Join or in the switcher. Names are local metadata: they travel only inside the encrypted packages, never on-chain.

### Language

The notary's *Locked funds* statement is now translated too (English, French, Spanish), like the rest of the portal.

## The escrow at a glance

The escrow moves through the statuses the app shows on every page; each arrow is one transaction, and its label says who sends it.

&#91;embedded content: escrow statuses · who moves the escrow from one to the next\]

A dismissed dispute returns the escrow to where it was. Cancelling before funding is also possible while *Initializing*.

### Who acts at each stage

| Stage | Admin | Buyer | Seller | Attestors | Resolver | Notary |
| --- | --- | --- | --- | --- | --- | --- |
| Before the deploy | collects role ids, payout keys, envelope keys | sends role id, payout key, envelope key | sends role id, payout key, envelope key | send role ids | sends role id, envelope key | sends custodian envelope key |
| Initializing | deploys, registers circuits, renounces authority, configures, generates and distributes the terms, whitelists the CASP | imports the terms, accepts | imports the terms, accepts | — | imports the terms | imports the custodian copy |
| Finalization | **Finalize initialization** | — | — | — | — | — |
| Created | — | requests KYC, **deposits** before the closing deadline | requests KYC, **submits seller KYC** | — | — | can verify locked funds |
| Funded → ReadyToClose | — | opens review, waives or cancels and refunds, may dispute | may open review, withdraw or dispute | **submit results** with report hashes | decides disputes | verifies openings and reports |
| Closing | — | releases or claims the refund | releases, receives the price | — | executes a settled payout | issues the certificate |

### Memo: cancelling before funding once the contract is immutable

The buyer or the seller can walk away before any money is locked, even after the admin has renounced the maintenance authority. Renouncing freezes the contract's code, not its rules: it is only allowed once every circuit is registered, **Cancel before funding** included, so that action keeps working.

**When it is allowed**

- **Buyer or seller:** while the escrow is *Initializing* or *Created*, that is, up to the buyer's deposit. **Cancel before funding** is on the *Actions* card of the buyer and seller pages.
- **Admin:** only while the escrow is *Initializing*.
- Once the buyer has deposited (*Funded*), cancelling is refused; the way out is then the contingency rules, a refund or a dispute.

**What happens**

- The status becomes **Cancelled** and the lifecycle round increases by one.
- **No funds move:** nothing was deposited, so there is nothing to refund. The only cost is the network fee of the cancel transaction, paid by whoever cancels.
- *Cancelled* is final. No circuit accepts a cancelled escrow: no deposit, review, dispute, release or refund can follow.
- It cannot be undone. With the authority renounced, no one (the admin included) can change the contract's code to reopen it. Before renouncing, the admin could in principle have installed changed circuits; that power is exactly what the parties are protected from once it is gone.
- The contract stays on-chain as a public record that the deal was abandoned before funding. The notary portal shows it as *Cancelled*, with no funds locked.

**To continue the deal**

- The admin deploys a **new escrow** and everyone goes through the steps again: new configuration, a new terms package, new acceptances.
- Role ids, payout keys and envelope keys can be reused. KYC attestations cannot: each one is anchored to its escrow, so request new ones.

**The parties' vaults**

- The old escrow's role keys, terms package, attestations and log entries stay in each vault, but no longer do anything.
- Keep them as a record of what was agreed, or remove them: back up first (*Vault backup and restore*), then **Erase locally** on the *Private terms vault* card (buyer, seller and resolver pages; type **ERASE**). The notary removes its copy with **Remove custodian copy**.

## Contract v2: loan financing

Loan financing came with contract v2 and works the same in v3 and v4. An escrow is a **cash deal** (v3: the buyer's deposit clears financing; v2: the lender attests it or the buyer waives it, see *Contract versions*) or a **loan deal**: the buyer deposits its own share, and the lender deposits the loan into the same escrow. The release pays the seller both coins, so the seller receives the full price. The contract checks that price = buyer deposit + loan amount, and only accepts coins equal to their committed amounts. v1 terms packages are refused by the v2 dApp.

### Admin: financing and terms

1. **Initialize** tab → *Financing* card: choose **Cash deal** or **Loan**. For a loan, enter the **loan offer expiry** (Unix seconds, no later than the closing deadline) and the **top-up window** in days (default 7), then **Apply**. Like the other settings, this can only change while the escrow is *Initializing*.
2. **Terms & KYC** tab → *Private terms*: enter the **total price**, the **buyer deposit** (the loan amount is the difference), the **lender payout key**, and the optional **loan refusal refund term**. The commitments are written in two transactions.
3. Distribute the packages: buyer and seller get the full terms package; the lender gets a **lender package** holding only what it needs (price, loan amount, refund term, its payout key).

**Amounts and units.** Type the price and the deposit in **whole tokens**, as your wallet shows them: `250000` or `250000.50` for 250,000.50 sEUR. The dApp converts them to the token's **base unit** with the decimals chosen at deploy, and the terms and the contract count in base units: with 6 decimals, 250,000 sEUR is 250,000,000,000. Every page shows amounts back in whole tokens ("250,000.00 sEUR"), always with at least two decimals, so a tiny amount can't pass for a large one. An entry with more decimals than the token has is refused.

Escrows deployed before this change have no decimals setting and are shown with 6. If one was committed with base-unit numbers typed as whole tokens ("250000" for 250,000 sEUR), it really holds 0.25 sEUR: redeploy it to test with the intended amount.

### Lender guide

**Cash deals.** In a v3 cash deal there is no lender: the buyer's deposit clears the financing contingency, so there is no loan to fund and nothing for you to attest. In a v2 cash deal you attest the financing result like the other attestors, or the buyer waives it with the *Financing (cash deal)* card. The rest of this guide is for loan deals.

On the **Lender** page, load the contract and import your lender package. The *Lender terms* card checks its four commitments against the ledger. During the contingency review, the *Loan* card offers:

- **Fund the loan**: deposits exactly the committed loan amount from your wallet.
- **Refuse the loan**: attach your refusal letter; only its hash goes on-chain.
- **Withdraw the loan deposit**: once the loan offer expiry has passed and the deal is still in review, you can take your deposit back. This counts as a refusal. You cannot extend the delay.
- **Refund the lender**: if the deal unwinds after you funded it (refund, expiry), the loan coin is payable only to your committed key. The card shows the repayment coin to import into your wallet.

You can also export openings (price, loan amount, refund term, your payout key) for the notary.

### Buyer: top-up

The *Top-up* card appears on the buyer page for a loan deal.

- While neither the loan nor a top-up is held, you can deposit the loan amount yourself (**Top up the loan amount**) and keep the deal going without the lender.
- **Loan refused or withdrawn, refund term on**: a top-up window opens, ending at the earlier of now + window and the closing deadline. Top up inside it, or **Give up and get refunded at once**. When the window ends without a top-up, anyone can **End the top-up window** and you are refunded.
- **Loan refused or withdrawn, refund term off**: you must top up before the closing deadline. Otherwise the escrow becomes **Forfeited** and your deposit goes to the seller.

### Seller: claiming a forfeited deposit

When the status is **Forfeited**, the seller page shows the *Forfeited deposit* card. Submit your seller KYC if it is missing or expired, then **Claim the forfeited deposit**. The buyer deposit is paid to your committed payout key and the escrow closes. The *Settlement* card lists each coin (deposit, loan, top-up, loan repaid to the lender) and the outcome: released, refunded or forfeited.

### Notary: separate verifications

Each amount has its own commitment, so the notary verifies them separately: **total price**, **buyer deposit**, **loan amount** and **loan refusal refund term** (plus each payout key). The parties export the openings they hold with the opening buttons; the custodian card verifies all amounts at once. The *Locked funds* card shows one verified line for each. The certificate is now *EuNotarialEscrowCertificateV2*, with a financing section: mode, which coins are held or paid, loan lost or withdrawn, the top-up window end, and the refund term (on, off, or undisclosed when no opening was given and the loan was not lost).

### New statuses and outcomes

- **Forfeited**: loan lost, refund term off, no top-up by the closing deadline. Only the seller can claim the buyer deposit.
- **Released**: the seller receives two coins, the buyer deposit and the loan (or top-up).
- **Refunded**, with the red banner *The seller withdrew from the sale and is recorded as defaulting* (v4): the seller used **Withdraw (seller)**. The refund works as below; the banner and the certificate record who backed out.
- **Refunded / Expired**: each coin goes back to whoever deposited it: buyer deposit and top-up to the buyer, loan to the lender. Each coin is paid back in its own transaction: Refund buyer (the deposit), Refund the top-up (if the buyer topped up) and Refund the lender (the loan). The escrow closes once every held coin is paid.

## Contract versions: v4, v3 and v2

Each escrow keeps the contract version it was deployed with, and the dApp keeps working with every supported version: no redeploy is needed after a contract update. New escrows always use the current version, which is recorded with the escrow in the deploying vault. The dApp detects every escrow's version from its circuits on-chain (v3 and v4 have the same circuits, so for those it also reads the ledger) and uses that version's rules, keys and proofs. The status card and the admin console show it as *Contract version v4*, *v3* or *v2*. Wherever this guide says "v3 cash deal", v4 behaves the same.

| Version | What differs for you |
| --- | --- |
| **v4** (current) | Everything in v3, plus the **seller default record**: when the seller withdraws, the ledger records it. The status card shows a red banner and the notary certificate states it. The buyer is refunded in full as before |
| **v3** (earlier, still supported) | Cash deal: the buyer's deposit clears Financing. There is no lender, and nobody attests, waives or voids financing. A seller withdrawal refunds the buyer but is not recorded: the status card and the certificate show it as *not recorded by this version* |
| **v2** (earlier, still supported) | Cash deal: a lender role id is still configured (the admin may use the buyer's). The lender attests Financing on the lender page (**Submit financing**), or the buyer waives it with the *Financing (cash deal)* card. The dispute resolver may void the lender's result. A seller withdrawal is not recorded either |

- Loan deals, the cooling-off period and everything else work the same in all three.
- **Unsupported versions:** an escrow deployed with a version this dApp no longer supports shows the banner *This escrow uses an unsupported contract version* and an *unsupported contract* badge in the switcher, with **Archive** and the explorer link. Other escrows and your vault data are not affected.
- **Archived escrows:** once the escrow open on a role page is archived (switcher → archive icon), that page shrinks to what you need for the next one: your role, the address of the escrow to load, and the list of archived escrows (**Open** takes one out of the archive). The **Role** menu there lets you take another role in the next escrow: a former buyer can join as the seller and the reverse, and a new user simply picks a role. **Join a new escrow** opens the join wizard. The sidebar is unchanged and, while the current escrow is archived, lists every role page. Archiving never deletes anything: keys, packages and the transaction log stay in the vault.
- **Several escrows:** the switcher at the top of the sidebar lists the escrows in your vault. Their names, test cases and token decimals are kept only in your vault and the encrypted packages, never on-chain.

## Cooling-off period

An optional **cooling-off period** lets the buyer walk away for any reason for a few days after the deposit, paying at most a penalty to the seller. It is **off by default** and works for cash and loan deals alike.

### Admin: setting it up

1. **Initialize** tab → *Financing* card → **Cooling-off period (days)**: 0 = off. The period is public, and both parties accept it with the rest of the configuration. Apply this card before generating the terms.
2. **Terms & KYC** tab → **Cooling-off penalty (% of the price)**, shown only when the period is above 0. The penalty is the rate applied to the price, rounded down, and must stay lower than the buyer deposit (the field turns red otherwise). 0 % means no penalty. It is private: only a commitment goes on-chain, as the 8th commitment.
3. Parties now need their terms package imported **before** they accept the configuration. Accepting proves the package opens the deposit, price and penalty commitments.

### Buyer: withdrawing

The *Withdraw from the purchase* card shows the end of the period, the penalty and what you would get back.

- **Inside the period**: **Withdraw from the purchase** sets the status to **Withdrawn**. Then **Refund the withdrawal** pays your deposit minus the penalty to your committed key; the seller can trigger it too. The card shows the refund coin to import.
- **After the period, or with no period**: withdrawing sets **Forfeited**, and the seller can claim your whole deposit. The card warns you in red before you confirm.
- **A failed contingency** (inspection, title, or a lost loan with the refund term on) always gives a full refund through *Cancel and refund*, never a penalty. The withdraw button is blocked in that case.
- Inside the period you can also withdraw from a *Disputed* escrow. After the period, a dispute blocks the withdrawal.
- A loan or top-up already deposited goes back to whoever deposited it: *Refund the lender* and *Refund the top-up*.

### Seller: the penalty, and no release before the end

- While the period runs, the seller page shows when it ends. **No release is possible before then**, even with every contingency cleared.
- After a withdrawal inside the period, the *Cooling-off penalty* card asks for the buyer's refund first (either of you can run it), then **Claim the cooling-off penalty**. Claiming needs your usable seller KYC, as for a release. With a 0 % penalty there is nothing to claim.

### Notary

The penalty has its own opening, **Export cooling-off penalty opening**. A verified opening shows as, for example, "Cooling-off penalty verified: 1.5 % = 3,750 EURe". The certificate has a cooling-off section: days, end date, whether the buyer withdrew, the penalty (or *undisclosed* without an opening), and whether it has been paid.

### Simulator

Tick **Cooling-off period (10 days, 1.5 %)** before **Create simulation** to try it, and move the clock with the simulator time controls.

## Admin guide

The admin sets the escrow up and then steps away: once **Finalize initialization** succeeds, the admin has no power over the funds. Work through the admin console's tabs in this order.

### 1. Prepare (once)

1. Open `http://admin.localhost:3000/admin` and **create the vault** (or restore it from a vault backup, see *Keys, vault and backups*).
2. **Keys** tab → **Generate new key** (or import yours). This is the admin secret key; only its role id goes on-chain. Click **Reveal / export** and keep a copy offline.
3. Connect the wallet (**Connect wallet**, top right) on the preview network and check the DUST card shows enough DUST.
4. Start the local proof server.
5. Collect from the parties, by any channel:
   - the **role ids** of the buyer and seller (each generates its key on the *My role id* page and sends only the id);
   - the role ids of the inspector, lender, title agent and dispute resolver (can come later, before configuring), except the lender in a v3 cash deal, which has none;
   - the buyer's and seller's **shielded payout keys** (each party's *My shielded payout key* card);
   - the **envelope public keys** of buyer, seller, resolver and custodian (for distributing the terms).

### 2. Deploy

**Deploy** tab:

1. Fill in the buyer and seller role ids, the **escrowed token color** (the on-chain id of the shielded token, e.g. a EUR stablecoin) and its **ticker**. The admin role id is filled from your key. Set Token decimals too (6 for sEUR and EURe): amounts are then typed and shown in whole tokens everywhere. Give the deployment a label, or pick a test case, in Name this deployment.
2. Click **Deploy (staged)**. The progress panel shows build → prove → balance → submit → confirm. The deploy carries the 6 initialization circuits; the new address is loaded automatically. The escrow uses the current contract version (v4), recorded with it in your vault.
3. The contract's **maintenance authority key** is created by the deploy and stored only in your encrypted vault.

### 3. Register the other circuits, then renounce the authority

**Contract** tab:

1. **Register remaining circuits**. They go in batches of 4 per maintenance transaction; repeat until *Missing circuits* is empty.
2. **Renounce authority (make immutable)**, then type RENOUNCE to confirm. The contract becomes immutable: nobody, not even you, can change its rules. Parties see the authority status, and the **buyer's deposit is blocked until it is renounced**.

### 4. Fill in the initialization terms

**Initialize** tab: the role ids of the inspector, lender, title agent and resolver (in a v3 cash deal leave the lender field empty, because there is no lender; a v2 escrow still needs it, and the "Use the buyer’s role id (cash deal)" button can fill it), the **closing deadline** (the deposit and the contingencies must be done before it), the **dispute deadline** (later than the closing deadline) and the **KYC policy** (minimum KYC level, maximum AML risk score). Submit with **Apply**. You can apply changes several times while the escrow is *Initializing*; each change starts a new configuration version and clears both acceptances, so finish all changes before the parties accept.

Type each deadline in Unix seconds. Under the **Closing deadline** and **Dispute deadline** fields, the page shows the same moment as `MM/DD/YYYY, HH:MM:SS AM/PM` in your browser's local time zone, and `—` while the field is empty or not a valid number. Check both dates there before you click **Apply**.

### 5. Private terms package

**Terms & KYC** tab → *Private terms package*:

1. Enter the **amount** in whole tokens (converted with the decimals chosen at deploy, see *Amounts and units*) and the buyer's and seller's payout keys. Click **Generate package**.
2. Click **Commit to the contract (configure)**. Only salted commitments go on-chain; the price and payout keys stay in the package.
3. Already generated the package on another address or browser? Use **Restore the package from a backup** with your terms backup file and its passphrase. Never generate a second package once its commitments are on-chain.

### 6. Distribute and back up the package

*Distribute and back up* card:

1. For each recipient (buyer, seller, resolver, custodian), paste their **envelope public key** and click **Encrypt & download**. Send each file `terms-for-<role>.json` to its owner; only their vault can open it.
2. Type a backup passphrase (12+ characters) and click **Download encrypted backup**. Keep the file and the passphrase apart.
3. Finalize requires at least one confirmed backup: the custodian copy or the passphrase backup counts.

### 6b. Send the attestors their assignment

*Assignment notices* card (Terms & KYC tab), one row per attestor whose role id is set (inspector, title agent, resolver):

- **Assignment link**: copy it and send it. It opens their page with this escrow preselected and carries only the address and the role, so it can travel by email or chat.
- **Seal notice**: paste their **envelope key** (shown on their page, *My assignment* card) and send them `assignment-for-<role>.json`. Besides the address and role it carries the escrow's name and the closing and dispute deadlines, which is why it is sealed to them.

Either way they add the escrow to their vault once; the app then checks that their role id is the one set on-chain.

### 7. Whitelist the CASP

*Trusted CASP whitelist*: the app reads the CASP's published issuer keys. Click **Whitelist** on the active key. Without at least one trusted CASP the configuration is incomplete and nobody can accept.

### 8. Wait for both acceptances, then finalize

1. Tell the buyer and seller they can accept. The *Finalize initialization* card shows **Acceptance on-chain: buyer ✓ / seller ✓** and refreshes every 15 seconds (or click **Refresh**).
2. When the card says ready, click **Finalize initialization**. The status becomes **Created**: the buyer can deposit.

Finalize is refused while: a party has not accepted the current version, no terms backup is confirmed, the resolver is also another role, an attestor is the seller, the lender is the seller or the resolver (in a loan deal, or a v2 cash deal), the lender is the buyer in a loan deal, the dispute deadline is not after the closing deadline, or the closing deadline has passed.

### 9. After finalization

- Follow progress on the **Contract** tab (refreshes every 20 seconds) and the **Log** tab.
- Back up the vault (**Vault** tab) after each important step.
- Before funding, **Cancel before funding** is still available to the admin while the escrow is *Initializing*.

## Buyer guide

The buyer agrees to the terms, proves KYC, locks the exact agreed price in the escrow, then either lets the deal close or gets the money back if a contingency fails. Work on your own address, e.g. `http://buyer.localhost:3000/buyer`, with your own wallet account.

### Before the deploy: send three things to the admin

1. **Role id.** Open *My role id* (`/role-id`), click **Generate new key**, save the **secret key** in a password manager, and send only the **role id** to the admin.
2. **Shielded payout key.** On the buyer page, unlock or create the vault, connect your wallet, and click **Show my shielded payout key** (*My shielded payout key* card). Send the 64-hex key: a refund is paid to it.
3. **Envelope public key.** In the *Private terms vault* card, copy the **Envelope public key**. The admin uses it to send you the terms so that only your vault can open them.

None of these three is secret. Never send the secret role key to anyone.

Your vault now holds keys you cannot get back from anyone else. Open **Vault backup and restore** (just under the unlock line) and download an encrypted backup; do it again after you import the terms and your KYC attestation. See *Keys, vault and backups*.

### When the admin says the terms are ready: import, check, accept

1. Choose **Wallet Mode**, connect the wallet and enter the contract address, then **Load**.
2. *My role key*: paste your secret key in *Or derive from an existing key* and click **Import**. The card must show **This key holds: buyer**.
3. *Private terms vault*: **Import package** → choose `terms-for-buyer.json` (leave the passphrase empty). The ledger check must show **amount: match · buyerPayout: match · sellerPayout: match**. Read the amount: that is the exact price you will lock.
4. Check the *Escrow status* and *Initialization checklist*: all items green, maintenance authority renounced (immutable).
5. *Actions* → **Accept configuration**, then approve in the wallet. Your acceptance is tied to this configuration version: if the admin changes anything, you accept again.

### Before depositing: get your KYC attestation

*Buyer KYC (originator)* card → **Request attestation** (in tests, choose a CASP simulator persona; `buyer-clean` passes the default policy). The signed attestation is stored in your vault and pre-checked at once: issuer whitelisted, bound to your role id and payout key, KYC level and AML score within the policy, not expired. Nothing goes on-chain yet. A real CASP may send a file instead: use **Import attestation file**. You have nothing to do on the compliance console (see *Buyer and seller: nothing to do on this console*).

**If the notary asks for your attestation:** *Send to the notary* section of the same card. Paste the notary's **envelope public key** (from the notary's custodian card; it is remembered for this escrow) and click **Export sealed for the notary**: only the notary's vault can open `kyc-buyer-for-notary.json`. Or type a passphrase (8+ characters), **Export with passphrase**, and give the passphrase separately. The attestation carries your KYC level and AML score, so it is never exported as a plain file. Do this only on request: the notary does not need it to verify the escrow.

### Making the deposit

The deposit is one button, **Deposit into escrow** in the *Actions* card. It stays disabled, with the reason shown next to it, until every point below is met (buyer page, Wallet Mode):

1. **Escrow finalized**: the status shows *Created*.
2. **Contract immutable**: the admin has renounced the maintenance authority. While it is still active the deposit is blocked on purpose.
3. **Vault unlocked and buyer role key loaded** (*Role key* card).
4. **Terms package imported**: the *Terms* panel shows **match** for all eight commitments. The deposit coin is built from these terms.
5. **Buyer KYC imported**: *Buyer KYC* card → **Request attestation** (test persona `buyer-clean`) → **Import**. It must come from a CASP the admin whitelisted before finalizing.
6. **Funds in the wallet**: a shielded balance of at least the deposit in the escrow's token. The *Funding & vault* card shows the balance and any shortfall (250,000 for T01). Network fees are paid separately in DUST.
7. **Local proof server running**: the proof is generated on your machine only.

Then **Deposit into escrow** → confirm. The wallet signs, the proof runs locally, and once the transaction is confirmed the status becomes *Funded* and the vault-coin index is recorded automatically. With a cooling-off period, the period starts at this deposit.

**Your wallet key and the committed payout key.** The *Funding & vault* card shows the connected wallet's shielded coin key and compares it with the buyer payout key committed in the terms. If they match, refunds come back to this wallet. If they differ, a warning appears: the deposit still works, but any refund goes to the committed key, not to this wallet. If that is not a wallet you control, ask the admin to correct the terms **before** depositing; after the deposit they cannot be changed.

### When the status is Created: deposit

1. Make sure the wallet's **shielded balance** of the escrow token covers the amount, and that you have DUST for the fee. The *Funding & vault* card shows the amount, your balance and any shortfall.
2. *Actions* → **Deposit into escrow**, confirm, approve in the wallet. Deadline: **before the closing deadline**.
3. The status becomes **Funded**, and *KYC buyer* shows verified. The deposit is one shielded coin of exactly the agreed amount; any other amount is rejected.
4. **v3 cash deal:** the same deposit also clears the **Financing** contingency (the *Contingencies* card shows it passed). In a v2 cash deal it does not (see below).

### During the contingency review

1. **Open contingency review** (buyer or seller) once funded: the status becomes **ContingenciesPending** and the inspector and title agent can attest (in a loan deal the lender deposits or refuses the loan; in a v2 cash deal the lender attests financing).
2. Follow the *Contingencies* card. When an attestor sends you its report bundle, check it in the *Attestor reports* card (below). For each contingency you may:
   - **Waive contingency** (Inspection or Title; Financing only in a v2 cash deal): you accept the risk without that attestation. Final. In a loan deal Financing cannot be waived: top up instead.
   - Wait for the attestor's result.
3. When every contingency is passed or waived, the status becomes **ReadyToClose**.
4. If a result is **failed**: **Cancel and refund**. The status becomes **Refunded**.
5. If you disagree with a result: **Open dispute** before the **dispute deadline**. The escrow freezes until the resolver decides.

**Cash deal.** In a v3 cash deal your deposit already clears the Financing contingency, so there is nothing to waive. In a v2 cash deal, the *Financing (cash deal)* card on your page waives it in one click once the review is open. That waiver is final and does not affect inspection or title; the lender can attest it instead.

#### Check an attestor's report

*Attestor reports* card (buyer, seller and resolver pages, or the Notary portal, which needs no wallet): enter the passphrase the attestor gave you (not needed if the bundle was sealed to your envelope key), then **Open report bundle**. The browser decrypts the bundle, recomputes the report's commitment from the file and its salt and compares it with the escrow on-chain:

- *"… is the report anchored on-chain for the inspection"* with its outcome: it is the report the inspector attested.
- *Does not match*: the file was changed, or it is not the attested report. Do not rely on it.
- *Voided*: it matches a result the resolver voided during a dispute.

**Save the report** writes the original file to disk. Nothing is uploaded.

### Closing

- **Deal goes ahead (ReadyToClose):** buyer or seller clicks **Release to seller**. It needs the seller's KYC on-chain and valid. The funds go to the seller's committed payout key; the status becomes **Closed**.
- **Refunded or Expired:** buyer, seller or resolver clicks **Refund buyer**. The funds go to your committed payout key.
- **The seller withdrew (v4):** the escrow is **Refunded** and the status card shows the red *seller defaulted* banner; refund as above. The contract pays no compensation: if the sale agreement gives you any, claim it from the seller outside the dApp, and ask the notary for a certificate, which states the recorded default. In a v3 or v2 escrow the refund is the same but the default is not recorded.
- **Deadline passed while still Funded or in review:** anyone can **Expire escrow**, then **Refund buyer**.
- **Before your deposit:** buyer or seller can **Cancel before funding**; nothing needs refunding.

The *Settlement* card then shows the payout and a settlement receipt.

## Seller guide

The seller agrees to the terms, proves KYC on-chain, and receives the price when the deal closes. Work on your own address, e.g. `http://seller.localhost:3000/seller`, with your own wallet account (never the buyer's).

### Before the deploy: send three things to the admin

1. **Role id** from *My role id* → **Generate new key** (keep the secret key in a password manager).
2. **Shielded payout key**: seller page → connect your wallet → **Show my shielded payout key**. The price is paid to this key; it must differ from the buyer's.
3. **Envelope public key** from the *Private terms vault* card.

Back up your vault from **Vault backup and restore** (just under the unlock line) now, and again after you import the terms and your KYC attestation. See *Keys, vault and backups*.

### When the terms are ready: import, check, accept

Same steps as the buyer: **Wallet Mode** → **Load** the contract → import your role key (**This key holds: seller**) → **Import package** with `terms-for-seller.json` (all three badges **match**; check the amount and that *sellerPayout* is your key) → **Accept configuration**.

### Your KYC: attestation, then on-chain

1. *Seller KYC (beneficiary)* card → **Request attestation** (test persona `seller-clean`), or **Import attestation file** from a real CASP. The pre-check must pass. If the notary asks for it, the card's *Send to the notary* section exports it sealed (see the buyer's *Before depositing*).
2. *Actions* → **Submit seller KYC**. It can be sent from **Created** onwards and must be on-chain and valid before the release. The *Commitments and compliance anchors* card then shows *KYC seller: verified* with its expiry.
3. If the card warns that the seller KYC **expires soon**, request a new attestation and submit it again: an expired attestation blocks the release.
4. You have nothing to do on the compliance console: it is the compliance officer's tool (see *Buyer and seller: nothing to do on this console*).

### While the escrow is funded

- Buyer or seller can **Open contingency review** once **Funded**.
- Follow the *Contingencies* card. Only the buyer can waive; only the attestors can submit results.
- Disagree with a result? **Open dispute** before the dispute deadline.
- To back out of the sale while **Funded**, in review or **ReadyToClose**: **Withdraw (seller)**. The buyer is then refunded in full. In a v4 escrow this is **final and recorded on-chain as a seller default**: the status card shows *The seller withdrew from the sale and is recorded as defaulting* to every party, and the notary certificate states it. The contract holds none of your funds, so it pays no compensation itself: the buyer claims any compensation under the sale agreement, outside the dApp. A v3 or v2 escrow refunds the buyer but records nothing.

### Getting paid

1. When the status is **ReadyToClose**, buyer or seller clicks **Release to seller**. The app checks your seller KYC (verified, issuer still whitelisted, not revoked, not expired) before proving.
2. The release spends the vault coin, so your browser needs its position (the vault index). The buyer's browser records it at the deposit (*Funding & vault* → *Vault tracking*). If your browser did not make the deposit, the app finds the deposit transaction on the public chain by itself before the release. To check beforehand, the *Vault tracking* card (shown from **Funded** on) has **Locate vault index**; if that fails, paste the deposit transaction hash or the index the buyer shares.
   In a **loan deal** the release also spends the lender's loan coin (or the buyer's top-up coin), which has its own index. The same card then shows *Loan coin index* with **Locate loan / top-up coin**: it reads the lender's deposit transaction (paste its hash if the app cannot find it) and saves the index. If the indexer is down, type the index in the field below and click **Set**; a wrong index only makes the proof fail.
3. The payout is encrypted to the seller's wallet, so the release works as soon as it is sent from the **seller's wallet** (the connected wallet's own key is always known). To send it from another wallet, for instance the buyer's, the seller first shows the wallet's encryption key (*Vault tracking* → *Payout encryption keys* → **Show my wallet's encryption key**) and the sender pastes it in the **Seller** row and clicks **Set**. The key is public and is saved in the sender's vault.
4. The status becomes **Closed**. The *Settlement* card shows the payout to your committed key and a settlement receipt; **Export payout coin** gives the coin details if your wallet does not list it yet.

After a dispute settled in your favour (**Settled**), the **resolver** executes the release.

## Inspector, lender and title agent guide

Each attestor submits one result for their contingency, once, during the contingency review. Only a hash of the report goes on-chain; the report itself stays with you.

| Attestor | Page | Contingency | Action |
| --- | --- | --- | --- |
| Inspector | `/inspector` | Inspection | Submit inspection |
| Lender | `/lender` | Financing | Submit financing |
| Title agent | `/title-agent` | Title | Submit title |

The lender attests the financing result only in a **v2 cash deal**. In a **v3 cash deal** there is no lender and no financing attestation: the buyer's deposit clears the financing contingency. In a **loan deal** the lender's deposit is its approval (see the *Lender guide*).

### Before the deploy

Open *My role id* → **Generate new key**, keep the secret key safe and send only the **role id** to the admin, who sets it on the **Initialize** tab. You must be independent: the app refuses to finalize if an attestor's role id is the seller's.

### Receive your assignment (inspector, title agent, v2 lender)

On your page, unlock the vault and send the admin your **envelope key** (*My assignment* card). The admin sends you an **assignment link** or an `assignment-for-<role>.json` notice:

- **Link**: open it, then **Add and open**.
- **Notice file**: **Import assignment notice**.

The app checks your role id is set on-chain for that escrow, adds it to your vault under its name and opens it; the card then shows the closing and dispute deadlines. Import your role key once (*My role key*) and the escrow stays in your escrow switcher.

### When the status is ContingenciesPending

1. Open your page on your own address (e.g. `http://inspector.localhost:3000/inspector`), unlock the vault, choose **Wallet Mode** and **Load** the contract (or use your assignment notice). You can check everything without a wallet; connect one before **Submit on-chain**, which pays a small DUST fee.
2. *My role key*: import your secret key. The card must show **This key holds: inspector** (or lender, titleAgent).
3. *Attestation* card:
   1. **Choose document**: your report (PDF or any file). The browser hashes it locally with a fresh random salt; the file is never uploaded.
   2. Pick the **Outcome**: *Favourable (pass / approve / clear)* or *Unfavourable*.
   3. **Submit on-chain** and confirm. The result is anchored with the **Report commitment**.
4. Export the **report bundle** (the report, its salt and its commitment). The export card lists **Buyer**, **Seller**, **Notary** and **Dispute resolver**; add anyone else with **Add recipient**.
   - Paste each recipient's **envelope key** once: buyer, seller and resolver find it on their *Private terms vault* card, the notary on the custodian card. Keys are remembered for this escrow (they are public keys), and a key already saved for someone else is refused, so the seller's key cannot end up in the buyer's file.
   - **Export sealed file** per row, or **Export for all**. Each file is named after its recipient (`title-bundle-for-seller.json`) and says inside who it is for; each row then shows the date it was sent.
   - No envelope key? **Export with passphrase** makes one file; give the passphrase separately.

   Recipients check the bundle in their *Attestor reports* card (or the Notary portal). Later, *Submitted reports* lists every report you committed with its salt: **Re-select the report to export again** (the file must hash to the committed report); the remembered keys and sent dates are there again.

### Rules

- One result per contingency. After it, the card says *An outcome is already on record*.
- A wrong result can only be undone by the **dispute resolver**, during a dispute (**Void a contingency result**). You can then attest again.
- A favourable result clears your contingency; an unfavourable one lets the buyer **Cancel and refund**.
- The salt of every report you committed is kept in your vault: back it up (see *Keys, vault and backups*).

## Dispute resolver guide

The resolver acts only when buyer or seller opens a dispute, and must decide **before the dispute deadline**: after it, anyone can expire the escrow and the buyer is refunded. The resolver must be a role id distinct from every other party.

### Before the deploy

1. *My role id* → **Generate new key**; send only the role id to the admin.
2. On `/resolver` (your own address), unlock the vault and send the admin your **Envelope public key** (*Private terms vault* or *My assignment* card). The admin may also send you an assignment link or notice (see *Receive your assignment* above).
3. When the admin sends `terms-for-resolver.json`, **Import package** and check the three badges show **match**. You need the terms to execute a payout after your decision.

Back up your vault from **Vault backup and restore** (just under the unlock line) once your role key and the terms are in it: without them you cannot resolve a dispute. See *Keys, vault and backups*.

### When a dispute is opened (status Disputed)

1. **Wallet Mode** → connect the wallet → **Load** the contract → import your role key (**This key holds: resolver**). Your *Actions* card shows only what you can do now.
2. Review the evidence the parties send you (an optional encrypted note from **Open dispute**, the attestors' reports and bundles) and the *Contingencies* card.
3. Decide:

| Decision | Action | When allowed | Result |
| --- | --- | --- | --- |
| The seller should be paid | **Resolve: settle to seller** | every contingency is cleared (passed or waived) | **Settled** |
| The buyer should get the money back | **Resolve: refund buyer** | always while Disputed | **Refunded** |
| An attestation was wrong | **Void a contingency result** (choose which) | that contingency has an attested result (loan deal: Financing only after a loan refusal; a v3 cash deal's Financing is cleared by the deposit and cannot be voided) | the attestor can submit again |
| The dispute has no merit | **Dismiss dispute** | always while Disputed | the escrow resumes |

### Executing the payout

- After **Settled**: only you can click **Release to seller**. The seller's KYC must be on-chain and valid.
- After **Refunded**: you, the buyer or the seller can click **Refund buyer**.

Both spend the vault coin, so the browser that sends them needs the vault index, which the buyer's browser records at the deposit. Your browser did not make the deposit: the app finds the deposit transaction on the public chain by itself. The *Vault tracking* card has **Locate vault index** to check beforehand, or to paste a deposit hash or index if that fails. Payouts to a wallet other than the connected one (refunds to the buyer or the lender, for instance) need that wallet's encryption key, entered in *Vault tracking* → *Payout encryption keys* as for the release, or the action is sent from the payee's own wallet. Every decision is final and asks for confirmation.

## Notary guide

The notary verifies the escrow independently and keeps the custodian copy of the terms. Everything happens on the **Notary portal** (`/verify`), with no wallet and no fee: the portal reads the public chain and checks files locally, without uploading them.

### Open the escrow

Open **Notary** in the sidebar (or pick Notary in Join an escrow), paste the **contract address** and click **Verify**. The page `/verify/<address>` refreshes every 20 seconds and shows the status, deadlines, contingencies, commitments and compliance anchors.

### Before closing: become the custodian

The admin needs a confirmed backup of the private terms before finalizing; the custodian copy is that backup.

1. *Custodian copy of the terms* card: create or unlock your vault on this page.
2. Copy the **Custodian envelope public key** and send it to the admin.
3. When the admin sends `terms-for-custodian.json`: **Import the custodian copy**. It is checked against the on-chain commitments and stored encrypted in your vault; a wrong or mismatching file is refused.
4. You hold no role key: you can never act on the escrow, only restore the terms.

Later, with the copy held:

- **Restore to a party** who lost their vault: choose the recipient, paste their envelope public key, **Encrypt & download**, and send them the file.
- **Single openings**: export one term on its own (price, deposit, a payout key…), or click **Verify the amounts now** to verify every amount in the copy at once (price, deposit and, when they apply, loan amount, refund term and cooling-off penalty) and add them to the certificate. Payout keys are not included: export and load those separately if you need them.
- **Download an offline archive** with a passphrase (12+ characters).
- **Remove the custodian copy** only once the escrow is closed or archived (type REMOVE).

The custodian copy lives only in the vault of the address you opened the portal on. After importing it, open **Vault backup and restore** at the bottom of the portal and download an encrypted backup; on a new address or computer, the same section offers **Restore a vault from a backup**.

### Openings: proving one private term

The price, the deposit, the payout keys and the other private terms are never on-chain in clear: the escrow holds only a **commitment** for each (a hash of the value and a random salt). An **opening** is a small file, `opening-<kind>.json`, that reveals **one** of these values with its salt. **Load opening** recomputes the commitment in your browser and compares it with the one on-chain: ✓ proves the value is exactly the one the escrow was configured with. Nothing else is revealed.

Parties holding the terms (buyer, seller, resolver) export openings from their *Private terms vault* card; as custodian you export them from your copy.

| Opening (`kind`) | Proves | When to load it |
| --- | --- | --- |
| Price (`price`) | the agreed sale price | almost always: it is what the deed records |
| Buyer deposit (`amount`) | the amount the buyer locked | loan deals (deposit ≠ price); in a cash deal it equals the price |
| Buyer / seller payout key (`buyerPayout`, `sellerPayout`) | the shielded key that is refunded or paid | only to certify who receives the funds |
| Loan amount, lender payout key, refund term (`lenderShare`, `lenderPayout`, `loanTerms`) | the loan terms | loan deals, if the deed records the financing |
| Cooling-off penalty (`coolingOff`) | the withdrawal penalty | only when the cooling-off term is on |

**None is required.** Load only what your act needs; a cash deal usually needs the price alone. Without any opening the certificate still proves everything public: status, locked funds, contingency results, KYC anchors and deadlines, but states no amount.

How loaded openings behave:

- **One file per click**: repeat **Load opening** for each file.
- **They add up**: every opening that matches goes into the certificate.
- **One per kind**: loading a second opening of the same kind replaces the first.
- **A failed one is not added**: it is listed with ✗ (altered file, other escrow or older terms) and leaves a valid one already loaded in place.
- **Kept until you leave the page**: reloading or leaving `/verify/<address>` clears them. Load everything, then export or print the certificate in the same visit.

### When the parties ask for verification

*Proof of locked funds* states whether the price is locked and not paid out. *Local verifier* checks files against the chain:

| You receive | From | Load with | Proves |
| --- | --- | --- | --- |
| An opening file (`opening-price.json`, …) | buyer, seller or your custodian copy | **Load opening** | that one term matches its on-chain commitment (see *Openings* above) |
| A KYC attestation file (`kyc-<party>-for-notary.json` sealed to your key, `kyc-<party>.json` with a passphrase, or a plain file from a CASP) | buyer or seller | **Load CASP attestation** (type the passphrase in the field next to it first, if the file has one; a file sealed to your key needs your vault unlocked) | it is signed by a whitelisted CASP and anchored as the buyer's or seller's KYC. Optional: the on-chain KYC anchors already prove this; the result is shown, not added to the certificate |
| A report bundle | an attestor | *Attestor reports* card → passphrase (if any), **Open report bundle** | the report is the one committed on-chain for that contingency (and its outcome) |
| A report + its document salt (plain) | an attestor | enter the **Document salt**, then **Load document** | the same, without a bundle |

### Issue the certificate

*EU notarial escrow certificate*: it states the status, locked funds, contingencies, KYC anchors and, for a v4 escrow, whether the seller defaulted (`sellerDefault`: *recorded* and *defaulted*; for a v3 or v2 escrow *recorded* is false, meaning unknown). **Export JSON bundle** (the proof bundle with the verified openings, never their salts) or **Print / save as PDF**, ready for a qualified electronic seal or signature.

### Checklist before the deed

1. **Open the escrow** (`/verify/<address>`) and check the **status**: *ReadyToClose* (all contingencies passed or waived) before the release; *Closed* once the seller is paid.
2. **Proof of locked funds**: the price is locked and nothing has been paid out yet.
3. **Verify the price**: as custodian, **Verify the amounts now**; otherwise **Load opening** with the price opening from the buyer or seller. Add the deposit or loan openings in a loan deal, and the payout keys only if the deed must state who is paid.
4. **Contingencies**: each one is passed or waived. For an attested result, open the attestor's report bundle (*Attestor reports*) and check it matches; a v3 cash deal shows Financing *passed* (cleared by the buyer's deposit), with no attestor report. In a v2 cash deal, Financing is either *waived* by the buyer or *passed* by the lender's attestation (check the lender's report bundle like the others).
5. **KYC**: the buyer's and seller's KYC anchors are verified, by a whitelisted CASP, not revoked, and the seller's has not expired (**Load CASP attestation** if a party sends you the file; optional).
6. **Deadlines and timing**: the cooling-off period, if any, is over (no release before). Note the dispute deadline: once it passes, an escrow still waiting for the seller's valid KYC can be expired and the buyer refunded.
7. **Seller default** (v4): the status is **Refunded** with *The seller withdrew from the sale and is recorded as defaulting* if the seller used **Withdraw (seller)**. A refund after a failed contingency, a dispute or an expiry carries no such banner. In a v3 or v2 escrow nothing is recorded, so do not read the absence of the banner as "the seller did not withdraw".
8. **Issue the certificate** in the same visit (**Export JSON bundle** or **Print / save as PDF**) and seal or sign it.

## Compliance officer guide

The compliance officer watches the KYC side of the escrow and, when a CASP withdraws an attestation or a key, puts that revocation on-chain. The page is `/compliance`; it talks to the CASP through the dApp's server, so the CASP's officer token never reaches the browser.

### Buyer and seller: nothing to do on this console

The compliance console is the compliance officer's tool. A buyer or seller who has just requested a KYC attestation does nothing there: the attestation does not appear on the console until it is on-chain. Each party continues on their own page.

**Buyer** (`/buyer`, *Buyer KYC (originator)* card):

1. Check that the pre-check passes and note the validity dates. The attestation is now encrypted in your vault; nothing is on-chain yet.
2. Back up your vault.
3. When the status is *Created*, **Deposit into escrow**. The deposit puts your KYC on-chain at the same time, and *KYC buyer* turns *verified*.

**Seller** (`/seller`, *Seller KYC (beneficiary)* card):

1. Check that the pre-check passes, then back up your vault.
2. From *Created* onwards: *Actions* → **Submit seller KYC** (a separate transaction). The *Commitments and compliance anchors* card then shows *KYC seller: verified* with its expiry.
3. If the card warns that it **expires soon**, request a new attestation and submit it again: an expired attestation blocks the release.

**Where the console comes in.** Once a party's KYC is on-chain, the compliance officer can pick its reference (`buyerKycRef` / `sellerKycRef`) and look up its status at the CASP. If the CASP revokes it, the officer broadcasts the revocation; for the seller, that blocks **Release to seller** until a fresh attestation is submitted. Neither party has anything to do for this, except the seller re-submitting after a revocation.

If a notary asks for proof of KYC, export your attestation from the *Send to the notary* section of your KYC card (sealed to the notary's envelope key, or with a passphrase): they check it on the Notary portal with **Load CASP attestation**, not on the compliance console.

### Set up (once)

1. The CASP simulator prints an **officer token** (and optionally a notary token) at start. Put them in the dApp's `.env.local` as `CASP_OFFICER_TOKEN` and `CASP_NOTARY_TOKEN`, then restart the dApp.
2. On `/compliance`, choose **Wallet Mode**, enter the contract address and click **Load**. No wallet is needed to monitor: without one, the console reads the escrow straight from the indexer (KYC anchors, revoked references, which CASP keys are whitelisted). Connect a wallet (any wallet) only to **Broadcast on-chain** a revocation, which pays a small DUST fee.

### Check the escrow's KYC at any time

- *CASP connection*: **Connected**, and each CASP issuer key shows **whitelisted on this escrow** or **not whitelisted**.
- *CASP record* for the buyer's and seller's attestation references: **Attestation status** and **Travel Rule record** straight from the CASP. Source of funds is attested by the CASP; shielded inputs cannot be traced on-chain.

### When the CASP revokes an attestation or its key

1. *Revocations* card: enter the **Attestation reference (kycRef)** shown in the escrow's compliance anchors and a **Reason**, then **Request signed revocation**. Or **Import revocation file** if the CASP sent one.
2. The console checks the CASP's signature against the whitelisted key: **Signature valid for the whitelisted issuer key**.
3. **Broadcast on-chain**. Anyone may send it (the contract checks the CASP signature, not the sender).

Effect: a revoked seller attestation, or a revoked issuer key, blocks **Release to seller** until the seller submits a fresh, valid attestation.

## Keys, vault and backups

Four different keys are involved. Only the first must stay secret; the other three are meant to be shared.

| Key | Who has one | Where it comes from | Share it? | Used for |
| --- | --- | --- | --- | --- |
| Secret role key | every role except notary and compliance | *My role id* → Generate new key (admin: Keys tab) | **Never** | proving your role in zero knowledge |
| Role id | same | derived from the secret role key | yes, with the admin | written in the contract to recognise you |
| Shielded payout key | buyer, seller | your wallet, *My shielded payout key* | yes, with the admin | where a refund or the price is paid |
| Envelope public key | buyer, seller, resolver, custodian | your vault, *Private terms vault* or *Custodian* card | yes, with the admin | receiving the terms encrypted to you only |

### The vault

- The vault is the encrypted store in your browser: role keys, terms package, KYC attestations, report salts, the transaction log (admin: also the admin key and the contract authority key).
- It is protected by your **vault passphrase** (8+ characters) and is tied to the **address** you opened the dApp on: `localhost:3000` and `buyer.localhost:3000` are two different vaults.
- **Lock** clears the keys from memory and empties the admin console's forms.

### Back up

- **Admin (admin console → Vault tab):** **Download encrypted backup** with a backup passphrase of 12+ characters. It contains everything in the admin's vault, including the contract authority keys and, if you tick it, the admin secret key. Keep it offline, apart from its passphrase.
- **Parties and notary (every party page and the Notary portal):** unlock the vault, open the **Vault backup and restore** section (collapsed; under the unlock line on party pages, at the bottom of the Notary portal), type a backup passphrase twice and click **Download encrypted backup**. The file holds your role keys, payout keys, terms package, KYC attestations, report salts, custodian copies, envelope key and transaction log. It never holds the admin secret key or a contract authority key, even when every page runs on the same address. Back up after each step that adds something to the vault: importing a role key, importing the terms, importing an attestation, committing a report.
- **Terms package only:** the passphrase backup on the admin's *Distribute and back up* card, the **Download encrypted backup** button in a party's *Private terms vault*, or the notary's custodian archive.
- **Role key:** keep the secret in a password manager when you generate it. A lost role key cannot be recovered: that role is lost for the escrow.

### Restore or move to another address

- **Moving to another address or browser** (e.g. `localhost:3000` → `admin.localhost:3000` or `seller.localhost:3000`): on the new address there is no vault yet, and a **Restore a vault from a backup** card appears (admin: on the Vault tab; parties: under *Create vault*; notary: at the bottom of the portal). Choose the backup, enter its passphrase, **Decrypt and preview**, choose a new vault passphrase, **Create the vault and restore**. If the backup holds a single escrow, the party page loads it; on the notary portal, the escrow you hold the terms for opens.
- **Into an existing vault:** admin Vault tab, or the **Vault backup and restore** section on a party page or the Notary portal → *Restore from a backup* → **Decrypt and preview** → **Restore (merge)**. Nothing is deleted; where the backup disagrees, the current value is kept and the difference listed.
- **Admin keys stay on the admin page:** restoring an admin backup on a party page or the Notary portal brings in the role keys, terms, attestations, envelope key and transaction log, but not the admin secret key or the contract authority keys. The page warns you before and after the restore; restore that file on the admin page to get them back.
- **Party lost the terms:** import a fresh `terms-for-<role>.json` from the admin or the custodian.

### Removing keys and data

- **Remove key from this vault** (type REMOVE): the role key is kept in the vault's history and **Restore removed key** brings it back.
- **Erase locally** (type ERASE) deletes the escrow's terms, attestations and role keys from this browser, with no history. If no one else holds the terms, payout and refund become impossible: back up first.

## Transaction log, fees and DUST

### The transaction log

Every transaction your browser builds is logged in your vault: when, which action, which role, which escrow, the outcome (**in progress**, **confirmed**, **failed**, **interrupted**), the transaction hash and block, or the error. Find it on the **Log** tab (admin) or the **Transaction log** card at the bottom of every party page.

- **Interrupted** = the page was closed before the outcome was known. Check the wallet history, or import the history from the chain.
- **Import history from chain** reads every transaction of the escrow from the public indexer, including those made by other parties. Your own entries get **on-chain ✓**, the others are marked **from chain**. The chain does not reveal who sent a transaction: where several roles could, the log lists them (e.g. *buyer / seller ?*).
- **Export CSV**, **Export JSON** or **Export PDF** for an auditor or a spreadsheet. The PDF is a printable A4 landscape table of the entries currently shown (same filters), oldest first, with the full transaction hashes, block heights, fees and any error text; it is built in your browser and nothing is uploaded.
- Only public facts are logged: never keys, terms or attestations.

### Fees

- Every transaction costs a fee in **DUST**, paid by the wallet of the person who sends it. DUST is generated over time by the **NIGHT** the wallet holds (up to 5 DUST per NIGHT).
- The admin console's *DUST* card shows the balance in whole units. If a wallet refuses with *Not enough DUST*, the error adds the wallet's DUST report: a low balance means wait or get NIGHT; a good balance means a wallet-side sponsoring problem.
- The escrow token itself (e.g. EURe) is separate: the buyer needs the full price in that token **and** DUST for the fee.
- Reading the chain, the Notary portal and Simulator Mode cost nothing.

## Troubleshooting and FAQ

| What you see | Why | What to do |
| --- | --- | --- |
| The vault card says the page is not secure (or *Cannot read properties of undefined (reading 'importKey')*) | The address is not a secure page (e.g. a LAN IP) | Use `localhost`, `127.0.0.1` or a `*.localhost` name |
| A role page starts with an empty vault | Each address has its own vault | Use the address you used before, or restore a vault backup |
| *Contract state not found on this network* | Wrong address, wrong network, or a contract from before the 0.36 upgrade | Check the address and the wallet's network; redeploy if the contract is from an older build |
| *This contract was deployed on the ledger 8 era* | Built with the previous compiler | Deploy a new escrow |
| *TERMS\_COMMITMENT\_MISMATCH* | The terms package is not the one committed on-chain | Ask the admin (or custodian) for the right `terms-for-<role>.json` |
| *This envelope is addressed to another key* | The file was encrypted to another envelope key, or opened on another address | Send the admin the envelope key of the vault you use, and get a new file |
| *Configuration is incomplete* on Accept | An initialization item is missing, often the CASP whitelist | The admin completes the checklist |
| Accept is disabled, *Already accepted at this version* | You already accepted | Nothing; if the admin changes the configuration, accept again |
| The admin page still says *Buyer and seller must accept* | It shows an older reading | Wait 15 seconds or click **Refresh** on the Finalize card; check the acceptance badges and version |
| Deposit blocked: *maintenance authority is still active* | The admin has not renounced the authority | The admin registers all circuits and clicks **Renounce authority** |
| Deposit blocked: *Shielded balance too low* | Not enough of the escrow token | Top up the shielded balance of the committed wallet, before the closing deadline |
| *Not enough DUST* | Fee budget too low, or wallet sponsoring problem | Read the DUST report in the error; wait for DUST or get NIGHT |
| *Local proof server not reachable* | Proof server not running | `npm run proof-server:start` (image 9.0.1) |
| *issuer not whitelisted* on a KYC pre-check | The CASP key changed or was never whitelisted | The admin whitelists the active CASP key (before finalization) |
| Release blocked: *ERROR\_SELLER\_KYC\_REQUIRED* / *ERROR\_KYC\_EXPIRED* | Seller KYC missing or expired on-chain | The seller requests a new attestation and clicks **Submit seller KYC** |
| *CASP simulator unreachable* | The simulator is not running | Start it on port 8787 |
| Banner *This escrow uses an unsupported contract version*; the switcher shows *unsupported contract* | The escrow was deployed with a contract version this dApp no longer supports (supported versions keep working, see *Contract versions*) | Click **Archive** on the banner (or in the switcher), then deploy or open an escrow made with a supported contract. Its vault record, keys and terms are kept |
| Banner *This page is out of date* (Health: *Compiled contract and ZK keys* degraded) | The page or the dApp server predates the last contract compile | Restart the dApp (`npm run dev`, or `npm run build && npm start`) and reload the page |
| Health: *Compiled contract and ZK keys* degraded, with *contract v2* | The earlier contract version is not compiled with its keys | Run its full ZK build (see `CLAUDE.md`, *Commands*), then restart the dApp |
| Opening a v2 escrow reports a verifier key mismatch | The frozen v2 source is not the revision that escrow was deployed with | Put that revision in `contract/versions/v2/`, compile it again and restart the dApp |
| *Cash deal: financing is cleared by the buyer's deposit* | You tried to waive or void Financing in a v3 cash deal | Nothing to do: the deposit already cleared it |
| *This contract version has no financing attestation* | The lender tried to attest financing in a v3 escrow | Nothing to do: the buyer's deposit clears it |
| Banner *The seller withdrew from the sale and is recorded as defaulting* | The seller used **Withdraw (seller)** in a v4 escrow | Nothing to fix: the buyer is refunded in full (**Refund buyer**). Compensation, if any, is claimed under the sale agreement |
| Health: *Compiled contract and ZK keys* degraded, with *contract v3* | Contract v3 is not compiled with its keys | Run its full ZK build (see `CLAUDE.md`, *Commands*), then restart the dApp |
| Release fails: *Index of the loan or top-up coin unknown* | The loan coin's index is read from the lender's deposit transaction and the indexer did not answer | In *Vault tracking* click **Locate loan / top-up coin** (paste the lender's deposit hash if needed), or enter the index by hand and click **Set** |
| Release fails: *Unable to resolve encryption public key for recipient …* | The payout goes to a wallet other than the connected one and its encryption key is unknown | Send the action from the payee's wallet, or enter that party's key in *Vault tracking* → *Payout encryption keys* |
| Indexer errors (HTTP 502 / 503, *Indexer too slow*), Health: indexer down | The public indexer is overloaded or restarting; heavy queries (a block's full state) can make it worse | Wait a few minutes and click once; a different preview indexer can be set in `midnight.config.json` (`indexer`, `indexerWS`), then restart the dApp. The dApp retries gateway errors itself |
| *Loan-financed escrow: top up instead of waiving financing* | Financing cannot be waived in a loan deal | Wait for the lender's deposit, or top up the missing amount |

**Can the amount be changed after acceptance?** Only before finalization: the admin generates a new package and configures again, and both parties accept again.

**Why is there no financing step in a v3 cash deal?** The buyer's deposit locks the full price, so it proves the funds itself: the contract marks Financing passed at the deposit. No lender is configured and nobody attests or waives financing. Escrows deployed with v2 keep their own rule (the lender attests, or the buyer waives).

**If the seller withdraws, does the buyer get compensation?** The buyer gets the whole deposit back. The contract can only pay from coins it holds, and it holds none of the seller's, so it cannot pay compensation itself. A v4 escrow records the seller's withdrawal on-chain and the notary certificate states it, which is the evidence for claiming compensation under the sale agreement. A contract-enforced compensation would need the seller to lock a security deposit (a seller bond); that design is postponed (see the design document *Seller withdrawal compensation (seller bond)*).

**Why does my older escrow show no seller default?** Only v4 records it. A v3 or v2 escrow keeps its own rules for its whole life and shows the default as *not recorded*; deploy a new escrow to get the record.

**Do I need to redeploy after a contract update?** No, as long as the escrow's version is still supported: the dApp detects each escrow's version and uses its rules and keys. New escrows use the current version.

**Why does a payout need the payee's encryption key?** Every shielded coin is encrypted to its owner, and the app can only look up the key of the connected wallet. A payee's committed key identifies the coin owner but cannot encrypt, so the payee's encryption key is needed unless the payee's wallet sends the action.

**Can I accept or deposit on behalf of someone else?** No. Every action proves the caller's own role key, and payouts go only to the committed payout keys.

## Glossary

| Term | Meaning |
| --- | --- |
| Attestation (contingency) | The inspector's or title agent's on-chain result, anchored with a hash of their report (financing: cleared by the buyer's deposit in a v3 cash deal, by the lender's deposit in a loan, attested by the lender in a v2 cash deal) |
| CASP | Crypto-asset service provider: the regulated KYC provider whose signed attestations the escrow accepts |
| Closing deadline | The deposit and the contingency review must be done before it; after it the escrow can be expired |
| Commitment | A salted hash of a private value (price, payout key) stored on-chain instead of the value |
| Configuration version | A counter that increases on every configuration change; acceptances are tied to it |
| Contract version | The version of the escrow contract an escrow was deployed with (v4 current, v3 and v2 still supported); its rules apply for the escrow's whole life |
| Custodian copy | The notary's escrowed backup of the terms package |
| Dispute deadline | Last moment to open a dispute, and the resolver's deadline to decide |
| DUST / NIGHT | DUST pays transaction fees; it is generated by the NIGHT a wallet holds |
| Envelope | A file encrypted to one person's envelope public key |
| Escrow color / token | The on-chain identifier of the shielded token held in escrow |
| KYC policy | Minimum KYC level and maximum AML risk score the escrow accepts |
| Maintenance authority | The key that could change the contract's circuits; renounced to make the contract immutable |
| Opening | One private value plus its salt, so a third party can check it against its commitment |
| Role id | The public fingerprint of a secret role key, written in the contract |
| Seller default | v4: the on-chain record, set once by **Withdraw (seller)**, that the seller backed out of the sale. The buyer is refunded in full; compensation is claimed under the sale agreement, not paid by the contract |
| Shielded payout key | The wallet key a refund or the price is paid to |
| Terms package | The private price and payout keys with their salts; it opens the on-chain commitments |
| Vault | The encrypted store in your browser, one per address |
| Vault coin / vault index | The shielded coin holding the escrowed price, and its position in the chain's coin tree (needed to pay it out) |
