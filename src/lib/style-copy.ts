// Editorial defaults only for the nine original styles with empty catalog fields.
const styles: Record<string, [string, string]> = {
  wolfcut: ['Capas cortas en la coronilla, puntas ligeras y largo en la nuca. El wolfcut da movimiento sin perder todo el largo.',
    'Piensa dónde te gustaría que empezara la capa más corta. Si sueles recoger tu cabello, coméntalo antes del corte para ajustar el largo del frente y los laterales.'],
  mullet: ['El mullet deja la nuca larga y despeja los costados. El contraste puede ir de un contorno suave a un lateral muy corto.',
    'Una foto de perfil ayuda a decidir cuánto descubrir la oreja. Para conservar el largo de atrás, señala hasta dónde quieres que llegue la punta al secarse.'],
  shaggy: ['El shaggy reparte capas y textura alrededor del rostro. Se puede llevar con fleco abierto o con mechones que enmarcan los pómulos.',
    'Trae una referencia con una textura parecida a la tuya. Si tienes ondas o rizos, cuéntanos cómo se acomodan cuando dejas secar el cabello al natural.'],
  modcut: ['El modcut combina un fleco marcado con patillas definidas y capas que siguen el contorno de la cabeza.',
    'Elige si quieres cubrir parte de la oreja o dejarla libre. El largo del fleco y el acabado de la nuca cambian mucho el perfil de este corte.'],
  pixie: ['El pixie despeja la nuca y deja el volumen en la parte superior. Se adapta con un fleco corto, lateral o más largo.',
    'Revisa en tu referencia el contorno de las patillas y el largo sobre la frente. Dinos si prefieres peinarlo con producto o acomodarlo con las manos.'],
  bixie: ['El bixie combina la nuca corta de un pixie con mechones más largos alrededor de la cara, como en un bob.',
    'Si estás dejando crecer un corte corto, podemos tomar como referencia el largo que ya tienes al frente. Elige si quieres poder meter los costados detrás de la oreja.'],
  scene: ['El corte scene combina un fleco lateral amplio, capas cortas arriba y mechones largos con puntas ligeras.',
    'Indica hacia qué lado te peinas y cuánto quieres cubrir la frente. Una foto de frente y otra de perfil ayudan a definir el contraste entre las capas.'],
  mohawk: ['El mohawk concentra el largo en una franja central que va de la frente a la nuca y deja los laterales más cortos.',
    'Decide qué tan ancha quieres la franja y si prefieres los costados rapados o con algo de largo. Trae una referencia del peinado que usarías a diario.'],
  'warrior-cut': ['El warrior cut destaca la textura de arriba y el contraste con los costados. Se puede ajustar la forma del fleco y la nuca.',
    'Este nombre se usa para distintas versiones. Muéstranos el perfil que te gusta y señala cuánto largo quieres conservar en la coronilla.'],
};

export function styleCopy<T extends { slug: string; description: string; details: string }>(item: T): T {
  const copy = Object.hasOwn(styles, item.slug) && styles[item.slug];
  return copy && !item.description && !item.details ? { ...item, description: copy[0], details: copy[1] } : item;
}
