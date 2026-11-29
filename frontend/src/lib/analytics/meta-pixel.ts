/**
 * Meta (Facebook) Pixel — the ONLY place that talks to `window.fbq`.
 *
 * Hardening rules (ad-blockers, offline, blocked script, StrictMode remounts):
 * - Every call is guarded and wrapped in try/catch; tracking must never break the app.
 * - `init` happens at most once per page load (module flag), whatever React does.
 * - Staff pages (`/admin/*`) never send anything.
 * - No PII in params — callers pass ids, prices and content names only.
 * - Events fired before the Pixel ID is known are buffered, then sent or dropped.
 */
import { META_PIXEL_ID_RE } from '@your-academy/shared';

type FbqFn = (...args: unknown[]) => void;
type Fbq = FbqFn & {
  callMethod?: FbqFn;
  queue: unknown[][];
  push: FbqFn;
  loaded: boolean;
  version: string;
  /** Stops fbevents.js auto-sending a PageView on history.pushState — we send our own. */
  disablePushState?: boolean;
};

declare global {
  interface Window {
    fbq?: Fbq;
    _fbq?: Fbq;
  }
}

/** Standard events we send (https://developers.facebook.com/docs/meta-pixel/reference). */
export type MetaStandardEvent =
  | 'PageView'
  | 'ViewContent'
  | 'CompleteRegistration'
  | 'InitiateCheckout'
  | 'Purchase'
  | 'Subscribe'
  | 'Contact';

export type MetaEventParams = {
  value?: number;
  currency?: string;
  content_ids?: string[];
  content_type?: 'product' | 'product_group';
  content_name?: string;
  content_category?: string;
  num_items?: number;
  predicted_ltv?: number;
  status?: boolean;
};

const SCRIPT_SRC = 'https://connect.facebook.net/en_US/fbevents.js';
const MAX_BUFFERED = 50;
const ONCE_PREFIX = 'ya:meta-pixel:';

type State = 'pending' | 'ready' | 'disabled';
let state: State = 'pending';
let buffer: Array<[MetaStandardEvent, MetaEventParams | undefined, string]> = [];
let lastPageViewKey: string | null = null;
/** Fallback when Web Storage is unavailable (private mode, blocked cookies). */
const firedInMemory = new Set<string>();

export function isValidMetaPixelId(id: unknown): id is string {
  return typeof id === 'string' && META_PIXEL_ID_RE.test(id);
}

/** Staff traffic must not pollute ad data. */
export function isMetaPixelExcludedPath(pathname: string | null | undefined): boolean {
  return Boolean(pathname && (pathname === '/admin' || pathname.startsWith('/admin/')));
}

export function newMetaEventId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // Insecure context — fall through.
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function onExcludedPage(): boolean {
  return typeof window === 'undefined' || isMetaPixelExcludedPath(window.location.pathname);
}

function send(event: MetaStandardEvent, params: MetaEventParams | undefined, eventId: string) {
  try {
    window.fbq?.('track', event, params ?? {}, { eventID: eventId });
  } catch {
    // Pixel errors are never the learner's problem.
  }
}

/** Installs the official fbq queue stub and loads fbevents.js asynchronously. */
function installScript(): boolean {
  if (window.fbq) return true; // Already present (e.g. an earlier load in this page).
  const fbq = function (...args: unknown[]) {
    if (fbq.callMethod) fbq.callMethod(...args);
    else fbq.queue.push(args);
  } as Fbq;
  fbq.queue = [];
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = '2.0';
  fbq.disablePushState = true;
  window.fbq = fbq;
  if (!window._fbq) window._fbq = fbq;

  const script = document.createElement('script');
  script.async = true;
  script.src = SCRIPT_SRC;
  // Blocked / offline: keep the stub (calls just queue) and stay silent.
  script.onerror = () => undefined;
  (document.head ?? document.body).appendChild(script);
  return true;
}

/**
 * Loads the Pixel and runs `init` once per page load. Returns true when the Pixel is ready.
 * Invalid IDs disable tracking (buffer dropped) instead of throwing.
 */
export function initMetaPixel(pixelId: string): boolean {
  if (typeof window === 'undefined') return false;
  if (state === 'ready') return true;
  if (state === 'disabled') return false;
  if (!isValidMetaPixelId(pixelId)) {
    disableMetaPixel();
    return false;
  }
  try {
    installScript();
    // No automatic button-click / page-metadata events — only what we send explicitly.
    window.fbq?.('set', 'autoConfig', false, pixelId);
    window.fbq?.('init', pixelId);
    state = 'ready';
  } catch {
    disableMetaPixel();
    return false;
  }
  return true;
}

/** Sends events fired before the Pixel was ready (call after the first PageView). */
export function flushMetaPixelBuffer(): void {
  if (state !== 'ready') return;
  const queued = buffer;
  buffer = [];
  for (const [event, params, eventId] of queued) send(event, params, eventId);
}

/** No (valid) Pixel ID configured, or the config could not be loaded: drop everything. */
export function disableMetaPixel(): void {
  if (state === 'ready') return;
  state = 'disabled';
  buffer = [];
}

/**
 * The one helper every component uses. Returns the eventID used (for future server-side
 * deduplication), or null when nothing was sent / queued.
 */
export function trackMetaEvent(
  event: MetaStandardEvent,
  params?: MetaEventParams,
  eventId?: string,
): string | null {
  try {
    if (onExcludedPage() || state === 'disabled') return null;
    const id = eventId ?? newMetaEventId();
    // Not ready yet, or ready with older events still waiting: keep the order.
    if (state === 'pending' || buffer.length) {
      if (buffer.length < MAX_BUFFERED) buffer.push([event, params, id]);
      return id;
    }
    send(event, params, id);
    return id;
  } catch {
    return null;
  }
}

/**
 * One PageView per distinct URL (path + query). The module-level key means React remounts or
 * StrictMode double effects never send a duplicate; `resetMetaPageView` re-arms it.
 */
export function trackMetaPageView(urlKey: string): void {
  if (state !== 'ready' || urlKey === lastPageViewKey || onExcludedPage()) return;
  lastPageViewKey = urlKey;
  // Straight to fbq, ahead of anything buffered: the page view comes first.
  send('PageView', undefined, newMetaEventId());
}

/** Called while on an excluded page, so coming back to the same public URL counts again. */
export function resetMetaPageView(): void {
  lastPageViewKey = null;
}

function storages(persistent: boolean): Storage[] {
  const out: Storage[] = [];
  try {
    out.push(window.sessionStorage);
  } catch {
    // Storage blocked.
  }
  if (persistent) {
    try {
      out.push(window.localStorage);
    } catch {
      // Storage blocked.
    }
  }
  return out;
}

/**
 * Fires `event` at most once for `onceKey` (e.g. an order id), surviving refresh / back /
 * double renders. `persistent` also remembers it across tabs and browser restarts
 * (Purchase / Subscribe); otherwise only for this tab session.
 */
export function trackMetaEventOnce(
  onceKey: string,
  event: MetaStandardEvent,
  params?: MetaEventParams,
  options: { eventId?: string; persistent?: boolean } = {},
): string | null {
  if (typeof window === 'undefined' || onExcludedPage()) return null;
  const key = `${ONCE_PREFIX}${event}:${onceKey}`;
  const stores = storages(options.persistent ?? false);
  try {
    if (firedInMemory.has(key) || stores.some((s) => s.getItem(key) !== null)) return null;
  } catch {
    if (firedInMemory.has(key)) return null;
  }
  // Mark first, then send — a second render in the same tick can never pass the check.
  firedInMemory.add(key);
  const eventId = options.eventId ?? newMetaEventId();
  for (const s of stores) {
    try {
      s.setItem(key, eventId);
    } catch {
      // Quota / blocked storage — the in-memory mark still covers this page.
    }
  }
  return trackMetaEvent(event, params, eventId);
}

/** BDT amounts arrive as decimal strings ("499.00"); Meta wants a number. */
export function toMetaValue(amount: string | number | null | undefined): number | undefined {
  const n = typeof amount === 'number' ? amount : Number(amount);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}
