import type { AppointmentStatus, BlockKind, PaymentPolicy, PaymentStatus } from '@/generated/prisma/client';
export const appointmentLabels: Record<AppointmentStatus, string> = {
  HELD: 'Pendiente de pago', CONFIRMED: 'Cita confirmada', COMPLETED: 'Cita completada',
  CANCELLED: 'Cita cancelada', EXPIRED: 'Apartado vencido', NO_SHOW: 'No se presentó',
};
export const paymentLabels: Record<PaymentStatus, string> = {
  UNPAID: 'Sin pago', PENDING: 'Pendiente', PARTIALLY_PAID: 'Pago parcial', PAID: 'Pagado',
  FAILED: 'Pago rechazado', PARTIALLY_REFUNDED: 'Reembolso parcial', REFUNDED: 'Reembolsado', CHARGEBACK: 'Contracargo',
};
export const policyLabels: Record<PaymentPolicy, string> = {
  IN_SHOP: 'Pago en barbería', FULL: 'Pago total en línea', FIXED: 'Anticipo fijo', PERCENT: 'Anticipo porcentual',
};
export const blockLabels: Record<BlockKind,string> = {
  BREAK: 'Descanso', HOLIDAY: 'Día festivo', VACATION: 'Vacaciones', DAY_OFF: 'Día libre', MANUAL: 'Bloqueo',
};
export const transactionLabels = { PENDING: 'Pendiente', CAPTURED: 'Cobrado', FAILED: 'Rechazado', CHARGEBACK: 'Contracargo' };
export const paymentProviderLabels = { CASH: 'Efectivo', MERCADO_PAGO: 'Mercado Pago', DEMO: 'Pago de prueba' };
