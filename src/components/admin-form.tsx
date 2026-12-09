'use client';

import { useActionState, startTransition, useState, useEffect } from 'react';
import Link from 'next/link';
import { CopyLink } from './copy-link';
import { adminAction, type AdminState } from '@/app/admin/actions';

export function AdminForm({ children, command, id, action = adminAction, className = 'stack' }: {
  children: React.ReactNode; command?: string; id?: string; action?: typeof adminAction; className?: string;
}) {
  const [state, submit, pending] = useActionState<AdminState, FormData>(action, {});
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  return <form action={submit} className={className} onChange={() => setDirty(true)} onSubmit={event => {
    event.preventDefault();
    if (pending) return;
    const native = event.nativeEvent as SubmitEvent;
    const data = new FormData(event.currentTarget, native.submitter ?? undefined);
    setDirty(false);
    startTransition(() => submit(data));
  }}>
    <fieldset disabled={pending} className="admin-fieldset">
      {command && <input type="hidden" name="command" value={command}/>}
      {id && <input type="hidden" name="id" value={id}/>}
      {children}
    </fieldset>
    {pending && <p role="status" className="muted">Guardando…</p>}
    {!pending && state.error && <p role="alert" className="notice">{state.error}</p>}
    {!pending && state.message && <p role="status" className="notice">{state.message} {state.href && <Link className="underline" href={state.href}>Ver cita</Link>}</p>}
    {!pending && state.customerHref && <div className="actions"><CopyLink href={state.customerHref} label="Copiar enlace para el cliente"/></div>}
    {!pending && state.warning && <div role="alert" className="notice">
      <p>{state.warning}</p>
      {!!state.affected?.length && <ul>{state.affected.map(booking => <li key={booking.id}>
        <Link className="underline" href={`/admin/citas/${booking.id}`}>Folio {booking.reference}</Link>
      </li>)}</ul>}
      <Link className="underline" href="/admin/calendario?vista=lista">Abrir calendario de citas</Link>
    </div>}
  </form>;
}
