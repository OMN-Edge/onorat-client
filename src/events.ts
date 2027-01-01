import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Subscription } from './types.js';

/**
 * What Onorat tells an app happened: posted to the address saved on the app's page, signed with the app's secret, retried until the app answers 2xx, each with an `id` the app uses to ignore a repeat. The app reacts in its own terms: its copy of the subscription, what a plan gives, its own mails.
 */
export type SubscriptionChange = 'started' | 'renewed' | 'plan_changed' | 'payment_failed' | 'paused' | 'resumed' | 'ended';

/** What a payment bought: a plan (a subscription's payment) or a thing bought once, by the app's own names. */
export type Bought = { kind: 'plan'; plan: string } | { kind: 'addon'; addon: string; quantity: number };

/** What a payment was for, as an invoice's mail says it: a plan bought, a thing bought once, a renewal, or a move to another plan charged now. */
export type PaymentReason = 'purchase' | 'once' | 'renewal' | 'change';

interface Envelope<T extends string, D> {
  id: string; type: T; /** When it happened (ISO). */ at: string; data: D;
  /** On an event sent to a platform: the connected seller it is about (`sel_…`). Absent on an event about the app's own customers. */
  seller?: string;
}

export type BillingEvent =
  /** The customer's subscription is now `subscription`; `changes` says what moved (empty where only a detail did). */
  | Envelope<'subscription.changed', { customer: string; subscription: Subscription; changes: SubscriptionChange[] }>
  /** A payment went through. `payment` is Onorat's reference for it, which a refund names again. */
  | Envelope<'payment.succeeded', { customer: string; payment: string; bought: Bought }>
  /** A payment was paid back, in whole or in part: `amount_minor` this time, of `paid_minor` paid (null where the provider did not say). */
  | Envelope<'payment.refunded', { customer: string | null; payments: string[]; amount_minor: number; paid_minor: number | null; currency: string }>
  /** An invoice or a credit note was made for the customer: what for and its total, as the document says; and for an invoice of a plan, its next payment. */
  | Envelope<'invoice.made', {
      customer: string; number: string; credit: boolean; reason: PaymentReason | null; what: string | null; total_minor: number | null; currency: string | null;
      next_payment: { minor: number; currency: string; at: string | null } | null;
      /** A credit note that follows a withdrawal paid back in the last two days (whose own mail already said so). */
      after_withdrawal: boolean;
    }>
  /** A payment link this app made was paid. `payment` is Onorat's reference for it. */
  | Envelope<'link.paid', { link: string; reference: string | null; payment: string; amount_minor: number; currency: string }>
  /** The payment of a link this app made was paid back, in whole or in part: `refunded_minor` in all so far, of `paid_minor` paid. */
  | Envelope<'link.refunded', { link: string; reference: string | null; refunded_minor: number; paid_minor: number; currency: string }>
  /** The seller closed a link this app made, so nobody can pay it any more; not sent for one the app closed itself. A payment begun before may still arrive: `link.paid` follows then. */
  | Envelope<'link.closed', { link: string; reference: string | null }>
  /**
   * The customer withdrew from a purchase, on Onorat's page or through the app. A plan ends by itself; what was bought once is the app's to take back. `payment` is the thing bought once as
   * `payment.succeeded` named it, null for a plan. `bought` is null where the app's catalog has it no more; `name` is what the buyer read.
   */
  | Envelope<'withdrawal.requested', { customer: string; payment: string | null; bought: Bought | null; name: string; requested_at: string }>
  /**
   * The seller decided a withdrawal: paid back this much (null where the payment was paid back at the provider and Onorat does not know the sum). `reason`: why nothing was paid back,
   * where the law gives one (`given`, `digital`, `goods`, `dated`, `health`, `late`).
   */
  | Envelope<'withdrawal.decided', { customer: string; payment: string | null; bought: Bought | null; name: string; refunded_minor: number | null; currency: string | null; reason: string | null }>
  /** A month of a plan billed by use is over and no list was sent for it: send it with `sendUse`. Nothing is charged until then. */
  | Envelope<'use.needed', { customer: string; plan: string; period_from: string; period_end: string }>
  /** The month came to more than the buyer agreed to, and is not charged. Ask them on Onorat's page (`usePage`), or send another list. */
  | Envelope<'use.over_ceiling', { customer: string; plan: string; period_end: string; total_minor: number; ceiling_minor: number; currency: string }>
  /** To a platform: a connected seller that could not be paid can be now (its details are saved and a payment provider is connected). */
  | Envelope<'seller.ready', { reference: string }>
  /** To a platform: the seller stopped it. Calls that name the seller are refused from then on. */
  | Envelope<'seller.disconnected', { reference: string }>;

export type EventType = BillingEvent['type'];

/** The header an event is signed in: `t=<unix seconds>,v1=<hex HMAC-SHA256 of "t.body" with the app's secret>`. */
export const SIGNATURE_HEADER = 'Onorat-Signature';
/** How old a signature may be, either way, before it is refused (a delivery replayed later). */
export const TOLERANCE_S = 300;

/** The header for a body, as Onorat signs it: for an app's own tests. */
export function signEvent(secret: string, body: string, now = Date.now()): string {
  const t = Math.floor(now / 1000);
  return `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;
}

/** Whether `header` is the signature of `body` with `secret`, made within the tolerance of `now`: the check alone, whatever the body is. */
export function verifySignature(secret: string, header: string | null | undefined, body: string, now = Date.now()): boolean {
  if (!secret || !header) return false;
  const parts = new Map(header.split(',').map(p => { const i = p.indexOf('='); return [p.slice(0, i).trim(), p.slice(i + 1).trim()] as const; }));
  const t = Number(parts.get('t'));
  const given = parts.get('v1') ?? '';
  if (!Number.isInteger(t) || Math.abs(now / 1000 - t) > TOLERANCE_S || !/^[0-9a-f]{64}$/.test(given)) return false;
  return timingSafeEqual(createHmac('sha256', secret).update(`${t}.${body}`).digest(), Buffer.from(given, 'hex'));
}

/**
 * Checks an event's signature over the body exactly as it came, and reads it: the event, or null where the signature is missing, wrong or out of date, or the body is not an event.
 * The app answers 2xx only to an event it has applied (or seen before), so Onorat sends again what it has not.
 */
export function verifyEvent(secret: string, header: string | null | undefined, body: string, now = Date.now()): BillingEvent | null {
  if (!verifySignature(secret, header, body, now)) return null;
  try {
    const event = JSON.parse(body) as BillingEvent;
    return event && typeof event.id === 'string' && typeof event.type === 'string' && event.data && typeof event.data === 'object' ? event : null;
  } catch { return null; }
}
