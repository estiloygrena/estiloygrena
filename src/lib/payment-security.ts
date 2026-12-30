import { fixedCompare, hmac } from './security';

export function checkoutLink(value: string | undefined, mode: 'sandbox' | 'production') {
  const url = URL.parse(value ?? '');
  if (!url || url.protocol !== 'https:' || url.port || url.username || url.password || !url.pathname.includes('/checkout/')) return null;
  const host = mode === 'sandbox' ? /^sandbox\.mercadopago\.(?:com\.mx|com)$/ : /^(?:www\.)?mercadopago\.(?:com\.mx|com)$/;
  return host.test(url.hostname) ? url.href : null;
}

export function verifyWebhook(secret: string, signature: string | null, requestId: string | null, paymentId: string | null, now = Date.now()) {
  if (!requestId || !/^[\w-]{1,128}$/.test(requestId) || !paymentId || !/^(?:\d{1,25}|ORD[A-Z0-9]{10,48})$/i.test(paymentId) || !signature) return false;
  const fields = signature.split(',').map(pair => pair.trim().split('='));
  if (fields.some(pair => pair.length !== 2) ||
      fields.filter(([key]) => key === 'ts').length !== 1 || fields.filter(([key]) => key === 'v1').length !== 1) return false;
  const pairs = Object.fromEntries(fields);
  if (!/^\d{10}(\d{3})?$/.test(pairs.ts ?? '') || !/^[a-f\d]{64}$/.test(pairs.v1 ?? '')) return false;
  const timestamp = Number(pairs.ts) * (pairs.ts.length === 10 ? 1000 : 1);
  // Old async notifications can be recovered by reconciliation. Reject implausible or replayed signatures.
  if (timestamp > now + 300_000 || timestamp < now - 48 * 3600_000) return false;
  return fixedCompare(pairs.v1, hmac(secret, `id:${paymentId.toLowerCase()};request-id:${requestId};ts:${pairs.ts};`));
}

export function proLink(value: string | null | undefined, id: string) {
  const url = URL.parse(value ?? '');
  if (!url || url.origin !== 'https://www.mercadopago.com.mx' || url.username || url.password ||
      url.pathname !== '/checkout/v1/redirect' || url.searchParams.get('order_id') !== id ||
      url.searchParams.size !== 1 || url.hash) return null;
  return url.href;
}

// This capability grants only the payment summary, never access to customer details or mutations.
export function returnKey(secret: string, attempt: string, nonce: string) {
  return hmac(secret, 'pro-return-v1:' + attempt + ':' + nonce);
}

export function exactCents(amount: number | string) {
  const price = String(amount).match(/^(\d{1,8})(?:\.(\d{1,2}))?$/);
  return price ? Number(price[1]) * 100 + Number((price[2] ?? '').padEnd(2, '0')) : -1;
}
