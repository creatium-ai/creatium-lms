import { expect, it, vi } from 'vitest';

const zone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

it('is the one of this computer again after a test that stood somewhere else', () => {
  const own = zone();
  for (const place of ['Pacific/Pago_Pago', 'Pacific/Kiritimati']) {
    vi.stubEnv('TZ', place);
    expect(zone()).toBe(place);
    vi.unstubAllEnvs();
    expect(zone()).toBe(own);
  }
});
