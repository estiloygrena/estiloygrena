import { parsePhoneNumberFromString } from 'libphonenumber-js/max';

export function normalizePhone(value: string) {
  const text = value.trim().replace(/[ ()-]/g, '').replace(/^\+521(?=\d{10}$)/, '+52');
  if (!/^\+?\d{7,15}$/.test(text)) return null;
  const phone = parsePhoneNumberFromString(text, { defaultCountry: 'MX', extract: false });
  return phone?.isValid() ? String(phone.number) : null;
}

export const whatsappRecipient = (phone: string) => phone.replace(/^\+52(?=\d{10}$)/, '+521').slice(1);
