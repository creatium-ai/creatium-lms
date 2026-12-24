import { describe, expect, it } from 'vitest';
import { companyLimits } from '../company-limits.js';

describe('install-wide limits per company', () => {
  it('leaves both unlimited by default, including empty Compose settings', () => {
    expect(companyLimits({})).toEqual({});
    expect(companyLimits({ COMPANY_MAX_PEOPLE: '', COMPANY_MAX_STORAGE_MB: '' })).toEqual({});
  });

  it('reads the two limits independently', () => {
    expect(companyLimits({ COMPANY_MAX_PEOPLE: '2', COMPANY_MAX_STORAGE_MB: '3' })).toEqual({
      maxPeople: 2,
      maxStorageMb: 3,
    });
  });

  for (const key of ['COMPANY_MAX_PEOPLE', 'COMPANY_MAX_STORAGE_MB']) {
    it.each(['0', '-1', '1.5', '1e2', 'bad', ' ', '9007199254740992'])(
      'refuses %s for ' + key,
      (value) => {
        expect(() => companyLimits({ [key]: value })).toThrow(key);
      },
    );
  }
});
