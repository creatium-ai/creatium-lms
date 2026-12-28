import { randomBytes } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { type AppOptions } from '../../../app.js';
import { secretBox } from '../../secrets/secret-box.js';
import { notWorking } from '../../../not-working.js';
import { creatiumAddress, creatiumOf, creatiumOwner, NO_CREATIUM } from '../settings.js';

const at = (CREATIUM_API_URL?: string) => creatiumAddress({ CREATIUM_API_URL });

describe('where Creatium is called', () => {
  it('is its own address, or another host of Creatium', () => {
    expect(at()).toBe('https://gateway.creatium.com/studio-mcp/api/v1');
    expect(at(' https://gateway.test.creatium.com/api/v1/ ')).toBe(
      'https://gateway.test.creatium.com/api/v1',
    );
  });

  it.each([
    'http://gateway.creatium.com/api',
    'https://creatium.com.example.test/api',
    'https://notcreatium.com/api',
    'https://gateway.creatium.com:8443/api',
    'https://user:pass@gateway.creatium.com/api',
    'gateway.creatium.com',
  ])('is never %s', (address) => {
    expect(at(address)).toBeUndefined();
  });

  it('turns Creatium off, and says why, when the address cannot be used', () => {
    const log = vi.fn();
    const found = creatiumOf({ CREATIUM_API_URL: 'http://x.test' }, { status: 'ready' }, log);
    expect(found.status).toBe('bad_install_key');
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ level: 'error' }));
    expect(notWorking({ creatium: found } as AppOptions)).toEqual(['creatium']);
  });

  it.each(['internal_only', 'no_install_key'] as const)(
    'still says %s when that keeps Creatium off already',
    (status) => {
      const found = creatiumOf({ CREATIUM_API_URL: 'http://x.test' }, { status }, vi.fn());
      expect(found.status).toBe(status);
      expect(notWorking({ creatium: found } as AppOptions)).toEqual([]);
    },
  );

  it('is off where only AI providers may be called', () => {
    const found = creatiumOf({}, { status: 'ready', noLearnerData: true }, vi.fn());
    expect(found.status).toBe('internal_only');
  });

  it('is not shown as broken where nobody set it up', () => {
    expect(notWorking({ creatium: NO_CREATIUM } as AppOptions)).toEqual([]);
  });
});

it('does not open a key as the secret of anything else', () => {
  const box = secretBox(randomBytes(32));
  const owner = creatiumOwner('org-1');
  const sealed = box.seal('sk_live_made-up-0001', owner);
  expect(box.open(sealed, owner)).toBe('sk_live_made-up-0001');
  expect(box.open(sealed, { ...owner, secretFor: 'ai-provider' })).toBeUndefined();
  expect(box.open(sealed, creatiumOwner('org-2'))).toBeUndefined();
});
