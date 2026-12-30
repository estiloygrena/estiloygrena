import type { Appointment } from '@/generated/prisma/client';
import { dateLabel, money, timeLabel } from './dates';
import { appOrigin } from './app-url';
import { brand } from './brand';

export const noticeLabels = {
  confirmed: 'Cita confirmada', reminder: 'Recordatorio', moved: 'Cambio de horario', cancelled: 'Cita cancelada',
  paid: 'Pago recibido', refund: 'Reembolso', review: 'Pago por revisar', failure: 'Aviso sin entregar',
} as const;
export type Notice = keyof typeof noticeLabels;
const words = {
  confirmed: 'Tu cita en Estilo y Greña está confirmada para el {{1}} a las {{2}}. Servicio solicitado: {{3}}. Total: {{4}}. Pago: {{5}}. Te esperamos en {{6}}. Para dejar de recibir avisos, responde BAJA.',
  reminder: 'Te recordamos tu cita en Estilo y Greña el {{1}} a las {{2}} para {{3}}. Cómo llegar: {{4}}. Consulta los detalles o cambia tu cita con el botón de abajo.',
  moved: 'Actualizamos tu cita en Estilo y Greña. La nueva fecha es el {{1}} a las {{2}} para {{3}}. Consulta los detalles de tu cita.',
  cancelled: 'Cancelamos tu cita en Estilo y Greña del {{1}} a las {{2}} para {{3}}. El horario se liberó. Puedes consultar el estado de tu pago en los detalles.',
  paid: 'Registramos tu pago en Estilo y Greña para el folio {{1}}. Importe pagado hasta ahora: {{2}}. Consulta el desglose de tu cita.',
  refund: 'Registramos un reembolso de Estilo y Greña para el folio {{1}}. Total reembolsado: {{2}}. El plazo para verlo reflejado depende de tu banco.',
  review: 'Necesitamos revisar el pago de tu cita en Estilo y Greña con folio {{1}}. Evita hacer otro pago. Consulta el estado de tu cita y contáctanos desde el enlace.',
  business: 'Aviso de agenda de Estilo y Greña. Movimiento: {{1}}. Folio: {{2}}. Fecha de la cita: {{3}} a las {{4}}. Revisa el registro en administración.',
};
const fields = {
  confirmed: ['fecha','hora','servicio','total','pago','direccion'], reminder: ['fecha','hora','servicio','mapa'],
  moved: ['fecha','hora','servicio'], cancelled: ['fecha','hora','servicio'],
  paid: ['folio','pagado'], refund: ['folio','reembolso'], review: ['folio'], business: ['movimiento','folio','fecha','hora'],
} as const;
type Template = keyof typeof fields;
const sample = {
  fecha: 'miércoles 20 de enero de 2027', hora: '13:30', servicio: 'Corte de cabello', total: '$350.00 MXN',
  pago: 'Pendiente en establecimiento', direccion: brand.address, mapa: brand.directions, folio: 'ABC123',
  pagado: '$350.00 MXN', reembolso: '$100.00 MXN', movimiento: 'Cita confirmada',
};
const templateName = (key: Template) => 'eg_' + key + '_v1';
export const templateKeys = Object.keys(words) as Template[];
export function templateDefinitions(origin = appOrigin()) {
  return templateKeys.map(key => ({
    name: templateName(key), language: 'es_MX', category: 'UTILITY',
    components: [
      { type: 'BODY', text: words[key], example: { body_text: [fields[key].map(field => sample[field])] } },
      { type: 'BUTTONS', buttons: [key === 'business'
        ? { type: 'URL', text: 'Ver agenda', url: origin + '/admin/citas' }
        : { type: 'URL', text: 'Consultar cita', url: origin + '/reservacion/{{1}}', example: [origin + '/reservacion/' + 'a'.repeat(64)] }] },
    ],
  }));
}
export function templateFor(a: Appointment, kind: Notice, guest: string | null, paid: number, refunds: number,
  location: { address: string; directions: string }) {
  const key: Template = guest && kind !== 'failure' ? kind : 'business';
  const values = {
    fecha: dateLabel(a.startsAt), hora: timeLabel(a.startsAt), servicio: a.serviceName,
    total: money(a.priceCents) + ' MXN', pago: paid ? money(paid) + ' MXN recibidos' : 'Pendiente en establecimiento',
    direccion: location.address, mapa: location.directions, folio: a.reference,
    pagado: money(paid) + ' MXN', reembolso: money(refunds) + ' MXN', movimiento: noticeLabels[kind],
  };
  return {
    name: templateName(key), language: { code: 'es_MX' },
    components: [
      { type: 'body', parameters: fields[key].map(field => ({ type: 'text', text: values[field].replace(/\s+/g, ' ').trim() })) },
      ...(guest ? [{ type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: guest }] }] : []),
    ],
  };
}
