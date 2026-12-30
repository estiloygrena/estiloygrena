'use client';

import { useActionState, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { manage } from '@/app/reservacion/[token]/actions';
import { money } from '@/lib/dates';

type Probe = { attempt: string; proof: string };
export function RefreshStatus({ until, probe }: { until: number; probe?: Probe }) {
  const router = useRouter();
  const attempt = probe?.attempt;
  const proof = probe?.proof;
  useEffect(() => {
    if (!attempt || !proof) return;
    let active = true;
    const check = async () => {
      try {
        await fetch('/api/pago', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ attempt, proof }), signal: AbortSignal.timeout(14000) });
      } catch { /* The queue and regular status refresh remain available. */ }
      if (active) router.refresh();
    };
    void check();
    const back = (event: PageTransitionEvent) => { if (event.persisted) void check(); };
    window.addEventListener('pageshow', back);
    return () => { active = false; window.removeEventListener('pageshow', back); };
  }, [router, attempt, proof]);
  useEffect(() => {
    const refresh = () => { if (!document.hidden) router.refresh(); };
    const timer = setInterval(refresh, 15000);
    const expiry = setTimeout(refresh, Math.max(1000, until - Date.now() + 1000));
    window.addEventListener('pageshow', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      clearTimeout(expiry);
      window.removeEventListener('pageshow', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [router, until]);
  return <button className="text-link" onClick={() => router.refresh()}>Actualizar estado</button>;
}

export function ProStatus({ probe, token, generation, state, amount, until, serverNow, enabled }: {
  probe?: Probe; token: string; generation: number; state?: string; amount: number; until: number; serverNow: number; enabled: boolean;
}) {
  const [result, action, busy] = useActionState(manage.bind(null, token), {});
  const [remaining, setRemaining] = useState(Math.ceil((until - serverNow) / 1000));
  useEffect(() => {
    const end = performance.now() + until - serverNow;
    const timer = setInterval(() => setRemaining(Math.max(0, Math.ceil((end - performance.now()) / 1000))), 1000);
    return () => clearInterval(timer);
  }, [serverNow, until]);
  const ready = enabled && (!state || state === 'READY' || (state === 'REJECTED' && generation < 5));
  return <div className="stack">
    <p role="timer">Tiempo para pagar · {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</p>
    <p role="status">{remaining <= 0 ? 'Terminó el apartado. Actualiza el estado antes de continuar.'
      : !enabled || state === 'REVIEW' ? 'Pago en revisión o no disponible. Si ya pagaste, no vuelvas a pagar. Contáctanos con tu folio.'
      : !ready ? state === 'REJECTED' ? 'Se agotaron los intentos. Contáctanos con tu folio.'
        : 'Estamos verificando el pago. No vuelvas a pagar. Al vencer el apartado se libera el horario.'
      : state === 'REJECTED' ? 'El pago no se completó. Puedes volver a intentarlo mientras siga vigente tu apartado.'
      : 'Guarda el enlace privado antes de continuar. Mercado Pago te pedirá la autorización de tu banco si hace falta.'}</p>
    {ready && remaining > 0 && <form action={action}>
      <input type="hidden" name="generation" value={generation}/>
      <button className="button" disabled={busy} name="action" value="pay">{busy ? 'Verificando…' :
        (state === 'READY' ? 'Retomar pago de ' : 'Pagar ') + money(amount) + ' MXN en Mercado Pago'}</button>
    </form>}
    {result.error && <p role="alert">{result.error}</p>}
    <RefreshStatus until={until} probe={state && state !== 'REJECTED' ? probe : undefined}/>
  </div>;
}
