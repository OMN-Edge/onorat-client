import type { BillingDetails, ChangeOutcome, ChangePreview, CheckoutInput, CheckoutPreview, Company, ConnectedSeller, Customer, Invoice, InvoiceLanguage, Page, PortalAction, PriceList, RetryOutcome, Subscription, WithdrawalStanding, PurchaseUse, UseBill, UseInput, UseLine, WithdrawalPageInput } from './types.js';

/** A call Onorat refused: its status and its answer (`error` says why in words, `code` is a fixed word an app can decide by, where there is one). */
export class BillingError extends Error {
  constructor(readonly status: number, readonly body: { error: string; code?: string; [key: string]: unknown }) {
    super(body.error);
    this.name = 'BillingError';
  }
}

/** The header that names the connected seller a platform's call is for. */
export const SELLER_HEADER = 'Onorat-Seller';

/** A payment link this app made: where the buyer pays, what is asked, whether it was paid (and when), and how much of that was paid back so far. */
export interface PaymentLink {
  id: string; url: string; title: string; currency: string; amount_minor: number; state: 'open' | 'paid' | 'closed'; created_at: string;
  lines: Array<Record<string, unknown>>;
  /** The app's own reference, as it gave it. */
  reference: string | null;
  paid_at: string | null; refunded_minor: number;
}
/** A refund of a link's payment, as `refundLink` answers it. */
export interface LinkRefund { link: string; key: string; amount_minor: number; currency: string }
/** What a payment link is made with. */
export interface NewPaymentLink {
  title: string;
  /** What the buyer pays for one, tax included, as text ("500", "1 240,50"). */
  amount: string;
  currency?: string; quantity?: number;
  /** The app's own reference of what is paid for (a booking, an order), given back with the link and its events; two links may share one. */
  reference?: string;
  /** Where the buyer goes once they have paid, with `onorat=done` and `link` (the link's id) added. Without it they stay on Onorat's page, with the invoice. */
  return_url?: string;
  /** What the app knows of the buyer, to fill in the page's form. Whoever opens the link sees it until the link is paid or closed. */
  buyer?: { email?: string; details?: Partial<BillingDetails> };
}

/**
 * Onorat's app API over HTTP (its reference is at `/docs/reference` on an Onorat, with an OpenAPI file at `/docs/openapi.json`): one method for each call an app makes with its key, and nothing the service has no route for. Every call
 * carries the key; a refusal is a `BillingError` with Onorat's status and body; a call that gets no answer in time throws what the network threw.
 */
export interface OnoratApi {
  /** `GET /v1/prices`: the products on sale with their prices, in the app's own currency or in the one asked for; null where selling is off. */
  prices(options?: { currency?: string }): Promise<PriceList | null>;
  /** `GET /v1/seller`: who sells, as the invoices name it; null where none is saved. */
  seller(): Promise<Company | null>;
  /** `GET /v1/rates/:currency`: lei for one unit of a currency, the National Bank of Romania's latest. */
  rate(currency: string): Promise<number>;
  /** `GET /v1/customers/:ref`. `refresh` asks the payment provider for the subscription first. */
  customer(ref: string, options?: { refresh?: boolean }): Promise<Customer>;
  /** `GET /v1/customers/:ref/details`: the billing details held, or null. */
  details(ref: string): Promise<BillingDetails | null>;
  /** `PUT /v1/customers/:ref/details`. */
  saveDetails(ref: string, input: { details: BillingDetails; email: string; language?: string }): Promise<void>;
  /** `POST /v1/customers/:ref/checkout/preview`: what the purchase costs now and at its renewal, with a code taken off or said why it cannot be. Nothing is started. */
  checkoutPreview(ref: string, input: { price: string; code?: string }): Promise<CheckoutPreview>;
  /** `POST /v1/customers/:ref/checkout`: where to send the person to pay. */
  checkout(ref: string, input: CheckoutInput): Promise<{ url: string }>;
  /**
   * `PUT /v1/customers/:ref/use`: what a customer used in a month of a plan billed by use. Another list (another `key`) takes the place of the one before, until the month is settled
   * (409, `month_settled`). Send it once the month is over, or before its end where nothing more will be used.
   */
  sendUse(ref: string, input: UseInput): Promise<UseBill>;
  /** `POST /v1/customers/:ref/use/preview`: the month that runs (or waits to be charged) as it stands, or what these lines would make of it. Nothing is kept. */
  previewUse(ref: string, input?: { lines?: UseLine[] }): Promise<UseBill>;
  /** `POST /v1/customers/:ref/use/page`: Onorat's page where the buyer agrees to a month that came to more than their ceiling, or to another ceiling, for an hour. A higher sum counts once they confirm it from the mail Onorat sends to the address the plan was bought with. Open it with `openUse`, or send the browser there. */
  usePage(ref: string, input?: { language?: string }): Promise<{ url: string }>;
  /** `POST /v1/customers/:ref/change/preview`. */
  changePreview(ref: string, input: { price: string; at: number }): Promise<ChangePreview>;
  /** `POST /v1/customers/:ref/change`. */
  change(ref: string, input: { price: string; at: number }): Promise<ChangeOutcome>;
  /** `POST /v1/customers/:ref/retry`. */
  retry(ref: string): Promise<RetryOutcome>;
  /** `POST /v1/customers/:ref/portal`. */
  portal(ref: string, action: PortalAction): Promise<{ url: string }>;
  /** `PUT /v1/customers/:ref/subscription/renewal`: `false` stops the plan at the end of what is paid (one whose payment is owed is not charged again); `true` sets it to renew again, until it has ended. Answers the subscription as it is then. */
  setRenewal(ref: string, renews: boolean): Promise<Subscription>;
  /** `DELETE /v1/customers/:ref`: your app no longer has this person. Their plan ends now, their card and billing details are deleted, their invoices stay. The reference is not used again. Refused (`withdrawal_open`) while a withdrawal waits for the seller. */
  deleteCustomer(ref: string): Promise<{ deleted: true; invoices_kept: number }>;
  /** `GET /v1/customers/:ref/withdrawal`. */
  withdrawal(ref: string): Promise<WithdrawalStanding>;
  /**
   * `POST /v1/customers/:ref/withdrawal/page`: Onorat's page to withdraw on, for one customer, for an hour. Open it over your own with `openWithdrawal`, or send the browser there. Ask for it when the
   * person you have signed in presses your button: whoever has the address can withdraw for them.
   */
  withdrawalPage(ref: string, input?: WithdrawalPageInput): Promise<{ url: string }>;
  /** `PUT /v1/customers/:ref/purchases/:payment/used`: how much of a thing bought once was used. Said again, the newest stands; the seller pays back for the rest. Once the buyer withdrew, only a lower use is taken (409, `already_withdrawn`), since they were shown what they get back. */
  sayUsed(ref: string, payment: string, use: PurchaseUse): Promise<void>;
  /** `POST /v1/customers/:ref/withdrawal`: withdraws from the plan, where your app has a page of its own for it and mails the receipt itself. */
  requestWithdrawal(ref: string): Promise<{ requested_at: string }>;
  /** `POST /v1/customers/:ref/subscription/end`: whether the subscription an open withdrawal is from was ended now. */
  endSubscription(ref: string): Promise<boolean>;
  /** `GET /v1/customers/:ref/invoices`. */
  invoices(ref: string, page?: Partial<Page>): Promise<{ total: number; invoices: Invoice[] }>;
  /** `GET /v1/customers/:ref/invoices/:id/pdf`: the PDF's bytes, or null where it is not this customer's. */
  invoicePdf(ref: string, id: string, written?: { first?: InvoiceLanguage; second?: InvoiceLanguage | 'none' }): Promise<Uint8Array | null>;
  /** `PUT /v1/customers/:ref/grant`: a plan given without payment, until a day (YYYY-MM-DD). */
  grant(ref: string, input: { plan: string; until: string }): Promise<void>;
  /** `DELETE /v1/customers/:ref/grant`. */
  revokeGrant(ref: string): Promise<void>;
  /** `POST /v1/links`: a payment link of the app's legal entity. */
  createLink(input: NewPaymentLink): Promise<PaymentLink>;
  /** `GET /v1/links`: the links this app made, the newest first; with `reference`, only those made with it (a call whose answer was lost is found again so). */
  links(options?: { reference?: string } & Partial<Page>): Promise<{ links: PaymentLink[] }>;
  /** `GET /v1/links/:link`: one of them, as it stands now. */
  link(link: string): Promise<PaymentLink>;
  /** `POST /v1/links/:link/close`: its page takes no payment any more. One begun on the payment provider's own page may still go through, and `link.paid` then comes. One closed already is answered as it is; one that is paid is refused (`link_paid`). */
  closeLink(link: string): Promise<PaymentLink>;
  /**
   * `POST /v1/links/:link/refund`: pays back what was paid by a link this app made; all that is left of it without an `amount`. `key` is the app's own id of the refund: asked again
   * with it, nothing is paid back twice, so a call that got no answer (or `refund_unknown`) is made again as it was. `link.refunded` follows.
   */
  refundLink(link: string, input: { key: string; amount?: string }): Promise<LinkRefund>;
  /**
   * `POST /v1/sellers/connect`, for a platform (an app that sells for other businesses): where to send a seller's owner to approve it. `reference` is the platform's own id of
   * the seller, `name` how the page calls it, `return_url` where the owner comes back to: with `onorat=connected` and a `code`
   * to give to `confirmSeller`, or with `onorat=cancelled`.
   */
  connectSeller(input: { reference: string; name: string; return_url: string }): Promise<{ url: string; expires_at: string }>;
  /**
   * `POST /v1/sellers/confirm`: connects the seller that approved, by the `code` its owner came back with (ten minutes). `reference` is the seller signed in on your site now, never
   * one read from the address: that is what keeps a forwarded address from connecting somebody else's business.
   */
  confirmSeller(input: { reference: string; code: string }): Promise<ConnectedSeller>;
  /** `GET /v1/sellers`: the sellers connected to this platform, the newest first; with `reference`, only the one asked for by it. */
  sellers(options?: { reference?: string }): Promise<{ sellers: ConnectedSeller[] }>;
  /** `GET /v1/sellers/:seller`: one of them, whether it can be paid and what it still lacks. */
  connectedSeller(seller: string): Promise<ConnectedSeller>;
  /** `DELETE /v1/sellers/:seller`: ends the connection. */
  disconnectSeller(seller: string): Promise<void>;
}

export interface OnoratApiOptions {
  /** Where Onorat is, such as https://onorat.example. */
  url: string;
  /** The app's key, `qk_live_…` or `qk_test_…`: the side it works on. Kept by the app's server, never sent to a browser. */
  key: string;
  /**
   * A connected seller (`sel_…`) every call is made for, on a platform: its customers, its links and its invoices, as this app sells them. The calls about the platform's own sellers
   * (`sellers`, `connectSeller`…) are the platform's whichever is named here.
   */
  seller?: string;
  /** How long a call may take before it is given up; ten seconds where not said. */
  timeoutMs?: number;
  /** In place of the platform's `fetch`, for a test. */
  fetch?: typeof fetch;
}

/** The app API over HTTP, with the platform's `fetch` and nothing else. */
export function onoratApi(options: OnoratApiOptions): OnoratApi {
  const base = options.url.replace(/\/+$/, '');
  if (!/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(base)) throw new Error('Onorat’s address must be https (http only for localhost): the key travels with every call');
  const call = options.fetch ?? fetch;
  const customer = (ref: string) => `/v1/customers/${encodeURIComponent(ref)}`;
  async function send(method: string, path: string, body?: unknown): Promise<Response> {
    const answer = await call(base + path, {
      method, redirect: 'follow', signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
      headers: { authorization: `Bearer ${options.key}`, accept: 'application/json', ...(options.seller ? { [SELLER_HEADER]: options.seller } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (answer.ok) return answer;
    const text = await answer.text();
    let said: { error: string; code?: string } | null = null;
    try { const parsed: unknown = JSON.parse(text); if (parsed && typeof parsed === 'object' && typeof (parsed as { error?: unknown }).error === 'string') said = parsed as { error: string }; } catch { /* not JSON: said below */ }
    throw new BillingError(answer.status, said ?? { error: text.slice(0, 200) || `Onorat answered ${answer.status}` });
  }
  const json = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const answer = await send(method, path, body);
    return (answer.status === 204 ? null : await answer.json()) as T;
  };
  return {
    prices: options => json('GET', `/v1/prices${options?.currency ? `?currency=${encodeURIComponent(options.currency)}` : ''}`),
    seller: () => json('GET', '/v1/seller'),
    rate: async currency => (await json<{ rate: number }>('GET', `/v1/rates/${encodeURIComponent(currency)}`)).rate,
    customer: (ref, o) => json('GET', `${customer(ref)}${o?.refresh ? '?refresh=true' : ''}`),
    details: ref => json('GET', `${customer(ref)}/details`),
    saveDetails: async (ref, input) => { await send('PUT', `${customer(ref)}/details`, input); },
    checkoutPreview: (ref, input) => json('POST', `${customer(ref)}/checkout/preview`, input),
    checkout: (ref, input) => json('POST', `${customer(ref)}/checkout`, input),
    sendUse: (ref, input) => json('PUT', `${customer(ref)}/use`, input),
    previewUse: (ref, input) => json('POST', `${customer(ref)}/use/preview`, input ?? {}),
    usePage: (ref, input) => json('POST', `${customer(ref)}/use/page`, input ?? {}),
    changePreview: (ref, input) => json('POST', `${customer(ref)}/change/preview`, input),
    change: (ref, input) => json('POST', `${customer(ref)}/change`, input),
    retry: ref => json('POST', `${customer(ref)}/retry`, {}),
    portal: (ref, action) => json('POST', `${customer(ref)}/portal`, { action }),
    setRenewal: (ref, renews) => json('PUT', `${customer(ref)}/subscription/renewal`, { renews }),
    deleteCustomer: ref => json('DELETE', customer(ref)),
    withdrawal: ref => json('GET', `${customer(ref)}/withdrawal`),
    withdrawalPage: (ref, input) => json('POST', `${customer(ref)}/withdrawal/page`, input ?? {}),
    sayUsed: async (ref, payment, use) => { await send('PUT', `${customer(ref)}/purchases/${encodeURIComponent(payment)}/used`, use); },
    requestWithdrawal: async ref => { const { requested_at } = await json<{ requested_at: string }>('POST', `${customer(ref)}/withdrawal`, {}); return { requested_at }; },
    endSubscription: async ref => (await json<{ ended: boolean }>('POST', `${customer(ref)}/subscription/end`, {})).ended === true,
    invoices: (ref, page) => json('GET', `${customer(ref)}/invoices?limit=${page?.limit ?? 20}&offset=${page?.offset ?? 0}`),
    invoicePdf: async (ref, id, written) => {
      const q = new URLSearchParams({ ...(written?.first ? { language: written.first } : {}), ...(written?.second ? { second: written.second } : {}) }).toString();
      try { return new Uint8Array(await (await send('GET', `${customer(ref)}/invoices/${encodeURIComponent(id)}/pdf${q ? `?${q}` : ''}`)).arrayBuffer()); } catch (err) {
        if (err instanceof BillingError && err.status === 404) return null;
        throw err;
      }
    },
    grant: async (ref, input) => { await send('PUT', `${customer(ref)}/grant`, input); },
    revokeGrant: async ref => { await send('DELETE', `${customer(ref)}/grant`); },
    createLink: input => json('POST', '/v1/links', input),
    links: o => {
      const q = new URLSearchParams({ ...(o?.reference ? { reference: o.reference } : {}), ...(o?.limit ? { limit: String(o.limit) } : {}), ...(o?.offset ? { offset: String(o.offset) } : {}) }).toString();
      return json('GET', `/v1/links${q ? `?${q}` : ''}`);
    },
    link: link => json('GET', `/v1/links/${encodeURIComponent(link)}`),
    closeLink: link => json('POST', `/v1/links/${encodeURIComponent(link)}/close`, {}),
    refundLink: (link, input) => json('POST', `/v1/links/${encodeURIComponent(link)}/refund`, input),
    connectSeller: input => json('POST', '/v1/sellers/connect', input),
    confirmSeller: input => json('POST', '/v1/sellers/confirm', input),
    sellers: o => json('GET', `/v1/sellers${o?.reference ? `?${new URLSearchParams({ reference: o.reference })}` : ''}`),
    connectedSeller: seller => json('GET', `/v1/sellers/${encodeURIComponent(seller)}`),
    disconnectSeller: async seller => { await send('DELETE', `/v1/sellers/${encodeURIComponent(seller)}`); },
  };
}
