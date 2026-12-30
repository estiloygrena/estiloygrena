import type { Appointment, BusinessSettings } from '@/generated/prisma/client';
import type { Db } from './db';
import type { Notice } from './templates';
import { MINUTE } from './dates';
import { sha256 } from './security';

type Preferences = Pick<BusinessSettings, 'businessWhatsApp' | 'customerWhatsApp' | 'businessRecipients' | 'reminderMinutes'>;
export const optedIn = (a: Appointment) => Boolean(a.guestNonce && a.consentAt && !a.withdrawnAt);
export const consentVersion = '2026-12-v1';
export const unsent = ['QUEUED', 'SENDING', 'FAILED'];

export async function suppress(tx: Db, appointmentId: string, customerOnly = false) {
  await tx.notificationJob.updateMany({
    where: { appointmentId, status: { in: unsent }, ...(customerOnly ? { business: false } : {}) },
    data: { status: 'SKIPPED', lease: null },
  });
}

export async function withdraw(tx: Db, a: Appointment, now: Date) {
  if (!a.consentAt || a.withdrawnAt) return;
  await tx.appointment.update({ where: { id: a.id }, data: { withdrawnAt: now } });
  await suppress(tx, a.id, true);
}

export async function enqueue(tx: Db, a: Appointment, kind: Notice, now: Date, event = '', prefs?: Preferences) {
  const config = prefs ?? await tx.businessSettings.findUnique({ where: { id: 1 } });
  if (!config) return;
  const make = (recipient: string, business: boolean, type: Notice, scheduledAt: Date, suffix: string) => ({
    appointmentId: a.id, revision: a.calendarSequence, kind: type, recipient, business,
    scheduledAt, nextRun: scheduledAt, dedupe: sha256(JSON.stringify([a.id, a.calendarSequence, recipient, business, type, suffix])),
  });
  const rows = config.businessWhatsApp && kind !== 'reminder'
    ? config.businessRecipients.map(phone => make(phone, true, kind, now, event)) : [];
  if (config.customerWhatsApp && optedIn(a) && kind !== 'failure') {
    rows.push(make(a.phone, false, kind, now, event));
    if (kind === 'confirmed' || kind === 'moved') {
      for (const minutes of config.reminderMinutes) {
        const when = new Date(+a.startsAt - minutes * MINUTE);
        if (when > now) rows.push(make(a.phone, false, 'reminder', when, String(minutes)));
      }
    }
  }
  if (rows.length) await tx.notificationJob.createMany({ data: rows, skipDuplicates: true });
}
