import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Appointment, BusinessSettings, NotificationJob } from '@/generated/prisma/client';
import { db, serialized, type Db } from './db';
import { MINUTE, HOUR } from './dates';
import { bookingToken, sha256 } from './security';
import { securitySecret } from './config';
import { whatsappConfig, whatsappReady } from './whatsapp-config';
import { normalizePhone, whatsappRecipient } from './phone';
import { enqueue, optedIn, withdraw } from './outbox';
import { templateDefinitions, templateFor, type Notice } from './templates';
import { ledger } from './rules';

export function relevant(job: NotificationJob, a: Appointment, prefs: BusinessSettings, now: Date) {
  if (job.revision !== a.calendarSequence) return false;
  if (job.business ? !prefs.businessWhatsApp || !prefs.businessRecipients.includes(job.recipient) :
      !prefs.customerWhatsApp || !optedIn(a) || a.phone !== job.recipient) return false;
  if (job.kind === 'cancelled') return a.status === 'CANCELLED';
  if (job.kind === 'review') return a.causedAttention;
  if (job.kind === 'paid') return ['PAID','PARTIALLY_PAID'].includes(a.paymentStatus);
  if (['refund','failure'].includes(job.kind)) return true;
  if (job.kind === 'reminder' && (!prefs.reminderMinutes.includes((+a.startsAt - +job.scheduledAt) / MINUTE) ||
      +now - +job.scheduledAt > HOUR)) return false;
  return a.status === 'CONFIRMED' && a.startsAt > now;
}

async function graph(path: string, body?: unknown) {
  const config = whatsappConfig();
  if (!config) throw Error();
  return fetch(`https://graph.facebook.com/${config.version}/${path}`, {
    method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + config.token, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(6500),
  });
}

export async function checkWhatsApp() {
  const config = whatsappConfig();
  if (!config || !whatsappReady()) return 'Faltan credenciales o la clave de programación.';
  const [phones, templates] = await Promise.all([graph(config.businessId + '/phone_numbers?fields=id&limit=100'),
    graph(config.businessId + '/message_templates?fields=name,status,language&limit=250')]);
  if (!phones.ok || !templates.ok) throw Error();
  const numbers = z.object({ data: z.array(z.object({ id: z.string() })) }).parse(await phones.json());
  if (!numbers.data.some(item => item.id === config.phoneId)) return 'El número no aparece en la cuenta de WhatsApp.';
  const list = z.object({ data: z.array(z.object({ name: z.string(), language: z.string(), status: z.string() })) }).parse(await templates.json());
  const missing = templateDefinitions().filter(def => !list.data.some(item =>
    item.name === def.name && item.language === def.language && item.status === 'APPROVED'));
  return missing.length ? 'Sin aprobación verificada en la consulta para ' + missing.map(item => item.name).join(', ') :
    'Número conectado y plantillas aprobadas en Meta.';
}

async function fail(tx: Db, job: NotificationJob, now: Date, error: string, retry: boolean) {
  const again = retry && job.attempts < 5;
  const changed = await tx.notificationJob.updateMany({
    where: { id: job.id, lease: job.lease, status: { in: ['SENDING','SENT'] } },
    data: { status: again ? 'QUEUED' : 'FAILED', lastError: error,
      nextRun: new Date(+now + MINUTE * 2 ** Math.max(0, job.attempts - 1)) },
  });
  if (changed.count && !again && !job.business) {
    const a = await tx.appointment.findUniqueOrThrow({ where: { id: job.appointmentId } });
    await enqueue(tx, a, 'failure', now, job.id);
  }
}

const due = (now: Date) => ({ status: { in: ['QUEUED','SENDING'] }, nextRun: { lte: now } });
async function dispatch(id: string) {
  const lease = randomUUID();
  const claimed = await serialized(async (tx, now) => {
    const job = await tx.notificationJob.findFirst({ where: { id, ...due(now) },
      include: { appointment: { include: { transactions: true } } } });
    if (!job) return;
    const prefs = await tx.businessSettings.findUnique({ where: { id: 1 } });
    const a = job.appointment;
    const guest = job.business ? null : bookingToken(securitySecret(), a.guestNonce ?? '');
    if (!prefs || !relevant(job, a, prefs, now) || guest && sha256(guest) !== a.tokenHash) {
      await tx.notificationJob.update({ where: { id }, data: { status: 'SKIPPED', lease: null } });
      return;
    }
    if (job.attempts >= 5) {
      await fail(tx, job, now, 'Se interrumpió el último intento.', false);
      return;
    }
    const line = await tx.notificationJob.update({ where: { id }, data: { lease, attempts: { increment: 1 },
      status: 'SENDING', nextRun: new Date(+now + 3 * MINUTE), providerId: null } });
    const totals = ledger(a.transactions, a.priceCents, false);
    return { line, template: templateFor(a, job.kind as Notice, guest, totals.paid, totals.refunds, prefs) };
  });
  if (!claimed) return;
  const { line, template } = claimed;
  let response;
  let providerId;
  try {
    response = await graph(whatsappConfig()!.phoneId + '/messages', {
      messaging_product: 'whatsapp', to: whatsappRecipient(line.recipient), type: 'template', template,
      biz_opaque_callback_data: id + ':' + lease,
    });
    if (response.ok) providerId = z.object({ messages: z.array(z.object({ id: z.string().min(1) })).nonempty() }).parse(await response.json()).messages[0].id;
  } catch { /* A signed callback can reconcile a lost response using the lease. */ }
  if (!providerId) {
    const status = response?.status;
    const transient = !status || status >= 500 || status === 429 || status === 408 || response?.ok;
    await serialized((tx, now) => fail(tx, line, now, status ? 'Respuesta de Meta ' + status : 'Sin respuesta de Meta.', !!transient));
    return;
  }
  await db().notificationJob.updateMany({ where: { id, lease, status: 'SENDING' },
    data: { providerId, sentAt: new Date(), status: 'SENT', lastError: null } });
}

export async function runNotifications() {
  if (!whatsappReady()) return 0;
  const jobs = await db().notificationJob.findMany({ where: due(new Date()), orderBy: { nextRun: 'asc' }, select: { id: true }, take: 12 });
  for (let start = 0; start < jobs.length; start += 4) {
    await Promise.allSettled(jobs.slice(start, start + 4).map(job => dispatch(job.id)));
  }
  return jobs.length;
}

const delivery = z.object({
  id: z.string().max(300), status: z.enum(['sent','delivered','read','failed']), timestamp: z.string().regex(/^\d{10}$/),
  recipient_user_id: z.string().max(160).optional(),
  biz_opaque_callback_data: z.string().optional(), errors: z.array(z.object({ code: z.number().int() })).optional(),
});
const change = z.object({
  metadata: z.object({ phone_number_id: z.string() }), statuses: z.array(z.unknown()).optional(),
  messages: z.array(z.object({ from: z.string().optional(), from_user_id: z.string().max(160).optional(), text: z.object({ body: z.string() }).optional() })).optional(),
});
const webhook = z.object({ object: z.literal('whatsapp_business_account'), entry: z.array(z.object({
  id: z.string(), changes: z.array(z.object({ field: z.string(), value: z.unknown() })),
})) });

async function recordDelivery(item: z.infer<typeof delivery>) {
  const [key, lease] = item.biz_opaque_callback_data?.split(':') ?? [];
  await serialized(async (tx, now) => {
    const job = await tx.notificationJob.findFirst({ where: { OR: [{ providerId: item.id },
      ...(key && lease ? [{ id: key, lease }] : [])] } });
    if (!job || job.status === 'SKIPPED' || job.providerId && job.providerId !== item.id) return;
    const occurredAt = new Date(Number(item.timestamp) * 1000);
    const event = await tx.deliveryEvent.createMany({ data: [{ id: sha256(item.id + ':' + item.status),
      jobId: job.id, providerId: item.id, status: item.status, occurredAt }], skipDuplicates: true });
    if (!event.count || job.readAt || job.deliveredAt && item.status !== 'read') return;
    if (item.status === 'failed') {
      const code = item.errors?.[0]?.code;
      if (job.status === 'QUEUED' || job.status === 'FAILED') return;
      await fail(tx, job, now, code ? 'Error de entrega ' + code : 'Entrega fallida.',
        !!code && [1,2,4,130429,131000,131016,131056].includes(code));
      return;
    }
    if (item.status === 'sent' && job.lastError?.startsWith('Error de entrega')) return;
    const delivered = item.status !== 'sent';
    await tx.notificationJob.update({ where: { id: job.id }, data: {
      recipientKey: item.recipient_user_id ? sha256(item.recipient_user_id) : undefined,
      status: item.status.toUpperCase(), providerId: item.id, lastError: null, sentAt: job.sentAt ?? occurredAt,
      deliveredAt: job.deliveredAt ?? (delivered ? occurredAt : null), readAt: item.status === 'read' ? occurredAt : null,
    } });
  });
}

export async function processWhatsApp(payload: unknown) {
  const config = whatsappConfig();
  if (!config) throw Error();
  for (const entry of webhook.parse(payload).entry) {
    if (entry.id !== config.businessId) continue;
    for (const event of entry.changes) {
      if (event.field !== 'messages') continue;
      const value = change.parse(event.value);
      if (value.metadata.phone_number_id !== config.phoneId) continue;
      for (const raw of value.statuses ?? []) {
        const parsed = delivery.safeParse(raw);
        if (parsed.success) await recordDelivery(parsed.data);
      }
      for (const message of value.messages ?? []) {
        if (!/^(baja|stop|salir)$/i.test(message.text?.body.trim() ?? '')) continue;
        await serialized(async (tx, now) => {
          const phone = message.from ? normalizePhone('+' + message.from) : message.from_user_id ?
            (await tx.notificationJob.findFirst({ where: { recipientKey: sha256(message.from_user_id), business: false },
              orderBy: { sentAt: 'desc' }, select: { recipient: true } }))?.recipient : null;
          if (!phone) return;
          for (const a of await tx.appointment.findMany({ where: { phone, withdrawnAt: null, consentAt: { not: null } } })) {
            await withdraw(tx, a, now);
          }
        });
      }
    }
  }
}
