import { afterEach, expect, it, vi } from 'vitest';
import { defaults, publicContent } from '@/lib/settings';
import { publicBooking } from '@/lib/public-booking';

const { mockDb } = vi.hoisted(() => ({ mockDb: vi.fn((): unknown => {
  throw Object.assign(new Error('Private fixture error detail'), { code: 'P1001' });
}) }));

vi.mock('next/server', () => ({ connection: async () => {} }));
vi.mock('next/cache', () => ({ unstable_cache: (callback: () => unknown) => callback }));
vi.mock('react', () => ({ cache: (callback: () => unknown) => callback }));
vi.mock('@/lib/db', () => ({ db: mockDb }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  mockDb.mockReset();
});

it('shows example catalog entries only in an explicit local development preview without a database', async () => {
  vi.stubEnv('DATABASE_URL', undefined);
  vi.stubEnv('DEMO_MODE', 'true');
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'http://127.0.0.1:3101');
  vi.stubEnv('NODE_ENV', 'development');
  const demo = await publicContent();
  expect(demo.services.map(service => service.name)).toEqual(['Corte de cabello', 'Tinte', 'Diseño en cabello']);
  expect(demo.hours.length).toBeGreaterThan(0);
  expect(demo.settings.bookingEnabled).toBe(false);
  vi.stubEnv('NODE_ENV', 'production');
  const production = await publicContent();
  expect(production.services).toEqual([]);
  expect(production.hours.map(({ weekday, startMinute, endMinute }) => [weekday, startMinute, endMinute])).toEqual([
    [0, 720, 1020], [1, 660, 1200], [3, 660, 1200], [4, 660, 1200], [5, 660, 1200], [6, 660, 1080],
  ]);
});

it('keeps the public identity and the original collage available when PostgreSQL fails', async () => {
  vi.stubEnv('DATABASE_URL', 'fixture-only');
  const logging = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const content = await publicContent();
    expect(content.settings).toMatchObject({ name: 'Estilo y Greña', bookingEnabled: false, phone: '+528112280184' });
    expect(new Set(content.collage.map(photo => photo.src)).size).toBe(14);
    expect(content.services).toEqual([]);
    expect(logging).toHaveBeenCalledWith('catalog.read', { category: 'database_connection', code: 'P1001' });
  } finally { logging.mockRestore(); }
});

it('distinguishes a booking outage, missing business settings, an owner pause and an empty schedule', async () => {
  vi.stubEnv('DATABASE_URL', 'fixture-only');
  vi.stubEnv('AUTH_SECRET', 'a-fixture-secret-at-least-32-characters');
  const logging = vi.spyOn(console, 'error').mockImplementation(() => {});
  expect((await publicBooking()).status).toBe('unavailable');
  expect(logging).toHaveBeenCalledWith('booking.read', { category: 'database_connection', code: 'P1001' });

  const settings = vi.fn().mockResolvedValue(null);
  const services = vi.fn().mockResolvedValue([]);
  mockDb.mockReturnValue({ businessSettings: { findUnique: settings }, service: { findMany: services } });
  expect((await publicBooking()).status).toBe('unavailable');
  expect(logging).toHaveBeenCalledWith('booking.read', { category: 'configuration', setting: 'BusinessSettings' });
  settings.mockResolvedValue({ ...defaults, bookingEnabled: false });
  expect((await publicBooking()).status).toBe('paused');
  expect(services).not.toHaveBeenCalled();
  settings.mockResolvedValue({ ...defaults, bookingEnabled: true, allowInShop: true });
  expect((await publicBooking()).status).toBe('empty');
});

it('uses live booking settings and offers in-shop payment without optional integrations', async () => {
  vi.stubEnv('DATABASE_URL', 'fixture-only');
  vi.stubEnv('AUTH_SECRET', 'a-fixture-secret-at-least-32-characters');
  vi.stubEnv('MERCADO_PAGO_ACCESS_TOKEN', undefined);
  vi.stubEnv('R2_ACCOUNT_ID', undefined);
  const config = { ...defaults, bookingEnabled: true, allowInShop: true, onlineEnabled: true };
  mockDb.mockReturnValue({
    businessSettings: { findUnique: vi.fn().mockResolvedValue(config) },
    service: { findMany: vi.fn().mockResolvedValue([{
      id: 'service', name: 'Corte', description: '', active: true, consultationOnly: false,
      priceCents: 35000, durationMinutes: 60, policy: 'IN_SHOP',
      barbers: [{ barber: { id: 'resource', name: 'Estilo y Greña' } }],
    }]) },
  });
  expect(await publicBooking()).toMatchObject({ status: 'open', options: [{ id: 'service', shop: true, online: false }] });
});
