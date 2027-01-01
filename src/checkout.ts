/// <reference lib="dom" />

/**
 * Onorat's checkout page opened over the app's own, for a browser: `openCheckout(url)` with the address `checkout` answered on the app's server. The page is the same one the address
 * leads to; it is shown in a frame, which Onorat allows on one site only: the one of the app's return address, saved on its page at Onorat. Anywhere it cannot be framed (another
 * site, a policy of the app's that does not allow it, an app with no return address saved), the browser goes to the page itself, so a buyer can always pay.
 *
 * `openWithdrawal(url)` opens the page to withdraw on the same way, with the address `withdrawalPage` answered, and
 * `openUse(url)` the page where a buyer agrees to a month of a plan billed by use, with the address `usePage` answered.
 *
 * What it tells is for the screen alone. A purchase is known by Onorat's event or by asking `customer(ref, { refresh: true })` on the server.
 */
export interface CheckoutOptions {
  /** Paid. `url` is the app's return address, with `onorat=done` and what was bought; left out, the browser goes there. */
  onDone?(url: string): void;
  /** Closed without paying: the buyer's word for it, or the Escape key. The same purchase asked for again has the same page. */
  onLeft?(): void;
  /** The colour shown until the page is there, as CSS writes one: the app's own, for no flash of another. Left out, white, or near black where the device is set to dark. The page then says its own. */
  background?: string;
}
export interface WithdrawalOptions {
  /** The buyer withdrew. The page stays, with its confirmation, until they close it. */
  onDone?(): void;
  /** Closed by the buyer, whether they withdrew or not. */
  onLeft?(): void;
  /** As for the checkout. */
  background?: string;
}
export interface UseOptions {
  /** The buyer agreed to a sum that counts at once (a lower one). A higher one counts once they confirm it from their mail, so ask `previewUse` what stands now. The page stays until they close it. */
  onDone?(): void;
  /** Closed by the buyer, whether they agreed or not. */
  onLeft?(): void;
  /** As for the checkout. */
  background?: string;
}
export interface OpenCheckout {
  /** Takes the page away, as the buyer's own closing does; `onLeft` is not called. */
  close(): void;
}

/** How long the frame may take to say it is there before the browser goes to the page itself, and how long after it says it has loaded. */
const READY_MS = 15_000;
const LOADED_MS = 1_000;
const CLOSE: Record<string, string> = { ro: 'Închide', en: 'Close', fr: 'Fermer', de: 'Schließen' };
const TITLE: Record<string, string> = { ro: 'Plată', en: 'Payment', fr: 'Paiement', de: 'Zahlung' };
const WITHDRAW_TITLE: Record<string, string> = { ro: 'Retragere din contract', en: 'Withdrawing from a contract', fr: 'Se rétracter d’un contrat', de: 'Vertrag widerrufen' };

const USE_TITLE: Record<string, string> = { ro: 'Suma lunii', en: 'This month’s total', fr: 'Total du mois', de: 'Monatssumme' };

let current: OpenCheckout | null = null;

export const openCheckout = (url: string, options: CheckoutOptions = {}): OpenCheckout => openPage(url, TITLE, options);
export const openWithdrawal = (url: string, options: WithdrawalOptions = {}): OpenCheckout =>
  openPage(url, WITHDRAW_TITLE, kept(options), () => options.onDone?.());
export const openUse = (url: string, options: UseOptions = {}): OpenCheckout => openPage(url, USE_TITLE, kept(options), () => options.onDone?.());
const kept = (o: WithdrawalOptions | UseOptions): CheckoutOptions => ({ ...(o.onLeft ? { onLeft: () => o.onLeft!() } : {}), ...(o.background ? { background: o.background } : {}) });

function openPage(url: string, titles: Record<string, string>, options: CheckoutOptions, onSaid?: () => void): OpenCheckout {
  const page = new URL(url);
  if (page.protocol !== 'https:' && !(page.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(page.hostname))) throw new Error('the page’s address must be https');
  // One at a time: a button pressed twice opens one page.
  current?.close();
  const inFrame = new URL(page);
  inFrame.searchParams.set('in', 'overlay');

  const language = document.documentElement.lang.slice(0, 2).toLowerCase();
  const dialog = document.createElement('dialog');
  const frame = document.createElement('iframe');
  const cross = document.createElement('button');
  // Set one by one, which a policy without 'unsafe-inline' allows; no stylesheet is needed.
  const style = (el: HTMLElement, rules: Record<string, string>) => { for (const [name, value] of Object.entries(rules)) el.style.setProperty(name, value); };
  style(dialog, { position: 'fixed', inset: '0', width: '100%', height: '100%', 'max-width': '100%', 'max-height': '100%', margin: '0', padding: '0', border: '0', background: 'rgba(0, 0, 0, .55)', overflow: 'hidden' });
  style(cross, { position: 'absolute', width: '44px', height: '44px', border: '0', 'border-radius': '50%', font: '24px/1 system-ui, sans-serif', cursor: 'pointer', 'z-index': '1' });
  const narrow = matchMedia('(max-width: 720px)');
  /** The whole screen on a phone, under the button that closes it; a window in the middle on a wider one. */
  const lay = () => {
    style(cross, narrow.matches ? { top: '8px', left: 'calc(100% - 52px)' } : { top: '24px', left: 'calc(50% + min(520px, 50% - 64px) + 10px)' });
    style(frame, narrow.matches
    ? { position: 'absolute', left: '0', top: '60px', width: '100%', height: 'calc(100% - 60px)', transform: 'none', border: '0', 'border-radius': '12px 12px 0 0' }
    : { position: 'absolute', left: '50%', top: '50%', width: 'min(1040px, calc(100% - 128px))', height: 'min(860px, calc(100% - 48px))', transform: 'translate(-50%, -50%)', border: '0', 'border-radius': '12px' });
  };
  lay();
  const dark = matchMedia('(prefers-color-scheme: dark)').matches;
  /** The panel and its button in one colour, with the cross readable on it. */
  const paint = (ground: string) => {
    style(frame, { background: ground });
    // As the browser reads it, whatever way it was written; one it writes in no numbers of red, green and blue goes by the device's setting.
    const rgb = /^rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)/.exec(getComputedStyle(frame).backgroundColor);
    const pale = rgb ? Number(rgb[1]) * 0.299 + Number(rgb[2]) * 0.587 + Number(rgb[3]) * 0.114 > 140 : !dark;
    style(cross, { background: ground, color: pale ? '#111' : '#fff', 'box-shadow': pale ? 'none' : '0 0 0 1px rgba(255, 255, 255, .3)' });
  };
  dialog.setAttribute('aria-label', titles[language] ?? titles.en!);
  cross.type = 'button';
  cross.textContent = '×';
  cross.setAttribute('aria-label', CLOSE[language] ?? CLOSE.en!);
  frame.title = titles[language] ?? titles.en!;
  // Apple Pay, Google Pay and the bank's own confirmation work in a frame only where it is allowed them.
  frame.allow = 'payment *; publickey-credentials-get *';
  frame.src = inFrame.href;

  let open = true;
  let ready = false;
  let loaded: ReturnType<typeof setTimeout> | undefined;
  const scroll = document.documentElement.style.overflow;
  const close = () => {
    if (!open) return;
    open = false;
    clearTimeout(slow);
    clearTimeout(loaded);
    removeEventListener('message', heard);
    narrow.removeEventListener('change', lay);
    document.documentElement.style.overflow = scroll;
    dialog.close();
    dialog.remove();
    if (current === handle) current = null;
  };
  const left = () => { if (open) { close(); options.onLeft?.(); } };
  const toThePage = () => { if (open && !ready) { close(); location.assign(page.href); } };
  const heard = (event: MessageEvent) => {
    // From this frame and from Onorat, or it is not listened to.
    if (event.source !== frame.contentWindow || event.origin !== page.origin) return;
    const said = event.data as { onorat?: unknown; type?: unknown; url?: unknown; ground?: unknown } | null;
    if (!said || said.onorat !== 'checkout') return;
    if (said.type === 'ready') {
      ready = true;
      // The page's own ground, from each page shown there: a plain colour and nothing else, and never one seen through.
      if (typeof said.ground === 'string' && /^rgb\(\d{1,3}, \d{1,3}, \d{1,3}\)$/.test(said.ground)) paint(said.ground);
      return;
    }
    if (said.type === 'left' || said.type === 'close') { left(); return; }
    if (said.type === 'withdrawn' || said.type === 'agreed') { onSaid?.(); return; }
    if ((said.type !== 'done' && said.type !== 'go') || typeof said.url !== 'string') return;
    const to = new URL(said.url, location.href);
    if (said.type === 'go') {
      // The payment provider's own page, which no frame may hold.
      if (to.protocol === 'https:') { close(); location.assign(to.href); }
      return;
    }
    // Back on the app's own site, and nowhere else.
    if (to.origin !== location.origin) return;
    close();
    if (options.onDone) options.onDone(to.href); else location.assign(to.href);
  };
  const handle: OpenCheckout = { close };
  addEventListener('message', heard);
  narrow.addEventListener('change', lay);
  cross.addEventListener('click', left);
  dialog.addEventListener('cancel', event => { event.preventDefault(); left(); });
  // A frame that was refused loads too, and says nothing.
  frame.addEventListener('load', () => { if (!ready) loaded = setTimeout(toThePage, LOADED_MS); });
  const slow = setTimeout(toThePage, READY_MS);
  dialog.append(cross, frame);
  document.body.append(dialog);
  // A colour the browser does not know changes nothing, so the first is there under it.
  paint(dark ? '#1d2021' : '#fff');
  if (options.background && CSS.supports('color', options.background)) paint(options.background);
  document.documentElement.style.overflow = 'hidden';
  dialog.showModal();
  current = handle;
  return handle;
}
