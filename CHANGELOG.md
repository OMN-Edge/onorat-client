# Changelog

## 0.8.0

Onorat takes the whole withdrawal step, for a plan and for a thing bought once. `withdrawalPage(ref)` answers the address of a page where one customer withdraws, good for an hour, and `openWithdrawal(url)` from `@omn-edge/onorat-client/checkout` opens it over your own. The buyer confirms their name, the purchase and where the confirmation goes; Onorat mails it, ends a plan, and tells your app and the seller.

`sayUsed(ref, payment, { used, total })` says how much of a thing bought once was used, and so does `used` on `withdrawalPage`. The seller pays back for the rest, and one used whole is not withdrawn from any more. Once the buyer withdrew, only a lower use is taken.

The event `withdrawal.requested`: what was withdrawn from and when. Take back then what was bought once. `withdrawal.decided` now comes for things bought once too, and names the purchase: `payment`, `bought`, `name`, and `reason` where the law gives no money back. Its `refunded_minor` and `currency` are null where the seller paid back at the payment provider and Onorat does not know the sum.

`purchases` on a customer: what they bought once, each with its use and its withdrawal. A withdrawal's standing has `requested_at`, and so does the answer of `requestWithdrawal`.

For TypeScript, `refunded_minor` and `currency` of `withdrawal.decided` may be null, and a test of yours that writes a `Customer`, a `WithdrawalStanding` or that event by hand adds the new fields.

## 0.7.0

`checkout` takes an optional `name`: the buyer's name as your app knows it, which the form on Onorat's page starts with. They can change it, and it is not used where their billing details are held already.

An Onorat older than this leaves it out.

## 0.6.0

The checkout opened over your page (`openCheckout`) no longer shows white behind a dark page. The panel and the button that closes it start white, or near black where the device is set to dark, and take the colour of Onorat's page once it is there. `background` says another colour to start with, such as your own page's.

An Onorat older than this does not say its page's colour: the one the panel started with stays.

A customer with a running plan who buys something sold once may be offered, on Onorat's page, the card their plan is paid with. Your app calls `checkout` as before and is told of the payment as before.

## 0.5.0

The event `link.closed`: the seller closed a payment link your app made, so nobody can pay it any more. It is not sent for a link your app closed itself. A payment begun before the link was closed may still arrive, and `link.paid` follows then.

An app that already makes links is sent this event from now on, whichever version it has.

An app may sell in several currencies. `prices({ currency: 'EUR' })` lists the prices in one; without it the list is in the app's own currency, as before, or in the next it sells in where nothing is sold in that one any more: `currency` says which. `currencies` on the list says what the app sells in, and `currency` on a customer what its running subscription is paid in: a change to a price in another currency is refused with the code `other_currency`.

Nothing an app used before changed. A test of yours that writes a `PriceList` or a `Customer` by hand adds the new field for TypeScript.

## 0.4.0

A purchase is paid on Onorat's own checkout page, and `openCheckout(url)` from `@omn-edge/onorat-client/checkout` opens it over your app's page, in the browser. Where it cannot be shown there, the browser goes to the page itself.

Nothing in the server's part changed. `checkout` no longer needs the billing details saved first: the page asks for them. An Onorat older than this answers its payment provider's page, which `openCheckout` leads to as a page.

## 0.3.0

`setRenewal(ref, false)` stops a plan at the end of what is paid, and `setRenewal(ref, true)` renews it again. `deleteCustomer(ref)` is for a person who deletes their account in your app: their plan ends, their card and billing details are deleted, their invoices stay.

Changed: `portal` opens the page for a new card alone, so `PortalAction` is `'payment_method'`. `'cancel'` and `'overview'` led to no page; use `setRenewal`.

## 0.2.0

For a platform, an app that sells for other businesses: `connectSeller`, `confirmSeller`, `sellers`, `connectedSeller` and `disconnectSeller`; `onoratApi({ seller })`, which makes every call for one connected seller; the events `seller.ready` and `seller.disconnected`; and `seller` on an event about a connected seller's sale.

For any app, the payment links it makes: `createLink` takes a `reference`, a `return_url` and what is known of the `buyer`; `links`, `link`, `closeLink` and `refundLink` follow them (a refund needs a key allowed to pay buyers back, on the app's page at Onorat); and the events `link.paid` and `link.refunded` tell what became of them. An app that already makes links is sent these two events from now on.

Nothing an app used before changed.

## 0.1.0

The first release: `onoratApi` with one method for each call of Onorat's app API, the types of what it answers, and `verifyEvent` for the events Onorat posts to an app.
