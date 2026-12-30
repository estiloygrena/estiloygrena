'use server';

import { checkMerchant, orderId, syncOrder } from '@/lib/orders';
import { checkWhatsApp } from '@/lib/notifications';
import { whatsappReady } from '@/lib/whatsapp-config';
import { normalizePhone } from '@/lib/phone';
import { withdraw } from '@/lib/outbox';
import { bookingToken, sha256 } from '@/lib/security';
import { securitySecret } from '@/lib/config';
import { randomUUID } from 'node:crypto';
import { redirect } from 'next/navigation';
import { revalidatePath, updateTag } from 'next/cache';
import { z } from 'zod';
import { requireAdmin, requireOrigin, limit, startSession, endSession } from '@/lib/auth';
import { authConfig, paymentAvailable } from '@/lib/config';
import { adminCredentialKey, fixedCompare } from '@/lib/security';
import { errorMessage, Problem } from '@/lib/problem';
import { db, serialized } from '@/lib/db';
import { paymentAmount } from '@/lib/rules';
import { validOnlineAmount, replaceService, audit, bookingInput, changeAppointment, customerInput, moveAppointment, offer, reserve, slotInput } from '@/lib/bookings';
import { settings, defaults } from '@/lib/settings';
import { cents, checked, fileFrom, formString, int, optionalId, policy, short } from '@/lib/admin-input';
import { changeSchedule, weeklyHours } from '@/lib/admin-schedules';
import { upload, cleanOrphans } from '@/lib/media';
import { reconcileAttempt, recordCash, refundPayment, syncPayment } from '@/lib/payments';
import { slugFromName, validSlug } from '@/lib/catalog-slug';
import type { Prisma } from '@/generated/prisma/client';
import { demoMode } from '@/lib/demo-config';
import { appointmentUrl } from '@/lib/app-url';
import { reportOperation } from '@/lib/operations';

export type AdminState = { error?: string; message?: string; warning?: string; href?: string; customerHref?: string;
  affected?: { id: string; reference: string }[] };

export async function login(_state: AdminState, data: FormData): Promise<AdminState> {
  let operation = 'auth.origin';
  try {
    await requireOrigin();
    operation = 'auth.configuration';
    const config = authConfig();
    operation = 'auth.rate_limit';
    await limit('login', 8, 900);
    const name = short(data, 'username', 100);
    const password = z.string().min(1).max(128).parse(data.get('password'));
    if (!fixedCompare(config.key, adminCredentialKey(config.secret, name, password))) {
      console.warn('auth.credentials_rejected');
      return { error: 'Usuario o contraseña incorrectos.' };
    }
    operation = 'auth.session_write';
    await startSession();
  } catch (error) {
    if (error instanceof Problem && error.status === 429) return { error: error.message };
    if (error instanceof z.ZodError || (error instanceof Problem && error.status === 400)) return { error: 'Usuario o contraseña incorrectos.' };
    if (error instanceof Problem && error.status === 403) console.warn('auth.origin_rejected');
    else reportOperation(operation, error);
    return { error: 'El acceso no está disponible en este momento. Intenta de nuevo más tarde.' };
  }
  redirect('/admin');
}

export async function logout() {
  await requireAdmin();
  await requireOrigin();
  await endSession();
  redirect('/admin/login');
}

const serviceFields = (data: FormData) => ({
  name: short(data, 'name', 100, 2), description: short(data, 'description', 500), priceCents: cents(data, 'price'),
  durationMinutes: z.number().multipleOf(30).parse(int(data, 'duration', 30, 720)),
  policy: formString(data, 'policy') ? policy.parse(data.get('policy')) : null,
  depositCents: cents(data, 'deposit'), depositPercent: formString(data, 'percent') ? int(data, 'percent', 1, 100) : null,
  allowFullAlternative: checked(data, 'allowFullAlternative'),
  allowShopAlternative: checked(data, 'allowShopAlternative'),
  consultationOnly: checked(data, 'consultation'), active: checked(data, 'active'), position: int(data, 'position', -9999, 9999),
});
const selected = (data: FormData, key: string) => [...new Set(z.array(z.uuid()).max(100).parse(data.getAll(key)))];

function catalogFields(data: FormData, name: string) {
  const slug = short(data, 'slug', 100) || slugFromName(name);
  if (!validSlug(slug)) throw new Problem('Usa solo letras minúsculas sin acentos, números y guiones en la dirección web.');
  return { slug, details: short(data, 'details', 6000), featured: checked(data, 'featured') };
}

async function catalogMedia(data: FormData) {
  const galleryIds = selected(data, 'galleryImage');
  const coverId = optionalId(data, 'coverGalleryId') ?? null;
  const file = fileFrom(data);
  const alt = file ? short(data, 'coverAlt', 180, 3) : '';
  const asset = file ? await upload(file) : null;
  return { galleryIds, coverId, alt, asset };
}

async function catalogCover(tx: Prisma.TransactionClient, media: Awaited<ReturnType<typeof catalogMedia>>) {
  if (!media.asset) return media.coverId;
  const cover = await tx.galleryImage.create({ data: {
    assetId: media.asset.id, alt: media.alt, active: true, portfolio: false, collage: false,
  } });
  return cover.id;
}

async function saveService(data: FormData, actor: string) {
  const id = optionalId(data, 'id');
  const base = serviceFields(data);
  const values = { ...base, ...catalogFields(data, base.name), preparation: short(data, 'preparation', 2500) };
  const barberIds = selected(data, 'barber');
  const haircutIds = selected(data, 'haircut');
  if (values.active && !values.consultationOnly && values.priceCents === null) throw new Problem('Define un precio para el servicio.');
  const media = await catalogMedia(data);
  await serialized(async tx => {
    const currentSlug = await tx.service.findUnique({ where: { slug: values.slug }, select: { id: true } });
    if (currentSlug && currentSlug.id !== id) throw new Problem('Otro servicio ya usa esta dirección web.');
    const config = await settings(tx);
    const mode = values.policy ?? config.defaultPolicy;
    if (values.active && !values.consultationOnly && values.priceCents &&
      ((mode === 'FIXED' && !(values.depositCents ?? config.depositCents)) ||
       (mode === 'PERCENT' && !(values.depositPercent ?? config.depositPercent)))) {
      throw new Problem('Define un anticipo mayor que cero para este servicio.');
    }
    if (values.active && !values.consultationOnly && values.priceCents && mode !== 'IN_SHOP' &&
        !validOnlineAmount(paymentAmount(values.priceCents, mode, values.depositCents ?? config.depositCents,
          values.depositPercent ?? config.depositPercent))) {
      throw new Problem('Ajusta el precio o el anticipo. El pago en línea debe ser de al menos $5 MXN.');
    }
    const coverGalleryId = await catalogCover(tx, media);
    const imageId = checked(data, 'removeImage') ? null : undefined;
    const saved = id ? await tx.service.update({ where: { id }, data: { ...values, imageId, coverGalleryId } })
      : await tx.service.create({ data: { ...values, imageId, coverGalleryId } });
    await tx.barberService.deleteMany({ where: { serviceId: saved.id } });
    await tx.barberService.createMany({ data: barberIds.map(barberId => ({ barberId, serviceId: saved.id })) });
    await tx.serviceMedia.deleteMany({ where: { serviceId: saved.id } });
    await tx.serviceMedia.createMany({ data: media.galleryIds.map((imageId, position) => ({ imageId, position, serviceId: saved.id })) });
    await tx.haircutStyleService.deleteMany({ where: { serviceId: saved.id } });
    await tx.haircutStyleService.createMany({ data: haircutIds.map(haircutId => ({ haircutId, serviceId: saved.id })) });
    await audit(tx, actor, 'service.save', saved.id);
  });
}

async function saveHaircut(data: FormData, actor: string) {
  const id = optionalId(data, 'id');
  const name = short(data, 'name', 100, 2);
  const values = { ...catalogFields(data, name), name, description: short(data, 'description', 500),
    position: int(data, 'position', -9999, 9999), active: checked(data, 'active') };
  const serviceIds = selected(data, 'service');
  const relatedIds = selected(data, 'related');
  if (id && relatedIds.includes(id)) throw new Problem('Selecciona otros cortes relacionados.');
  const media = await catalogMedia(data);
  await serialized(async tx => {
    const currentSlug = await tx.haircutStyle.findUnique({ where: { slug: values.slug }, select: { id: true } });
    if (currentSlug && currentSlug.id !== id) throw new Problem('Otro corte ya usa esta dirección web.');
    const coverId = await catalogCover(tx, media);
    const saved = id ? await tx.haircutStyle.update({ where: { id }, data: { ...values, coverId } })
      : await tx.haircutStyle.create({ data: { ...values, coverId } });
    await tx.haircutStyleMedia.deleteMany({ where: { haircutId: saved.id } });
    await tx.haircutStyleMedia.createMany({ data: media.galleryIds.map((imageId, position) => ({ imageId, position, haircutId: saved.id })) });
    await tx.haircutStyleService.deleteMany({ where: { haircutId: saved.id } });
    await tx.haircutStyleService.createMany({ data: serviceIds.map(serviceId => ({ serviceId, haircutId: saved.id })) });
    await tx.haircutRelation.deleteMany({ where: { haircutId: saved.id } });
    await tx.haircutRelation.createMany({ data: relatedIds.map(relatedId => ({ relatedId, haircutId: saved.id })) });
    await audit(tx, actor, 'haircut.save', saved.id);
  });
}

async function saveBarber(data: FormData, actor: string) {
  const id = optionalId(data, 'id');
  const values = { name: short(data, 'name', 100, 2), description: short(data, 'description', 500), active: checked(data, 'active') };
  const serviceIds = selected(data, 'service');
  const file = fileFrom(data);
  const asset = file ? await upload(file) : null;
  return serialized(async (tx, now) => {
    const prior = id ? await tx.barber.findUnique({ where: { id }, include: { services: true } }) : null;
    const coverGalleryId = asset || checked(data, 'removeImage') ? null : optionalId(data, 'coverGalleryId') ?? null;
    const imageId = asset?.id ?? (coverGalleryId || checked(data, 'removeImage') ? null : undefined);
    const inherited = id ? undefined : checked(data, 'inheritBusinessHours');
    const saved = id ? await tx.barber.update({ where: { id }, data: { ...values, imageId, coverGalleryId } })
      : await tx.barber.create({ data: { ...values, imageId, coverGalleryId, inheritBusinessHours: inherited } });
    await tx.barberService.deleteMany({ where: { barberId: saved.id } });
    await tx.barberService.createMany({ data: serviceIds.map(serviceId => ({ serviceId, barberId: saved.id })) });
    if (!id) await tx.barberWorkingHours.createMany({ data: weeklyHours(data).map(row => ({ ...row, barberId: saved.id })), skipDuplicates: true });
    await audit(tx, actor, 'barber.save', saved.id);
    const removed = prior?.services.filter(item => !serviceIds.includes(item.serviceId)).map(item => item.serviceId) ?? [];
    if (!(prior?.active && !values.active) && !removed.length) return 0;
    return tx.appointment.count({ where: { barberId: saved.id, startsAt: { gte: now }, status: { in: ['HELD','CONFIRMED'] },
      serviceId: values.active ? { in: removed } : undefined } });
  });
}

function externalLink(data: FormData, field: string, hosts: string[], path?: string) {
  const value = z.url({ protocol: /^https$/ }).parse(data.get(field));
  const parsed = new URL(value);
  if (!hosts.includes(parsed.hostname) || parsed.port || parsed.username || parsed.password || path && !parsed.pathname.startsWith(path)) {
    throw new Problem('Revisa las ligas de redes sociales y Google Maps.');
  }
  return value;
}

async function saveBusiness(data: FormData, actor: string) {
  const group = z.enum(['identity','booking','policies']).parse(data.get('group'));
  await serialized(async (tx, now) => {
    const current = await settings(tx);
    const values = group === 'identity' ? {
      name: short(data, 'name', 100, 2), description: short(data, 'description', 180, 2), address: short(data, 'address', 260, 5),
      phone: z.string().regex(/^\+52\d{10}$/).parse(formString(data, 'phone').replace(/[ ()-]/g, '')),
      instagram: externalLink(data, 'instagram', ['www.instagram.com','instagram.com']),
      tiktok: externalLink(data, 'tiktok', ['www.tiktok.com','tiktok.com']),
      mapEmbed: externalLink(data, 'mapEmbed', ['www.google.com'], '/maps/embed'),
      directions: externalLink(data, 'directions', ['www.google.com','maps.google.com','maps.app.goo.gl']),
    } : group === 'policies' ? {
      privacy: short(data, 'privacy', 12_000, 25), terms: short(data, 'terms', 12_000, 25),
      paidCancellation: short(data, 'paidCancellation', 450, 15),
    } : {
      bookingEnabled: checked(data, 'bookingEnabled'), allowInShop: checked(data, 'allowInShop'), onlineEnabled: checked(data, 'onlineEnabled'),
      defaultPolicy: policy.parse(data.get('defaultPolicy')), bookingHorizon: int(data, 'bookingHorizon', 1, 180),
      startIntervalMinutes: Number(z.enum(['15', '30', '60']).parse(data.get('startIntervalMinutes') || String(current.startIntervalMinutes))),
      preparationMinutes: data.has('preparationMinutes') ? int(data, 'preparationMinutes', 0, 120) : current.preparationMinutes,
      cleanupMinutes: data.has('cleanupMinutes') ? int(data, 'cleanupMinutes', 0, 120) : current.cleanupMinutes,
      minimumNoticeMinutes: int(data, 'minimumNoticeMinutes', 0, 10080), holdMinutes: int(data, 'holdMinutes', 5, 60),
      cancellationMinutes: int(data, 'cancellationMinutes', 0, 10080), rescheduleMinutes: int(data, 'rescheduleMinutes', 0, 10080),
      depositCents: cents(data, 'deposit') ?? 0, depositPercent: int(data, 'percent', 0, 100), allowReschedule: checked(data, 'allowReschedule'),
    };
    if ('onlineEnabled' in values && values.onlineEnabled && !current.onlineEnabled && !paymentAvailable()) {
      throw new Problem('Configura Mercado Pago antes de habilitar el pago en línea.');
    }
    if ('defaultPolicy' in values && (values.defaultPolicy === 'FIXED' && !values.depositCents ||
        values.defaultPolicy === 'PERCENT' && !values.depositPercent)) {
      throw new Problem('Indica un anticipo mayor que cero para la forma de pago predeterminada.');
    }
    if ('bookingEnabled' in values && values.bookingEnabled) {
      const services = await tx.service.findMany({ where: { active: true, consultationOnly: false, priceCents: { not: null } },
        include: { barbers: { where: { barber: { active: true, OR: [{ inheritBusinessHours: true }, { hours: { some: {} } }] } } } } });
      const hasHours = await tx.businessHours.count();
      const ready = hasHours > 0 && services.some(service => {
        const available = offer(service, { ...current, ...values }, paymentAvailable());
        return service.barbers.length && (available.online || available.full || available.shop);
      });
      if (!ready) throw new Problem('Configura horarios y al menos un servicio con barbero, precio y forma de pago habilitada.');
    }
    await tx.businessSettings.upsert({ where: { id: 1 }, create: { ...defaults, ...values, updatedAt: now }, update: values });
    await audit(tx, actor, `settings.${group}`, '1');
  });
}

async function saveGallery(data: FormData, actor: string) {
  const id = optionalId(data, 'id');
  const file = fileFrom(data);
  const asset = file ? await upload(file) : null;
  const target = id && await db().galleryImage.findUnique({ where: { id } });
  if (!target && !asset) throw new Problem('Selecciona una fotografía.');
  const values = {
    alt: short(data, 'alt', 180, 3), focalX: int(data, 'focalX', 0, 100), focalY: int(data, 'focalY', 0, 100),
    caption: short(data, 'caption', 240), featured: checked(data, 'featured'),
    position: int(data, 'position', -9999, 9999), active: checked(data, 'active'), portfolio: checked(data, 'portfolio'), collage: checked(data, 'collage'),
  };
  await db().$transaction(async tx => {
    const saved = id ? await tx.galleryImage.update({ where: { id }, data: { ...values, assetId: asset?.id } })
      : await tx.galleryImage.create({ data: { ...values, assetId: asset!.id } });
    await audit(tx, actor, 'gallery.save', saved.id);
  });
}

export async function adminAction(_state: AdminState, data: FormData): Promise<AdminState> {
  const actor = await requireAdmin();
  try {
    await requireOrigin();
    let warning: string | undefined;
    let affected: AdminState['affected'];
    let href: string | undefined;
    let customerHref: string | undefined;
    let message = 'Cambios guardados.';
    const id = optionalId(data, 'id');
    const command = formString(data,'command');
    switch (command) {
      case 'integration-health': {
        await limit('provider-check', 12, 60);
        const provider = z.enum(['mp','wa']).parse(data.get('provider'));
        try {
          if (provider === 'mp') {
            await checkMerchant();
            message = 'Cuenta de Mercado Pago verificada para México. Aún debes probar un cobro y el webhook.';
          } else message = await checkWhatsApp();
        } catch { throw new Problem('Proveedor no disponible o acceso rechazado. Revisa la cuenta y las credenciales e intenta de nuevo.'); }
        break;
      }
      case 'notice-config': {
        const customerWhatsApp = checked(data, 'customerWhatsApp');
        const businessWhatsApp = checked(data, 'businessWhatsApp');
        if ((customerWhatsApp || businessWhatsApp) && !whatsappReady()) throw new Problem('Completa la configuración de WhatsApp y del programador.');
        const list = (name: string) => short(data, name, 500).split(/[,;\n]/).map(x => x.trim()).filter(Boolean);
        const recipients = list('businessRecipients').map(normalizePhone);
        if (recipients.some(r => !r) || recipients.length > 5 || businessWhatsApp && !recipients.length) {
          throw new Problem('Indica hasta cinco teléfonos válidos de personas que hayan autorizado los avisos.');
        }
        const reminderMinutes = z.array(z.coerce.number().int().min(5).max(10080)).max(4).parse(list('reminderMinutes'));
        const fields = { customerWhatsApp, businessWhatsApp, businessRecipients: [...new Set(recipients.filter((r): r is string => r !== null))],
          reminderMinutes: [...new Set(reminderMinutes)] };
        await serialized(async tx => {
          await tx.businessSettings.upsert({ where: { id: 1 }, create: { ...defaults, ...fields }, update: fields });
          await audit(tx, actor, 'settings.whatsapp', '1');
        });
        break;
      }
      case 'notice-retry': {
        await serialized(async (tx, now) => {
          const job = await tx.notificationJob.findUniqueOrThrow({ where: { id: z.uuid().parse(id) } });
          if (job.status !== 'FAILED') throw new Problem('Este aviso ya se procesó.');
          await tx.notificationJob.update({ where: { id }, data: { status: 'QUEUED', nextRun: now, attempts: 0, lastError: null } });
          await audit(tx, actor, 'notification.retry', job.appointmentId);
        });
        message = 'Aviso en cola. Se verificará la vigencia antes de enviarlo.';
        break;
      }
      case 'rotate-link': {
        const nonce = randomUUID();
        const token = bookingToken(securitySecret(), nonce);
        await serialized(async tx => {
          await tx.appointment.update({ where: { id: z.uuid().parse(id) }, data: { guestNonce: nonce, tokenHash: sha256(token) } });
          await audit(tx, actor, 'appointment.rotate', id);
        });
        customerHref = appointmentUrl(token);
        message = 'El enlace anterior ya no funciona. Comparte el nuevo solo con el titular de la cita.';
        break;
      }
      case 'service': await saveService(data, actor); break;
      case 'haircut': await saveHaircut(data, actor); break;
      case 'barber': {
        const count = await saveBarber(data, actor);
        if (count) warning = `${count} citas o apartados siguen vigentes. Revisa su asignación.`;
        break;
      }
      case 'schedule': {
        const conflicts = await changeSchedule(data, actor);
        if (conflicts.length) {
          warning = `Citas o apartados fuera del horario actualizado: ${conflicts.length}. Siguen vigentes. Abre el folio para cambiar el horario o cancelar.`;
          affected = conflicts.slice(0, 10);
        }
        break;
      }
      case 'business': await saveBusiness(data, actor); break;
      case 'gallery': await saveGallery(data, actor); break;
      case 'gallery-delete': {
        await serialized(async tx => {
          const item = await tx.galleryImage.findUniqueOrThrow({ where: { id }, include: {
            _count: { select: { haircutCovers: true, serviceCovers: true, barberCovers: true, haircutMedia: true, serviceMedia: true } },
          } });
          if (item.localPath || Object.values(item._count).some(Boolean)) {
            await tx.galleryImage.update({ where: { id }, data: { portfolio: false, collage: false, featured: false } });
            message = 'Foto retirada del portafolio. Se conservó en la biblioteca y en sus asignaciones.';
          }
          else await tx.galleryImage.delete({ where: { id } });
          await audit(tx, actor, 'gallery.remove', id);
        });
        break;
      }
      case 'appointment-new': {
        const source = checked(data, 'walkIn') ? 'WALK_IN' : 'ADMIN';
        const input = bookingInput.parse({ ...Object.fromEntries(data), barberId: optionalId(data, 'barberId'), method: 'shop' });
        const result = await reserve(input, source, actor);
        href = `/admin/citas/${result.appointment.id}`;
        customerHref = appointmentUrl(result.token);
        message = 'Cita registrada.';
        break;
      }
      case 'appointment-edit': {
        const contact = customerInput.parse(Object.fromEntries(data));
        await serialized(async (tx, now) => {
          const previous = await tx.appointment.findUniqueOrThrow({ where: { id: z.uuid().parse(id) } });
          if (previous.phone !== contact.phone) await withdraw(tx, previous, now);
          await tx.appointment.update({ where: { id }, data: { ...contact, email: contact.email || null, internalNotes: short(data, 'internalNotes', 1500) } });
          await audit(tx, actor, 'appointment.contact', id);
        });
        break;
      }
      case 'appointment-service': {
        const [serviceId, price] = formString(data, 'replacement').split('/');
        await replaceService(z.uuid().parse(id), z.uuid().parse(serviceId), int(data, 'revision', 0, 2147483647),
          z.coerce.number().int().nonnegative().parse(price), actor);
        break;
      }
      case 'appointment-move': await moveAppointment({ id: z.uuid().parse(id) },
        slotInput.parse({ day: data.get('day'), minute: data.get('minute'), barberId: optionalId(data, 'barberId') }), actor); break;
      case 'appointment-status': await changeAppointment({ id: z.uuid().parse(id) },
        z.enum(['CANCELLED','COMPLETED','NO_SHOW']).parse(data.get('status')), short(data, 'reason', 320), actor); break;
      case 'cash': await recordCash(z.uuid().parse(id), cents(data,'amount',true)!, z.uuid().parse(data.get('key')), actor, int(data, 'baseline', 0, 2147483647)); break;
      case 'refund':
        await limit('refund', 10, 60);
        if (!checked(data, 'confirmRefund')) throw new Problem('Confirma el reembolso y el importe.');
        await refundPayment(z.uuid().parse(id), cents(data,'amount',true)!, z.uuid().parse(data.get('key')), actor, int(data, 'baseline', 0, 2147483647)); break;
      case 'reconcile': {
        const appointmentId = z.uuid().parse(id);
        const attempt = await db().paymentAttempt.findUniqueOrThrow({ where: { appointmentId } });
        await reconcileAttempt(attempt.id);
        await db().$transaction(tx => audit(tx, actor, 'payment.reconcile', appointmentId));
        message = demoMode() ? 'Conciliación de prueba completada.' : 'Consulta de Mercado Pago completada.';
        break;
      }
      case 'provider-reconcile': {
        const paymentId = z.union([orderId, z.string().regex(/^\d{1,25}$/)]).parse(data.get('providerId'));
        if (paymentId.startsWith('ORD')) await syncOrder(paymentId);
        else await syncPayment(paymentId);
        await db().$transaction(tx => audit(tx, actor, 'payment.reconcile.provider', paymentId));
        break;
      }
      case 'resolve': {
        await serialized(async tx => {
          const appointmentId = z.uuid().parse(id);
          const disputed = { appointmentId, disputed: true, status: { not: 'CHARGEBACK' as const } };
          if (await tx.paymentTransaction.count({ where: disputed })) {
            if (!checked(data, 'resolveDispute')) throw new Problem('Verifica el reclamo antes de cerrar la revisión.');
            await tx.paymentTransaction.updateMany({ where: disputed, data: { disputed: false } });
          }
          await tx.appointment.update({ where: { id: appointmentId }, data: { causedAttention: false } });
          await audit(tx, actor, 'payment.resolve', id);
        });
        break;
      }
      case 'clean-media': {
        const count = await cleanOrphans();
        await db().$transaction(tx => audit(tx, actor, 'media.cleanup', randomUUID()));
        message = `Archivos sin referencia eliminados: ${count}.`;
        break;
      }
      default: throw new Problem('Acción no disponible.');
    }
    updateTag('public-content');
    revalidatePath('/admin', 'layout');
    return { warning, affected, href, message, customerHref };
  } catch (error) { return { error: errorMessage(error) }; }
}
