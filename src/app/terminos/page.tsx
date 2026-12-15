import { Policy } from '@/components/policy';
import { pageMetadata } from '@/lib/public-metadata';
export const metadata = pageMetadata('Términos de reservación', 'Condiciones de pago, cambios de horario y cancelación de citas en Estilo y Greña.', '/terminos');
export default function Terms() { return <Policy kind="terms"/>; }
