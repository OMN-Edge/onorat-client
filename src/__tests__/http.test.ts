import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BillingError, onoratApi } from '../index.js';

const KEY = `qk_test_${'x'.repeat(24)}`;
interface Seen { method: string; url: string; headers: Record<string, string>; body: unknown }

/** An Onorat that answers what it is told to, and keeps what it was asked. Invented data. */
function onorat(status = 200, answer: unknown = {}) {
  const seen: Seen[] = [];
  const api = onoratApi({
    url: 'https://onorat.example.test/', key: KEY,
    fetch: async (input, init) => {
      seen.push({ method: init?.method ?? 'GET', url: String(input), headers: init?.headers as Record<string, string>, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return status === 204 ? new Response(null, { status }) : answer instanceof Uint8Array ? new Response(answer.slice().buffer, { status }) : new Response(typeof answer === 'string' ? answer : JSON.stringify(answer), { status });
    },
  });
  return { api, seen };
}

describe('the app API over HTTP', () => {
  it('sends each call to its route with the key, a customer’s reference escaped', async () => {
    const { api, seen } = onorat(200, { url: 'https://pay.example.test/1', rate: 4.97, ended: true });
    await api.checkout('user/10 42', { price: 'price-1', email: 'ioana@example.test' });
    await api.customer('user_1042', { refresh: true });
    await api.invoices('user_1042', { offset: 40 });
    expect(await api.rate('EUR')).toBe(4.97);
    expect(await api.endSubscription('user_1042')).toBe(true);
    expect(seen.map(s => `${s.method} ${s.url.replace('https://onorat.example.test', '')}`)).toEqual([
      'POST /v1/customers/user%2F10%2042/checkout', 'GET /v1/customers/user_1042?refresh=true', 'GET /v1/customers/user_1042/invoices?limit=20&offset=40', 'GET /v1/rates/EUR', 'POST /v1/customers/user_1042/subscription/end',
    ]);
    expect(seen.every(s => s.headers.authorization === `Bearer ${KEY}`)).toBe(true);
    expect(seen[0]!.body).toEqual({ price: 'price-1', email: 'ioana@example.test' });
  });

  it('asks for the prices in the app’s own currency, or in the one named', async () => {
    const { api, seen } = onorat(200, { currency: 'EUR', currencies: ['RON', 'EUR'], prices: [] });
    await api.prices();
    expect((await api.prices({ currency: 'EUR' }))?.currencies).toEqual(['RON', 'EUR']);
    expect(seen.map(s => s.url.replace('https://onorat.example.test', ''))).toEqual(['/v1/prices', '/v1/prices?currency=EUR']);
  });

  it('stops a plan, renews it again, and deletes a customer', async () => {
    const { api, seen } = onorat(200, { deleted: true, invoices_kept: 2 });
    await api.setRenewal('user/10 42', false);
    await api.setRenewal('user_1042', true);
    expect(await api.deleteCustomer('user/10 42')).toEqual({ deleted: true, invoices_kept: 2 });
    expect(seen.map(s => [s.method, s.url.replace('https://onorat.example.test', ''), s.body])).toEqual([
      ['PUT', '/v1/customers/user%2F10%2042/subscription/renewal', { renews: false }], ['PUT', '/v1/customers/user_1042/subscription/renewal', { renews: true }], ['DELETE', '/v1/customers/user%2F10%2042', undefined],
    ]);
  });

  it('asks for the page to withdraw on, and says how much of a purchase was used', async () => {
    const { api, seen } = onorat(200, { url: 'https://onorat.example.test/checkout/app_1/withdraw?w=x' });
    expect((await api.withdrawalPage('user/10 42', { used: [{ payment: 'pay_1', used: 40, total: 100 }], language: 'ro' })).url).toContain('/withdraw?w=x');
    await api.withdrawalPage('user_1042');
    await api.sayUsed('user_1042', 'pay/1', { used: 55, total: 100 });
    expect(seen.map(s => [s.method, s.url.replace('https://onorat.example.test', ''), s.body])).toEqual([
      ['POST', '/v1/customers/user%2F10%2042/withdrawal/page', { used: [{ payment: 'pay_1', used: 40, total: 100 }], language: 'ro' }], ['POST', '/v1/customers/user_1042/withdrawal/page', {}],
      ['PUT', '/v1/customers/user_1042/purchases/pay%2F1/used', { used: 55, total: 100 }],
    ]);
  });

  it('sends what was used in a month, asks what it comes to, and for the page to agree on', async () => {
    const { api, seen } = onorat(200, { url: 'https://onorat.example.test/checkout/app_1/use?w=x' });
    const input = { key: 'use-2027-02', period_end: '2027-02-15T10:00:00.000Z', lines: [{ product: 'small_site', quantity: 3 }] };
    await api.sendUse('user/10 42', input);
    await api.previewUse('user_1042');
    await api.previewUse('user_1042', { lines: input.lines });
    expect((await api.usePage('user_1042', { language: 'ro' })).url).toContain('/use?w=x');
    expect(seen.map(s => [s.method, s.url.replace('https://onorat.example.test', ''), s.body])).toEqual([
      ['PUT', '/v1/customers/user%2F10%2042/use', input], ['POST', '/v1/customers/user_1042/use/preview', {}], ['POST', '/v1/customers/user_1042/use/preview', { lines: input.lines }], ['POST', '/v1/customers/user_1042/use/page', { language: 'ro' }],
    ]);
  });

  it('gives a refusal with Onorat’s status, words and code, and says something of an answer that is not JSON', async () => {
    await expect(onorat(409, { error: 'the billing details are needed first', code: 'billing_details_required' }).api.checkout('u', { price: 'p', email: 'ioana@example.test' }))
      .rejects.toMatchObject({ name: 'BillingError', status: 409, message: 'the billing details are needed first', body: { code: 'billing_details_required' } });
    const refused = await onorat(502, '').api.prices().catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(BillingError);
    expect((refused as BillingError).body.error).toBe('Onorat answered 502');
  });

  it('gives an invoice’s bytes, and null for one that is not the customer’s', async () => {
    const { api, seen } = onorat(200, new Uint8Array([37, 80, 68, 70]));
    expect(await api.invoicePdf('u', 'inv-1', { first: 'en', second: 'none' })).toEqual(new Uint8Array([37, 80, 68, 70]));
    expect(seen[0]!.url).toContain('/v1/customers/u/invoices/inv-1/pdf?language=en&second=none');
    expect(await onorat(404, { error: 'no such invoice' }).api.invoicePdf('u', 'inv-2')).toBeNull();
    await expect(onorat(500, { error: 'no' }).api.invoicePdf('u', 'inv-2')).rejects.toMatchObject({ status: 500 });
  });

  it('answers nothing where Onorat answers nothing', async () => {
    expect(await onorat(204).api.saveDetails('u', { details: { name: 'Ioana Exemplu', country: 'RO', city: 'Cluj-Napoca', address: 'Strada Exemplu 1' }, email: 'ioana@example.test' })).toBeUndefined();
  });

  it('refuses an address that is not https before the key is sent anywhere, but a laptop’s own', () => {
    for (const url of ['http://onorat.example.test', 'http://localhost.example.test', 'ftp://localhost']) expect(() => onoratApi({ url, key: KEY }), url).toThrow(/https/);
    for (const url of ['https://onorat.example.test', 'http://localhost:4100', 'http://127.0.0.1:4100/']) expect(() => onoratApi({ url, key: KEY }), url).not.toThrow();
  });

  it('asks for sellers with their references escaped, and names a connected seller in every call made for one', async () => {
    const seen: Array<{ call: string; seller: string | undefined; body: string | undefined }> = [];
    const of = (seller?: string) => onoratApi({
      url: 'https://onorat.example.test', key: KEY, ...(seller ? { seller } : {}),
      fetch: async (input, init) => {
        seen.push({ call: `${init?.method} ${String(input).replace('https://onorat.example.test', '')}`, seller: (init?.headers as Record<string, string>)['Onorat-Seller'], body: init?.body as string | undefined });
        return init?.method === 'DELETE' ? new Response(null, { status: 204 }) : new Response('{}');
      },
    });
    await of().connectSeller({ reference: 'cabinet/7', name: 'Cabinet Exemplu', return_url: 'https://platform.example.test/back' });
    await of().confirmSeller({ reference: 'cabinet/7', code: 'c-1' });
    await of().sellers();
    await of().sellers({ reference: 'cabinet/7 b' });
    await of().connectedSeller('sel_1');
    expect(await of().disconnectSeller('sel_1')).toBeUndefined();
    await of('sel_1').createLink({ title: 'Avans', amount: '100' });
    expect(seen.map(x => x.call)).toEqual(['POST /v1/sellers/connect', 'POST /v1/sellers/confirm', 'GET /v1/sellers', 'GET /v1/sellers?reference=cabinet%2F7+b', 'GET /v1/sellers/sel_1', 'DELETE /v1/sellers/sel_1', 'POST /v1/links']);
    expect(seen.map(x => x.seller)).toEqual([undefined, undefined, undefined, undefined, undefined, undefined, 'sel_1']);
    expect(JSON.parse(seen[0]!.body!)).toEqual({ reference: 'cabinet/7', name: 'Cabinet Exemplu', return_url: 'https://platform.example.test/back' });
  });

  it('follows the payment links an app made: found by its own reference, closed, and paid back under a key of the app’s', async () => {
    const { api, seen } = onorat();
    await api.links();
    await api.links({ reference: 'rezervare 1/2', limit: 5 });
    await api.link('link_1');
    await api.closeLink('link_1');
    await api.refundLink('link/1', { key: 'anulare-1', amount: '40' });
    expect(seen.map(x => `${x.method} ${x.url.replace('https://onorat.example.test', '')}`)).toEqual(['GET /v1/links', 'GET /v1/links?reference=rezervare+1%2F2&limit=5', 'GET /v1/links/link_1', 'POST /v1/links/link_1/close', 'POST /v1/links/link%2F1/refund']);
    expect(seen[4]!.body).toEqual({ key: 'anulare-1', amount: '40' });
  });

  it('imports nothing but Node’s built-ins and its own files', () => {
    const src = fileURLToPath(new URL('..', import.meta.url));
    const files = readdirSync(src).filter(f => f.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(3);
    for (const f of files) for (const m of readFileSync(`${src}/${f}`, 'utf8').matchAll(/from '([^']+)'/g)) expect(m[1], f).toMatch(/^(\.\/|node:)/);
  });
});
