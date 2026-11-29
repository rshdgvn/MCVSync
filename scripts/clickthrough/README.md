# Click-through suites

Browser click-throughs that drive the real `app` and `portal` production builds against a real `api`, at 360px and 1440px.

| Suite | Covers |
|---|---|
| `receiving` | Purchase Order receiving: unknown barcode, not on document, expiry mismatch, over-receipt, short receipt, a fully matched receipt closing the PO, a closed PO refusing scans, resolving a discrepancy with a note, and the PO detail embed |
| `transfers` | Branch transfers: role tabs, new request, cancel, FEFO picking, override codes, the insufficient-stock panel and supplier PO, shipping, receiving a transfer, and the FEFO override code page |
| `accounting` | Items reference COGS, setting and re-pricing client prices with the current, zone-average and COGS hints, price history, approving a payment (future dates blocked), payment history, the pending pricing placeholder, and Admin's read-only view |
| `home` | Purchasing Home: every card against its server count, the oldest-first Needs Action list, card and entry links, the non-main branch's shipments card, and other roles keeping their own home |
| `sales` | Sales intake and COFs: logging a message with its attachment, the aging chip and sidebar badge, converting a message to a manual COF, reviewing a portal COF beside the submission (match indicator, standing discount, Differs from request with a reason), forwarding, the insufficient-stock panel, Awaiting Accounting blocking forward, Send Back for Revision on mobile, confirming a cancellation after picking with Download DR, the status tabs, and Accounting and Purchasing access |
| `issuing` | Purchasing picking for client orders: the Issuing Stock queue (branch scoped, earliest first, aging chip, cancellation flag, Transfers to Pick tab), the Purchasing Home card and Needs Action entries, a full pick with the FEFO batch and no prices anywhere, a short pick with Complete Picking listing the short lines, an offline queued pick on mobile replayed with its idempotency key, and Sales access denied |
| `followups` | Sales follow-ups: Sales Home immediate actions and This Week, Dispatch (what's short, hold with a required note, approve billed as picked, Approved / Cleared log), Cancellation Requests on mobile and Purchasing's price-free decline from the pick screen, Clients (aging chip, type filter, New Client, profile, New COF for this client), Discounts (search, set, history), and branch and role isolation |
| `logistics` | Logistics on a phone: Home counts, read-only Incoming Orders, the Ready to Deliver queue (oldest first, aging, wrapped address, sticky Confirm Delivered), confirming (required name, date limits, double tap, open cancellation, 409), losing signal mid-form and reopening the queue offline, Delivery History date range, and branch and role access |
| `portal` | Client Portal ordering: building and reviewing an order, a lost response that is never placed twice, an item that is no longer available, the success screen, Orders tabs and counts, the detail of every status (timeline, delivery, payment), cancel, request cancellation, revise and resubmit, confirm receipt, report an issue, stale actions refused with their reason, another client's order hidden, offline reading, sign-out clearing cached data, and no internal notes, discrepancies or stock in any response |
| `analytics` | Sales Analytics and Documents: cards against the server with prior-period trends, the weekly charts (lazy-loaded, one axis each, with a table), portal vs manual, top and quiet clients, period changes, Client Insights and Item Performance, the order pattern on the client profile, near-expiry discount suggestions, the narrow Items pages, Documents with the DR download, errors and offline, branch and role access, and no stock data in any response |
| `realtime` | Live updates between users with Reverb and a queue worker: forwarding, short picks, dispatch, delivery, receipt and payment, transfers, purchase orders, discrepancies, incoming messages and cancellation requests reaching the other roles and the client portal without a reload, badges and Home cards, the change notices on open pages and dialogs, reconnecting after missed events, branch and client isolation, and no prices or internal flags in any frame |

## Run

```sh
cd scripts/clickthrough
npm install
npx playwright-core install chromium
npm run receiving
npm run transfers
npm run accounting
npm run home
npm run sales
npm run issuing
npm run followups
npm run logistics
npm run portal
npm run analytics
npm run realtime
```

Each run creates a fresh SQLite database in the OS temp folder, migrates and seeds it (`seeds/<suite>.php`), builds `app` (`portal` for the `portal` suite, both for `realtime`) with `VITE_API_URL=http://localhost:8000/api`, serves the API on port 8000 and the build on port 5173 (5174 for `portal`) (plus Reverb on 8080 for `offline` and `realtime`, and a queue worker and four API processes on 8001-8004 behind a local balancer for `realtime`), runs the suite, and stops the servers. Your own database is never touched.

Each run's folder, `<temp>/mcvsync-clickthrough-<suite>`, holds:

- `shots/`: screenshots
- `build.log` and `build-info.txt`: the full build output, the module count, the git HEAD and `git status` of the built folder
- `api.log`, `app.log` or `portal.log` (and `reverb.log`): server output
- `result.txt`: `passed`, `failed` or `crashed`

A passing run's folder is replaced by the next run. A failed or crashed run's folder is kept as `mcvsync-clickthrough-<suite>-<result>-<timestamp>` so it can be inspected later; delete those folders when you're done with them.

The runner stops with a clear error when:

- port 8000, 5173 (5174 for `portal`) or 8080 is already in use (it names the process holding it);
- the API, app, portal or Reverb server exits during startup (it points to that server's log);
- the build resolved app files under two spellings of the same path (usually the drive letter's case on Windows), which bundles React twice and crashes every page. Every path the runner uses comes from the real on-disk spelling to prevent this.

## Requirements

- Ports 8000, 5173 (5174 for `portal`) and 8080 free. The API's Sanctum and CORS settings only trust `localhost:5173` and `localhost:5174`.
- `php` on the PATH, or set `PHP_BINARY`.
- `api/vendor`, `app/node_modules` and `portal/node_modules` installed.
- To use an existing Chromium instead of the downloaded one, set `CHROME_PATH`.

The exit code is non-zero when any check fails.

Each run keeps its database, storage and logs in its own temporary folder and fails if `api/storage/app` changes. Add `--width=360` or `--width=1440` to force every page in a suite to that width, for example `node run.mjs receiving --width=360`.
