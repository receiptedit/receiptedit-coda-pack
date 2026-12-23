import * as coda from "@superhuman/plugins-sdk";

export const API_BASE = "https://receiptedit.com/api/v1";
export const KEY_PAGE = "https://receiptedit.com/account/developer";

// Lookups change at most a few times a year, so Coda may reuse an answer for 6 hours.
export const LOOKUP_CACHE_SECS = 6 * 60 * 60;

export interface ApiItem {
  description: string;
  quantity?: number;
  unit_price?: number;
  unit?: string;
  tax_rate?: number;
  taxable?: boolean;
  discount?: number;
  discount_percent?: number;
}

const ITEM_KEYS: Record<string, keyof ApiItem> = {
  description: "description",
  name: "description",
  quantity: "quantity",
  qty: "quantity",
  unit_price: "unit_price",
  unitprice: "unit_price",
  price: "unit_price",
  unit: "unit",
  tax_rate: "tax_rate",
  taxrate: "tax_rate",
  taxable: "taxable",
  discount: "discount",
  discount_percent: "discount_percent",
  discountpercent: "discount_percent",
};

const NUMBER_KEYS = new Set<keyof ApiItem>(["quantity", "unit_price", "tax_rate", "discount", "discount_percent"]);

function toNumber(value: unknown, label: string): number {
  if (typeof value === "number") return value;
  const text = String(value).trim().replace(/[,$€£₹\s]/g, "");
  const parsed = Number(text);
  if (text === "" || !Number.isFinite(parsed)) {
    throw new coda.UserVisibleError(`${label} must be a number, got "${value}".`);
  }
  return parsed;
}

function itemFromObject(raw: unknown, position: number): ApiItem {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new coda.UserVisibleError(`Line item ${position} must be a JSON object like {"description":"Website design","quantity":1,"unit_price":1200}.`);
  }
  const item: Partial<ApiItem> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const name = ITEM_KEYS[key.toLowerCase().replace(/[\s-]/g, "_")] || ITEM_KEYS[key.toLowerCase().replace(/[\s_-]/g, "")];
    if (!name || value === null || value === undefined || value === "") continue;
    if (NUMBER_KEYS.has(name)) (item as any)[name] = toNumber(value, `Line item ${position} ${name}`);
    else if (name === "taxable") item.taxable = value === true || value === "true" || value === "yes";
    else (item as any)[name] = String(value);
  }
  if (!item.description) {
    throw new coda.UserVisibleError(`Line item ${position} needs a description.`);
  }
  return item as ApiItem;
}

// "Website design | 2 | 600 | hours | 8.25" -> description, quantity, unit price, unit, tax rate.
function itemFromPipes(text: string, position: number): ApiItem {
  const [description, quantity, unitPrice, unit, taxRate] = text.split("|").map(part => part.trim());
  const item: ApiItem = { description };
  if (!description) throw new coda.UserVisibleError(`Line item ${position} needs a description.`);
  if (quantity) item.quantity = toNumber(quantity, `Line item ${position} quantity`);
  if (unitPrice) item.unit_price = toNumber(unitPrice, `Line item ${position} unit price`);
  if (unit) item.unit = unit;
  if (taxRate) item.tax_rate = toNumber(taxRate.replace("%", ""), `Line item ${position} tax rate`);
  return item;
}

/**
 * Turns the lineItems parameter into API items. Each list entry can be:
 * - the text from the LineItem() formula, or any JSON object,
 * - a JSON array of such objects,
 * - "description | quantity | unit price | unit | tax rate".
 */
export function parseLineItems(values: string[] | undefined): ApiItem[] {
  const items: ApiItem[] = [];
  for (const value of values || []) {
    if (value === null || value === undefined) continue;
    const text = String(value).trim();
    if (!text) continue;
    if (text.startsWith("[") || text.startsWith("{")) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch (error) {
        throw new coda.UserVisibleError(`Line item ${items.length + 1} is not valid JSON: ${text.slice(0, 80)}`);
      }
      const list = Array.isArray(parsed) ? parsed : [parsed];
      for (const raw of list) items.push(itemFromObject(raw, items.length + 1));
    } else {
      items.push(itemFromPipes(text, items.length + 1));
    }
  }
  if (!items.length) {
    throw new coda.UserVisibleError('Add at least one line item, for example LineItem("Website design", 1, 1200) or "Website design | 1 | 1200".');
  }
  if (items.length > 200) throw new coda.UserVisibleError("A document can have at most 200 line items.");
  return items;
}

export function parseExtraJson(text: string | undefined): Record<string, unknown> {
  if (text === undefined || text === null || String(text).trim() === "") return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(String(text));
  } catch (error) {
    throw new coda.UserVisibleError("extraJson is not valid JSON.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new coda.UserVisibleError('extraJson must be a JSON object, for example {"taxes":[{"label":"CGST","rate":9}]}.');
  }
  return parsed as Record<string, unknown>;
}

/** Drops undefined, null and empty text values. */
export function compact<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value === undefined || value === null || value === "") continue;
    if (typeof value === "number" && Number.isNaN(value)) continue;
    out[key] = value;
  }
  return out as Partial<T>;
}

/** Coda passes dates as Date objects. The API wants YYYY-MM-DD. */
export function isoDate(value: Date | string | undefined, timezone?: string): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value === "string") return value.trim() || undefined;
  if (Number.isNaN(value.getTime())) return undefined;
  try {
    // en-CA formats as YYYY-MM-DD; use the doc's timezone so the calendar day matches what the user picked.
    return new Intl.DateTimeFormat("en-CA", { timeZone: timezone || "UTC", year: "numeric", month: "2-digit", day: "2-digit" }).format(value);
  } catch (error) {
    return value.toISOString().slice(0, 10);
  }
}

export function normalizeState(state: string): string {
  const value = String(state || "").trim();
  if (!value) throw new coda.UserVisibleError('Enter a US state name, slug or two-letter code, for example "California", "new-york" or "TX".');
  return encodeURIComponent(value.toLowerCase().replace(/[\s_]+/g, "-"));
}

export function normalizeZip(zip: string | number): string {
  let value = String(zip === undefined || zip === null ? "" : zip).trim();
  // Coda number columns drop leading zeros (02108 becomes 2108).
  if (/^\d{3,4}$/.test(value)) value = value.padStart(5, "0");
  if (!/^\d{5}(-?\d{4})?$/.test(value)) {
    throw new coda.UserVisibleError(`"${zip}" is not a US ZIP code. Use 5 digits like 98101, or ZIP+4 like 98101-2034.`);
  }
  return encodeURIComponent(value);
}

export function newIdempotencyKey(): string {
  const c = (globalThis as any).crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  const hex = "0123456789abcdef";
  let out = "";
  for (let i = 0; i < 36; i += 1) {
    if (i === 8 || i === 13 || i === 18 || i === 23) out += "-";
    else if (i === 14) out += "4";
    else if (i === 19) out += hex[8 + Math.floor(Math.random() * 4)];
    else out += hex[Math.floor(Math.random() * 16)];
  }
  return out;
}

function headerValue(headers: Record<string, unknown> | undefined, name: string): string | undefined {
  if (!headers) return undefined;
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === name) return Array.isArray(value) ? String(value[0]) : value === undefined ? undefined : String(value);
  }
  return undefined;
}

/** Turns an API error answer into a message people can act on. */
export function apiErrorMessage(error: coda.StatusCodeError): string {
  let body: any = error.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch (parseError) {
      // keep the text
    }
  }
  const status = error.statusCode;
  let code = `HTTP_${status}`;
  let message = `ReceiptEdit answered HTTP ${status}.`;
  let field = "";
  let details = "";
  if (body && typeof body === "object") {
    if (body.error && typeof body.error === "object") {
      code = body.error.code || code;
      message = body.error.message || message;
      if (body.error.field) field = ` (field: ${body.error.field})`;
      if (Array.isArray(body.error.details) && body.error.details.length) {
        details = ` Rules: ${body.error.details
          .slice(0, 5)
          .map((issue: any) => [issue.rule, issue.message].filter(Boolean).join(" "))
          .join("; ")}`;
      }
    } else if (typeof body.error === "string") {
      code = body.error.toUpperCase();
      message = body.message || message;
    }
  }
  const retryAfter = Number(headerValue(error.response && (error.response.headers as any), "retry-after"));
  const wait = Number.isFinite(retryAfter) && retryAfter > 0 ? ` Try again in ${Math.ceil(retryAfter)} seconds.` : "";
  if (status === 401 || code === "INVALID_KEY" || code === "KEY_REQUIRED") {
    return `${message} Check the ReceiptEdit API key in this Pack's account settings. Get a free key at ${KEY_PAGE}.`;
  }
  if (code === "IDEMPOTENCY_IN_PROGRESS") {
    return `${message} The first request with this idempotency key is still running.${wait || " Try again in a few seconds."} The retry returns the same document.`;
  }
  if (code === "MONTHLY_LIMIT") {
    return `${message} [${code}]`;
  }
  if (code === "RATE_LIMITED" || code === "BUSY" || status === 429 || status === 503) {
    return `${message}${wait || " Try again in a minute."} No document was made by this attempt.`;
  }
  return `${message}${field}${details} [${code}]`;
}

/** Sends one request; API errors become UserVisibleError so Coda shows the reason. */
export async function callApi<T = any>(context: coda.ExecutionContext, request: coda.FetchRequest): Promise<coda.FetchResponse<T>> {
  try {
    return await context.fetcher.fetch(request);
  } catch (error) {
    if (coda.StatusCodeError.isStatusCodeError(error)) {
      throw new coda.UserVisibleError(apiErrorMessage(error));
    }
    throw error;
  }
}

export function getJson<T = any>(context: coda.ExecutionContext, path: string): Promise<coda.FetchResponse<T>> {
  return callApi<T>(context, {
    method: "GET",
    url: `${API_BASE}${path}`,
    headers: { Accept: "application/json" },
    cacheTtlSecs: LOOKUP_CACHE_SECS,
  });
}
