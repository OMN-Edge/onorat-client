import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openCheckout } from '../checkout.js';

/** The page opened over the app's own, against a stand-in for the few parts of a browser it uses. The same code runs in a real Chrome in Onorat's own checks. Invented addresses. */
const ONORAT = 'https://onorat.example.test';
const URL_ = `${ONORAT}/checkout/app_1/cs_1/key`;
class El extends EventTarget {
  style = { set: {} as Record<string, string>, overflow: '', setProperty(k: string, v: string) { this.set[k] = v; } };
  attributes: Record<string, string> = {};
  children: El[] = [];
  contentWindow = {};
  src = ''; allow = ''; title = ''; type = ''; textContent = ''; lang = 'ro';
  shown = false; removed = false;
  constructor(readonly tag: string) { super(); }
  setAttribute(k: string, v: string) { this.attributes[k] = v; }
  append(...c: El[]) { this.children.push(...c); }
  remove() { this.removed = true; }
  showModal() { this.shown = true; }
  close() { this.shown = false; }
}
describe('the checkout opened over the app’s page', () => {
  let made: El[];
  let went: string[];
  let root: El;
  const win = () => made.find(e => e.tag === 'iframe' && !made.some(d => d.removed && d.children.includes(e)))!;
  const dialogs = () => made.filter(e => e.tag === 'dialog' && !e.removed);
  let target: EventTarget;
  const says = (data: unknown, over: { origin?: string; source?: unknown } = {}) => target.dispatchEvent(Object.assign(new Event('message'), { data, origin: over.origin ?? ONORAT, source: 'source' in over ? over.source : win().contentWindow }));
  beforeEach(() => {
    vi.useFakeTimers();
    made = []; went = []; root = new El('html'); target = new EventTarget();
    vi.stubGlobal('document', { documentElement: root, body: new El('body'), createElement: (t: string) => { const e = new El(t); made.push(e); return e; } });
    vi.stubGlobal('location', { origin: 'https://app.example.test', href: 'https://app.example.test/plans', assign: (u: string) => { went.push(u); } });
    vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: false }));
    vi.stubGlobal('addEventListener', target.addEventListener.bind(target));
    vi.stubGlobal('removeEventListener', target.removeEventListener.bind(target));
  });
  // The page still open is closed, so the next test starts with none.
  afterEach(() => { vi.runOnlyPendingTimers(); for (const d of dialogs()) d.dispatchEvent(new Event('cancel', { cancelable: true })); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('shows the page in a frame that may take payments, and tells the app it was paid', () => {
    const onDone = vi.fn();
    openCheckout(URL_, { onDone });
    expect(win().src).toBe(`${URL_}?in=overlay`);
    expect(win().allow).toContain('payment');
    expect(dialogs()[0]!.shown).toBe(true);
    says({ onorat: 'checkout', type: 'ready' });
    vi.advanceTimersByTime(60_000);
    expect(went).toEqual([]);
    says({ onorat: 'checkout', type: 'done', url: 'https://app.example.test/cont?onorat=done&bought=plus' });
    expect(onDone).toHaveBeenCalledWith('https://app.example.test/cont?onorat=done&bought=plus');
    expect(dialogs()).toHaveLength(0);
    expect(root.style.overflow).toBe('');
  });

  it('listens to its own frame and to Onorat alone, and leads nowhere but the app’s own site', () => {
    const onDone = vi.fn();
    openCheckout(URL_, { onDone });
    const done = { onorat: 'checkout', type: 'done', url: 'https://app.example.test/cont' };
    says(done, { origin: 'https://other.example.test' });
    says(done, { source: {} });
    says({ ...done, onorat: 'else' });
    says(null);
    says({ ...done, url: 'https://other.example.test/cont' });
    says({ onorat: 'checkout', type: 'go', url: 'javascript:alert(1)' });
    expect(onDone).not.toHaveBeenCalled();
    expect(went).toEqual([]);
    expect(dialogs()).toHaveLength(1);
  });

  it('goes to the page itself where the frame says nothing', () => {
    openCheckout(URL_);
    win().dispatchEvent(new Event('load'));
    vi.advanceTimersByTime(1_500);
    expect(went).toEqual([URL_]);
    expect(dialogs()).toHaveLength(0);
    openCheckout(URL_);
    vi.advanceTimersByTime(15_500);
    expect(went).toEqual([URL_, URL_]);
  });

  it('goes to the payment provider’s page where Onorat says to, and back to the app where no one listens', () => {
    openCheckout(URL_);
    says({ onorat: 'checkout', type: 'go', url: 'https://pay.example.test/s/1' });
    openCheckout(URL_);
    says({ onorat: 'checkout', type: 'done', url: 'https://app.example.test/cont' });
    expect(went).toEqual(['https://pay.example.test/s/1', 'https://app.example.test/cont']);
  });

  it('is closed by the buyer, by Escape or by the app, and opens one page however often it is asked', () => {
    const onLeft = vi.fn();
    openCheckout(URL_, { onLeft });
    openCheckout(URL_, { onLeft });
    expect(dialogs()).toHaveLength(1);
    expect(onLeft).not.toHaveBeenCalled();
    says({ onorat: 'checkout', type: 'left', url: 'https://app.example.test/cont?onorat=back' });
    expect(onLeft).toHaveBeenCalledTimes(1);
    openCheckout(URL_, { onLeft });
    dialogs()[0]!.dispatchEvent(new Event('cancel', { cancelable: true }));
    expect(onLeft).toHaveBeenCalledTimes(2);
    openCheckout(URL_, { onLeft }).close();
    expect(onLeft).toHaveBeenCalledTimes(2);
    expect(dialogs()).toHaveLength(0);
  });

  it('refuses an address that is not https, except on the machine itself', () => {
    expect(() => openCheckout('http://onorat.example.test/checkout/a/b/c')).toThrow('https');
    expect(() => openCheckout('javascript://localhost/%0aalert(1)//')).toThrow('https');
    expect(made).toHaveLength(0);
    openCheckout('http://localhost:4100/checkout/a/b/c');
    expect(dialogs()).toHaveLength(1);
  });
});
