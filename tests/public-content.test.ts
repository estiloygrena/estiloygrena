import { afterEach, expect, it, vi } from 'vitest';
import { publicContent } from '@/lib/settings';

vi.mock('next/server', () => ({ connection: async () => {} }));
vi.mock('next/cache', () => ({ unstable_cache: (callback: () => unknown) => callback }));
vi.mock('react', () => ({ cache: (callback: () => unknown) => callback }));
vi.mock('@/lib/db', () => ({ db: () => { throw new Error('Database unavailable in the fixture'); } }));

afterEach(() => vi.unstubAllEnvs());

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
    expect(logging).toHaveBeenCalledWith('Public catalog temporarily unavailable');
  } finally { logging.mockRestore(); }
});
