# ReceiptEdit Pack for Coda (Superhuman Docs)

A Pack that brings the [ReceiptEdit API](https://receiptedit.com/developers) into Coda docs: US sales tax by state or ZIP code, invoice and receipt totals, and PDF invoices and receipts made from rows in your doc.

Lookups and totals are free and need no API key. Making documents uses your own free ReceiptEdit API key from https://receiptedit.com/account/developer.

## Formulas

| Name | Key needed | What it does |
| --- | --- | --- |
| `SalesTaxRate(state)` | no | State sales tax rate (state part) and the average combined state plus local rate. `state` takes a name, slug or code: `"California"`, `"new-york"`, `"TX"`. |
| `SalesTaxByZip(zip)` | no | Combined state and local rate for a US ZIP code (`"98101"` or `"98101-2034"`), with the state, county, city and special district parts, an accuracy level and every rate area inside the ZIP code. |
| `LineItem(description, quantity, unitPrice, unit, taxRate, discount)` | no | Builds one line for the formulas below. Runs inside Coda, no request. |
| `InvoiceTotals(lineItems, taxRate, discount, shipping, currency, pricesIncludeTax, amountPaid, taxLabel, extraJson)` | no | Subtotal, discount, tax, shipping, total and balance due, with the same math the PDFs use. Nothing is made or saved. |
| `ReceiptTotals(lineItems, taxRate, tip, discount, currency, pricesIncludeTax, taxLabel, extraJson)` | no | The same for receipts, with a tip. |
| `Layouts()` | no | Invoice and receipt layouts and the document types each can make. |
| Sync table `SalesTaxRates` | no | All 50 states with the state rate and the average combined rate. |
| Action `CreateInvoice(lineItems, buyerName, ...)` | yes | Makes an invoice, quote, estimate, proforma, credit note, purchase order or packing slip and returns a link to the PDF (or PNG). |
| Action `CreateReceipt(lineItems, buyerName, ...)` | yes | Makes a receipt, donation receipt or rent receipt and returns a link to the PDF (or PNG). |

Rates are in percent (8.25 means 8.25%), the same way the API reports them, so `SalesTaxByZip(Zip).CombinedRatePercent` can go straight into the `taxRate` of the other formulas.

### Line items

`lineItems` is a list. Each entry can be:

- the result of `LineItem("Website design", 1, 1200)`,
- a JSON object or array, for example `{"description":"Website design","quantity":1,"unit_price":1200}` (`unitPrice`, `price`, `qty` and `name` also work),
- plain text `description | quantity | unit price | unit | tax rate`, for example `"Website design | 1 | 1200"`.

The usual setup is an Items table with a `Line` column set to `LineItem(Description, Qty, Price)`, linked to an Invoices table. Then `InvoiceTotals(thisRow.Items.Line, 8.25)` works out the totals for one invoice.

### Making a PDF from a button

1. Connect your account once: Pack settings, Add account, paste your API key (it starts with `re_live_`).
2. Add a button column to the Invoices table with an action like:

```
ModifyRows(thisRow, thisRow.PDF,
  CreateInvoice(thisRow.Items.Line, thisRow.Client, taxRate: thisRow.[Tax %],
    idempotencyKey: thisRow.Order))
```

The action returns the download link and `ModifyRows` saves it in the `PDF` column. The link works for 24 hours, so open or save the file within a day. Leave the seller fields empty to use the business details saved in your ReceiptEdit account; `number` defaults to `auto`, the next number from your account.

`idempotencyKey` is optional. With a key such as the order number, a second press within 24 hours (same key and same details) returns the same document instead of making and counting a new one. Without it, every press makes a new document. The Pack runtime has no timers, so it does not wait and retry by itself: when ReceiptEdit is busy or a per-minute limit is hit, the error says how many seconds to wait before pressing again.

`extraJson` takes any other API option as a JSON object, for example `{"taxes":[{"label":"CGST","rate":9},{"label":"SGST","rate":9}]}` or `{"einvoice":{"format":"xrechnung", ...}}`. See https://receiptedit.com/developers.

## Develop

Needs Node 18 or newer.

```sh
npm install
npm run check        # tsc, unit tests, coda validate, coda build
```

- `pack.ts`: the Pack definition. `src/helpers.ts`: request, error and line item helpers. `src/schemas.ts`: result schemas.
- `test/pack.test.ts`: unit tests with the SDK's `executeFormulaFromPackDef` and a mocked fetcher (no network).
- `test/live_pack.ts`: the same Pack without authentication, only for local live runs of the free formulas (`coda execute` asks for saved credentials whenever a Pack has user authentication, even for formulas where the account is optional). It is never uploaded.
- `test/live-output/`: output of the live runs.
- `assets/`: logo, cover image and listing screenshots. `assets/src/` holds the HTML they are rendered from with Playwright's bundled Chromium (`PLAYWRIGHT_MODULE=/path/to/node_modules/playwright node assets/src/shoot.cjs`).

Live run of a free formula, no key and no Coda account needed:

```sh
npx coda execute test/live_pack.ts SalesTaxByZip "98101"
npx coda execute test/live_pack.ts InvoiceTotals "Website design | 2 | 100,Hosting | 1 | 50" 8.25 10 5
```

(The CLI splits list parameters on commas, so use the pipe form for line items there.)

The SDK is `@superhuman/plugins-sdk`, the renamed `@codahq/packs-sdk` (Coda Packs are now Superhuman Docs plugins; the `coda` command still works). Publishing steps are in [PUBLISH.md](PUBLISH.md).

## Data and privacy

The Pack only talks to `receiptedit.com`. Lookups send the state or ZIP code; totals and documents send the line items and details you pass in. Your API key is stored by Coda and sent as `Authorization: Bearer` to receiptedit.com only. Sales tax data: Data by ReceiptEdit (https://receiptedit.com). Rates are for most goods; check the state's own lookup for a filing.

Privacy policy: https://receiptedit.com/privacy-policy. Terms: https://receiptedit.com/terms-and-conditions. Support: hello@receiptedit.com.

## License

MIT, see [LICENSE](LICENSE).
