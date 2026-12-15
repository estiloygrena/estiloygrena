import { Policy } from '@/components/policy';
import { pageMetadata } from '@/lib/public-metadata';
export const metadata = pageMetadata('Aviso de privacidad', 'Cómo usa Estilo y Greña los datos que compartes al reservar una cita.', '/privacidad');
export default function Privacy() { return <Policy kind="privacy"/>; }
