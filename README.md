# onorat-client

What an app installs to sell through Onorat, which takes the payment through the seller's own payment provider, makes the invoice and tells the app what happened. The package has one method for each call of Onorat's app API, the types of what it answers, and the check of an event's signature.

It runs on the app's server, in Node 22 or later, and installs nothing else. The key it carries must stay on the server; one part, `@omn-edge/onorat-client/checkout`, is for the browser and holds no key.

## Install

Each release carries the package as a file, installed from its address:

```
npm install https://github.com/OMN-Edge/onorat-client/releases/download/v0.5.0/omn-edge-onorat-client-0.5.0.tgz
```

## Send a buyer to pay

The key is made on the app's page in Onorat. One that starts with `qk_test_` reaches the sandbox, where no real money moves.

```ts
import { BillingError, onoratApi } from '@omn-edge/onorat-client';

const onorat = onoratApi({ url: process.env.ONORAT_URL!, key: process.env.ONORAT_KEY! });

const list = await onorat.prices();
const plan = list?.prices.find(p => p.product === 'plus' && p.period === 'month');
if (!plan) throw new Error('the plan is not on sale');
// Sold in more than one currency? `list.currencies` names them, and `onorat.prices({ currency: 'EUR' })` lists the prices in another.

// `user_1042` is the app's own id for the person. The details are what the invoice needs: saved where the app has them, asked for by the checkout page where it does not.
await onorat.saveDetails('user_1042', {
  email: 'ioana@example.test',
  details: { name: 'Ioana Exemplu', country: 'RO', county: 'CJ', city: 'Cluj-Napoca', address: 'Strada Exemplu 1' },
});

try {
  const { url } = await onorat.checkout('user_1042', { price: plan.id, email: 'ioana@example.test' });
  // Send the buyer's browser to `url`.
} catch (err) {
  // What Onorat refuses comes with its status, its words (`error`) and, for many, a fixed word to decide by (`code`).
  if (err instanceof BillingError) console.error(err.status, err.body.code, err.body.error);
  else throw err;
}
```

A call that gets no answer in ten seconds is given up (`timeoutMs` changes that) and throws what the network threw. An address that is not https is refused before the key is sent, except on `localhost`.

## Open the checkout over your own page

`url` leads to Onorat's checkout page. In the browser, the same page can open over yours:

```ts
import { openCheckout } from '@omn-edge/onorat-client/checkout';

const { url } = await (await fetch('/buy', { method: 'POST' })).json(); // your server, which calls `checkout`
openCheckout(url, {
  onDone: back => location.assign(back), // paid: your return address, with ?onorat=done&bought=…
  onLeft: () => {},                      // closed without paying
});
```

The panel takes the colour of Onorat's page, light or dark as the device is set. `background: '#1b1b1f'` among the options is the colour shown until the page is there, where yours is another than white or near black.

Onorat allows it on one site, that of the return address saved on the app's page. If your site sends a `Content-Security-Policy`, its `frame-src` must name your Onorat; if it sends a `Permissions-Policy`, `payment` and `publickey-credentials-get` must allow it, and your payment provider's site, for Apple Pay and Google Pay. Where the page cannot be shown over yours, the browser goes to it instead.

`onDone` is for the screen. That a purchase was paid is told to your server, as below.

## Let a buyer withdraw

A person who bought online may withdraw for fourteen days, online and without a reason. Show them a button named as the law names it ("Retrageți-vă din contract aici", "Withdraw from contract here") while `customer(ref)` says `allowed` for their plan or for one of their `purchases`, and open Onorat's page for it:

```ts
// On your server, for the person who is signed in:
const { url } = await onorat.withdrawalPage('user_1042', { used: [{ payment: 'pay_…', used: 40, total: 100 }] });

// In the browser:
import { openWithdrawal } from '@omn-edge/onorat-client/checkout';
openWithdrawal(url, { onLeft: () => location.reload() });
```

Onorat shows what can be withdrawn from, mails the buyer the confirmation, ends a plan and tells the seller, who pays back. `withdrawal.requested` tells your app: take back then what was left of a thing bought once. Say how much was used before the buyer withdraws (`used`, or `sayUsed` at any time): what they were shown stands after that, and only a lower use is taken. Where you had said nothing, say it then.

## Bill by use

For a plan that costs each month what was used in it, such as a price for each site a company runs. The seller makes the plan and what it counts in Onorat, with their prices. The buyer gives a card and agrees to a ceiling, and pays nothing that day:

```ts
await onorat.checkout('company_7', { price: plan.id, email: 'office@clinic.example', ceiling_minor: 20000 });
```

After each month, say what was used. `use.needed` asks for it:

```ts
await onorat.sendUse('company_7', { key: 'company_7-2027-02', period_end: event.data.period_end, lines: [{ product: 'small_site', quantity: 3 }, { product: 'storage', quantity: 2 }] });
```

The card is charged and one invoice lists the lines. An empty list is a month with nothing to pay: no charge and no invoice. `previewUse('company_7')` answers the total so far, and with `lines` what they would come to. A month above the ceiling is not charged: `use.over_ceiling` tells you, and `usePage` gives the page where the buyer agrees to it, which `openUse` opens over yours. A higher sum counts once the buyer confirms it from a mail Onorat sends to the address they bought the plan with.

## Hear what happened

Onorat posts each event to the address saved on the app's page, signed with the app's signing secret. The signature is over the body exactly as it came, so it is checked before the body is parsed.

```ts
import { SIGNATURE_HEADER, verifyEvent } from '@omn-edge/onorat-client';

export async function onoratEvents(request: Request): Promise<Response> {
  const event = verifyEvent(process.env.ONORAT_EVENTS_SECRET!, request.headers.get(SIGNATURE_HEADER), await request.text());
  if (!event) return new Response(null, { status: 400 });
  // Onorat may send an event twice: one whose `event.id` was seen before is answered 2xx and applied no more.
  if (event.type === 'subscription.changed') {
    // Keep `event.data.subscription` for `event.data.customer`.
  }
  return new Response(null, { status: 204 });
}
```

An event is sent again until it is answered with a 2xx, so answer only once it is applied. `signEvent` makes the same header, for an app's own tests.

Onorat posts only to an https address the internet can reach. An app on a laptop can ask with `customer(ref, { refresh: true })` instead.

## Sell for other businesses

A platform (a marketplace, a booking site) sells in the name of the businesses on it: each has its own account at Onorat, its own payment provider and its own invoices, and approves the platform once.

```ts
const onorat = onoratApi({ url, key });
const { url: approve } = await onorat.connectSeller({ reference: 'shop-7', name: 'Atelier Exemplu', return_url: 'https://platform.example/shops/7' });
// Send the business's owner to `approve`. They come back with ?onorat=connected&code=…; confirm it for the shop that is signed in on your site:
const seller = await onorat.confirmSeller({ reference: 'shop-7', code });

const forShop = onoratApi({ url, key, seller: seller.id });
const link = await forShop.createLink({ title: 'Deposit', amount: '100,00', reference: 'booking-118', return_url: 'https://platform.example/bookings/118' });
// Later, where the booking is cancelled: the same key is the same refund.
// The app's key must be allowed to pay buyers back, on its page at Onorat.
await forShop.refundLink(link.id, { key: 'cancel-118' });
```

Nothing is connected until the code is confirmed. Take `reference` from your own session, never from the address the owner came back to. An event about a seller's sale names it in `event.seller`; `link.paid` says a link was paid, by your own `reference`, and `link.closed` that its seller closed it.

## What is in it

| Part | What it does |
|---|---|
| `onoratApi({ url, key })` | The calls: `prices`, `seller`, `rate`, `customer`, `details`, `saveDetails`, `checkoutPreview`, `checkout`, `sendUse`, `previewUse`, `usePage`, `changePreview`, `change`, `retry`, `portal`, `withdrawal`, `withdrawalPage`, `sayUsed`, `requestWithdrawal`, `endSubscription`, `setRenewal`, `deleteCustomer`, `invoices`, `invoicePdf`, `grant`, `revokeGrant`, `createLink`, `links`, `link`, `closeLink`, `refundLink`, `connectSeller`, `confirmSeller`, `sellers`, `connectedSeller`, `disconnectSeller` |
| `BillingError` | What a refused call throws |
| `verifyEvent`, `verifySignature`, `signEvent`, `SIGNATURE_HEADER`, `TOLERANCE_S` | An event's signature |
| `openCheckout` (from `@omn-edge/onorat-client/checkout`) | Onorat's checkout page over the app's own, in the browser |
| `openWithdrawal` (from the same place) | The page to withdraw on, the same way |
| `openUse` (from the same place) | The page where a buyer agrees to a month of a plan billed by use |
| Types | `Customer`, `Subscription`, `Price`, `PriceList`, `Invoice`, `ConnectedSeller`, `BillingEvent` and the rest of what crosses the wire |

The guide, the reference of every call and an OpenAPI file are at `/docs` on an Onorat. Amounts are integers in the minor unit of their currency (4900 is 49,00 lei).

Onorat itself is built and tested on the released package, so a change that would break an app on that release fails there first.

## Develop

`npm install`, then `./scripts/check.sh`: types, tests, and what the package would ship. A release is a tag `v<version>` on `main` that matches `package.json`; the workflow runs the same checks and attaches the package to the release.

## Licence

MIT. Onorat itself is not open source.
