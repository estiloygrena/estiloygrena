'use client';

import { useActionState } from 'react';

const choices = [
  ['approved', 'Aprobar pago'],
  ['pending', 'Dejar pendiente'],
  ['rejected', 'Rechazar pago'],
  ['expired', 'Vencer apartado'],
];

export function DemoPaymentForm({ action }: { action: (state: { error?: string }, data: FormData) => Promise<{ error?: string }> }) {
  const [state, submit, pending] = useActionState(action, {});
  return <form action={submit} className="demo-payment-form">
    <div className="actions">{choices.map(([value, label]) => <button key={value} className={value === 'approved' ? 'button' : 'button button-outline'}
      type="submit" name="result" value={value} disabled={pending}>{label}</button>)}</div>
    {state.error && <p className="notice" role="alert">{state.error}</p>}
  </form>;
}
