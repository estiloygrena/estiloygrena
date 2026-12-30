import { z } from 'zod';
import { demoMode } from './demo-config';

export function whatsappConfig() {
  if (demoMode() || process.env.WHATSAPP_ENABLED !== 'true') return null;
  const id = z.string().regex(/^\d{5,30}$/);
  const result = z.object({
    version: z.string().regex(/^v\d{2}\.0$/), phoneId: id, businessId: id,
    token: z.string().min(32), secret: z.string().min(16), verifyToken: z.string().min(32),
  }).safeParse({
    version: process.env.WHATSAPP_API_VERSION, phoneId: process.env.WHATSAPP_PHONE_NUMBER_ID,
    businessId: process.env.WHATSAPP_BUSINESS_ACCOUNT_ID, token: process.env.WHATSAPP_ACCESS_TOKEN,
    secret: process.env.WHATSAPP_APP_SECRET, verifyToken: process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN,
  });
  return result.success ? result.data : null;
}
export function whatsappReady() {
  return !!whatsappConfig() && (process.env.CRON_SECRET?.length ?? 0) >= 32;
}
