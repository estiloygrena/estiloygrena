// Execute once per minute on one always-on scheduler. Supply CRON_SECRET via its secret store.
const key = process.env.CRON_SECRET;
if (!key || key.length < 32) {
  console.error('Missing or invalid CRON_SECRET');
  process.exit(2);
}
try {
  const response = await fetch('https://www.estiloygrena.com/api/jobs', {
    headers: { Authorization: 'Bearer ' + key }, redirect: 'error', signal: AbortSignal.timeout(55000),
  });
  if (!response.ok) throw Error();
  const { released, queued, review } = await response.json();
  if (![released, queued, review].every(Number.isSafeInteger)) throw Error();
  console.log(JSON.stringify({ released, queued, review }));
} catch {
  console.error('Job dispatch failed. Check Vercel logs and scheduler credentials.');
  process.exitCode = 1;
}
