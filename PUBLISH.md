# Publishing the ReceiptEdit Pack (coordinator steps)

Status on 2026-12-23: the Pack is built, `npx coda validate` and `npx coda build` pass, 26 unit tests pass, and the free formulas were run live against https://receiptedit.com. Nothing has been registered, uploaded, released or published. No Coda account was created.

Background you need first: Coda is now part of Superhuman. Coda docs are "Superhuman Docs", Packs are also called "plugins" or "connectors", the Pack Studio is also called "Plugin Studio", and the SDK moved from `@codahq/packs-sdk` (deprecated) to `@superhuman/plugins-sdk`, which this Pack uses. The CLI still answers to `npx coda` (also `npx shp` or `npx superhuman`), its default server is still https://coda.io, and the Pack gallery is still https://coda.io/gallery?filter=packs. Some screens may say Superhuman instead of Coda.

Sources:
- Publishing overview: https://docs.superhuman.com/packs/build/latest/development/publishing/
- Share or publish a Pack (help center): https://help.superhuman.com/hc/en-us/articles/46210111941389-Share-or-publish-a-Pack (the site blocks automated readers; read through the web archive copy of 2026-11-06)
- CLI guide: https://docs.superhuman.com/packs/build/latest/development/cli/
- SDK rename: https://docs.superhuman.com/packs/build/latest/blog/2026/10/29/plugins-sdk
- Superhuman Store (optional, Go only): https://docs.superhuman.com/packs/build/latest/development/publishing/store/
- Authentication: https://docs.superhuman.com/packs/build/latest/connectors/features/authentication/

## 1. Create the account

1. Open https://coda.io and choose Sign up (or Log in). Use "Continue with Google" with hello@receiptedit.com. Pick the free plan. Do not start any paid trial.
2. In account settings (https://coda.io/account), set the display name to `ReceiptEdit` and the profile picture to `assets/logo-512.png`. This profile is the maker shown on the listing, so it must not carry a personal name.

## 2. Make an API token

1. Go to https://coda.io/account, section "API settings", and click "Generate API token". Name it `ReceiptEdit Pack CLI`. Leave it unrestricted (the CLI needs Pack permissions).
2. Copy the token. Do not paste it into any file that gets committed.

`npx coda register --open` opens the same page.

## 3. Build, create, upload

```sh
git clone https://github.com/receiptedit/receiptedit-coda-pack.git
cd receiptedit-coda-pack
npm ci
npm run check
# tsc, unit tests, coda validate, coda build: all must pass

npx coda register
# paste the token when asked; it is saved in .coda.json (git-ignored)

npx coda create pack.ts --name "ReceiptEdit" --description "Sales tax by state or ZIP, invoice totals and PDF invoices and receipts."
# saves the new Pack ID in .coda-pack.json (not secret; commit it so later uploads go to the same Pack)

npx coda upload pack.ts --notes "1.0.0: sales tax by state and ZIP, invoice and receipt totals, layouts, state rates sync table, CreateInvoice and CreateReceipt actions."
```

If `create` asks for a workspace, pick the personal workspace of the hello@receiptedit.com account.

`npm ci` may warn that `isolated-vm` and `esbuild` install scripts need approval (newer npm). They are listed under `allowScripts` in package.json. `isolated-vm` is optional: without it `coda execute` runs in plain Node instead of the sandbox.

## 4. Test in a doc before releasing

1. Open the Pack in Pack Studio (the URL is printed by `create`, or https://coda.io/p/<pack id>).
2. Create a new doc, then Insert > Packs > ReceiptEdit (an unreleased Pack shows the latest uploaded version to its maker).
3. Try the free formulas without connecting an account:
   - `SalesTaxByZip("98101")` should show Washington, combined 10.55
   - `SalesTaxRate("TX").StateRatePercent` should be 6.25
   - `InvoiceTotals(List("Website design | 2 | 100", "Hosting | 1 | 50"), 8.25, 10, 5).Total` should be 264.8
   - `Layouts()` should list 4 layouts
   - Add the `SalesTaxRates` sync table: 50 rows
4. Optional (makes one real document and counts 1 of that account's 300 free documents this month): add an account in the Pack settings with a ReceiptEdit API key from https://receiptedit.com/account/developer, add a button with `CreateInvoice(List("Website design | 1 | 1200"), "Contoso Ltd", taxRate: 8.25, idempotencyKey: "coda-test-1")` and press it. The result is a receiptedit.com download link that works for 24 hours. Pressing again returns the same link (same key).

## 5. Release

```sh
npx coda release pack.ts 1.0.0 --notes "First release: US sales tax by state and ZIP code, invoice and receipt totals, layouts, a sync table of state rates, and CreateInvoice and CreateReceipt actions that return a PDF link."
```

The version must be higher than any earlier release. For later versions, bump `pack.setVersion(...)` in `pack.ts`, then upload and release again.

## 6. Fill in the listing (Pack Studio > Listing tab)

The Docs gallery listing is edited only in Pack Studio (`npx coda settings` changes only the Superhuman Go and Store listing). Field names below are the ones in the help article and SDK; the exact labels in the form may differ slightly.

| Field | Value |
| --- | --- |
| Name | `ReceiptEdit` |
| Logo | `assets/logo-512.png` (512 x 512 PNG, the site's app icon) |
| Cover image | `assets/cover-1200x630.png` |
| Short description (72 characters) | `Sales tax by state or ZIP, invoice totals and PDF invoices and receipts.` |
| Description | the text in the box below |
| Categories | the closest matches the form offers, in this order: Finance or Accounting, Sales, Productivity |
| Support email | `hello@receiptedit.com` |
| Website or help link | `https://receiptedit.com/developers` |
| Privacy policy | `https://receiptedit.com/privacy-policy` |
| Terms of service | `https://receiptedit.com/terms-and-conditions` |
| Source code (if offered) | `https://github.com/receiptedit/receiptedit-coda-pack` |
| Makers | the ReceiptEdit profile only |
| Featured docs | optional, see section 8 |

Checked on 2026-12-23 with HEAD requests: `https://receiptedit.com/privacy` and `https://receiptedit.com/terms` both answer 308 and redirect to the two URLs above, which answer 200. `https://receiptedit.com/developers` answers 200.

Description to paste:

```
ReceiptEdit brings US sales tax rates, invoice math and PDF invoices and receipts into your docs.

Free, no API key needed:
- SalesTaxByZip("98101") gives the combined state and local sales tax rate for a US ZIP code, with the state, county, city and special district parts and every rate area inside the ZIP code.
- SalesTaxRate("Texas") gives the state rate and the average combined rate for any of the 50 states.
- The SalesTaxRates sync table pulls all 50 states into a table.
- InvoiceTotals and ReceiptTotals work out subtotal, discount, tax, shipping, tip and balance due with the same math as the PDFs. Nothing is saved.
- LineItem("Website design", 2, 600) builds invoice lines from your table rows.

With your free ReceiptEdit API key:
- CreateInvoice makes an invoice, quote, estimate, proforma invoice, credit note, purchase order or packing slip.
- CreateReceipt makes a receipt, donation receipt or rent receipt.
Both return a download link to the PDF (or PNG) that works for 24 hours. Put them in a button with ModifyRows to save the link in the row. Your business details and invoice numbering come from your ReceiptEdit account. Documents can be in 11 languages and many currencies.

Example: an Invoices table with a button that runs
ModifyRows(thisRow, thisRow.PDF, CreateInvoice(thisRow.Items.Line, thisRow.Client, taxRate: thisRow.[Tax %], idempotencyKey: thisRow.Order))
Using the order number as the idempotency key means a second press returns the same invoice instead of a new one.

Get a free API key at https://receiptedit.com/account/developer (300 documents a month). API docs: https://receiptedit.com/developers.

Sales tax data by ReceiptEdit (https://receiptedit.com). Rates are for most goods; for a filing, check the state's own lookup for the exact address.
```

Images prepared (use whichever the form asks for; the Docs listing has a logo and a cover image, not a screenshot gallery):

| File | Size | Use |
| --- | --- | --- |
| `assets/logo-512.png` | 512 x 512 | Pack logo, maker profile picture |
| `assets/logo-200.png` | 200 x 200 | Superhuman Store icon (section 9) |
| `assets/cover-1200x630.png` | 1200 x 630 | Cover image |
| `assets/screenshot-1-sales-tax.png` | 1280 x 800 | Example image: sync table and ZIP lookup (real rates from the live runs) |
| `assets/screenshot-2-invoice-totals.png` | 1280 x 800 | Example image: LineItem and InvoiceTotals (numbers from the live run) |
| `assets/screenshot-3-create-invoice.png` | 1280 x 800 | Example image: CreateInvoice button |
| `assets/go-image-1200x1200.png` | 1200 x 1200 | Superhuman Go image (section 9) |

The images are mock-ups drawn in neutral styling (not copies of the Coda interface) with fictional businesses. They can also be pasted into a featured doc.

## 7. Publish to the gallery

1. In Pack Studio, click Share (upper right), then the Publish tab.
2. Optional: click "See full listing" to preview.
3. Click Publish. The confirmation screen shows the public listing URL. Send that URL back to the main task.

Rules and timeline found in the official docs:
- Before publishing, the listing page must be complete and at least one version must be released. You may be blocked from publishing until both are done (help article, "Prepare your Pack for publishing").
- The help article describes no review step for the Docs gallery: after Publish, the Pack is listed and anyone can install it. I found no published review time for the gallery. If the form shows a "submit for review" step instead, follow it and note the date.
- Unpublishing or deleting later breaks the Pack in every doc that uses it, and users get emails, so avoid deleting it (help article FAQ).
- New Packs cannot be sold (paid Pack applications are paused since 8 July), which does not matter here because the Pack is free.
- The Pack uses one network domain (`receiptedit.com`). Packs with more than one domain need approval from Superhuman (CLI `--allowMultipleNetworkDomains` help text); not needed here.

## 8. Optional: featured doc

The listing can show up to five featured docs. A simple public example doc helps people start:
1. Make a doc "ReceiptEdit Pack examples" with three pages that match the screenshots: a synced `SalesTaxRates` table, an Items table with `LineItem(...)` plus an `InvoiceTotals(...)` formula, and an Invoices table with a `CreateInvoice` button (no account connected in the published copy, so visitors connect their own key).
2. Use only fictional businesses (Northwind Studio, Contoso Ltd, Adventure Works, Tailspin Toys).
3. Publish the doc, then add it under Featured docs in the Listing tab.

## 9. Optional: Superhuman Store (Go)

This is a separate listing for Superhuman Go, not needed for the Coda gallery. The Pack was not tested in Go, and the Store guide says to select the Docs entry point only for connectors tested in Docs and Go only for Go. Skip this unless the owner wants Go; if so, test in Go first. Steps from https://docs.superhuman.com/packs/build/latest/development/publishing/store/:
1. Share > "Publish for Go" tab > "Submit for verification".
2. Fields: Name `ReceiptEdit` (30 characters max); Tagline (140 max) `ReceiptEdit: US sales tax by state or ZIP, invoice totals, and PDF invoices and receipts from your data.`; Icon `assets/logo-200.png` (200 x 200); Makers: the ReceiptEdit publishing account; Support email `hello@receiptedit.com`; Terms and Privacy links as above; Go description (30 to 80 words) `Connects Superhuman Go to the ReceiptEdit API. Look up US sales tax by state or ZIP code, work out invoice and receipt totals, and make PDF invoices, quotes and receipts with your own free ReceiptEdit API key. Example: find the sales tax for ZIP 98101 and make an invoice for Contoso Ltd.`; Go image `assets/go-image-1200x1200.png`; personal information question: Yes (buyer names and emails passed in documents go to receiptedit.com).
3. Review: "can take up to 3 business days"; you get an email; once verified it goes live automatically. Every new release or listing change is reviewed again (up to 3 business days). Verification may be repeated every 12 months.

## 10. After publishing

- Add the listing URL to https://receiptedit.com/developers when the site is next updated (not done here).
- Watch Pack Studio logs for 429 answers. The free lookups have per-network limits on the API (for example 10 a minute per network for some free endpoints), and Coda sends everyone's requests from shared servers. The Pack caches lookups for 6 hours and sends the person's key on lookups when an account is connected, so connected users are counted per key. If 429s show up, set a rate limit in Pack Studio > Settings, or raise the API's limit for Coda's servers.
