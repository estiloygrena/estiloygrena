export const postalAddress = {
  '@type': 'PostalAddress', streetAddress: 'Gral. Plutarco Elías Calles 312-2, La Fuente',
  postalCode: '67154', addressLocality: 'Guadalupe', addressRegion: 'Nuevo León', addressCountry: 'MX',
};
const address = `${postalAddress.streetAddress}, ${postalAddress.postalCode} ${postalAddress.addressLocality}, N.L.`;
export const brand = {
  name: 'Estilo y Greña',
  description: 'Barbería en Guadalupe, Nuevo León. Consulta los servicios, precios y horarios para reservar.',
  address,
  phone: '+528112280184',
  instagram: 'https://www.instagram.com/estiloygrena/',
  tiktok: 'https://www.tiktok.com/@estilo.y.grena',
  directions: 'https://www.google.com/maps/dir/?api=1&destination=25.6811505,-100.2388874',
  mapEmbed: 'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3595.702631338661!2d-100.23888740000001!3d25.681150499999998!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x8662eb00694a3979%3A0xd8a886bc1beafee7!2sEstilo%20y%20Gre%C3%B1a!5e0!3m2!1ses-419!2smx!4v1797448067511!5m2!1ses-419!2smx',
  privacy: `Estilo y Greña, con domicilio en ${address}, México, utiliza tu nombre, teléfono, correo opcional y notas para gestionar tu cita y atender solicitudes relacionadas. Si pagas en línea, Mercado Pago procesa el cobro en su sitio y nos comunica el resultado.\n\nPuedes solicitar acceso, rectificación, cancelación, oposición o revocación de tu consentimiento por WhatsApp al +52 81 1228 0184. Indica tu solicitud y un medio para responderte. Consulta este aviso para conocer cambios.`,
  terms: 'Antes de reservar verás el precio total, el importe a pagar en línea y el saldo pendiente, si aplica. Si eliges pagar en línea, el horario se aparta temporalmente y la cita se confirma cuando se acredita el pago.\n\nConsulta el enlace privado de tu cita para conocer el plazo de cancelación o cambio de horario. Si hiciste un pago en línea, contacta a la barbería para que revise si corresponde un reembolso.',
};
export const specialties = ['Wolfcut', 'Mullet', 'Shaggy', 'Modcut', 'Pixie', 'Bixie', 'Scene', 'Mohawk', 'Warrior cut'];
export const businessHours = [
  { weekday: 0, startMinute: 12 * 60, endMinute: 17 * 60 },
  { weekday: 1, startMinute: 11 * 60, endMinute: 20 * 60 },
  { weekday: 3, startMinute: 11 * 60, endMinute: 20 * 60 },
  { weekday: 4, startMinute: 11 * 60, endMinute: 20 * 60 },
  { weekday: 5, startMinute: 11 * 60, endMinute: 20 * 60 },
  { weekday: 6, startMinute: 11 * 60, endMinute: 18 * 60 },
];
export function whatsapp(phone: string, message = 'Buen dia, quiero agendar una cita') {
  const number = phone === brand.phone ? '5218112280184' : phone.replace(/\D/g, '');
  return `https://api.whatsapp.com/send?phone=${number}&text=${encodeURIComponent(message)}`;
}

export type Photo = { width?: number; height?: number; id: string; src: string; fallback?: string; alt: string; caption?: string; featured?: boolean;
  x: number; y: number; portfolio: boolean; collage: boolean };
const photoDetails: [string, number, number][] = [
  ['Perfil con corte texturizado y volumen en la coronilla', 42, 37],
  ['Perfil con cabello claro corto y capas en la nuca', 56, 41],
  ['Mohawk levantado con laterales rapados, visto de perfil', 51, 34],
  ['Perfil con fleco largo y capas cortas sobre la oreja', 45, 36],
  ['Cabello oscuro en capas onduladas y fleco', 51, 42],
  ['Perfil con fleco irregular y patillas largas', 52, 40],
  ['Mullet largo con los laterales rapados', 52, 40],
  ['Cabello lacio con fleco largo y capas contrastantes', 46, 43],
  ['Corte oscuro en capas con fleco hacia un lado', 48, 41],
  ['Perfil con corte oscuro en capas largas', 52, 41],
  ['Perfil con fleco lateral y capas cortas', 55, 40],
  ['Corte corto con fleco desfilado', 50, 43],
  ['Cabello ondulado en capas con volumen', 48, 41],
  ['Perfil con corte corto texturizado y fleco', 52, 41],
];
export const initialPhotos: Photo[] = photoDetails.map(([alt, x, y], index) => {
  const id = String(index + 1).padStart(3, '0');
  return { id, src: `/images/cortes/corte-${id}.jpeg`, alt, x, y, portfolio: true, collage: true };
});
const collageFraming: [id: number, x: number, y: number][] = [
  [3, 50, 28], [8, 47, 40], [7, 54, 42], [13, 51, 30], [6, 54, 39], [10, 51, 40], [12, 52, 36],
  [4, 42, 34], [9, 47, 35], [2, 53, 38], [5, 50, 36], [14, 53, 34], [11, 52, 38], [1, 48, 22],
];
export const originalCollage = collageFraming.map(([id, x, y]) => ({ ...initialPhotos[id - 1], x, y }));
