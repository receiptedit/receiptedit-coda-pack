import * as coda from "@superhuman/plugins-sdk";

const pct = (description: string) => ({ type: coda.ValueType.Number, description } as const);

export const StateSalesTaxSchema = coda.makeObjectSchema({
  properties: {
    state: { type: coda.ValueType.String, description: "State name, for example Texas." },
    stateCode: { type: coda.ValueType.String, description: "Two-letter code, for example TX." },
    slug: { type: coda.ValueType.String, description: "URL name, for example new-york." },
    stateRatePercent: pct("State sales tax rate in percent, for example 6.25. Local taxes are not included."),
    avgCombinedRatePercent: pct("Population-weighted average of state plus local rates in percent. A guide, not an address rate."),
    rateLabel: { type: coda.ValueType.String },
    rateNote: { type: coda.ValueType.String },
    ratesAsOf: { type: coda.ValueType.String, codaType: coda.ValueHintType.Date },
    groceryTaxStatus: { type: coda.ValueType.String, description: "exempt, reduced, taxed, conditional or no-state-tax." },
    groceryTaxNote: { type: coda.ValueType.String },
    officialSource: { type: coda.ValueType.String, codaType: coda.ValueHintType.Url },
    source: { type: coda.ValueType.String, codaType: coda.ValueHintType.Url },
    attribution: { type: coda.ValueType.String },
  },
  displayProperty: "state",
  idProperty: "stateCode",
  featuredProperties: ["stateCode", "stateRatePercent", "avgCombinedRatePercent", "ratesAsOf"],
});

export const ZipRateSchema = coda.makeObjectSchema({
  properties: {
    jurisdiction: { type: coda.ValueType.String },
    combinedRatePercent: pct("State plus local rate in this area, in percent."),
    stateRatePercent: pct("State part in percent."),
    countyRatePercent: pct("County part in percent, when the state publishes it."),
    cityRatePercent: pct("City part in percent, when the state publishes it."),
    specialRatePercent: pct("Special district part in percent, when the state publishes it."),
    localRatePercent: pct("All local taxes together (Illinois)."),
    share: { type: coda.ValueType.Number, codaType: coda.ValueHintType.Percent, description: "Part of the ZIP code at this rate." },
  },
  displayProperty: "jurisdiction",
});

export const ZipSalesTaxSchema = coda.makeObjectSchema({
  properties: {
    zip: { type: coda.ValueType.String },
    state: { type: coda.ValueType.String },
    stateCode: { type: coda.ValueType.String },
    combinedRatePercent: pct("Combined state and local rate for most of the ZIP code (the largest area), in percent. Use this as the tax rate."),
    stateRatePercent: pct("State part of the combined rate, in percent."),
    countyRatePercent: pct("County part, in percent, when the state publishes it."),
    cityRatePercent: pct("City part, in percent, when the state publishes it."),
    specialRatePercent: pct("Special district part, in percent, when the state publishes it."),
    zip5RatePercent: pct("The state's official rate for the 5-digit ZIP code, when the state publishes one."),
    jurisdiction: { type: coda.ValueType.String },
    mixed: { type: coda.ValueType.Boolean, description: "True when parts of the ZIP code have different rates. Check the rates list." },
    localTaxesIncluded: { type: coda.ValueType.Boolean },
    accuracy: { type: coda.ValueType.String, description: "address, zip_plus_4, zip, estimate, statewide or state_only." },
    accuracyNote: { type: coda.ValueType.String },
    ratesAsOf: { type: coda.ValueType.String, codaType: coda.ValueHintType.Date },
    note: { type: coda.ValueType.String },
    rates: { type: coda.ValueType.Array, items: ZipRateSchema, description: "Every rate area inside the ZIP code." },
    attribution: { type: coda.ValueType.String },
  },
  displayProperty: "zip",
  featuredProperties: ["state", "combinedRatePercent", "jurisdiction", "accuracy"],
});

const TaxLineSchema = coda.makeObjectSchema({
  properties: {
    label: { type: coda.ValueType.String },
    rate: pct("Rate in percent."),
    amount: { type: coda.ValueType.Number },
    taxableAmount: { type: coda.ValueType.Number },
  },
  displayProperty: "label",
});

const LineSchema = coda.makeObjectSchema({
  properties: {
    description: { type: coda.ValueType.String },
    quantity: { type: coda.ValueType.Number },
    unitPrice: { type: coda.ValueType.Number },
    discount: { type: coda.ValueType.Number },
    amount: { type: coda.ValueType.Number },
  },
  displayProperty: "description",
});

export const TotalsSchema = coda.makeObjectSchema({
  properties: {
    total: { type: coda.ValueType.Number, description: "Grand total." },
    currency: { type: coda.ValueType.String },
    subtotal: { type: coda.ValueType.Number },
    discount: { type: coda.ValueType.Number },
    tax: { type: coda.ValueType.Number },
    shipping: { type: coda.ValueType.Number },
    tip: { type: coda.ValueType.Number },
    amountPaid: { type: coda.ValueType.Number },
    balanceDue: { type: coda.ValueType.Number },
    pricesIncludeTax: { type: coda.ValueType.Boolean },
    documentType: { type: coda.ValueType.String },
    taxes: { type: coda.ValueType.Array, items: TaxLineSchema },
    lines: { type: coda.ValueType.Array, items: LineSchema },
  },
  displayProperty: "total",
  featuredProperties: ["subtotal", "tax", "total", "balanceDue", "currency"],
});

export const LayoutSchema = coda.makeObjectSchema({
  properties: {
    name: { type: coda.ValueType.String },
    id: { type: coda.ValueType.String, description: "Use this as the layout parameter." },
    kind: { type: coda.ValueType.String, description: "invoice or receipt." },
    description: { type: coda.ValueType.String },
    documentTypes: { type: coda.ValueType.Array, items: { type: coda.ValueType.String }, description: "Document types this layout can make." },
  },
  displayProperty: "name",
  idProperty: "id",
});

export const StateRowSchema = coda.makeObjectSchema({
  properties: {
    state: { type: coda.ValueType.String },
    stateCode: { type: coda.ValueType.String },
    slug: { type: coda.ValueType.String },
    stateRatePercent: pct("State sales tax rate in percent. Local taxes are not included."),
    avgCombinedRatePercent: pct("Average state plus local rate in percent (population weighted)."),
    rateLabel: { type: coda.ValueType.String },
    ratesAsOf: { type: coda.ValueType.String, codaType: coda.ValueHintType.Date },
    officialSource: { type: coda.ValueType.String, codaType: coda.ValueHintType.Url },
  },
  displayProperty: "state",
  idProperty: "stateCode",
  featuredProperties: ["stateCode", "stateRatePercent", "avgCombinedRatePercent", "ratesAsOf"],
});

/* eslint-disable @typescript-eslint/no-explicit-any */
export function toTotals(result: any) {
  const totals = result.totals || {};
  return {
    total: totals.total,
    currency: totals.currency || result.currency,
    subtotal: totals.subtotal,
    discount: totals.discount,
    tax: totals.tax,
    shipping: totals.shipping,
    tip: totals.tip,
    amountPaid: totals.amount_paid,
    balanceDue: totals.balance_due,
    pricesIncludeTax: totals.prices_include_tax,
    documentType: totals.document_type || result.document_type,
    taxes: (totals.taxes || []).map((tax: any) => ({ label: tax.label, rate: tax.rate, amount: tax.amount, taxableAmount: tax.taxable_amount })),
    lines: (result.lines || []).map((line: any) => ({
      description: line.description,
      quantity: line.quantity,
      unitPrice: line.unit_price,
      discount: line.discount,
      amount: line.amount,
    })),
  };
}

export function toStateSalesTax(body: any) {
  return {
    state: body.state,
    stateCode: body.state_code,
    slug: body.slug,
    stateRatePercent: body.state_sales_tax_pct,
    avgCombinedRatePercent: body.avg_combined_sales_tax_pct,
    rateLabel: body.rate_label,
    rateNote: body.rate_note,
    ratesAsOf: body.rates_as_of,
    groceryTaxStatus: body.grocery_tax_status,
    groceryTaxNote: body.grocery_tax_note,
    officialSource: body.official_source,
    source: body.source,
    attribution: body.attribution,
  };
}

function toZipRate(rate: any) {
  return {
    jurisdiction: rate.jurisdiction,
    combinedRatePercent: rate.combined_rate_pct,
    stateRatePercent: rate.state_rate_pct,
    countyRatePercent: rate.county_rate_pct ?? undefined,
    cityRatePercent: rate.city_rate_pct ?? undefined,
    specialRatePercent: rate.special_rate_pct ?? undefined,
    localRatePercent: rate.local_rate_pct ?? undefined,
    share: rate.share ?? undefined,
  };
}

export function toZipSalesTax(body: any) {
  const rates = Array.isArray(body.rates) ? body.rates : [];
  // The main rate is the area with the largest share (rate_pct in the answer).
  const main = rates.slice().sort((a: any, b: any) => (b.share ?? 0) - (a.share ?? 0))[0] || {};
  return {
    zip: body.zip,
    state: body.state,
    stateCode: body.state_code,
    combinedRatePercent: body.rate_pct,
    stateRatePercent: main.state_rate_pct,
    countyRatePercent: main.county_rate_pct ?? undefined,
    cityRatePercent: main.city_rate_pct ?? undefined,
    specialRatePercent: main.special_rate_pct ?? undefined,
    zip5RatePercent: body.zip5_rate_pct ?? undefined,
    jurisdiction: main.jurisdiction,
    mixed: body.mixed,
    localTaxesIncluded: body.local_taxes_included,
    accuracy: body.accuracy,
    accuracyNote: body.accuracy_note,
    ratesAsOf: body.rates_as_of,
    note: body.note,
    rates: rates.map(toZipRate),
    attribution: body.attribution,
  };
}

export function toStateRow(state: any, ratesAsOf: string | undefined) {
  return {
    state: state.name,
    stateCode: state.code,
    slug: state.slug,
    stateRatePercent: state.state_sales_tax_pct,
    avgCombinedRatePercent: state.avg_combined_sales_tax_pct,
    rateLabel: state.rate_label,
    ratesAsOf,
    officialSource: state.official_source,
  };
}
