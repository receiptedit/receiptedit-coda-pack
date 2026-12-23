import * as coda from "@superhuman/plugins-sdk";
import {
  API_BASE,
  KEY_PAGE,
  callApi,
  compact,
  getJson,
  isoDate,
  newIdempotencyKey,
  normalizeState,
  normalizeZip,
  parseExtraJson,
  parseLineItems,
} from "./src/helpers";
import {
  LayoutSchema,
  StateRowSchema,
  StateSalesTaxSchema,
  TotalsSchema,
  ZipSalesTaxSchema,
  toStateRow,
  toStateSalesTax,
  toTotals,
  toZipSalesTax,
} from "./src/schemas";

export const pack = coda.newPack();

pack.setVersion("1.0.0");

pack.addNetworkDomain("receiptedit.com");

// Each person connects their own free ReceiptEdit API key, sent as "Authorization: Bearer re_live_...".
// Lookups and totals work without a key; only making documents needs one.
pack.setUserAuthentication({
  type: coda.AuthenticationType.HeaderBearerToken,
  instructionsUrl: KEY_PAGE,
  requiresEndpointUrl: false,
  getConnectionName: async function (context) {
    const response = await context.fetcher.fetch({
      method: "GET",
      url: `${API_BASE}/me`,
      headers: { Accept: "application/json" },
      cacheTtlSecs: 0,
    });
    const me = response.body || {};
    const business = me.business && me.business.seller && me.business.seller.name;
    const email = me.account && me.account.email;
    return business || email || "ReceiptEdit account";
  },
});

const INVOICE_TYPES = ["invoice", "quote", "estimate", "proforma", "credit_note", "purchase_order", "packing_slip"];
const RECEIPT_TYPES = ["receipt", "donation_receipt", "rent_receipt"];
const LANGUAGES = ["en", "es", "fr", "de", "pt", "it", "nl", "hi", "ar", "zh", "ja"];

// ---------- Parameters shared by several formulas ----------

const lineItemsParam = coda.makeParameter({
  type: coda.ParameterType.StringArray,
  name: "lineItems",
  description:
    'The lines to bill. Each entry is the result of LineItem(), a JSON object or array like {"description":"Website design","quantity":1,"unit_price":1200}, or text like "Website design | 1 | 1200" (description | quantity | unit price | unit | tax rate). Pass a column of LineItem() results with a filter, or List(...).',
});
const taxRateParam = coda.makeParameter({
  type: coda.ParameterType.Number,
  name: "taxRate",
  description: "Tax rate in percent, for example 8.25 for 8.25%. Works with SalesTaxByZip(...).CombinedRatePercent.",
  optional: true,
});
const discountParam = coda.makeParameter({
  type: coda.ParameterType.Number,
  name: "discount",
  description: "Amount taken off the subtotal before tax.",
  optional: true,
});
const shippingParam = coda.makeParameter({
  type: coda.ParameterType.Number,
  name: "shipping",
  description: "Shipping amount added to the total.",
  optional: true,
});
const currencyParam = coda.makeParameter({
  type: coda.ParameterType.String,
  name: "currency",
  description: "ISO 4217 code, for example USD, EUR or INR. Defaults to USD, or your saved default when a key is connected.",
  optional: true,
});
const pricesIncludeTaxParam = coda.makeParameter({
  type: coda.ParameterType.Boolean,
  name: "pricesIncludeTax",
  description: "True when the unit prices already include tax.",
  optional: true,
});
const amountPaidParam = coda.makeParameter({
  type: coda.ParameterType.Number,
  name: "amountPaid",
  description: "Amount already paid. The rest is the balance due.",
  optional: true,
});
const taxLabelParam = coda.makeParameter({
  type: coda.ParameterType.String,
  name: "taxLabel",
  description: "Name of the tax, for example Sales tax, VAT or GST.",
  optional: true,
});
const extraJsonParam = coda.makeParameter({
  type: coda.ParameterType.String,
  name: "extraJson",
  description:
    'Optional JSON object merged into the request for any other API option from https://receiptedit.com/developers, for example {"taxes":[{"label":"CGST","rate":9},{"label":"SGST","rate":9}]}.',
  optional: true,
});

// ---------- No key needed: line items, lookups and totals ----------

pack.addFormula({
  name: "LineItem",
  description: "Builds one line item for InvoiceTotals, ReceiptTotals, CreateInvoice and CreateReceipt. Use it in a column of your items table.",
  connectionRequirement: coda.ConnectionRequirement.None,
  parameters: [
    coda.makeParameter({ type: coda.ParameterType.String, name: "description", description: "What was sold, for example Website design." }),
    coda.makeParameter({ type: coda.ParameterType.Number, name: "quantity", description: "How many. Defaults to 1.", optional: true }),
    coda.makeParameter({ type: coda.ParameterType.Number, name: "unitPrice", description: "Price for one unit, without the currency sign.", optional: true }),
    coda.makeParameter({ type: coda.ParameterType.String, name: "unit", description: "For example hours or pcs.", optional: true }),
    coda.makeParameter({ type: coda.ParameterType.Number, name: "taxRate", description: "This line's own tax rate in percent, only when lines have different rates.", optional: true }),
    coda.makeParameter({ type: coda.ParameterType.Number, name: "discount", description: "Amount taken off this line.", optional: true }),
  ],
  resultType: coda.ValueType.String,
  examples: [{ params: ["Website design", 1, 1200], result: '{"description":"Website design","quantity":1,"unit_price":1200}' }],
  execute: async function ([description, quantity, unitPrice, unit, taxRate, discount]) {
    if (!description || !String(description).trim()) throw new coda.UserVisibleError("description is required.");
    return JSON.stringify(compact({ description: String(description).trim(), quantity, unit_price: unitPrice, unit, tax_rate: taxRate, discount }));
  },
});

pack.addFormula({
  name: "SalesTaxRate",
  description: "US state sales tax rate (state part) and the average combined state plus local rate for one state. No API key needed.",
  connectionRequirement: coda.ConnectionRequirement.Optional,
  parameters: [
    coda.makeParameter({
      type: coda.ParameterType.String,
      name: "state",
      description: 'State name, slug or two-letter code, for example "California", "new-york" or "TX".',
    }),
  ],
  resultType: coda.ValueType.Object,
  schema: StateSalesTaxSchema,
  cacheTtlSecs: 6 * 60 * 60,
  execute: async function ([state], context) {
    const response = await getJson(context, `/sales-tax/${normalizeState(state)}`);
    return toStateSalesTax(response.body);
  },
});

pack.addFormula({
  name: "SalesTaxByZip",
  description: "Combined state and local sales tax rate for a US ZIP code, with the state, county, city and special district parts. No API key needed.",
  connectionRequirement: coda.ConnectionRequirement.Optional,
  parameters: [
    coda.makeParameter({
      type: coda.ParameterType.String,
      name: "zip",
      description: 'US ZIP code, for example "98101" or ZIP+4 "98101-2034".',
    }),
  ],
  resultType: coda.ValueType.Object,
  schema: ZipSalesTaxSchema,
  cacheTtlSecs: 6 * 60 * 60,
  execute: async function ([zip], context) {
    const response = await getJson(context, `/sales-tax/zip/${normalizeZip(zip)}`);
    return toZipSalesTax(response.body);
  },
});

pack.addFormula({
  name: "Layouts",
  description: "Lists the invoice and receipt layouts, with the document types each can make. No API key needed.",
  connectionRequirement: coda.ConnectionRequirement.Optional,
  parameters: [],
  resultType: coda.ValueType.Array,
  items: LayoutSchema,
  cacheTtlSecs: 24 * 60 * 60,
  execute: async function ([], context) {
    const response = await getJson(context, "/layouts");
    const body = response.body || {};
    const types = body.document_types || {};
    const rows: Array<Record<string, unknown>> = [];
    for (const kind of ["invoice", "receipt"]) {
      for (const layout of body[kind] || []) {
        rows.push({ name: layout.name, id: layout.id, kind, description: layout.description, documentTypes: types[kind] || [] });
      }
    }
    return rows;
  },
});

interface TotalsInput {
  lineItems: string[];
  taxRate?: number;
  discount?: number;
  shipping?: number;
  currency?: string;
  pricesIncludeTax?: boolean;
  amountPaid?: number;
  taxLabel?: string;
  extraJson?: string;
  tip?: number;
}

function totalsBody(input: TotalsInput): Record<string, unknown> {
  const body: Record<string, unknown> = {
    ...compact({
      currency: input.currency ? String(input.currency).trim().toUpperCase() : undefined,
      tax_rate: input.taxRate,
      tax_label: input.taxLabel,
      discount: input.discount,
      shipping: input.shipping,
      amount_paid: input.amountPaid,
      tip: input.tip,
    }),
    items: parseLineItems(input.lineItems),
  };
  if (input.pricesIncludeTax) body.prices_include_tax = true;
  return { ...body, ...parseExtraJson(input.extraJson) };
}

async function postTotals(context: coda.ExecutionContext, kind: "invoices" | "receipts", body: Record<string, unknown>) {
  const response = await callApi(context, {
    method: "POST",
    url: `${API_BASE}/${kind}/totals`,
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  return toTotals(response.body);
}

pack.addFormula({
  name: "InvoiceTotals",
  description: "Works out subtotal, discount, tax, shipping, total and balance due for invoice lines, with the same math the PDFs use. No API key needed and nothing is made.",
  connectionRequirement: coda.ConnectionRequirement.Optional,
  parameters: [lineItemsParam, taxRateParam, discountParam, shippingParam, currencyParam, pricesIncludeTaxParam, amountPaidParam, taxLabelParam, extraJsonParam],
  resultType: coda.ValueType.Object,
  schema: TotalsSchema,
  examples: [
    {
      params: [['{"description":"Website design","quantity":2,"unit_price":100}'], 8.25, 10, 5],
      result: {
        Total: 210.68,
        Currency: "USD",
        Subtotal: 200,
        Discount: 10,
        Tax: 15.68,
        Shipping: 5,
        Tip: 0,
        AmountPaid: 0,
        BalanceDue: 210.68,
        PricesIncludeTax: false,
        DocumentType: "invoice",
        Taxes: [{ Label: "Tax", Rate: 8.25, Amount: 15.68, TaxableAmount: 190 }],
        Lines: [{ Description: "Website design", Quantity: 2, UnitPrice: 100, Discount: 0, Amount: 200 }],
      },
    },
  ],
  execute: async function ([lineItems, taxRate, discount, shipping, currency, pricesIncludeTax, amountPaid, taxLabel, extraJson], context) {
    const body = totalsBody({ lineItems, taxRate, discount, shipping, currency, pricesIncludeTax, amountPaid, taxLabel, extraJson });
    return postTotals(context, "invoices", body);
  },
});

pack.addFormula({
  name: "ReceiptTotals",
  description: "Works out subtotal, discount, tax, tip and total for receipt lines. No API key needed and nothing is made.",
  connectionRequirement: coda.ConnectionRequirement.Optional,
  parameters: [
    lineItemsParam,
    taxRateParam,
    coda.makeParameter({ type: coda.ParameterType.Number, name: "tip", description: "Tip added after tax.", optional: true }),
    discountParam,
    currencyParam,
    pricesIncludeTaxParam,
    taxLabelParam,
    extraJsonParam,
  ],
  resultType: coda.ValueType.Object,
  schema: TotalsSchema,
  execute: async function ([lineItems, taxRate, tip, discount, currency, pricesIncludeTax, taxLabel, extraJson], context) {
    const body = totalsBody({ lineItems, taxRate, tip, discount, currency, pricesIncludeTax, taxLabel, extraJson });
    return postTotals(context, "receipts", body);
  },
});

pack.addSyncTable({
  name: "SalesTaxRates",
  description: "All 50 US states with the state sales tax rate and the average combined state plus local rate. No API key needed.",
  identityName: "SalesTaxRate",
  schema: StateRowSchema,
  connectionRequirement: coda.ConnectionRequirement.Optional,
  formula: {
    name: "SyncSalesTaxRates",
    description: "Syncs the US state sales tax rates.",
    parameters: [],
    execute: async function ([], context) {
      const response = await getJson(context, "/sales-tax");
      const body = response.body || {};
      return { result: (body.states || []).map((state: any) => toStateRow(state, body.rates_as_of)) };
    },
  },
});

// ---------- Needs the user's own API key: make documents ----------

const commonDocParams = {
  buyerName: coda.makeParameter({ type: coda.ParameterType.String, name: "buyerName", description: "Customer name.", optional: true }),
  buyerEmail: coda.makeParameter({ type: coda.ParameterType.String, name: "buyerEmail", description: "Customer email address (printed, nothing is sent).", optional: true }),
  buyerAddress: coda.makeParameter({ type: coda.ParameterType.String, name: "buyerAddress", description: "Customer address, up to 6 lines.", optional: true }),
  number: coda.makeParameter({
    type: coda.ParameterType.String,
    name: "number",
    description: 'Document number. "auto" (the default) takes the next number from your ReceiptEdit account, for example INV-0001.',
    optional: true,
  }),
  date: coda.makeParameter({ type: coda.ParameterType.Date, name: "date", description: "Document date. Defaults to today.", optional: true }),
  notes: coda.makeParameter({ type: coda.ParameterType.String, name: "notes", description: "Short note printed on the document, for example Thank you.", optional: true }),
  format: coda.makeParameter({
    type: coda.ParameterType.String,
    name: "format",
    description: "pdf (default) or png.",
    optional: true,
    autocomplete: ["pdf", "png"],
  }),
  language: coda.makeParameter({
    type: coda.ParameterType.String,
    name: "language",
    description: "Language of the printed labels: en, es, fr, de, pt, it, nl, hi, ar, zh or ja.",
    optional: true,
    autocomplete: LANGUAGES,
  }),
  sellerName: coda.makeParameter({
    type: coda.ParameterType.String,
    name: "sellerName",
    description: "Your business name. Leave empty to use the business details saved in your ReceiptEdit account. Names of famous brands are refused.",
    optional: true,
  }),
  sellerAddress: coda.makeParameter({ type: coda.ParameterType.String, name: "sellerAddress", description: "Your business address. Needs sellerName.", optional: true }),
  sellerEmail: coda.makeParameter({ type: coda.ParameterType.String, name: "sellerEmail", description: "Your business email. Needs sellerName.", optional: true }),
  idempotencyKey: coda.makeParameter({
    type: coda.ParameterType.String,
    name: "idempotencyKey",
    description:
      "Optional. Any unique text up to 100 characters, for example the order number. Pressing the button again with the same key and the same details returns the same document for 24 hours instead of making and counting a new one. Left empty, every press makes a new document.",
    optional: true,
  }),
};

interface DocInput extends TotalsInput {
  buyerName?: string;
  buyerEmail?: string;
  buyerAddress?: string;
  number?: string;
  date?: Date;
  notes?: string;
  format?: string;
  language?: string;
  layout?: string;
  documentType?: string;
  sellerName?: string;
  sellerAddress?: string;
  sellerEmail?: string;
  idempotencyKey?: string;
  extra?: Record<string, unknown>;
}

function documentBody(input: DocInput, timezone: string | undefined): Record<string, unknown> {
  const extra = parseExtraJson(input.extraJson);
  const body: Record<string, unknown> = {
    ...totalsBody({ ...input, extraJson: undefined }),
    ...compact({
      document_type: input.documentType,
      layout: input.layout,
      format: input.format ? String(input.format).trim().toLowerCase() : undefined,
      language: input.language ? String(input.language).trim().toLowerCase() : undefined,
      number: input.number ? String(input.number).trim() : "auto",
      date: isoDate(input.date, timezone),
      notes: input.notes,
    }),
    ...(input.extra || {}),
  };
  const seller = compact({ name: input.sellerName, address: input.sellerAddress, email: input.sellerEmail });
  if (Object.keys(seller).length) {
    if (!seller.name) throw new coda.UserVisibleError("Fill in sellerName too, or leave all seller fields empty to use your saved business details.");
    body.seller = seller;
  }
  const buyer = compact({ name: input.buyerName, email: input.buyerEmail, address: input.buyerAddress });
  if (Object.keys(buyer).length) body.buyer = buyer;
  Object.assign(body, extra);
  body.output = "link";
  return body;
}

async function createDocument(context: coda.ExecutionContext, kind: "invoices" | "receipts", body: Record<string, unknown>, idempotencyKey: string | undefined) {
  const key = idempotencyKey && String(idempotencyKey).trim() ? String(idempotencyKey).trim().slice(0, 100) : newIdempotencyKey();
  const response = await callApi(context, {
    method: "POST",
    url: `${API_BASE}/${kind}`,
    headers: { "Content-Type": "application/json", Accept: "application/json", "Idempotency-Key": key },
    body: JSON.stringify(body),
    cacheTtlSecs: 0,
  });
  const link = response.body || {};
  if (!link.download_url) throw new coda.UserVisibleError("ReceiptEdit did not return a download link. Try again.");
  return String(link.download_url);
}

pack.addFormula({
  name: "CreateInvoice",
  description:
    "Makes an invoice (or quote, estimate, proforma, credit note, purchase order or packing slip) with your ReceiptEdit API key and returns a link to the PDF. The link works for 24 hours. Use it in a button, for example with ModifyRows to save the link in a column.",
  isAction: true,
  connectionRequirement: coda.ConnectionRequirement.Required,
  parameters: [
    lineItemsParam,
    commonDocParams.buyerName,
    commonDocParams.buyerEmail,
    commonDocParams.buyerAddress,
    taxRateParam,
    currencyParam,
    commonDocParams.number,
    commonDocParams.date,
    coda.makeParameter({ type: coda.ParameterType.Date, name: "dueDate", description: "Due date. Leave empty to use the payment days saved in your account.", optional: true }),
    commonDocParams.notes,
    coda.makeParameter({
      type: coda.ParameterType.String,
      name: "documentType",
      description: "invoice (default), quote, estimate, proforma, credit_note, purchase_order or packing_slip.",
      optional: true,
      autocomplete: INVOICE_TYPES,
    }),
    coda.makeParameter({ type: coda.ParameterType.String, name: "layout", description: "classic or modern. Leave empty for your saved default.", optional: true, autocomplete: ["classic", "modern"] }),
    commonDocParams.format,
    commonDocParams.language,
    discountParam,
    shippingParam,
    amountPaidParam,
    pricesIncludeTaxParam,
    taxLabelParam,
    coda.makeParameter({ type: coda.ParameterType.String, name: "terms", description: "Payment or sale terms printed at the bottom.", optional: true }),
    coda.makeParameter({ type: coda.ParameterType.String, name: "paymentDetails", description: "How to pay, for example bank details.", optional: true }),
    commonDocParams.sellerName,
    commonDocParams.sellerAddress,
    commonDocParams.sellerEmail,
    commonDocParams.idempotencyKey,
    extraJsonParam,
  ],
  resultType: coda.ValueType.String,
  codaType: coda.ValueHintType.Url,
  execute: async function (
    [lineItems, buyerName, buyerEmail, buyerAddress, taxRate, currency, number, date, dueDate, notes, documentType, layout, format, language, discount, shipping, amountPaid, pricesIncludeTax, taxLabel, terms, paymentDetails, sellerName, sellerAddress, sellerEmail, idempotencyKey, extraJson],
    context,
  ) {
    const timezone = context.timezone;
    const body = documentBody(
      {
        lineItems, buyerName, buyerEmail, buyerAddress, taxRate, currency, number, date, notes, documentType, layout, format, language,
        discount, shipping, amountPaid, pricesIncludeTax, taxLabel, sellerName, sellerAddress, sellerEmail, extraJson,
        extra: compact({ due_date: isoDate(dueDate, timezone), terms, payment_details: paymentDetails }),
      },
      timezone,
    );
    return createDocument(context, "invoices", body, idempotencyKey);
  },
});

pack.addFormula({
  name: "CreateReceipt",
  description:
    "Makes a receipt (or donation or rent receipt) with your ReceiptEdit API key and returns a link to the PDF. The link works for 24 hours. Use it in a button, for example with ModifyRows to save the link in a column.",
  isAction: true,
  connectionRequirement: coda.ConnectionRequirement.Required,
  parameters: [
    lineItemsParam,
    commonDocParams.buyerName,
    taxRateParam,
    currencyParam,
    coda.makeParameter({ type: coda.ParameterType.String, name: "paymentMethod", description: "For example Card or Cash.", optional: true }),
    coda.makeParameter({ type: coda.ParameterType.Number, name: "tip", description: "Tip added after tax.", optional: true }),
    commonDocParams.number,
    commonDocParams.date,
    coda.makeParameter({ type: coda.ParameterType.String, name: "time", description: "Time printed on the receipt, for example 14:05.", optional: true }),
    commonDocParams.notes,
    coda.makeParameter({
      type: coda.ParameterType.String,
      name: "documentType",
      description: "receipt (default), donation_receipt or rent_receipt.",
      optional: true,
      autocomplete: RECEIPT_TYPES,
    }),
    coda.makeParameter({ type: coda.ParameterType.String, name: "layout", description: "thermal (80 mm till roll) or simple (full page). Leave empty for your saved default.", optional: true, autocomplete: ["thermal", "simple"] }),
    commonDocParams.format,
    commonDocParams.language,
    discountParam,
    amountPaidParam,
    pricesIncludeTaxParam,
    taxLabelParam,
    commonDocParams.buyerEmail,
    commonDocParams.sellerName,
    commonDocParams.sellerAddress,
    commonDocParams.sellerEmail,
    commonDocParams.idempotencyKey,
    extraJsonParam,
  ],
  resultType: coda.ValueType.String,
  codaType: coda.ValueHintType.Url,
  execute: async function (
    [lineItems, buyerName, taxRate, currency, paymentMethod, tip, number, date, time, notes, documentType, layout, format, language, discount, amountPaid, pricesIncludeTax, taxLabel, buyerEmail, sellerName, sellerAddress, sellerEmail, idempotencyKey, extraJson],
    context,
  ) {
    const timezone = context.timezone;
    const body = documentBody(
      {
        lineItems, buyerName, buyerEmail, taxRate, currency, tip, number, date, notes, documentType, layout, format, language,
        discount, amountPaid, pricesIncludeTax, taxLabel, sellerName, sellerAddress, sellerEmail, extraJson,
        extra: compact({ time, payment_method: paymentMethod }),
      },
      timezone,
    );
    return createDocument(context, "receipts", body, idempotencyKey);
  },
});
