// Which sound packs are open, and buying them. In the app they are App Store purchases (ModBilling in the modriff
// repo's ios/ModShell); the page only knows a pack's id. Any pack can be tried: it plays until the app is closed.
// The web page sells nothing, so there a pack can only be tried.
import { NATIVE, call, listen } from './native.js';

export const CAN_BUY = NATIVE;
// What was last proved owned is put here before the page's first line, so a buyer is never locked out offline.
let owned = new Set(NATIVE ? globalThis.__modOwnedCached || [] : []), prices = {};
const tried = new Set(), watchers = [];
const tell = () => watchers.forEach(fn => fn());
export const isFree = id => !id || id === 'free';
export const owns = id => isFree(id) || owned.has(id);
export const isOpen = id => owns(id) || tried.has(id);
export const priceOf = id => prices[id]?.price || '';
export const onShop = fn => watchers.push(fn);
export function tryPack(id) { if (!isOpen(id)) { tried.add(id); tell(); } }
function take(s) {
  if (!s?.owned) return;
  owned = new Set(s.owned);
  prices = { ...prices, ...s.products };
  tell();
}
export async function refresh() { if (NATIVE) try { take(await call('ModBilling', 'status')); } catch {} }
export async function buy(id) { const s = await call('ModBilling', 'purchase', { key: id }); take(s); return s; }
export async function restore() { const s = await call('ModBilling', 'restore'); take(s); return s; }
if (NATIVE) listen('ModBilling', 'entitlement', take);
