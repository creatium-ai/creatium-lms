import { createHash } from 'node:crypto';
import { afterEach, beforeEach, vi } from 'vitest';
import { personWith } from '../../../test/me';
import { loadBrand, type BrandView } from '../../_api/brand';
import { loadMe } from '../../_api/me';
import { readMyLms } from '../../_api/my-lms';
import { GET } from '../../learner-api/desktop/[platform]/route';
import { release } from '../release';

const sha256 = createHash('sha256').update('demo').digest('hex');
const file = (name: string) => ({ name, bytes: 4, sha256 });
const files = {
  base: 'https://mirror.example.org/files/',
  version: '1.0.0',
  windows: file('Setup.exe'),
  apple: file('Apple.dmg'),
  intel: file('Intel.dmg'),
};
const id = personWith().organisationId;
const brand: BrandView = {
  name: 'Example School',
  desktopApp: true,
  logo: null,
  icon: null,
  signIn: null,
  background: null,
  adminHome: null,
  look: null,
  theme: null,
};
const mirror = vi.fn<typeof fetch>();
let person = 0;

function get(
  platform = 'windows',
  company = id,
  signal?: AbortSignal,
  accept = '*/*',
  site = 'same-origin',
) {
  const url = 'https://wrong.example.org/learner-api/desktop/' + platform + '?company=' + company;
  const request = new Request(url + '&sha256=' + sha256, {
    signal,
    headers: { accept, 'x-forwarded-host': 'wrong.example.org', 'sec-fetch-site': site },
  });
  return GET(request, { params: Promise.resolve({ platform }) });
}

function current(slug: string | null) {
  const item = {
    slug,
    id,
    open: true,
    name: 'Example School',
    roles: [],
    unitRoles: [],
    logo: null,
  };
  vi.mocked(readMyLms).mockResolvedValue({ ok: true, data: { items: [item], canCreate: false } });
}

beforeEach(() => {
  vi.stubEnv('LMS_WEB_URL', 'learn.example.org');
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  vi.mocked(loadMe).mockResolvedValue({
    kind: 'ok',
    me: { ...personWith(), id: String(++person) },
  });
  vi.mocked(loadBrand).mockResolvedValue(brand);
  vi.mocked(release).mockReturnValue(files);
  current('my-school');
  vi.stubGlobal(
    'fetch',
    mirror.mockImplementation(async () => new Response('demo')),
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

export { get, current, id, files, brand, mirror };
