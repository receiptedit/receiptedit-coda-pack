import * as assert from "assert";
import * as coda from "@superhuman/plugins-sdk";
import {
  executeFormulaFromPackDef,
  executeMetadataFormula,
  executeSyncFormulaFromPackDef,
  newJsonFetchResponse,
  newMockExecutionContext,
  newMockSyncExecutionContext,
} from "@superhuman/plugins-sdk/dist/development";
import type { MockExecutionContext } from "@superhuman/plugins-sdk/dist/development";
import { pack } from "../pack";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function apiError(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new coda.StatusCodeError(status, body, { method: "GET", url: "https://receiptedit.com/api/v1/x" }, { body, headers });
}

function lastRequest(context: MockExecutionContext): coda.FetchRequest {
  assert.ok(context.fetcher.fetch.called, "expected a request");
  return context.fetcher.fetch.lastCall.args[0];
}

const TOTALS_ANSWER = {
  document_type: "invoice",
  currency: "USD",
  totals: {
    document_type: "invoice",
    currency: "USD",
    subtotal: 250,
    discount: 10,
    tax: 19.8,
    taxes: [{ label: "Tax", rate: 8.25, amount: 19.8, taxable_amount: 240 }],
    prices_include_tax: false,
    shipping: 5,
    tip: 0,
    total: 264.8,
    amount_paid: 0,
    balance_due: 264.8,
  },
  lines: [
    { description: "Website design", quantity: 2, unit_price: 100, discount: 0, amount: 200, taxes: [{ label: "Tax", rate: 8.25 }] },
    { description: "Hosting", quantity: 1, unit_price: 50, discount: 0, amount: 50, taxes: [{ label: "Tax", rate: 8.25 }] },
  ],
};

const LINK_ANSWER = {
  document_id: "7f0c2a5e-3b9d-4c61-9a8e-2d4b6f1e0c37",
  document_type: "invoice",
  number: "INV-0007",
  download_url: "https://receiptedit.com/api/v1/files/EXAMPLE-TOKEN",
  expires_at: "2026-12-24T10:00:00.000Z",
  file_name: "invoice-INV-0007.pdf",
  format: "pdf",
  totals: TOTALS_ANSWER.totals,
  remaining: 42,
};

describe("ReceiptEdit Coda Pack", () => {
  let context: MockExecutionContext;

  beforeEach(() => {
    context = newMockExecutionContext({ timezone: "America/Los_Angeles" } as any);
  });

  describe("LineItem", () => {
    it("returns JSON text without empty values and makes no request", async () => {
      const result = await executeFormulaFromPackDef(pack, "LineItem", ["Website design", 2, 600, "hours"], context);
      assert.deepStrictEqual(JSON.parse(result), { description: "Website design", quantity: 2, unit_price: 600, unit: "hours" });
      assert.ok(context.fetcher.fetch.notCalled);
    });

    it("needs a description", async () => {
      await assert.rejects(executeFormulaFromPackDef(pack, "LineItem", ["  ", 1, 5], context), /description is required/);
    });
  });

  describe("SalesTaxRate", () => {
    it("normalizes the state, caches the lookup and maps the answer", async () => {
      context.fetcher.fetch.resolves(
        newJsonFetchResponse({
          state: "New York",
          state_code: "NY",
          slug: "new-york",
          state_sales_tax_pct: 4,
          avg_combined_sales_tax_pct: 8.53,
          rate_label: "State general rate",
          rates_as_of: "2026-07-01",
          grocery_tax_status: "exempt",
          official_source: "https://www.tax.ny.gov/",
          source: "https://receiptedit.com/sales-tax/new-york",
          attribution: "Data by ReceiptEdit (https://receiptedit.com). Attribution required.",
        }),
      );
      const result = await executeFormulaFromPackDef(pack, "SalesTaxRate", ["New York"], context);
      const request = lastRequest(context);
      assert.strictEqual(request.method, "GET");
      assert.strictEqual(request.url, "https://receiptedit.com/api/v1/sales-tax/new-york");
      assert.ok((request.cacheTtlSecs || 0) > 0);
      assert.strictEqual(result.StateCode, "NY");
      assert.strictEqual(result.StateRatePercent, 4);
      assert.strictEqual(result.AvgCombinedRatePercent, 8.53);
      assert.strictEqual(result.GroceryTaxStatus, "exempt");
    });

    it("turns state_not_found into a readable error", async () => {
      context.fetcher.fetch.rejects(apiError(404, { error: "state_not_found", message: "No US state matches \"Narnia\"." }));
      await assert.rejects(executeFormulaFromPackDef(pack, "SalesTaxRate", ["Narnia"], context), (error: any) => {
        assert.match(error.message, /No US state matches/);
        assert.match(error.message, /STATE_NOT_FOUND/);
        return true;
      });
    });
  });

  describe("SalesTaxByZip", () => {
    it("pads ZIP codes that lost their leading zero in a number column", async () => {
      context.fetcher.fetch.resolves(
        newJsonFetchResponse({ zip: "02108", state: "Massachusetts", state_code: "MA", rate_pct: 6.25, zip5_rate_pct: null, rates: [], mixed: false }),
      );
      await executeFormulaFromPackDef(pack, "SalesTaxByZip", ["2108"], context);
      assert.strictEqual(lastRequest(context).url, "https://receiptedit.com/api/v1/sales-tax/zip/02108");
    });

    it("rejects text that is not a ZIP code without calling the API", async () => {
      await assert.rejects(executeFormulaFromPackDef(pack, "SalesTaxByZip", ["Seattle"], context), /not a US ZIP code/);
      assert.ok(context.fetcher.fetch.notCalled);
    });

    it("reports the main area's parts and lists every area for mixed ZIP codes", async () => {
      context.fetcher.fetch.resolves(
        newJsonFetchResponse({
          zip: "75034",
          state: "Texas",
          state_code: "TX",
          rate_pct: 8.25,
          zip5_rate_pct: null,
          rates: [
            { combined_rate_pct: 6.25, state_rate_pct: 6.25, county_rate_pct: null, city_rate_pct: null, special_rate_pct: null, jurisdiction: "Unincorporated", share: 0.1 },
            { combined_rate_pct: 8.25, state_rate_pct: 6.25, county_rate_pct: null, city_rate_pct: 1, special_rate_pct: 1, jurisdiction: "Frisco", share: 0.9 },
          ],
          mixed: true,
          local_taxes_included: true,
          accuracy: "zip_plus_4",
          rates_as_of: "2026-12-19",
          attribution: "Data by ReceiptEdit (https://receiptedit.com). Attribution required.",
        }),
      );
      const result = await executeFormulaFromPackDef(pack, "SalesTaxByZip", ["75034"], context);
      assert.strictEqual(result.CombinedRatePercent, 8.25);
      assert.strictEqual(result.Jurisdiction, "Frisco");
      assert.strictEqual(result.CityRatePercent, 1);
      assert.strictEqual(result.Mixed, true);
      assert.strictEqual(result.Rates.length, 2);
      assert.strictEqual(result.Rates[0].Share, 0.1);
    });

    it("turns zip_not_found into a readable error", async () => {
      context.fetcher.fetch.rejects(apiError(404, { error: "zip_not_found", message: "No rate found for ZIP 00000." }));
      await assert.rejects(executeFormulaFromPackDef(pack, "SalesTaxByZip", ["00000"], context), /No rate found for ZIP 00000.*ZIP_NOT_FOUND/);
    });
  });

  describe("InvoiceTotals and ReceiptTotals", () => {
    it("accepts LineItem() text, JSON arrays and pipe text, and sends the totals body", async () => {
      context.fetcher.fetch.resolves(newJsonFetchResponse(TOTALS_ANSWER));
      const result = await executeFormulaFromPackDef(
        pack,
        "InvoiceTotals",
        [['{"description":"Website design","quantity":2,"unitPrice":"100"}', '[{"name":"Hosting","qty":1,"price":50}]', "", "Setup | 1 | 0 | job"], 8.25, 10, 5, "usd"],
        context,
      );
      const request = lastRequest(context);
      assert.strictEqual(request.method, "POST");
      assert.strictEqual(request.url, "https://receiptedit.com/api/v1/invoices/totals");
      const body = JSON.parse(String(request.body));
      assert.deepStrictEqual(body, {
        currency: "USD",
        tax_rate: 8.25,
        discount: 10,
        shipping: 5,
        items: [
          { description: "Website design", quantity: 2, unit_price: 100 },
          { description: "Hosting", quantity: 1, unit_price: 50 },
          { description: "Setup", quantity: 1, unit_price: 0, unit: "job" },
        ],
      });
      assert.strictEqual(request.headers && request.headers["Idempotency-Key"], undefined);
      assert.strictEqual(result.Total, 264.8);
      assert.strictEqual(result.BalanceDue, 264.8);
      assert.strictEqual(result.Taxes[0].TaxableAmount, 240);
      assert.strictEqual(result.Lines[1].UnitPrice, 50);
    });

    it("needs at least one line item", async () => {
      await assert.rejects(executeFormulaFromPackDef(pack, "InvoiceTotals", [[""]], context), /at least one line item/);
      assert.ok(context.fetcher.fetch.notCalled);
    });

    it("explains bad JSON and bad numbers", async () => {
      await assert.rejects(executeFormulaFromPackDef(pack, "InvoiceTotals", [["{oops"]], context), /not valid JSON/);
      await assert.rejects(executeFormulaFromPackDef(pack, "InvoiceTotals", [["Design | two | 100"]], context), /quantity must be a number/);
    });

    it("merges extraJson and passes prices_include_tax", async () => {
      context.fetcher.fetch.resolves(newJsonFetchResponse(TOTALS_ANSWER));
      await executeFormulaFromPackDef(
        pack,
        "InvoiceTotals",
        [["Consulting | 1 | 1000"], undefined, undefined, undefined, "INR", true, undefined, undefined, '{"taxes":[{"label":"CGST","rate":9},{"label":"SGST","rate":9}]}'],
        context,
      );
      const body = JSON.parse(String(lastRequest(context).body));
      assert.strictEqual(body.prices_include_tax, true);
      assert.deepStrictEqual(body.taxes, [{ label: "CGST", rate: 9 }, { label: "SGST", rate: 9 }]);
    });

    it("ReceiptTotals posts to the receipt endpoint with the tip", async () => {
      context.fetcher.fetch.resolves(newJsonFetchResponse({ ...TOTALS_ANSWER, document_type: "receipt" }));
      await executeFormulaFromPackDef(pack, "ReceiptTotals", [["Latte | 2 | 4.50"], 8.875, 2], context);
      const request = lastRequest(context);
      assert.strictEqual(request.url, "https://receiptedit.com/api/v1/receipts/totals");
      assert.deepStrictEqual(JSON.parse(String(request.body)), { tax_rate: 8.875, tip: 2, items: [{ description: "Latte", quantity: 2, unit_price: 4.5 }] });
    });

    it("shows the field for input errors", async () => {
      context.fetcher.fetch.rejects(
        apiError(400, { error: { code: "INVALID_INPUT", message: "unit_price must be 0 or more.", field: "items[0].unit_price" } }),
      );
      await assert.rejects(
        executeFormulaFromPackDef(pack, "InvoiceTotals", [["Refund | 1 | -5"]], context),
        /unit_price must be 0 or more\. \(field: items\[0\]\.unit_price\) \[INVALID_INPUT\]/,
      );
    });

    it("says how long to wait when rate limited", async () => {
      context.fetcher.fetch.rejects(apiError(429, { error: { code: "RATE_LIMITED", message: "Too many requests." } }, { "Retry-After": "12" }));
      await assert.rejects(executeFormulaFromPackDef(pack, "InvoiceTotals", [["A | 1 | 1"]], context), /Try again in 12 seconds/);
    });
  });

  describe("Layouts and the SalesTaxRates sync table", () => {
    it("Layouts lists invoice and receipt layouts with their document types", async () => {
      context.fetcher.fetch.resolves(
        newJsonFetchResponse({
          invoice: [{ id: "classic", name: "Classic invoice", description: "Clean invoice." }],
          receipt: [{ id: "thermal", name: "Thermal receipt", description: "80 mm." }],
          document_types: { invoice: ["invoice", "quote"], receipt: ["receipt"] },
        }),
      );
      const result = await executeFormulaFromPackDef(pack, "Layouts", [], context);
      assert.deepStrictEqual(
        result.map((layout: any) => [layout.Kind, layout.Id, layout.DocumentTypes.join(",")]),
        [
          ["invoice", "classic", "invoice,quote"],
          ["receipt", "thermal", "receipt"],
        ],
      );
      assert.strictEqual(lastRequest(context).url, "https://receiptedit.com/api/v1/layouts");
    });

    it("SalesTaxRates syncs one row per state", async () => {
      const syncContext = newMockSyncExecutionContext();
      syncContext.fetcher.fetch.resolves(
        newJsonFetchResponse({
          rates_as_of: "2026-07-01",
          total_states: 2,
          states: [
            { name: "Alabama", code: "AL", slug: "alabama", state_sales_tax_pct: 4, avg_combined_sales_tax_pct: 9.46, rate_label: "State general rate", official_source: "https://www.revenue.alabama.gov/" },
            { name: "Alaska", code: "AK", slug: "alaska", state_sales_tax_pct: 0, avg_combined_sales_tax_pct: 1.82, rate_label: "State general rate", official_source: "https://tax.alaska.gov/" },
          ],
        }),
      );
      const rows = await executeSyncFormulaFromPackDef(pack, "SalesTaxRates", [], syncContext);
      assert.strictEqual(rows.length, 2);
      assert.strictEqual(rows[1].StateCode, "AK");
      assert.strictEqual(rows[1].StateRatePercent, 0);
      assert.strictEqual(rows[0].RatesAsOf, "2026-07-01");
    });
  });

  describe("CreateInvoice and CreateReceipt", () => {
    it("CreateInvoice asks for a link, sends an Idempotency-Key and returns the download URL", async () => {
      context.fetcher.fetch.resolves(newJsonFetchResponse(LINK_ANSWER));
      // 2026-12-20 03:00 UTC is still 2026-12-19 in Los Angeles.
      const date = new Date("2026-12-20T03:00:00Z");
      const result = await executeFormulaFromPackDef(
        pack,
        "CreateInvoice",
        [["Website design | 1 | 1200"], "Contoso Ltd", "billing@contoso.example", "1 Main St\nSpringfield", 8.25, "usd", undefined, date, new Date("2027-01-18T20:00:00Z"), "Thank you"],
        context,
      );
      assert.strictEqual(result, LINK_ANSWER.download_url);
      const request = lastRequest(context);
      assert.strictEqual(request.method, "POST");
      assert.strictEqual(request.url, "https://receiptedit.com/api/v1/invoices");
      assert.strictEqual(request.cacheTtlSecs, 0);
      assert.match(String(request.headers && request.headers["Idempotency-Key"]), UUID);
      const body = JSON.parse(String(request.body));
      assert.deepStrictEqual(body, {
        currency: "USD",
        tax_rate: 8.25,
        items: [{ description: "Website design", quantity: 1, unit_price: 1200 }],
        number: "auto",
        date: "2026-12-19",
        notes: "Thank you",
        due_date: "2027-01-18",
        buyer: { name: "Contoso Ltd", email: "billing@contoso.example", address: "1 Main St\nSpringfield" },
        output: "link",
      });
    });

    it("uses the caller's idempotency key, and a new key for each press without one", async () => {
      context.fetcher.fetch.resolves(newJsonFetchResponse(LINK_ANSWER));
      const params = (key?: string): any => {
        const values: any = [["Design | 1 | 10"]];
        values[24] = key;
        return values;
      };
      await executeFormulaFromPackDef(pack, "CreateInvoice", params("order-1001"), context);
      assert.strictEqual(lastRequest(context).headers!["Idempotency-Key"], "order-1001");
      await executeFormulaFromPackDef(pack, "CreateInvoice", params(), context);
      const first = lastRequest(context).headers!["Idempotency-Key"];
      await executeFormulaFromPackDef(pack, "CreateInvoice", params(), context);
      const second = lastRequest(context).headers!["Idempotency-Key"];
      assert.match(first, UUID);
      assert.match(second, UUID);
      assert.notStrictEqual(first, second);
    });

    it("CreateReceipt sends receipt fields to the receipt endpoint", async () => {
      context.fetcher.fetch.resolves(newJsonFetchResponse({ ...LINK_ANSWER, document_type: "receipt" }));
      const result = await executeFormulaFromPackDef(
        pack,
        "CreateReceipt",
        [["Latte | 2 | 4.50"], "Northwind Studio", 8.875, "USD", "Card", 2, "R-1001", undefined, "14:05", undefined, "receipt", "thermal", "png", "es"],
        context,
      );
      assert.strictEqual(result, LINK_ANSWER.download_url);
      const request = lastRequest(context);
      assert.strictEqual(request.url, "https://receiptedit.com/api/v1/receipts");
      const body = JSON.parse(String(request.body));
      assert.strictEqual(body.payment_method, "Card");
      assert.strictEqual(body.tip, 2);
      assert.strictEqual(body.time, "14:05");
      assert.strictEqual(body.number, "R-1001");
      assert.strictEqual(body.layout, "thermal");
      assert.strictEqual(body.format, "png");
      assert.strictEqual(body.language, "es");
      assert.strictEqual(body.document_type, "receipt");
      assert.deepStrictEqual(body.buyer, { name: "Northwind Studio" });
      assert.strictEqual(body.output, "link");
    });

    it("sends seller details only with a seller name", async () => {
      const values: any = [["Design | 1 | 10"]];
      values[22] = "12 Harbor Road";
      await assert.rejects(executeFormulaFromPackDef(pack, "CreateInvoice", values, context), /Fill in sellerName/);
      assert.ok(context.fetcher.fetch.notCalled);

      context.fetcher.fetch.resolves(newJsonFetchResponse(LINK_ANSWER));
      values[21] = "Northwind Studio";
      await executeFormulaFromPackDef(pack, "CreateInvoice", values, context);
      assert.deepStrictEqual(JSON.parse(String(lastRequest(context).body)).seller, { name: "Northwind Studio", address: "12 Harbor Road" });
    });

    it("points to the key page when the key is wrong", async () => {
      context.fetcher.fetch.rejects(apiError(401, { error: { code: "INVALID_KEY", message: "This API key is not valid." } }));
      await assert.rejects(
        executeFormulaFromPackDef(pack, "CreateInvoice", [["Design | 1 | 10"]], context),
        /This API key is not valid\. .*https:\/\/receiptedit\.com\/account\/developer/,
      );
    });

    it("shows failed e-invoice rules", async () => {
      context.fetcher.fetch.rejects(
        apiError(422, {
          error: { code: "EINVOICE_RULES_FAILED", message: "The e-invoice breaks 1 rule.", details: [{ rule: "BR-DE-15", message: "Buyer reference is missing." }] },
        }),
      );
      await assert.rejects(
        executeFormulaFromPackDef(pack, "CreateInvoice", [["Design | 1 | 10"]], context),
        /Rules: BR-DE-15 Buyer reference is missing\. \[EINVOICE_RULES_FAILED\]/,
      );
    });

    it("explains a request that is still running for the same key", async () => {
      context.fetcher.fetch.rejects(apiError(409, { error: { code: "IDEMPOTENCY_IN_PROGRESS", message: "A request with this key is in progress." } }, { "retry-after": "2" }));
      await assert.rejects(executeFormulaFromPackDef(pack, "CreateInvoice", [["Design | 1 | 10"]], context), /still running\. Try again in 2 seconds\. The retry returns the same document/);
    });
  });

  describe("connection", () => {
    it("names the connection after the saved business, then the account email", async () => {
      const auth = pack.defaultAuthentication as any;
      assert.strictEqual(auth.type, coda.AuthenticationType.HeaderBearerToken);
      context.fetcher.fetch.resolves(newJsonFetchResponse({ account: { email: "owner@northwind.example" }, business: { seller: { name: "Northwind Studio" } } }));
      assert.strictEqual(await executeMetadataFormula(auth.getConnectionName, {}, context), "Northwind Studio");
      assert.strictEqual(lastRequest(context).url, "https://receiptedit.com/api/v1/me");
      context.fetcher.fetch.resolves(newJsonFetchResponse({ account: { email: "owner@northwind.example" }, business: { seller: null } }));
      assert.strictEqual(await executeMetadataFormula(auth.getConnectionName, {}, context), "owner@northwind.example");
    });

    it("only free formulas work without a connected key", () => {
      const required = pack.formulas.filter(formula => formula.connectionRequirement === coda.ConnectionRequirement.Required).map(formula => formula.name);
      assert.deepStrictEqual(required.sort(), ["CreateInvoice", "CreateReceipt"]);
      const actions = pack.formulas.filter(formula => formula.isAction).map(formula => formula.name);
      assert.deepStrictEqual(actions.sort(), ["CreateInvoice", "CreateReceipt"]);
      assert.deepStrictEqual(pack.networkDomains, ["receiptedit.com"]);
    });
  });
});
