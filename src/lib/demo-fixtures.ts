import type { CatalogHaircut, CatalogService } from './catalog';

export const demoBarbers = [
  { id: '28eae2df-f5ba-40ed-aa43-72fcd038ed81', name: 'Alex', description: 'Cortes con capas, flecos y acabados texturizados.' },
  { id: 'debd9212-b2c9-4955-9d15-da07e852c1eb', name: 'Dani', description: 'Color, cortes cortos y diseños rapados.' },
];
const alex = demoBarbers[0];
const dani = demoBarbers[1];

const sampleServices = [
  { id: 'd183ab26-fafa-46c1-ac03-2358cb9db75a', slug: 'corte-de-cabello', name: 'Corte de cabello', priceCents: 42000,
    description: 'Corte personalizado, peinado y recomendaciones para mantener la forma en casa.',
    details: 'Platicamos sobre el largo y la forma antes de empezar. El corte se adapta a la textura y al movimiento de tu cabello.',
    preparation: 'Si tienes alguna referencia, tráela a tu cita.', policy: 'FIXED', depositCents: 15000, staff: [alex, dani] },
  { id: '799bff07-3e98-46f4-bb2f-08db14a127f4', slug: 'tinte', name: 'Tinte', priceCents: 78000,
    description: 'Aplicación de un solo tono sobre cabello previamente evaluado.',
    details: 'Para decoloración o corrección de color, confirma primero que este servicio cubre lo que buscas.',
    preparation: 'Cuéntanos si te has teñido el cabello recientemente.', policy: 'FULL', depositCents: null, staff: [dani] },
  { id: 'a93d19e7-a3f9-4cff-8b06-aaec758f93f5', slug: 'diseno-en-cabello', name: 'Diseño en cabello', priceCents: 32000,
    description: 'Líneas y formas rapadas para acompañar un corte.',
    details: 'Revisamos el tamaño y la ubicación del diseño antes de trabajarlo.',
    preparation: '', policy: 'IN_SHOP', depositCents: null, staff: [dani] },
] as const;

const timestamp = new Date(0);
export const demoServices: CatalogService[] = sampleServices.map(({ staff, ...service }, position) => ({
  ...service, position, durationMinutes: 60, depositPercent: null, allowFullAlternative: false, allowShopAlternative: position === 0,
  consultationOnly: false, active: true, featured: position < 2, imageId: null, image: null, coverGalleryId: null,
  coverGallery: null, gallery: [], haircuts: [], barbers: staff.map(({ id, name }) => ({ barber: { id, name } })),
  createdAt: timestamp, updatedAt: timestamp,
}));

const descriptions = [
  'Capas de distintos largos para dar movimiento y volumen en la parte superior.',
  'Contorno corto con más largo en la nuca y espacio para variar el fleco.',
  'Capas suaves e irregulares que dejan visible la textura del cabello.',
  'Contorno redondeado con fleco y largo alrededor de las orejas.',
  'Corte corto que se puede llevar con el fleco hacia un lado o despeinado.',
  'Largo intermedio entre un pixie y un bob, con capas alrededor del rostro.',
  'Capas marcadas y un fleco largo peinado hacia un lado.',
  'Franja central de mayor largo, con los laterales cortos o rapados.',
  'Corte con contraste entre la parte superior y los laterales.',
];
export function demoHaircuts(styles: CatalogHaircut[]): CatalogHaircut[] {
  return styles.map((style, position) => ({ ...style, description: descriptions[position] ?? '', featured: position < 3,
    services: [{ serviceId: demoServices[0].id }] }));
}

