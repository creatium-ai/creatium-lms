import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openAddress } from '../address';
import { learnersLink } from '../learners-link';

vi.mock('server-only', () => ({}));
vi.mock('../address', () => ({ openAddress: vi.fn() }));

const address = vi.mocked(openAddress);

beforeEach(() => {
  address.mockReset().mockResolvedValue('acme');
  vi.stubEnv('LMS_WEB_URL', 'https://learn.example.org');
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
});
afterEach(() => vi.unstubAllEnvs());

describe('the link for learners', () => {
  it('is the address of the company that is open', async () => {
    expect(await learnersLink()).toBe('https://learn.example.org/acme');
  });

  it('is left out when the company address cannot be read', async () => {
    address.mockResolvedValue(null);
    expect(await learnersLink()).toBeNull();
  });

  it('is the learner home where companies have no addresses of their own', async () => {
    vi.stubEnv('COMPANY_ADDRESSES', 'false');
    vi.stubEnv('LMS_WEB_URL', 'http://localhost:3310');
    expect(await learnersLink()).toBe('http://localhost:3310/learner');
    expect(address).not.toHaveBeenCalled();
  });
});
