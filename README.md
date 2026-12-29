# NEXTON V2 / NXTN

## Also served here: Quote to Payout

`/quote-to-payout/` is the page of a separate project by the same team, the entry for the BNB Privacy Hackathon. Its source is [minikwave/quote-to-payout](https://github.com/minikwave/quote-to-payout). The folder `quote-to-payout/` is a build of it, made and copied with `node sync-site.mjs ../quote-to-payout`, and `source.json` in it names the commit. It has its own headers in `site.mjs`, because it talks to BNB Smart Chain testnet and to Zama's testnet service. Receipts keeps its own rules and its own release number.

## 2.10 · Payout arrival check

Open `/arrivals` or `/arrivals?lang=ko` and add a CSV of payouts you already sent, up to 300 rows. For each transaction the browser reads public sources run by different operators. A payout counts as arrived only when two of them name the same block and show the same transfer of the right token to the right address. When something is off, the page says what the transaction itself shows:

| Result | Meaning |
| --- | --- |
| Arrived in full, short, more than sent | The amount that reached the recipient, added up when it came in parts. If the missing part went to another address in the same transaction, that address is shown, because it is usually a fee taken from the payout |
| Different token | The recipient got a look-alike such as USDC.e instead of USDC |
| Different address, no transfer, failed | The token went elsewhere, did not move, or the transaction failed |
| Payout failed inside | The transaction went through and the payout in it did not. Smart accounts (ERC-4337) and Safe wallets can end like this: the transaction's own status is success, and nothing reached the recipient. The page finds the transfer that the call asked for, and names a balance that was too small when the wallet left that reason |
| Listed twice | Another row already uses the transfer. Either one payout is listed twice or one was never sent |
| Not found | Two sources do not know the hash. If another network does, it is named |
| Not confirmed | Fewer than two sources answered, they disagree, or several payout rows match the same remaining transfers (`ALLOCATION`) |

It also points out amounts below the quote, the same amount sent to the same address within a day, and how long each payout took from the quote.

Exact single-transfer matches are assigned first. Split transfers are added only when the remaining transfers belong to one unresolved payout row. If several rows can use the same transfers, each stays unconfirmed; an order-to-event mapping from the ledger is needed. Reordering the CSV does not assign those split amounts to a different order.

The heading, **To check** filter and saved `needsReview` count include every notice, including a missing recipient and a transfer recorded within the last hour. An amount-only match therefore remains visible for review. The median wait is the middle value for an odd count and the mean of the two middle values for an even count. Only nonnegative, known waits are counted. Quote times require a real calendar date and a time zone; an unusable chain timestamp leaves the wait unknown while preserving the transfer observation and CSV export.

* **Columns**: `chain`, `asset`, `tx_hash` and `sent` are required. `recipient`, `quoted`, `quoted_at` and `id` are optional, the order is free and other columns are ignored. A time needs its zone.
* **Networks**: Ethereum, BNB Smart Chain, Polygon, Avalanche, XDC Network, Arbitrum One, Base, OP Mainnet and Tron, for USDC and USDT. XDC has USDC only and Tron has USDT only. Tokens are matched by contract, never by symbol. [rails.ts](src/lib/v2/rails.ts) lists the contracts and the sources. Solana is not included, because only one source answers a browser without a key.
* **CSV rows**. Match the header width, keeping a separator for each empty cell. In a comma-separated file use `1234.50` or `"1,234.50"`. Rows with extra or missing cells are marked `NOT_READ` with reason `COLUMNS` and identified only by row number. They do not enter lookups or totals.
* **Times**. The page shows the transaction time. The CSV records `arrived_at` only for a transfer attributed to that row with a known timestamp, including short or excess transfers. Check the verdict and notices before interpreting the time.
* **What leaves the browser**: transaction hashes, to the sources listed on the page. Addresses, amounts and payout ids do not. The list is not stored.
* **Limits**: the check sees token transfers on the chain. It cannot see bank legs, who owns an address, or whether a payout was owed. Nothing on the page authorizes a payment or a refund.

The same check runs on the command line, and writes a report with one line per row:

~~~sh
npm run arrivals -- payouts.csv report.csv
~~~

A payout can fail inside a transaction whose own status is success. In about two days of Ethereum, eleven hours of Polygon and seven of Arbitrum One, 53 transfers of USDC and USDT by smart accounts ended that way, worth 19,300 dollars together. On Polygon and Arbitrum One each paying wallet held enough for the transfer and was short of its own fee, by less than a fifth of a cent. Version 2.9 called 52 of them "no transfer" and asked to check the hash, and one "different address". This version names all 53, and the reason for the 26 whose wallet left one. The call is read from one source, because it only explains a transfer that two sources do not show. On Tron it is not read.

Before the release of 2.9 it was run on 260 recent public transfers on Ethereum, Base, Polygon and Tron. Two of them had failed on the chain, one had been sent by an address to itself, and the other 257 arrived in full. That run took 24 seconds. Most of it was Tron, whose sources answer about two questions a second.

## 2.8 · Payout review

Open `/payout` or `/payout?lang=ko`. One order of native USDC on Base, Arbitrum One or OP Mainnet is checked in the browser against its payout CSV and the transfer files: the quote difference is kept apart from the payout-stage difference, and every split transfer must be listed in the CSV. Gross quote, fee and swap output can be typed or taken from a separate quote record and fill record. An optional event claim register holds an order whose transfer another order already listed. A held review shows the CSV rows and receipt files behind each reason on screen, and warns when PRIOR rows or a register are missing. The page makes no network request, and its saved counts carry no amounts, addresses, row numbers or file positions. The details are in the payout sections below. Nothing on the page authorizes a payment.

## 2.7 · Historical pool comparison and replay

Open `/inspect` or `/inspect?lang=ko`. The browser compares two Uniswap V3 fee tiers at a fixed BSC block and tests an optional minimum output in the correct token. The USDT symbol here refers to the 18-decimal Binance-Peg token on this network. The two directions have separate size lists. The comparison excludes gas and additional market movement. This page makes no RPC calls.

The second view checks seven observed PancakeSwap pool events across two existing public BSC transactions. It compares standalone parent-state estimates, a single total-size estimate, and a sequential integer reconstruction. The latter applies only to the recorded single-tick swaps with unchanged active liquidity. The calculation checks each resulting price before continuing. Intermediaries handled both transactions. The data cannot verify a prior order, the final amount received, actual customer activity, revenue or deposits. Gas is shown once for the entire transaction.

Save an original JSON file and reopen it in this version of the inspector. The app recomputes its values from a frozen local catalog and accepts only the exact export, including formatting. A match shows reproducibility against the recorded dataset. It cannot establish the identity of the person who saved the file. The older /quotes export has a separate format.

## 2.6 · Quote review

Open `/quotes` or `/quotes?lang=ko`. The initial display is an archived BSC sample. Selecting a size never sends a request. An explicit lookup calls PublicNode and Nodeflare from the browser and discloses the public input size and network metadata. No account, transfer or private order is included. The route checks BSC, pins a common recent block, checks the pool mapping and direction, compares both endpoints and checks the block again. It rejects disagreement and stale observations. Block depth is a sampling rule, not a finality guarantee.

PancakeSwap V3 and Uniswap V3 results that hit the lower price boundary are omitted. Optional gas and downside assumptions are local to this view. The Lista conversion is a separate reference and does not guarantee withdrawal amount, timing or fees. Downloads are review records only. The pre-existing two-pool archive at `/engine` stays offline.

## 2.5 · Archive and transfer review

Open `/engine?lang=ko` or `/engine` after building. NXTN Engine compares two PancakeSwap V3 pools with the same slisBNB input and WBNB output. NEXTON V2 combines this archive with the separate Receipts checker. Use the engine without a wallet. Only the exact historical pairs in the build can be replayed. The browser performs no RPC on this page. Default gas values exclude gas. A change to the B scenario is an additional hypothetical decline. All outputs exclude execution and custody. 

The team operates independently of PayChain. A read-only ecosystem integration is planned. No shared users, usage or TVL are claimed. The separate adapter experiment is not enabled in this product.

The orders page distinguishes identical event reuse from another event in the same transaction. It holds inconsistent block data found within the supplied JSON files. Historical CSV rows provide event identity, not proof of a block hash.


[Open the BNB Smart Chain checker](https://nexton-receipts-staging.up.railway.app/bnb) · [Review the checks](https://nexton-receipts-staging.up.railway.app/docs) · [Release status](https://nexton-receipts-staging.up.railway.app/health)

**Receipts** is the read-only transfer checker in NEXTON V2. Teams can use the tool without buying, holding or depositing NXTN. NXTN is one supported token on BNB Smart Chain. The saved NXTN example shows issuance only.

Open `/project` or `/project?lang=ko` on the local build for the distinction between the earlier NEXTON name, the current product and its token. NEXTON V2 does not automatically assume legacy NXT contracts or convert NXT into NXTN. Any contract succession is handled by separate agreement. PayChain is a separate service. Public WPCI records establish neither a partnership nor a liquidity commitment.

The source build integrates **BNB Smart Chain mainnet (56)** and **BSC Testnet (97)** over public RPC. The application runs in the browser. It does not deploy a dedicated checker contract, request signatures, or create transactions.

## BNB Chain

| Network | Asset | What the shipped example shows |
| --- | --- | --- |
| BNB Smart Chain, 56 | BNB | Plain [native transfer](https://bscscan.com/tx/0x6a9a545a6b7a0ab028c392b7360d2e5d20b1ee12bee6692848542fcd9bd744ac) |
| BNB Smart Chain, 56 | NXTN, 18 decimals | [Issuance](https://bscscan.com/tx/0xb9559e08093e3eba54419b5c1bc5e3cd9844303d576ba8f7fda81fec83eef482) from the zero address, excluded from ordinary payments |
| BSC Testnet, 97 | tBNB | [Test transfer](https://testnet.bscscan.com/tx/0x39edadefca4d37882b26f1c30d374b7ad164e0f0a08dcec9d62c2f149df23734) |

[BNB configuration](bnbconfig.json) lists the RPC URLs, explorers and observed token contract. [Network and event validation](src/lib/v2/receipt-check.ts) is the runtime source of truth. [The BNB tests](test/bnb.test.mjs) enforce consistency between those files. The NXTN address identifies the asset being read. The issuance example provides no evidence of circulation, trading or liquidity.

## Run locally

Use Node.js 24 with npm. No account, API key, wallet or database is required.

~~~sh
npm ci
npm run verify
npm start
~~~

Open http://localhost:9091/bnb and select **Try a mismatch**. The previous record can no longer be downloaded. Choose **Restore example**, then **Check offline**. To repeat a query against the network, choose **Check both sources live**. Test cases run without public RPC access. The build generates web.js and web.css. The server only exposes the application and its public static files.

## Compare orders locally

Open `/orders` or `/orders?lang=ko` on the local build. Use **Try 12 sample orders** to review ten saved example records against twelve orders and one prior credit. For a separate review, choose a CSV from your independent ledger, then select all transfer records in the NEXTON JSON v1 file format together. The page disables outbound connections and keeps inputs in this tab. Changing language reloads the page and clears the inputs.

* Download the blank UTF-8 CSV template. Keep the header and column order. Use 1–50 CHECK rows for new orders and up to 500 PRIOR rows for prior ledger entries. Maximum CSV size is 240,000 bytes. Omit names and internal order IDs.
* Use the exact token contract and decimal log index. For a native transfer use `native` for both fields. Enter the expected amount in decimal display units from the order ledger.
* Select 1–50 JSON records of at most 16 KiB each. An invalid file stops the whole comparison. Results identify CSV lines and file positions. Primary counts assign one reason per order. Filters include every reason.
* PRIOR checks only for a matching chain, hash and event position in the supplied history. A REVIEW candidate still needs a separate live check and an independent ledger review. Never use this output to release funds or authorize refunds.
* Only the optional counts download persists results. It excludes names, amounts, addresses and hashes. Example records, testnets, issuance and designated lockup outflows are excluded from customer transfers.

## Evidence and limits

* A live lookup sends a public transaction hash and connection metadata to two fixed endpoints. Expected amounts and recipient inputs stay in the browser. Providers may share infrastructure. A failed or inconsistent observation cannot produce a new positive match.
* Native checks cover simple top-level transfers with empty input. Token checks require the expected contract, exact quantity, recipient and an unambiguous event. The event key combines chain ID, transaction hash and event index or native.
* Offline examples use a reduced set of saved fields, including only the selected transfer event. Only a fresh live check compares full RPC responses. A result cannot establish finality, commercial settlement, ownership or customer activity.
* Other supported routes cover Arbitrum One, Base and OP Mainnet with their respective test networks. The [Arbitrum study](https://nexton-receipts-staging.up.railway.app/research/) uses a fixed historical WPCI/USDC pool sample. The three DuneSQL files still require hosted verification.

All examples are historical public observations. Never send assets to an example address. Avoid including customer records in bug reports.

## Second review

[Open a transfer record](https://nexton-receipts-staging.up.railway.app/recheck) on another device. Choose a version 1 transfer JSON exported by the checker. The file stays local. Only an explicit recheck sends a public transaction hash to the two configured providers. A second export becomes available after both observations agree with the event in the file. Match the recipient and amount against the original order separately.

The input is limited to a single 16 KiB record. The checker rejects unexpected fields, repeated keys and conflicting network metadata. A syntactically correct file is untrusted. The recheck does not authenticate the file author or prove when the first check took place. The names of historical data sources can differ from the current endpoints.

## Arbitrum data

On Arbitrum One, live checks send the public hash to [Arbitrum](https://docs.arbitrum.io/chain-info) and [Alchemy’s public endpoint](https://www.alchemy.com/rpc/arbitrum). An older export may still name dRPC. Its original source labels stay on the file. Fresh checks use only the displayed pair. If either source is unavailable, keep the case open and retry later. No transfer or swap is initiated.

[Compare a Dune export](https://nexton-receipts-staging.up.railway.app/research/compare) with a fixed pool sample. The third SQL query produces one row per transaction. Control.csv is a local reference, not a hosted result. The browser compares hashes, senders, liquidity events, direction and raw units. Uploaded rows remain on the device.

## Independent order review

Open [Compare an order](https://nexton-receipts-staging.up.railway.app/review). Enter the original order details and a separately supplied hash. For tokens, verify the displayed contract and provide the decimal log index. Then open one NEXTON transfer JSON. A mismatch, issuance or designated lockup outflow blocks this path before any RPC. Testnets and known examples remain labeled. Changing any input invalidates the prior result.

The check compares supplied values and a public transfer. It cannot prove who supplied the inputs, whether a transaction was already used, or whether a customer should receive credit. A fresh export contains only the transfer observation. No private order identifiers belong here. [Recheck](https://nexton-receipts-staging.up.railway.app/recheck) remains available for network-only observations.

[Check three Dune exports](https://nexton-receipts-staging.up.railway.app/research/compare#reconcile) compares grouped totals, UTC daily rows and event-level transfers for the fixed Arbitrum sample. The optional local report records file hashes. A match does not authenticate provenance or establish that Dune ran a query.

## Compare records in one browser

[Compare records](https://nexton-receipts-staging.up.railway.app/batch) accepts 2 to 50 NEXTON v1 JSON files, up to 16 KiB each. Select the example to see one Base transfer twice alongside an issuance, a designated lockup outflow and a testnet record. The browser compares files without a network request. File names can be revealed on screen. Only counts are exported.

The event key combines the chain, transaction hash and decimal log position or native. Repeated observations of one key do not establish duplicate credit. Different positions in one transaction may represent separate transfers. Changes in block identity or inconsistent event data need a fresh individual check. Any invalid file prevents a partial report. There is no cross-session registry, payment approval or attribution of users.

The [400 px project mark](https://nexton-receipts-staging.up.railway.app/nexton-400.png) is available directly on the product host.

### Review by next step

Use the file filters in **Compare records** to separate conflicting data, repeated event keys, multiple positions in one transaction, otherwise excluded files and remaining order checks. Counts refer to files. A file with several flags appears under its first step and retains every linked position. **Related** covers the first three steps together. The original exclusion flag remains independent of the first step. The download still reports counts for the complete selection. No action confirms a credit.

The batch and single-record views compare UTC block times using up to six fractional digits. Equivalent UTC representations agree. A difference of one microsecond remains visible.

### Check the original before opening a file

In the order form, enter the details from the original ledger and the separately supplied transaction hash. The local input guide checks the format and points to the next field. A token needs a decimal log index, including zero when applicable. The field may stay empty for a simple native transfer.

File selection in this view becomes available after the format check. On a mismatch, the comparison hides the file's transaction details and offers a shortcut back to the field to review. Confirm it against the independent source. Do not change an order just to match a file. Edits clear the previous network result and its download. An explicit click is still required for a network request.

A fresh network-only observation can refer to a test, a public example, issuance or a designated lockup outflow. Those exclusions remain visible in the result. No feature authenticates an independent source, verifies a prior credit or approves a payment.

### Check prior entries in /orders

Match the chain, transaction hash and event position first. PRIOR_MULTIPLE counts multiple ledger rows for a single event. PRIOR_RECIPIENT, PRIOR_ASSET and PRIOR_QUANTITY compare each previous entry to the current order. Amounts use exact integer units within one asset. The original hold and reason priority remain in place. A different position is a separate event.

Expand an order to see the source CSV lines. The separate repeated-history list spans the full CSV, including unlinked entries. Repetition does not establish a double credit. Compare the original records independently. JSON includes only aggregate data. priorCheckCounts counts matching orders for each check, with overlap. priorConflictingEvents is a subset of priorRepeatedEvents, both counted by event.

### Repeated orders and ledger coverage in /orders

Different CHECK rows may point to one event. REUSED stays on every row even if their details agree. REUSE_ASSET, REUSE_RECIPIENT and REUSE_QUANTITY identify other CHECK rows that disagree. These comparisons work even if no file covers that event. Counts include both sides of a mismatch and can overlap. Amounts are compared only within the same asset.

Expand the ledger comparison to check each file against the PRIOR rows for the same chain, transaction and position, even when there is no CHECK for that event. File numbers follow the selection. CSV line numbers include the header. Repeated files are reported individually, including conflicts and exclusions. Different positions stay separate. Missing files leave the corresponding prior events unverified. A prior-only file is never evidence for an order at another position. Never use these checks to authorize a payment.

The aggregate counts remain independent of order filters. counts covers primary reasons only. flagCounts includes all order flags, including secondary reasons. reuseCheckCounts counts orders by difference. In priorEvidence, withFile and withoutFile partition priorDistinct by event. priorOnlyFiles and unlinkedFiles partition withoutOrder by file. The differingFiles, conflictingFiles, repeatedFiles and excludedFiles totals use files linked to prior entries and may overlap. No row or file numbers are exported.

### All files in /orders

Inspect every selected file before filtering orders. Block mismatches group the same chain and transaction across every event position. A difference in height, hash or UTC block time requires rechecking the whole transaction, including positions without an exact file. The linked CHECK and PRIOR lines in this group refer to the transaction only. They do not change prior coverage.

Repeated event groups cover the same chain, transaction and position. Compare sender, recipient and asset, and compare integer amounts within each asset. File numbers and ledger lines stay on the device. The fileReview summary counts transactions with block discrepancies, files in those groups, repeated events, events with differing transfer details, conflicting files and excluded files. Categories can overlap. No price or conversion is inferred. These results cannot confirm settlement or authorize payment.

## Local review 32 · /engine

Loading a file temporarily pauses comparison. Changing either gas cost or the decline
assumption returns to a local calculation on the current sample and discards any pending
read. On a failed load, change an assumption, reset, or choose another file.
If different net outputs would look identical at six decimals, the cards display both
exact quantities. Quote arithmetic and the exported model are unchanged.
Reopening accepts the app's compact and formatted exports, with up to 16 KiB per file.
A repeated property or a numeric token that changes when parsed and re-serialized
causes rejection. A successful replay verifies the stored calculation against the built-in
catalog. It cannot verify receipt, execution or identity.

## Payout review · quote and fill records

`/payout` separates the quote difference from the payout-stage difference for one order of native USDC on Base, Arbitrum One or OP Mainnet. The gross quote, the agreed fee and the gross swap output used to be typed by the reviewer. They can now come from two separate files: a quote record saved from the order system and a fill record saved from the venue or pool. Save the blank templates from the page, fill them and add both files next to the payout CSV and the transfer files.

| Check | Withheld as |
| --- | --- |
| Both records name the order of the payout CSV | `RECORD_ORDER` |
| Both are on the payout network and output its native USDC; a quote on another network is never joined to a USDC payout | `RECORD_NETWORK` |
| USDC has 6 decimals in both; the input asset contract and decimals agree | `RECORD_UNITS` |
| The fill falls inside the quote's issue and expiry times, to the microsecond | `EXPIRED` |
| The fill used the whole quoted input and is not flagged partial | `PARTIAL`, `RECORD_INPUT` |
| The fee is deducted once from the output asset (or there is no fee) | `FEE_MODE` |
| The fill amount is gross of the fee, so the fee is not deducted twice | `FEE_TWICE` |
| Any amount typed as well matches the records exactly | `TERMS_MISMATCH` |
| Each file is flat ASCII JSON with exactly its template keys, up to 4 KiB, one quote and one fill | `RECORD` |

The result and the saved counts say whether the terms were typed (`MANUAL`) or taken from checked records (`RECORDS`). Neither proves who wrote the files or that they are true; the counts keep `authenticated: false` and `mayPay: false`. Gas paid in another asset, conversions, partial fills and fees taken from the input stay outside this calculation.

## Payout review · event claim register

A payout review looks at one order. On its own it cannot see that a second order, perhaps reviewed by someone else at the same moment, lists the same transfer as its payout. The optional event claim register compares the orders present in the selected copies. It cannot see unshared copies or later changes. Save a new register from `/payout`, then add it, with an organization ID, to each review.

| Situation | Result |
| --- | --- |
| A transfer listed by this order is held by another order | Both orders are withheld as `CLAIMED`. This order's claim is still recorded, so the other order is held too when it is reviewed with the saved register |
| The same order is reviewed again with the same instructions | Nothing is added and the saved register is byte for byte the same (`RETRY`) |
| Two reviewers save copies at the same time | Select every copy together. Identical copies merge into one; claims made separately become visible only once the copies are merged |
| The order is cancelled and resumed | "Save the register with this order cancelled" writes a release for each claim. The next review opens a new round and is checked again |
| The order no longer lists a transfer it listed before | Withheld as `CLAIM_CHANGED` until the order is cancelled and reviewed again |
| Two organizations use the same order ID | The organization ID is part of the order fingerprint, so they are two orders |

The register stores fingerprints only: SHA-256 of `NEXTON_EVENT_CLAIMS_V1`, the kind (`EVENT` or `ORDER`), the register's random ID and the value, one per line. No order ID, organization ID, hash, address or amount is written. Anyone who holds the register and knows a value can still test a fingerprint, so keep the register within the reviewing team. Only the exact text the page writes is accepted (`REGISTER`), copies of different registers are never merged (`REGISTER_MISMATCH`), and the saved counts carry claim counts without fingerprints. A register records what each order asserted. It does not prove who owns a transfer, and it never makes a payout, reissue or settlement decision: the file keeps `mayPay: false`.

Each register has a lifetime budget of **10,000 CLAIM records**, plus one reserved RELEASE record per claim, for **20,000 total events / 4 MB**. Claims and releases both remain in the version 1 canonical format, including all earlier rounds and conflicting claims. Reading, merging, recording and cancellation use the same limits. A valid legacy register with 10,000 claims can still release every active claim. Releasing an order does not free its consumed claim budget; resuming consumes a new claim and each event/order pair retains the existing 1,000-round limit. Identical retries add nothing even when the claim budget is full. Merging copies must also fit the claim budget.

The screen reports the CLAIM budget and total event count separately. A saved file above the previous 10,000-event or 2 MB limit cannot be opened by the old application; all reviewers sharing it must use this version. Existing files and their fingerprints remain valid. Preserve all copies and history when the claim budget is exhausted. There is no automatic compaction, deletion or rotation into a new register, which would separate the fingerprints and lose cross-order context.

### Offline register handoff

Every local review with a register now keeps `REGISTER_SCOPE`, even when all supplied rows and copies agree. `CLEAR` means new claims were recorded within those copies; it does not mean the team supplied every copy. `RETRY` means the selected state did not need a new claim. Neither state reserves an event for the whole team.

Save both the resulting register and `NEXTON_Register_Handoff.json`. The note records the number of selected files, distinct states and repeated states, the SHA-256 digests of the canonical input states, and the output register's digest and counts. It contains no file names, order IDs, organization IDs, transaction hashes, addresses, amounts or individual event/order fingerprints. Digests refer to the canonical LF-terminated register text, not to arbitrary file line endings. Keep the note within the reviewing team.

The output must preserve every selected input's historical claim and release. The note always says `scope: SELECTED_COPIES_ONLY`, `completeness: UNVERIFIED`, `authenticated: false`, `atomicReservation: false`, `settlement: false` and `mayPay: false`. A zero conflict count is not an ownership or completeness attestation. The count-only review export remains version 2 and carries `REGISTER_SCOPE` without the state digests.

Cancellation also prepares a handoff note and a repeatable result-download button. A browser download request is not proof that a file was saved or copied to the team's canonical location. Assign that location, a custodian and the copy-collection cutoff before using a handoff operationally; the [register handoff runbook](docs/REGISTER_HANDOFF.md) gives the procedure. No shared backend, remote upload or atomic reservation is added by this change.

## Payout review · where to look again

A withheld review now says where the evidence sits. Under the reason, **Where to look** lists every reason found at the stage where the review stopped, each with its CSV rows (the header is row 1), the receipt files by their position in the selection (#1 is the first file the browser passes) and, for `TERMS_MISMATCH`, the typed amounts that differ from the quote and fill records. A difference in asset, recipient or amount points only at the files that differ. The first reason in the list is still the result's reason, in the same order of checks as before. A repeated receipt that counts once is located the same way without withholding the totals. File names appear next to the positions only when the reviewer ticks the box, and only on that device.

Missing or incomplete history is reported with every local result, withheld or not. `NO_PRIOR` means the CSV had no PRIOR rows, so an earlier credit of the same transfer cannot be seen. `NO_REGISTER` means no event claim register was added, so another order listing the same transfer was not checked. `REGISTER_SCOPE` means only the selected copies were compared and other reviewers' latest copies remain unverified. These warnings do not block a local review, and nothing in a result turns into a payable state.

Locations stay on the screen. The saved counts (version 2) keep, per reason, how many rows, files and typed fields it points at, plus the warning codes. Row numbers, file positions, file names, fingerprints and amounts are left out, and the file keeps `review: HUMAN_REQUIRED`, `authenticated: false`, `settlement: false` and `mayPay: false`.
