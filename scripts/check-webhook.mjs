// Run only on a deployment that implements the non-writing ORDSIGNATURECHECK probe.
import { createHmac, randomUUID } from 'node:crypto';
const { MERCADO_PAGO_WEBHOOK_SECRET: secret, CRON_SECRET: key } = process.env;
if (!secret || secret.length < 16 || !key || key.length < 32) process.exit(2);
const hmac = (k, data) => createHmac('sha256', k).update(data).digest('hex');
const rid = 'check-' + randomUUID();
const ts = Date.now();
const signature = hmac(secret, 'id:ordsignaturecheck;request-id:' + rid + ';ts:' + ts + ';');
const probe = hmac(key, 'probe:' + rid);
async function check(sig, auth, status) {
  const response = await fetch('https://www.estiloygrena.com/webhooks?type=order&data.id=ORDSIGNATURECHECK', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { 'x-request-id': rid, 'x-signature': 'ts=' + ts + ',v1=' + sig, 'x-estilo-probe': auth },
  });
  console.log('POST /webhooks', response.status);
  if (response.status !== status || (status === 200 && response.headers.get('x-estilo-probe') !== 'verified') ||
      (await response.text()) !== '') throw Error('Unexpected response');
}
await check('0'.repeat(64), probe, 401);
await check(signature, probe, 200);
