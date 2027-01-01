/**
 * What Onorat says to an app: its customers, their subscriptions, the prices on sale, the invoices and the withdrawals. JSON as it goes over the wire, so names are snake_case and
 * amounts are integers in the minor unit of their currency (4900 is 49,00 lei). A customer is the app's own reference for one of its users: Onorat knows nothing else of the person
 * but the billing details the app collected for an invoice.
 */

/** How often a price is paid: a subscription's month or year, or once for a thing bought once. */
export type Period = 'month' | 'year' | 'once';

/** One price on sale, as the pricing page shows it: `id` is Onorat's own name for it, which a checkout and a change of plan are asked for by. */
export interface Price {
  id: string;
  /** The product it is a price of: the key it was given in Onorat. */
  product: string;
  period: Period;
  /** What the payment provider says it is, in the minor unit and in the major unit (for a page to show); null while the provider cannot be read and nothing was read before. */
  amount_minor: number | null;
  amount: number | null;
  /** The product's places, where the seller sells only so many (every price of the product shares them); null where there is no limit. */
  places: ProductPlaces | null;
  /** Who alone may buy the product: people, or companies; null for anyone. */
  buyers: 'people' | 'companies' | null;
  /** A plan billed by use: its own price is nothing, and each month is paid once it is over, for what your app says was used (`sendUse`). Its checkout takes `ceiling_minor`. */
  by_use: boolean;
}

/** What a plan billed by use counts, with the price of one a month, as your pricing page may show it. It is not bought by itself. */
export interface UseItem {
  /** The key it was given in Onorat, which `sendUse` names it by. */
  product: string;
  name: string;
  unit_minor: number;
}

/** How many times a limited product may still be bought. `left` counts out what was sold and what open payment pages hold, so it may go up again; once `sold_out` it does not, unless the seller adds places. */
export interface ProductPlaces {
  total: number;
  left: number;
  sold_out: boolean;
  /** Whether the seller wants buyers to be shown how many are left. */
  shown: boolean;
}

/**
 * The prices on sale in one currency: the one asked for, or the app's own where none was (`currency` is null while the amounts cannot be read: a page then shows no amount rather than a
 * guess). `prices()` is null where selling is off.
 */
export interface PriceList {
  currency: string | null;
  /** The currencies the app sells in now, its own first. A page that lets a buyer choose offers these, and asks for the prices in the one chosen. */
  currencies: string[];
  prices: Price[];
  /** What its plans billed by use count, in the same currency; empty where it has none. */
  items: UseItem[];
}

/** A customer's subscription, as Onorat holds it. Nothing here is a card or a payment provider's id. */
export interface Subscription {
  /** The plan it gives: the key of the product bought. */
  plan: string;
  /** active, trialing, past_due, paused or canceled. */
  status: string;
  interval: 'month' | 'year' | null;
  /** The end of what is paid for (ISO). */
  current_period_end: string | null;
  /** It ends at `current_period_end` rather than renew. */
  cancel_scheduled: boolean;
  /** When it was bought (ISO); null on one from before this was kept. */
  started_at: string | null;
  /** The seller gave it without a payment (until `current_period_end`). */
  granted: boolean;
  /** Who bills it, as Onorat names its payment connection; null for a plan the seller gave. */
  biller: string | null;
  /** A purchase whose subscription the payment provider has not confirmed yet: its end is the one given for the meantime, not a renewal's day. */
  awaiting: boolean;
  /** When Onorat last changed it (ISO). */
  updated_at: string;
}

/** Whether the customer may withdraw from a purchase now (the EU's fourteen days), until when, whether a request is open already, and when that one was made (ISO). */
export interface WithdrawalStanding { allowed: boolean; until: string | null; requested: boolean; requested_at: string | null }

/** How much of a thing bought once was used, in whatever the app counts it in: 40 of 100 pages. Whole numbers, `used` at most `total`. */
export interface PurchaseUse { used: number; total: number }

/** A thing the customer bought once, for as long as a withdrawal from it may matter (about two months). */
export interface OncePurchase {
  /** Onorat's reference for the payment, as `payment.succeeded` named it. */
  payment: string;
  /** What was bought, by the app's own name; null where the app's catalog has it no more. */
  addon: string | null;
  /** What was bought, as the buyer read it. */
  name: string;
  /** When (ISO). */
  bought_at: string;
  paid_minor: number;
  currency: string;
  /** What the app last said of its use (`sayUsed`); null where it said nothing. */
  used: PurchaseUse | null;
  /** One used whole is not withdrawn from any more. */
  withdrawal: WithdrawalStanding;
}

export interface WithdrawalPageInput {
  /** How much of each thing bought once was used until now: the same as `sayUsed` for each, before the page is made. */
  used?: Array<PurchaseUse & { payment: string }>;
  /** The page's language (`ro`, `en`, `fr`, `de`); left out, the browser's. */
  language?: string;
}

/** What the app knows of one of its customers (`GET /v1/customers/:ref`). */
export interface Customer {
  ref: string;
  subscription: Subscription | null;
  /** From its plan. */
  withdrawal: WithdrawalStanding;
  /** What it bought once, the newest first, each with its own withdrawal. */
  purchases: OncePurchase[];
  /** When its first payment was made (ISO), where the invoices say. */
  first_payment: string | null;
  /** Onorat holds its billing details (an invoice needs them before a purchase). */
  has_details: boolean;
  /** The subscription's next payment as the payment provider counts it today (the price it was bought at, less a discount that still runs); null where there is none to come or it cannot be said. */
  next_payment: { minor: number; currency: string; at: string | null } | null;
  /** What its running subscription is paid in: it stays so, and changes only to a price in this currency. Null where it has none, or one given without a payment. */
  currency: string | null;
  /** There is a page at the payment provider where it changes its card (`portal`). */
  manageable: boolean;
  /** Its subscription is one the payment provider in use charges: a failed payment can be paid again (`retry`), and it can be changed (`change`). */
  payable: boolean;
}

/** What an invoice needs to know of a buyer: collected by the app before a purchase and held by Onorat. */
export interface BillingDetails {
  name: string;
  country: string;
  county?: string | undefined;
  sector?: string | undefined;
  city: string;
  address: string;
  postalCode?: string | undefined;
  taxId?: string | undefined;
  /** A phone, printed on the invoice. */
  phone?: string | undefined;
  /** The buyer's own number for the order (a purchase order), printed on the invoice and sent to ANAF as its order reference. */
  orderRef?: string | undefined;
}

/** A discount code as a buyer types it, checked for a purchase: its own words where it cannot be used. */
export type CodeProblem = 'code_unknown' | 'code_off' | 'code_expired' | 'code_used_up' | 'code_other_plan' | 'code_first_purchase';

export interface CheckoutInput {
  /** The price to buy (`Price.id`). */
  price: string;
  /** A discount code the buyer typed. */
  code?: string;
  /** What is bought once, by the app's own name for it, where it is a thing bought once. */
  addon?: string;
  /** Who is buying, as far as the provider's page needs it: the address and the language of its words. */
  email: string;
  language?: string | null;
  /** The buyer's name, where your app knows it: what the form on Onorat's page starts with, for them to change. Not used where their billing details are held. */
  name?: string;
  /** The purchase is of the highest of the app's plans, so a code that makes it free forever leaves nothing a later change could charge for (no card is asked). */
  top?: boolean;
  /** Of a plan billed by use, and asked for there: the most one month may come to, in the minor unit. The buyer reads it on Onorat's page and agrees to it. */
  ceiling_minor?: number;
}

/** So many of one thing used in a month. Whole numbers; the price is Onorat's. */
export interface UseLine { product: string; quantity: number }
export interface UseInput {
  /** Your own name for this list. Sent again with it, the same list is kept once; another list under it is refused (`use_key_reused`), and so is one another list took the place of since (`use_replaced`). */
  key: string;
  /** The month it is for, by its end: the subscription's `current_period_end`, or `period_end` of the event `use.needed`. */
  period_end: string;
  /** All that was used in the month. An empty list says nothing was, and the month is not charged. */
  lines: UseLine[];
}
/** A month of a plan billed by use, as it stands. */
export interface UseBill {
  period: { from: string; to: string };
  currency: string;
  /** What was used, priced. `period` on a line that is of an earlier month, which was too small to be charged by itself. */
  lines: Array<UseLine & { name: string; unit_minor: number; total_minor: number; period?: { from: string; to: string } }>;
  total_minor: number;
  /** The most a month may come to, as the buyer agreed. */
  ceiling_minor: number;
  /**
   * `none`: no list was kept for it. `ready`: kept, and charged once the month is over. `over_ceiling`: it comes to more than the buyer agreed to, so it is not charged until they agree
   * (`usePage`). `settled`: charged, or nothing to charge, and no other list is taken.
   */
  state: 'none' | 'ready' | 'over_ceiling' | 'settled';
}

/** What the checkout page shows before the person pays. */
export interface CheckoutPreview {
  currency: string;
  price_minor: number;
  discount_minor: number;
  today_minor: number;
  /** The next payment, or null for a thing bought once. */
  renews_minor: number | null;
  code: { code: string; percent_off: number; duration: 'once' | 'repeating' | 'forever'; months: number | null } | null;
  code_problem: { error: string; code: CodeProblem } | null;
  details: BillingDetails | null;
}

/** What moving a subscription to another price costs now, and what it renews at, when. */
export interface ChangePreview { due_now: { minor: number; currency: string }; renews: { minor: number; currency: string; at: string | null } }

/** A change made, or waiting for the buyer to confirm the payment on the provider's page. */
export type ChangeOutcome = { changed: true } | { changed: false; confirm_url: string };

/** What charging a failed payment again came to. */
export type RetryOutcome = { status: 'paid' } | { status: 'declined'; reason: string | null } | { status: 'confirm'; url: string } | { status: 'nothing' };

/** What the provider's page is opened for: a new card. A plan is stopped, and set to renew again, with `setRenewal`. */
export type PortalAction = 'payment_method';
export const PORTAL_ACTIONS: readonly PortalAction[] = ['payment_method'];

/** One of the customer's invoices or credit notes, as its list shows it. */
export interface Invoice {
  /** Onorat's reference for it, which its PDF is asked for by. */
  ref: string;
  number: string;
  at: string;
  credit_note: boolean;
  what: string | null;
  total_minor: number | null;
  currency: string | null;
}

/** A page of a list: how many to give and from where. */
export interface Page { limit: number; offset: number }

/** The company that sells the app, as its invoices name it: what the app's footer, terms and pricing page say of who sells. */
export interface Company {
  name: string;
  /** The tax number (digits, without a country's prefix). */
  cif: string;
  vatId?: string;
  registerNo?: string;
  street: string;
  city: string;
  county: string;
  postalCode: string;
  sector?: string;
  tradeName?: string;
  email?: string;
  phone?: string;
}

/** The languages an invoice's labels can be written in. */
export type InvoiceLanguage = 'ro' | 'en' | 'fr' | 'de';

/** What a connected seller still lacks before it can be paid. */
export type SellerLacks = 'seller_details' | 'payment_provider';
/** A business that approved a platform, as the platform sees it. */
export interface ConnectedSeller {
  /** What the platform names it by in every call for it (`sel_…`). */
  id: string;
  /** What the platform called it when it asked: its own id of the seller, and its name there. */
  reference: string; name: string;
  /** The legal entity's name, as its invoices say it; null until its details are saved. */
  company: string | null;
  connected_at: string;
  /** Whether it can be paid now, and what is missing where it cannot. */
  ready: boolean; missing: SellerLacks[];
  /** The seller's own page in Onorat, where its owner does what is missing. */
  setup_url: string;
}
