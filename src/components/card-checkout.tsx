'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { money } from '@/lib/dates';

type Props = { guest: string; amount: number; expires: number; serverNow: number; initial: string };

// Only previously submitted Orders can complete a bank challenge here.
export function CardCheckout({ guest, expires, serverNow, initial, amount }: Props) {
  const [seconds, setSeconds] = useState(Math.max(0, Math.ceil((expires - serverNow) / 1000)));
  const [state, setState] = useState(initial);
  const [error, setError] = useState('');
  const [challenge, setChallenge] = useState<string>();
  const busy = useRef(false);
  const router = useRouter();
  const update = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setError('');
    try {
      const result = await fetch('/api/pago', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guest }), signal: AbortSignal.timeout(28000) });
      const data = await result.json();
      if (!result.ok) {
        setError(data.error || 'No pudimos comprobar el pago.');
        if (result.status === 409) router.refresh();
        return;
      }
      setChallenge(data.challenge);
      setState(data.state ?? 'READY');
      if (data.status !== 'HELD' || data.state === 'REJECTED') router.refresh();
    } catch {
      setError('No pudimos consultar el pago. Revisa tu conexión. Evita pagar de nuevo.');
    } finally { busy.current = false; }
  }, [guest, router]);
  useEffect(() => {
    const end = Date.now() + expires - serverNow;
    const tick = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setSeconds(remaining);
      if (!remaining) { window.clearInterval(tick); router.refresh(); }
    }, 1000);
    return () => window.clearInterval(tick);
  }, [expires, serverNow, router]);
  const pending = ['SUBMITTED','PENDING','CAPTURED'].includes(state);
  useEffect(() => {
    if (!pending) return;
    const poll = window.setInterval(() => { if (!document.hidden) void update(); }, 6500);
    return () => window.clearInterval(poll);
  }, [pending, update]);
  if (!seconds) return <p role="status">Verificando la vigencia del apartado…</p>;
  return <section className="card-checkout stack">
    <div className="card-heading"><h2>Pago con tarjeta</h2>
      <span role="timer" aria-label="Tiempo restante">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2,'0')}</span></div>
    <p>Por pagar ahora <strong>{money(amount)} MXN</strong></p>
    {!pending ? <p role="status">Contacta a la barbería con tu folio antes de volver a pagar.</p>
      : <>
        <p role="status">{challenge ? 'Autoriza el pago con tu banco.' : 'Estamos verificando tu pago. Evita pagar de nuevo.'}</p>
        {challenge && <iframe title="Autorización de tu banco" src={challenge} referrerPolicy="no-referrer" width="100%" height="520"/>}
        <button className="button button-outline" onClick={() => void update()}>Actualizar estado</button>
      </>}
    {error && <p className="notice" role="alert">{error}</p>}
  </section>;
}
